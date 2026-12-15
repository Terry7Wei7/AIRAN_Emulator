"""Outbound SFTP delivery; credentials never appear in logs or destination URIs."""
import json
import logging
import os
from pathlib import Path
import posixpath
import paramiko


def delivery_config(config, directory=None):
    state = Path(directory or config.get('PM_DATA_DIR', '/var/lib/o1')) / 'sftp-config.json'
    if state.exists():
        return json.loads(state.read_text())
    return {'host': config.get('PM_SFTP_HOST', ''), 'port': int(config.get('PM_SFTP_PORT', '22')),
            'user': config.get('PM_SFTP_USER', ''), 'password': config.get('PM_SFTP_PASSWORD', ''),
            'path': config.get('PM_SFTP_DIRECTORY', '/tmp')}


def configured(settings):
    return all(settings.get(k) for k in ('host', 'user', 'password', 'path'))


def upload(path, settings, config):
    if not settings['path'].startswith('/') or '..' in settings['path'].split('/'):
        raise ValueError('SFTP remote directory must be an absolute path without ..')
    client = paramiko.SSHClient()
    # Use pre-provisioned verified server host keys, never AutoAddPolicy.
    client.load_host_keys(config.get('PM_SFTP_KNOWN_HOSTS', '/run/sftp-hostkeys/known_hosts'))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(settings['host'], port=int(settings['port']), username=settings['user'],
                       password=settings['password'], look_for_keys=False, allow_agent=False,
                       timeout=10, auth_timeout=10, banner_timeout=10)
        with client.open_sftp() as sftp:
            remote = posixpath.join(settings['path'], Path(path).name)
            sftp.put(str(path), remote + '.part')
            try:
                sftp.posix_rename(remote + '.part', remote)
            except OSError:
                # Servers without OpenSSH's atomic overwrite extension.
                sftp.rename(remote + '.part', remote)
    finally:
        client.close()


def send_pending(store, config, directory):
    from oran_pm import settings as oran_settings
    control = oran_settings(directory)
    if control is not None:
        return send_oran_pending(store, config, control)
    settings = delivery_config(config, directory)
    if not configured(settings):
        return 'unconfigured'
    if not (Path(directory) / 'netconf-connected').exists():
        return 'waiting-netconf'
    for name, path in store.db.execute('SELECT name,path FROM files WHERE sent=0 ORDER BY created LIMIT 4').fetchall():
        try:
            upload(Path(path), settings, config)
            store.db.execute('UPDATE files SET sent=1 WHERE name=?', (name,)); store.db.commit()
            logging.info('PM SFTP uploaded %s host=%s port=%s directory=%s', name, settings['host'], settings['port'], settings['path'])
        except Exception as exc:
            logging.warning('PM SFTP pending %s host=%s reason=%s', name, settings['host'], type(exc).__name__)
    return 'ready'


def send_oran_pending(store, config, control):
    """O-RAN control is authoritative; mark sent only after ALL targets acknowledge."""
    if not control['enabled']:
        return 'oran-disabled'
    import hashlib
    import time
    now = time.time()
    signature = hashlib.sha256(json.dumps(control, sort_keys=True).encode()).hexdigest()
    previous = store.read('oran-upload-schedule', {})
    if previous.get('signature') == signature and now-previous.get('at', 0) < control['upload_interval']:
        return 'ready'
    store.write('oran-upload-schedule', {'signature': signature, 'at': now})
    store.db.execute('CREATE TABLE IF NOT EXISTS sftp_receipts(name TEXT,destination TEXT,PRIMARY KEY(name,destination))')
    store.db.commit()
    for name, path in store.db.execute('SELECT name,path FROM files WHERE sent=0 ORDER BY created LIMIT 4').fetchall():
        complete = True
        for target in control['destinations']:
            identity = hashlib.sha256(json.dumps({k:target[k] for k in ('host','port','user','path')},sort_keys=True).encode()).hexdigest()
            if store.db.execute('SELECT 1 FROM sftp_receipts WHERE name=? AND destination=?',(name,identity)).fetchone():
                continue
            try:
                upload(Path(path), target, config)
                store.db.execute('INSERT OR IGNORE INTO sftp_receipts VALUES(?,?)',(name,identity));store.db.commit()
                logging.info('PM SFTP uploaded %s host=%s port=%s directory=%s source=O-RAN-PM',name,target['host'],target['port'],target['path'])
            except Exception as exc:
                complete = False
                logging.warning('PM SFTP pending %s host=%s reason=%s source=O-RAN-PM',name,target['host'],type(exc).__name__)
        if complete:
            store.db.execute('UPDATE files SET sent=1 WHERE name=?',(name,));store.db.commit()
    return 'ready'
