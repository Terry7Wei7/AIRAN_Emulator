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
    # O-RAN PM interface, validation, secret read denial and actual notification delivery.
    import json
    from oran_pm import NS as OPM, EXT as AOP, settings as oran_settings, publish as publish_oran, measurement
    root_name='performance-measurement-objects'
    reply=read('get',root_name,OPM)
    assert reply.findtext(f'.//{{{OPM}}}max-bin-count')=='1'
    assert reply.find(f'.//{{{AOP}}}simulation-capabilities') is not None
    assert not reply.findall(f'.//{{{OPM}}}transceiver-objects')
    print('O-RAN capability query: simulation-only metrics, no fabricated hardware capability OK',flush=True)
    oran_config=f'<{root_name} xmlns="{OPM}"><enable-SFTP-upload>true</enable-SFTP-upload><file-upload-interval>2</file-upload-interval><notification-interval>1</notification-interval><remote-SFTP-uploads><remote-SFTP-upload-path>sftp://test@127.0.0.1:2222/tmp</remote-SFTP-upload-path><password><password>oran-test-only-secret</password></password></remote-SFTP-uploads></{root_name}>'
    rpc('<edit-config><target><running/></target><config>'+oran_config+'</config></edit-config>')
    assert oran_settings('/var/lib/o1')['upload_interval']==2
    assert Path('/var/lib/o1/oran-pm.xml').stat().st_mode & 0o077 == 0
    assert 'oran-test-only-secret' not in ET.tostring(read('get-config',root_name,OPM)).decode()
    bad=f'<{root_name} xmlns="{OPM}"><transceiver-measurement-objects><measurement-object>RX_POWER</measurement-object><active>true</active></transceiver-measurement-objects></{root_name}>'
    rpc('<edit-config><target><running/></target><config>'+bad+'</config></edit-config>',error=True)
    assert not read('get-config',root_name,OPM).findall(f'.//{{{OPM}}}transceiver-measurement-objects')
    print('O-RAN edit-config/checkpoint/password hiding/unsupported metric rollback OK',flush=True)
    # Separate NETCONF channel: subscriptions must remain connected to receive notifications.
    subscriber=client.get_transport().open_session();subscriber.settimeout(10);subscriber.invoke_subsystem('netconf')
    notification_buffer=b''
    def receive_subscription():
        global notification_buffer
        while b']]>]]>' not in notification_buffer:
            notification_buffer+=subscriber.recv(65536)
        message,notification_buffer=notification_buffer.split(b']]>]]>',1)
        return ET.fromstring(message)
    receive_subscription()
    subscriber.sendall(f'<hello xmlns="{NC}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability></capabilities></hello>]]>]]>')
    subscriber.sendall(f'<rpc xmlns="{NC}" message-id="sub"><create-subscription xmlns="urn:ietf:params:xml:ns:netconf:notification:1.0"><filter type="subtree"><measurement-result-stats xmlns="{OPM}"/></filter></create-subscription></rpc>]]>]]>')
    subscription_reply=receive_subscription()
    assert subscription_reply.find(f'{{{NC}}}ok') is not None,ET.tostring(subscription_reply).decode()
    from pm import Store
    store=Store(Path('/var/lib/o1/pm.sqlite'))
    now=time.time()
    cell={'metrics':{'AIRAN.CellThpDlKbps':25000,'AIRAN.CellThpUlKbps':5000,'RRC.ConnMean':1},'seconds':1}
    store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',(now,'notif-test',1,json.dumps({'RU1':cell})))
    store.db.commit();store.db.close()
    publish_oran('/var/lib/o1',now+.1)
    root=ET.Element(f'{{{OPM}}}measurement-result-stats');measurement(root,'/var/lib/o1',now-1,now+.1)
    temporary=Path('/run/o1/oran-notification.tmp');temporary.write_bytes(ET.tostring(root));temporary.replace('/run/o1/oran-notification.xml')
    notice=receive_subscription()
    assert notice.find(f'.//{{{OPM}}}measurement-result-stats') is not None
    assert notice.findtext(f'.//{{{AOP}}}sample-count')=='1'
    metrics={item.findtext(f'{{{AOP}}}name'):(item.findtext(f'{{{AOP}}}value'),item.findtext(f'{{{AOP}}}unit')) for item in notice.findall(f'.//{{{AOP}}}metric')}
    assert float(metrics['AIRAN.CellThpDlKbps'][0])==25000 and metrics['AIRAN.CellThpDlKbps'][1]=='kbps'
    subscriber.close()
    print('Actual create-subscription + measurement-result-stats with journal KPI/units OK',flush=True)
    stop_config=f'<{root_name} xmlns="{OPM}"><enable-SFTP-upload>false</enable-SFTP-upload><notification-interval>0</notification-interval></{root_name}>'
    rpc('<edit-config><target><running/></target><config>'+stop_config+'</config></edit-config>')
    assert not oran_settings('/var/lib/o1')['enabled']
    assert oran_settings('/var/lib/o1')['notification_interval']==0
    print('O-RAN disable upload and notification OK',flush=True)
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
