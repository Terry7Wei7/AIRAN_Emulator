"""Inside-Pod subscription smoke test. No configuration writes or synthetic alarms."""
import os
import base64
from cryptography.hazmat.primitives.serialization import load_pem_private_key, Encoding, PublicFormat
from pathlib import Path
import paramiko
from xml.etree import ElementTree as E
NC='urn:ietf:params:xml:ns:netconf:base:1.0'
FM='urn:3gpp:sa5:_3gpp_common_fm'
SUB='urn:ietf:params:xml:ns:netconf:notification:1.0'
def check(filter_xml):
    public=load_pem_private_key(Path('/run/ssh-hostkey/private.pem').read_bytes(),None).public_key().public_bytes(Encoding.OpenSSH,PublicFormat.OpenSSH).split()
    key=paramiko.RSAKey(data=base64.b64decode(public[1]))
    client=paramiko.SSHClient()
    client.get_host_keys().add('[127.0.0.1]:830',key.get_name(),key)
    try:
        client.connect('127.0.0.1',port=830,username=os.environ['MGMT_USER'],password=os.environ['MGMT_PASSWORD'],look_for_keys=False,allow_agent=False,timeout=10)
        channel=client.get_transport().open_session();channel.settimeout(15);channel.invoke_subsystem('netconf');buffer=b''
        def receive():
            nonlocal buffer
            while b']]>]]>' not in buffer:
                chunk=channel.recv(65536)
                if not chunk:raise RuntimeError('NETCONF closed')
                buffer+=chunk
            data,buffer=buffer.split(b']]>]]>',1);return E.fromstring(data)
        hello=receive()
        channel.sendall(f'<hello xmlns="{NC}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability></capabilities></hello>]]>]]>')
        channel.sendall(f'<rpc xmlns="{NC}" message-id="fm-schema"><get-schema xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-monitoring"><identifier>_3gpp_common_fm</identifier><format>yang</format></get-schema></rpc>]]>]]>')
        schema=receive()
        if not any('module _3gpp_common_fm' in (n.text or '') for n in schema.iter()):
            raise RuntimeError('FM schema retrieval failed')
        channel.sendall(f'<rpc xmlns="{NC}" message-id="fm-check"><create-subscription xmlns="{SUB}">{filter_xml}</create-subscription></rpc>]]>]]>')
        reply=receive()
        if reply.find('{'+NC+'}ok') is None:
            raise RuntimeError('FM subscription rejected: '+str(reply.findtext('.//{'+NC+'}error-tag'))+' '+str(reply.findtext('.//{'+NC+'}error-message')))
        channel.sendall(f'<rpc xmlns="{NC}" message-id="close"><close-session/></rpc>]]>]]>')
        receive();channel.close()
    finally:client.close()
if __name__=='__main__':
    check('<filter type="subtree">'+''.join(f'<{n} xmlns="{FM}"/>' for n in ('notifyNewAlarm','notifyChangedAlarm','notifyClearedAlarm'))+'</filter>')
    print('FM subtree subscription: OK')
    check(f'<filter type="xpath" xmlns:fm="{FM}" select="/fm:notifyNewAlarm | /fm:notifyChangedAlarm | /fm:notifyClearedAlarm"/>')
    print('FM XPath subscription: OK')
