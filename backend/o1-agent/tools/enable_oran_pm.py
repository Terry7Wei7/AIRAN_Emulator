"""Upgrade existing Agents while preserving active SFTP destination and enable state."""
import json
import subprocess

SEED = '''
import os
from pathlib import Path
from urllib.parse import quote
from xml.etree.ElementTree import Element, SubElement, tostring
from sftp_delivery import delivery_config, configured
root=Path(os.environ.get('PM_DATA_DIR','/var/lib/o1'));path=root/'oran-pm.xml'
if not path.exists():
    settings=delivery_config(os.environ,root)
    enabled=configured(settings) and (root/'netconf-connected').exists()
    ns='urn:o-ran:performance-management:1.0'
    node=Element('{'+ns+'}performance-measurement-objects')
    for key,value in [('enable-SFTP-upload','true' if enabled else 'false'),('file-upload-interval','15'),('notification-interval','0')]:
        SubElement(node,'{'+ns+'}'+key).text=value
    if configured(settings):
        dest=SubElement(node,'{'+ns+'}remote-SFTP-uploads')
        host=settings['host']
        if ':' in host:host='['+host+']'
        uri='sftp://'+quote(settings['user'],safe='')+'@'+host+':'+str(settings['port'])+quote(settings['path'],safe='/')
        SubElement(dest,'{'+ns+'}remote-SFTP-upload-path').text=uri
        SubElement(SubElement(dest,'{'+ns+'}password'),'{'+ns+'}password').text=settings['password']
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'wb') as stream:stream.write(tostring(node))
    print('O-RAN PM migration checkpoint created; previous SFTP enable state preserved; credentials hidden')
else:print('Existing O-RAN PM checkpoint preserved')
'''


def main():
    items=json.loads(subprocess.check_output(['kubectl','get','deployments','-n','ranemu','-l','app=o1-pm-agent','-o','json'],text=True))['items']
    for item in items:
        name=item['metadata']['name']
        subprocess.run(['kubectl','exec','-i','-n','ranemu','deployment/'+name,'-c','o1-agent','--','python','-'],input=SEED,text=True,check=True)
        subprocess.run(['kubectl','set','image','deployment/'+name,'o1-agent=airan-o1-agent:v12-oran-pm','-n','ranemu'],check=True)


if __name__=='__main__':main()
