"""Isolated container integration test; synthetic state, no DB/FTP/Kubernetes access.
Requires root inside a disposable container and test-only paramiko dependency.
"""
import os
import base64
from pathlib import Path
import secrets
import subprocess
import sys
import time
from xml.etree import ElementTree as ET
import paramiko
sys.path.insert(0,'/app/netconf');sys.path.insert(0,'/app')
from launcher import setup, refresh_smo_config
from smo_compat import publish_smo, NS
from nrm import publish_nrm, to_nrm_config

NC='urn:ietf:params:xml:ns:netconf:base:1.0'
MON='urn:ietf:params:xml:ns:yang:ietf-netconf-monitoring'
ME='urn:3gpp:sa5:_3gpp-common-managed-element'
DU='urn:3gpp:sa5:_3gpp-nr-nrm-gnbdufunction'
CELL='urn:3gpp:sa5:_3gpp-nr-nrm-nrcelldu'
config={'GNB_ID':'610','SCENE_ID':'19','RU_IDS':'["RU1","RU2"]',
        'MGMT_USER':'smo_test','MGMT_PASSWORD':secrets.token_urlsafe(24),'PM_DATA_DIR':'/var/lib/o1'}
os.environ.update(config);os.environ['SYSREPO_SHM_PREFIX']='airan_smo_test'
Path('/run/ssh-hostkey').mkdir(parents=True,exist_ok=True)
subprocess.run(['openssl','genrsa','-out','/run/ssh-hostkey/private.pem','2048'],check=True,capture_output=True)
payload={'tick':1,'updated_at':'2026-11-11','rus':[
    {'id':'RU1','gnb_id':610,'cell_id':1,'nci':9994241,'pci':611,'plmn':'99966','frequency':'4850 MHz'},
    {'id':'RU2','gnb_id':610,'cell_id':2,'nci':9994242,'pci':612,'plmn':'99966','frequency':'4850 MHz','enabled':False}],
    'ues':[{'id':'UE1','servingRuId':'RU1','dlThroughput':25,'ulThroughput':5}]}
