"""Enable inbound FTP on existing O1 agents without changing NETCONF ports/credentials."""
import getpass
import json
import subprocess


def kubectl(*args, data=None):
    result = subprocess.run(['kubectl', *args], input=json.dumps(data) if data is not None else None,
                            text=True, capture_output=True)
    if result.returncode:
        # Do not print request bodies or credentials.
        raise RuntimeError(result.stderr)
    return json.loads(result.stdout) if result.stdout.strip().startswith('{') else result.stdout


def main():
    username = input('FTP username: ').strip()
    password = getpass.getpass('FTP password: ')
    if not username or not password:
        raise ValueError('Both credentials are required')
    kubectl('patch', 'secret', 'o1-agent-credentials', '-n', 'ranemu', '--type=merge', '--patch-file=/dev/stdin',
            data={'stringData': {'FTP_SERVER_USER': username, 'FTP_SERVER_PASSWORD': password}})
    items = kubectl('get', 'deployments', '-n', 'ranemu', '-l', 'app=o1-pm-agent', '-o', 'json')['items']
    for dep in items:
        name = dep['metadata']['name']
        service = kubectl('get', 'service', name, '-n', 'ranemu', '-o', 'json')
        ports = service['spec']['ports']
        existing = {p['name'] for p in ports}
        for p in [{'name': 'ftp', 'port': 2121, 'targetPort': 2121}] + [
                {'name': f'ftp-data-{i}', 'port': 2200+i, 'targetPort': 2200+i} for i in range(4)]:
            if p['name'] not in existing:
                ports.append(p)
        service = kubectl('patch', 'service', name, '-n', 'ranemu', '--type=merge', '--patch-file=/dev/stdin',
                          '-o', 'json', data={'spec': {'ports': ports}})
        ports = service['spec']['ports']
        passive = []
        for p in ports:
            if p['name'].startswith('ftp-data-'):
                passive.append(p['nodePort'])
                p['port'] = p['targetPort'] = p['nodePort']
        kubectl('patch', 'service', name, '-n', 'ranemu', '--type=merge', '--patch-file=/dev/stdin',
                data={'spec': {'ports': ports}})
        env = [{'name': k, 'value': v} for k, v in {
            'FTP_SERVER_ENABLED': 'true', 'FTP_SERVER_PUBLIC_HOST': '140.96.102.38',
            'FTP_SERVER_PASSIVE_PORTS': ','.join(map(str, passive))}.items()]
        kubectl('patch', 'deployment', name, '-n', 'ranemu', '--type=strategic', '--patch-file=/dev/stdin',
                data={'spec': {'template': {'spec': {'containers': [{'name': 'o1-agent',
                'image': 'airan-o1-agent:v10-ftp-server', 'env': env}]}}}})
        control = next(p['nodePort'] for p in ports if p['name'] == 'ftp')
        print(f'{name}: FTP 140.96.102.38:{control}; passive ports={passive}; remote directory=/')


if __name__ == '__main__':
    main()
