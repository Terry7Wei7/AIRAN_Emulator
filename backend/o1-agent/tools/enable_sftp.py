"""Upgrade existing O1 agents to outbound SFTP; preserve NETCONF endpoints/credentials."""
import argparse
import base64
import getpass
import json
from pathlib import Path
import subprocess


def kubectl(*args, data=None):
    result = subprocess.run(['kubectl', *args], input=json.dumps(data) if data is not None else None,
                            text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return json.loads(result.stdout) if result.stdout.strip().startswith('{') else result.stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--known-hosts', required=True, help='Verified SSH known_hosts file for the PM server')
    parser.add_argument('--host', default='140.96.102.38')
    parser.add_argument('--directory', default='/tmp')
    args = parser.parse_args()
    user = input('SFTP username: ').strip()
    password = getpass.getpass('SFTP password: ')
    if not user or not password:
        raise ValueError('Both credentials required')
    kubectl('patch','secret','o1-agent-credentials','-n','ranemu','--type=merge','--patch-file=/dev/stdin',
            data={'stringData':{'PM_SFTP_USER':user,'PM_SFTP_PASSWORD':password}})
    kubectl('apply','-f','/dev/stdin',data={'apiVersion':'v1','kind':'Secret','metadata':{
        'name':'o1-sftp-hostkeys','namespace':'ranemu'},'type':'Opaque','data':{
        'known_hosts':base64.b64encode(Path(args.known_hosts).read_bytes()).decode()}})
    deps=kubectl('get','deployments','-n','ranemu','-l','app=o1-pm-agent','-o','json')['items']
    for dep in deps:
        name=dep['metadata']['name']
        env=[{'name':key,'value':value} for key,value in {'PM_DELIVERY_MODE':'sftp',
            'PM_SFTP_HOST':args.host,'PM_SFTP_PORT':'22','PM_SFTP_DIRECTORY':args.directory,
            'FTP_SERVER_ENABLED':'false'}.items()]
        kubectl('patch','deployment',name,'-n','ranemu','--type=strategic','--patch-file=/dev/stdin',
            data={'spec':{'template':{'spec':{'containers':[{'name':'o1-agent',
                'image':'airan-o1-agent:v11-sftp-push','env':env,'volumeMounts':[
                    {'name':'sftp-hostkeys','mountPath':'/run/sftp-hostkeys','readOnly':True}]}],
                'volumes':[{'name':'sftp-hostkeys','secret':{'secretName':'o1-sftp-hostkeys'}}]}}}})
        print(f'{name}: SFTP push configured -> {args.host}:22{args.directory}; waiting for NETCONF connection')


if __name__ == '__main__':
    main()
