"""Change live O-RAN SFTP target, preserve intervals/Agent versions and update defaults.
Credentials are prompted, never placed in command arguments or source files.
"""
import argparse
import base64
import getpass
import json
from pathlib import Path
import stat
import subprocess
import uuid
import paramiko

POD_UPDATE = '''
import json,os,subprocess,sys
from pathlib import Path
from urllib.parse import quote
from xml.etree.ElementTree import fromstring,SubElement,tostring
payload=json.load(sys.stdin)
os.environ['SYSREPO_SHM_PREFIX']='airan_o1'
ns='urn:o-ran:performance-management:1.0'
checkpoint=Path('/var/lib/o1/oran-pm.xml')
root=fromstring(checkpoint.read_bytes())
for node in list(root):
    if node.tag=='{'+ns+'}remote-SFTP-uploads':root.remove(node)
dest=SubElement(root,'{'+ns+'}remote-SFTP-uploads')
host=payload['host']
if ':' in host:host='['+host+']'
uri='sftp://'+quote(payload['user'],safe='')+'@'+host+':22'+quote(payload['directory'],safe='/')
SubElement(dest,'{'+ns+'}remote-SFTP-upload-path').text=uri
SubElement(SubElement(dest,'{'+ns+'}password'),'{'+ns+'}password').text=payload['password']
path=Path('/run/o1/pm-destination.xml')
fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
try:
    with os.fdopen(fd,'wb') as stream:stream.write(tostring(root))
    subprocess.run(['sysrepocfg','--import='+str(path),'-d','running','-f','xml','-m','o-ran-performance-management'],check=True,capture_output=True)
finally:path.unlink(missing_ok=True)
print('O-RAN PM destination updated; intervals and enable state preserved; credentials hidden')
'''


def kubectl(*args,data=None):
    result=subprocess.run(['kubectl',*args],input=json.dumps(data) if data is not None else None,
                          capture_output=True,text=True)
    if result.returncode:raise RuntimeError('kubectl failed: '+result.stderr)
    return json.loads(result.stdout) if result.stdout.lstrip().startswith('{') else result.stdout


def probe(args,user,password):
    client=paramiko.SSHClient();client.load_host_keys(args.known_hosts)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(args.host,port=22,username=user,password=password,look_for_keys=False,allow_agent=False,
                       timeout=10,auth_timeout=10,banner_timeout=10)
        with client.open_sftp() as sftp:
            try:info=sftp.stat(args.directory)
            except FileNotFoundError:
                sftp.mkdir(args.directory);info=sftp.stat(args.directory)
            if not stat.S_ISDIR(info.st_mode):raise ValueError('Destination is not a directory')
            name=args.directory.rstrip('/')+'/.airan-sftp-check-'+uuid.uuid4().hex+'.xml'
            try:
                with sftp.open(name+'.part','wb') as stream:stream.write(b'<airan-sftp-check/>')
                sftp.rename(name+'.part',name)
                with sftp.open(name,'rb') as stream:assert stream.read()==b'<airan-sftp-check/>'
            finally:
                for path in (name,name+'.part'):
                    try:sftp.remove(path)
                    except OSError:pass
    finally:client.close()
    print('SFTP login/directory/upload/download/rename/delete verified')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--host',default='140.96.102.9')
    parser.add_argument('--directory',default='/home/k200/PMemu')
    parser.add_argument('--known-hosts',required=True)
    args=parser.parse_args()
    user=input('SFTP username: ').strip();password=getpass.getpass('SFTP password: ')
    if not user or not password:raise ValueError('Credentials required')
    probe(args,user,password)
    secret=kubectl('get','secret','o1-sftp-hostkeys','-n','ranemu','-o','json')
    old=base64.b64decode(secret.get('data',{}).get('known_hosts','')).decode()
    keys='\n'.join(dict.fromkeys((old+'\n'+Path(args.known_hosts).read_text()).splitlines()))+'\n'
    kubectl('patch','secret','o1-sftp-hostkeys','-n','ranemu','--type=merge','--patch-file=/dev/stdin',
            data={'stringData':{'known_hosts':keys}})
    kubectl('patch','secret','o1-agent-credentials','-n','ranemu','--type=merge','--patch-file=/dev/stdin',
            data={'stringData':{'PM_SFTP_USER':user,'PM_SFTP_PASSWORD':password}})
    deployments=kubectl('get','deployments','-n','ranemu','-l','app=o1-pm-agent','-o','json')['items']
    for dep in deployments:
        name=dep['metadata']['name']
        env=[{'name':key,'value':value} for key,value in {'PM_SFTP_HOST':args.host,
             'PM_SFTP_PORT':'22','PM_SFTP_DIRECTORY':args.directory,'SYSREPO_SHM_PREFIX':'airan_o1'}.items()]
        # Secret envFrom changes alone do not restart a Pod. Restart before touching
        # Sysrepo so both credentials and the correct SHM/event-pipe namespace are live.
        kubectl('patch','deployment',name,'-n','ranemu','--type=strategic','--patch-file=/dev/stdin',
                data={'spec':{'template':{'metadata':{'annotations':{'airan.io/pm-destination-update':uuid.uuid4().hex}},
                    'spec':{'containers':[{'name':'o1-agent','env':env}]}}}})
        subprocess.run(['kubectl','rollout','status','deployment/'+name,'-n','ranemu','--timeout=90s'],check=True)
        payload={'host':args.host,'directory':args.directory,'user':user,'password':password}
        result=subprocess.run(['kubectl','exec','-i','-n','ranemu','deployment/'+name,'-c','o1-agent','--','python','-c',POD_UPDATE],
                              input=json.dumps(payload),text=True,capture_output=True)
        if result.returncode:raise RuntimeError('PM config update failed for '+name+' (credentials hidden)')
        print(f'{name}: target -> {args.host}:22{args.directory}; image and NETCONF ports preserved')


if __name__=='__main__':
    try:main()
    except Exception as exc:
        print('Destination update stopped:',type(exc).__name__,'(credentials hidden)')
        raise SystemExit(1)
