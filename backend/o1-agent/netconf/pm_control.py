"""Checkpoint accepted NETCONF SFTP configuration without logging credentials."""
import json
import logging
import os
from pathlib import Path
from xml.etree.ElementTree import fromstring, tostring, Element, SubElement

NS = 'urn:airan:smo:pm:1.0'
ME = 'urn:3gpp:tsg:sa5:nrm:ngran'
FIELDS = {'pMServerIpAddress': 'host', 'pMServerPort': 'port', 'pMServerUser': 'user',
          'pMServerPassword': 'password', 'pMServerPath': 'path'}


def capture(xml, directory):
    root = fromstring(xml)
    node = root.find('.//{%s}PMControl' % NS)
    target = Path(directory) / 'sftp-config.json'
    if node is None:
        if target.exists():
            target.unlink()
            logging.info('NETCONF PMControl removed; reverting to deployment SFTP defaults')
        return
    values = {key: node.findtext('{%s}%s' % (NS, name)) for name, key in FIELDS.items()}
    values['port'] = int(values['port'] or 22)
    if not all(values[k] for k in ('host', 'user', 'password', 'path')):
        raise ValueError('Incomplete PMControl')
    content = json.dumps(values, sort_keys=True)
    if target.exists() and target.read_text() == content:
        return
    tmp = target.with_suffix('.tmp')
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as stream:
        stream.write(content)
    os.replace(tmp, target)
    logging.info('NETCONF PMControl received: host=%s port=%s directory=%s (credentials hidden)',
                 values['host'], values['port'], values['path'])


def merge_checkpoint(xml, directory):
    checkpoint = Path(directory) / 'pm-control.xml'
    if not checkpoint.exists():
        return xml
    saved = fromstring(checkpoint.read_bytes())
    smo = saved.find('.//{%s}SMO' % NS)
    if smo is None:
        return xml
    root = fromstring(xml)
    root.append(smo)
    return tostring(root)