setup(config)
refresh_smo_config(config,payload);publish_smo(config,payload);publish_nrm(config,payload,'ready')
path=Path('/run/o1/nrm-config.xml');path.write_bytes(to_nrm_config(config,payload))
subprocess.run(['sysrepocfg','--edit='+str(path),'-d','running','-f','xml','-m','_3gpp-common-managed-element'],check=True)
log=Path('/tmp/netconf-selftest.log').open('w')
children=[];client=None
try:
    children=[subprocess.Popen(['airan-oper-provider'],stdout=log,stderr=log),
              subprocess.Popen(['netopeer2-server','-d','-v','2'],stdout=log,stderr=log)]
    from cryptography.hazmat.primitives.serialization import load_pem_private_key, Encoding, PublicFormat
    public=load_pem_private_key(Path('/run/ssh-hostkey/private.pem').read_bytes(),None).public_key().public_bytes(Encoding.OpenSSH,PublicFormat.OpenSSH).split()
    key=paramiko.RSAKey(data=base64.b64decode(public[1]))
    for attempt in range(60):
        try:
            client=paramiko.SSHClient();client.get_host_keys().add('[127.0.0.1]:830',key.get_name(),key)
            client.connect('127.0.0.1',port=830,username=config['MGMT_USER'],password=config['MGMT_PASSWORD'],look_for_keys=False,allow_agent=False,timeout=2)
            break
        except (OSError,paramiko.SSHException):
            if client:client.close()
            time.sleep(.2)
    else:raise RuntimeError('NETCONF server did not become ready')
    channel=client.get_transport().open_session();channel.settimeout(10);channel.invoke_subsystem('netconf');buffer=b''
    def receive():
        global buffer
        while b']]>]]>' not in buffer:
            chunk=channel.recv(65536)
            if not chunk:raise RuntimeError('NETCONF closed')
            buffer+=chunk
        message,buffer=buffer.split(b']]>]]>',1);return ET.fromstring(message)
    hello=receive();assert hello.tag==f'{{{NC}}}hello'
    channel.sendall(f'<hello xmlns="{NC}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability></capabilities></hello>]]>]]>')
    seq=0
    def rpc(operation,error=False):
        global seq
        seq+=1;channel.sendall(f'<rpc xmlns="{NC}" message-id="{seq}">{operation}</rpc>]]>]]>')
        reply=receive();err=reply.find(f'{{{NC}}}rpc-error')
        assert (err is not None)==error,ET.tostring(reply).decode()
        return reply
    def read(op,root,ns):
        source='<source><running/></source>' if op=='get-config' else ''
        return rpc(f'<{op}>{source}<filter type="subtree"><{root} xmlns="{ns}"/></filter></{op}>')
    for module in ['_3gpp_nr_nrm','_3gpp-common-managed-element']:
        rpc(f'<get-schema xmlns="{MON}"><identifier>{module}</identifier><format>yang</format></get-schema>')
    print('schema discovery for both models: OK',flush=True)
    config_reply=read('get-config','ME',NS);vendor=config_reply.find(f'.//{{{NS}}}ME')
    assert vendor.findtext(f'{{{NS}}}id')=='gnb-610'
    assert vendor.findtext(f'{{{NS}}}GNBDUFunction/{{{NS}}}NRCellDU/{{{NS}}}nCI')==f'{9994241:09x}'
    assert vendor.find(f'.//{{{NS}}}operationalState') is None
    print('vendor get-config: identity, NCI, PLMN/config projection OK',flush=True)
    operational=read('get','ME',NS);v=operational.find(f'.//{{{NS}}}ME')
    assert len(v.findall(f'{{{NS}}}GNBDUFunction/{{{NS}}}NRCellDU'))==2
    assert v.findtext(f'{{{NS}}}GNBDUFunction/{{{NS}}}NRCellDU/{{{NS}}}operationalState')=='Enabled'
    print('vendor get: operational state OK',flush=True)
    # Reproduce the SMO's namespace-omitting filter exactly; do not hide errors.
    no_ns=rpc('<get-config><source><running/></source><filter type="subtree"><ME xmlns=""/></filter></get-config>')
    assert no_ns.find(f'.//{{{NS}}}ME') is not None
    print('vendor unqualified ME filter: OK',flush=True)
    standard=read('get','ManagedElement',ME);assert standard.find(f'.//{{{CELL}}}nRPCI') is not None
    assert standard.find('.//{urn:airan:params:xml:ns:yang:airan-3gpp-pm}simulation-kpi') is not None
    print('Rel-17 get with existing KPI: OK',flush=True)
    standard_config=read('get-config','ManagedElement',ME)
    assert standard_config.find(f'.//{{{ME}}}PerfMetricJob') is not None
    print('existing PM Job remains discoverable: OK',flush=True)
    rpc(f'<edit-config><target><running/></target><config><ManagedElement xmlns="{ME}"><id>gnb-610</id><PerfMetricJob xmlns:nc="{NC}" nc:operation="create"><id>dual-model-test</id><attributes><jobId>dual-model-test</jobId><administrativeState>UNLOCKED</administrativeState><performanceMetrics>RRC.ConnMean</performanceMetrics><granularityPeriod>60</granularityPeriod><fileReportingPeriod>1</fileReportingPeriod></attributes></PerfMetricJob></ManagedElement></config></edit-config>')
    assert 'dual-model-test' in ''.join(read('get-config','ManagedElement',ME).itertext())
    rpc(f'<edit-config><target><running/></target><config><ManagedElement xmlns="{ME}"><id>gnb-610</id><PerfMetricJob xmlns:nc="{NC}" nc:operation="delete"><id>dual-model-test</id></PerfMetricJob></ManagedElement></config></edit-config>')
    print('existing PM Job create/delete permission: OK',flush=True)

    # The optional PM extension is writable, inventory stays read-only.
    asp='urn:airan:smo:pm:1.0'
    rpc(f'<edit-config><target><running/></target><config><ME xmlns="{NS}"><SMO xmlns="{asp}"><PMControl><pMServerIpAddress>127.0.0.1</pMServerIpAddress><pMServerPort>22</pMServerPort><pMServerUser>test</pMServerUser><pMServerPassword>test-only</pMServerPassword><pMServerPath>/tmp</pMServerPath></PMControl></SMO></ME></config></edit-config>')
    time.sleep(.2)
    checkpoint=Path('/var/lib/o1/pm-control.xml')
    assert checkpoint.exists() and '127.0.0.1' in checkpoint.read_text()
    assert checkpoint.stat().st_mode & 0o077 == 0
    assert Path('/var/lib/o1/netconf-connected').exists()
    from pm_control import capture
    capture(checkpoint.read_bytes(), '/var/lib/o1')
    assert 'test-only' not in ET.tostring(read('get-config','ME',NS)).decode()
    refresh_smo_config(config,payload)
    result=subprocess.run(['sysrepocfg','--export','-d','running','-f','xml','-m','_3gpp_nr_nrm'],check=True,capture_output=True,text=True)
    assert 'PMControl' in result.stdout
    print('PMControl write/checkpoint/password masking/inventory refresh/session trigger: OK',flush=True)
    denied=rpc(f'<edit-config><target><running/></target><config><ME xmlns="{NS}"><userLabel>forbidden</userLabel></ME></config></edit-config>',error=True)
    assert denied.findtext(f'{{{NC}}}rpc-error/{{{NC}}}error-tag')=='access-denied'
    assert read('get-config','ME',NS).findtext(f'.//{{{NS}}}ME/{{{NS}}}userLabel')=='AIRAN gNB 610'
    print('vendor writes denied and inventory unchanged: OK',flush=True)
    # Replace the scene projection: stale cells must disappear in config AND get.
    payload['rus']=payload['rus'][:1];refresh_smo_config(config,payload);publish_smo(config,payload)
    for op in ['get-config','get']:
        assert len(read(op,'ME',NS).findall(f'.//{{{NS}}}NRCellDU'))==1
    print('deleted cells removed from both vendor views: OK',flush=True)
    rpc('<close-session/>');print('NETCONF dual-model integration PASS',flush=True)
except Exception:
    log.flush();print(Path('/tmp/netconf-selftest.log').read_text()[-16000:],file=sys.stderr);raise
finally:
    if client:client.close()
    for child in children:child.terminate()
    for child in children:
        try:child.wait(timeout=5)
        except subprocess.TimeoutExpired:child.kill();child.wait()
    log.close()
