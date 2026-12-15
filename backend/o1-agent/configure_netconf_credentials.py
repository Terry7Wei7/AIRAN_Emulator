"""Update only management credentials, then restart O1 deployments.
Usage: python3 configure_netconf_credentials.py --username K200
Password is prompted securely and is never written into manifests or arguments.
"""
import argparse
import base64
import getpass
import json
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--username', required=True)
    parser.add_argument('--namespace', default='ranemu')
    args = parser.parse_args()
    # Validate locally without importing launcher and its runtime-only modules.
    import re
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_-]{0,30}', args.username) or args.username.lower() == 'root':
        parser.error('Invalid management username')
    password = getpass.getpass('NETCONF password: ')
    if not password or any(ch in password for ch in '\r\n\0'):
        parser.error('Password must be nonempty and contain no newline')
    patch = {'data': {key: base64.b64encode(value.encode()).decode() for key, value in
                      [('MGMT_USER', args.username), ('MGMT_PASSWORD', password)]}}
    subprocess.run(['kubectl', 'patch', 'secret', 'o1-agent-credentials', '-n', args.namespace,
                    '--type=merge', '--patch-file=/dev/stdin'], input=json.dumps(patch), text=True, check=True)
    subprocess.run(['kubectl', 'rollout', 'restart', 'deployment', '-n', args.namespace,
                    '-l', 'app=o1-pm-agent'], check=True)
    print('Management credentials updated. Wait for the O1 rollout before connecting.')


if __name__ == '__main__':
    main()
