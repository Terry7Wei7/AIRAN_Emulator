"""Read-only NETCONF check using credentials/host key from Kubernetes Secrets.
Run on the emulator host; requires paramiko. Never prints credentials.
"""
import argparse
import base64
import json
import subprocess
from xml.etree import ElementTree as ET
import paramiko
from cryptography.hazmat.primitives.serialization import load_pem_private_key, Encoding, PublicFormat

NC = 'urn:ietf:params:xml:ns:netconf:base:1.0'
MON = 'urn:ietf:params:xml:ns:yang:ietf-netconf-monitoring'
AO = 'urn:airan:params:xml:ns:yang:airan-o1'


def resource(kind, name):
    return json.loads(subprocess.check_output(['kubectl','get',kind,name,'-n','ranemu','-o','json']))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--gnb', required=True)
    parser.add_argument('--host', default='140.96.102.38')
    parser.add_argument('--pm', action='store_true', help='Exercise create/change/lock/delete PM Job and rejection/rollback')
    parser.add_argument('--nrm', action='store_true', help='Also verify official 3GPP Rel-17 inventory and vendor KPI augment')
    parser.add_argument('--smo', action='store_true', help='Verify read-only SMO ME projection alongside Rel-17')
    parser.add_argument('--oran-pm', action='store_true', help='Read O-RAN PM config/capabilities and verify secret masking')
    args=parser.parse_args()
    name=f'gnb-{int(args.gnb)}-o1agent'
    ports=resource('svc', name)['spec']['ports']
    port=next(item['nodePort'] for item in ports if item['name']=='netconf')
    secret=resource('secret','o1-agent-credentials')['data']
    user=base64.b64decode(secret['MGMT_USER']).decode()
    password=base64.b64decode(secret['MGMT_PASSWORD']).decode()
    pem=base64.b64decode(resource('secret',name+'-ssh-hostkey')['data']['private.pem'])
    pub=load_pem_private_key(pem,None).public_key().public_bytes(Encoding.OpenSSH,PublicFormat.OpenSSH).split()
    hostkey=paramiko.RSAKey(data=base64.b64decode(pub[1]))
    client=paramiko.SSHClient()
    client.get_host_keys().add(f'[{args.host}]:{port}', 'ssh-rsa', hostkey)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect(args.host,port=port,username=user,password=password,look_for_keys=False,allow_agent=False,
                   timeout=10,auth_timeout=15,banner_timeout=15)
    try:
        channel=client.get_transport().open_session()
        channel.settimeout(15)
        channel.invoke_subsystem('netconf')
        buffer=b''
        def receive():
            nonlocal buffer
            while b']]>]]>' not in buffer:
                chunk=channel.recv(65536)
                if not chunk: raise RuntimeError('NETCONF session closed')
                buffer+=chunk
            document,buffer=buffer.split(b']]>]]>',1)
            return ET.fromstring(document)
        hello=receive()
        caps=[node.text for node in hello.findall(f'.//{{{NC}}}capability')]
        assert any('netconf:base:1.0' in item for item in caps), 'NETCONF base capability missing'
        channel.sendall(f'<hello xmlns="{NC}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability></capabilities></hello>]]>]]>')
        print(f'NETCONF SSH authenticated; {args.host}:{port}; hello capabilities={len(caps)}')
        def rpc(operation, msgid):
            channel.sendall(f'<rpc xmlns="{NC}" message-id="{msgid}">{operation}</rpc>]]>]]>')
            return receive()
        data=rpc(f'<get><filter type="subtree"><network-element xmlns="{AO}"/></filter></get>',1)
        assert data.find(f'{{{NC}}}rpc-error') is None, ET.tostring(data).decode()
        ne=data.find(f'.//{{{AO}}}network-element')
        assert ne is not None, 'monitoring data missing'
        print('GET network-element:', {ET.QName(node.tag).text.split('}')[-1]:node.text for node in ne
              if node.tag.split('}')[-1] in ('gnb-id','scene-id','tick','data-status')})
        schema=rpc(f'<get-schema xmlns="{MON}"><identifier>airan-o1</identifier><format>yang</format></get-schema>',2)
        assert schema.find(f'{{{NC}}}rpc-error') is None, ET.tostring(schema).decode()
        assert 'module airan-o1' in ''.join(schema.itertext())
        print('GET-SCHEMA airan-o1: OK')
        denied=rpc(f'<edit-config><target><running/></target><config><ManagedElement xmlns="urn:3gpp:sa5:_3gpp-common-managed-element"><id>gnb-{args.gnb}</id><attributes><userLabel>forbidden-test</userLabel></attributes></ManagedElement></config></edit-config>',3)
        assert denied.find(f'.//{{{NC}}}error-tag').text == 'access-denied', ET.tostring(denied).decode()
        print('NACM write rejection: OK')
        library=rpc('<get><filter type="subtree"><yang-library xmlns="urn:ietf:params:xml:ns:yang:ietf-yang-library"/></filter></get>',4)
        assert 'airan-o1' in ''.join(library.itertext()), 'YANG Library discovery failed'
        print('YANG Library discovery: OK')
        print('RU count:', len(ne.findall(f'{{{AO}}}ru')), 'UE count:', len(ne.findall(f'{{{AO}}}ue')))
        if args.nrm:
            me_ns='urn:3gpp:sa5:_3gpp-common-managed-element'
            du_ns='urn:3gpp:sa5:_3gpp-nr-nrm-gnbdufunction'
            cell_ns='urn:3gpp:sa5:_3gpp-nr-nrm-nrcelldu'
            pm_ns='urn:airan:params:xml:ns:yang:airan-3gpp-pm'
            for i,module in enumerate(['_3gpp-common-managed-element','_3gpp-nr-nrm-gnbdufunction','_3gpp-nr-nrm-nrcelldu','airan-3gpp-profile','airan-3gpp-pm'],10):
                schema=rpc(f'<get-schema xmlns="{MON}"><identifier>{module}</identifier><format>yang</format></get-schema>',i)
                assert schema.find(f'{{{NC}}}rpc-error') is None, ET.tostring(schema).decode()
                assert ('module '+module) in ''.join(schema.itertext())
                assert module in ''.join(library.itertext()), f'{module} missing from YANG Library'
                print('NRM schema and discovery:',module,'OK')
            nrm=rpc(f'<get><filter type="subtree"><ManagedElement xmlns="{me_ns}"/></filter></get>',20)
            assert nrm.find(f'{{{NC}}}rpc-error') is None, ET.tostring(nrm).decode()
            element=nrm.find(f'.//{{{me_ns}}}ManagedElement')
            assert element is not None, '3GPP ManagedElement data missing'
            gnb=element.findtext(f'{{{du_ns}}}GNBDUFunction/{{{du_ns}}}attributes/{{{du_ns}}}gNBId')
            assert gnb==args.gnb, ET.tostring(element).decode()
            cells=element.findall(f'{{{du_ns}}}GNBDUFunction/{{{cell_ns}}}NRCellDU')
            assert cells, 'NRCellDU data missing'
            for cell in cells:
                metrics=cell.find(f'{{{pm_ns}}}simulation-kpi')
                assert metrics is not None
                print('NRCellDU:',cell.findtext(f'{{{cell_ns}}}id'),
                      'PCI=',cell.findtext(f'{{{cell_ns}}}attributes/{{{cell_ns}}}nRPCI'),
                      'UE=',metrics.findtext(f'{{{pm_ns}}}ue-count'),
                      'actual DL Mbps=',metrics.findtext(f'{{{pm_ns}}}dl-throughput-mbps'))
            print('3GPP NRM GET:',gnb,'cells=',len(cells),'OK')
            running=rpc(f'<get-config><source><running/></source><filter type="subtree"><ManagedElement xmlns="{me_ns}"/></filter></get-config>',21)
            assert running.find(f'{{{NC}}}rpc-error') is None, ET.tostring(running).decode()
            configured=running.find(f'.//{{{me_ns}}}ManagedElement')
            assert configured is not None
            assert configured.findtext(f'{{{du_ns}}}GNBDUFunction/{{{du_ns}}}attributes/{{{du_ns}}}gNBId')==args.gnb
            assert configured.find(f'.//{{{cell_ns}}}nRPCI') is not None
            assert configured.find(f'.//{{{pm_ns}}}simulation-kpi') is None
            print('3GPP NRM GET-CONFIG running: OK; operational KPI excluded')
        if args.smo:
            vendor_ns='urn:3gpp:tsg:sa5:nrm:ngran'
            schema=rpc(f'<get-schema xmlns="{MON}"><identifier>_3gpp_nr_nrm</identifier><format>yang</format></get-schema>',70)
            assert schema.find(f'{{{NC}}}rpc-error') is None, ET.tostring(schema).decode()
            assert '_3gpp_nr_nrm' in ''.join(library.itertext())
            for index,op in enumerate(['get-config','get'],71):
                source='<source><running/></source>' if op=='get-config' else ''
                response=rpc(f'<{op}>{source}<filter type="subtree"><ME xmlns="{vendor_ns}"/></filter></{op}>',index)
                assert response.find(f'{{{NC}}}rpc-error') is None, ET.tostring(response).decode()
                me=response.find(f'.//{{{vendor_ns}}}ME');assert me is not None
                assert me.findtext(f'{{{vendor_ns}}}id')=='gnb-'+args.gnb
                cells=me.findall(f'{{{vendor_ns}}}GNBDUFunction/{{{vendor_ns}}}NRCellDU')
                print('SMO',op,'gnb='+args.gnb,'cells='+str(len(cells)),'OK')
            denied=rpc(f'<edit-config><target><running/></target><config><ME xmlns="{vendor_ns}"><userLabel>forbidden</userLabel></ME></config></edit-config>',73)
            assert denied.findtext(f'{{{NC}}}rpc-error/{{{NC}}}error-tag')=='access-denied'
            print('SMO read-only NACM: OK')
        if args.oran_pm:
            opm='urn:o-ran:performance-management:1.0';ext='urn:airan:oran-pm:1.0'
            schema=rpc(f'<get-schema xmlns="{MON}"><identifier>o-ran-performance-management</identifier><format>yang</format></get-schema>',80)
            assert schema.find(f'{{{NC}}}rpc-error') is None
            for index,op in enumerate(['get-config','get'],81):
                source='<source><running/></source>' if op=='get-config' else ''
                response=rpc(f'<{op}>{source}<filter type="subtree"><performance-measurement-objects xmlns="{opm}"/></filter></{op}>',index)
                assert response.find(f'{{{NC}}}rpc-error') is None
                node=response.find(f'.//{{{opm}}}performance-measurement-objects');assert node is not None
                assert not node.findall(f'.//{{{opm}}}password'), 'O-RAN SFTP password exposed'
                print('O-RAN PM',op,'upload='+str(node.findtext(f'{{{opm}}}enable-SFTP-upload')),
                      'upload-interval='+str(node.findtext(f'{{{opm}}}file-upload-interval')),
                      'notification-interval='+str(node.findtext(f'{{{opm}}}notification-interval')),'password hidden: OK')
                if op=='get':
                    assert node.findtext(f'{{{opm}}}max-bin-count')=='1'
                    print('O-RAN PM simulation capabilities:',len(node.findall(f'.//{{{ext}}}supported-metric')),
                          'sample-count='+str(node.findtext(f'.//{{{ext}}}sample-count')))
        if args.pm:
            me='urn:3gpp:sa5:_3gpp-common-managed-element'
            count=40
            def edit(body,operation='merge'):
                nonlocal count
                count+=1
                return rpc(f'<edit-config><target><running/></target><config><ManagedElement xmlns="{me}"><id>gnb-{args.gnb}</id><PerfMetricJob xmlns:nc="{NC}" nc:operation="{operation}"><id>smoke-pm</id>{body}</PerfMetricJob></ManagedElement></config></edit-config>',count)
            def ok(response):assert response.find(f'{{{NC}}}ok') is not None,ET.tostring(response).decode()
            try:
                ok(edit('<attributes><jobId>smoke-pm</jobId><administrativeState>UNLOCKED</administrativeState><performanceMetrics>RRC.ConnMean</performanceMetrics><granularityPeriod>30</granularityPeriod><fileReportingPeriod>1</fileReportingPeriod><fileLocation>ftp://140.96.102.9/pm</fileLocation></attributes>','create'))
                print('PM Job create: OK')
                ok(edit('<attributes><granularityPeriod>10</granularityPeriod></attributes>'))
                print('PM Job interval update: OK')
                bad=edit('<attributes><granularityPeriod>7</granularityPeriod></attributes>')
                assert bad.find(f'{{{NC}}}rpc-error') is not None,'Invalid interval accepted'
                bad=edit('<attributes><fileLocation>ftp://unapproved.example/pm</fileLocation></attributes>')
                assert bad.find(f'{{{NC}}}rpc-error') is not None,'Invalid FTP destination accepted'
                check=rpc(f'<get-config><source><running/></source><filter type="subtree"><ManagedElement xmlns="{me}"><id>gnb-{args.gnb}</id><PerfMetricJob><id>smoke-pm</id></PerfMetricJob></ManagedElement></filter></get-config>',70)
                assert check.findtext(f'.//{{{me}}}granularityPeriod')=='10','Failed edit did not roll back'
                print('PM Job invalid edit rejection and rollback: OK')
                ok(edit('<attributes><administrativeState>LOCKED</administrativeState></attributes>'))
                ok(edit('<attributes><administrativeState>UNLOCKED</administrativeState></attributes>'))
                print('PM Job lock/unlock: OK')
            finally:
                ok(edit('','remove'))
                print('PM Job delete/cleanup: OK')
        rpc('<close-session/>',100)
        channel.close()
    finally:
        client.close()


if __name__=='__main__':
    main()
