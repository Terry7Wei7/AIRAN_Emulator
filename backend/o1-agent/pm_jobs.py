"""NETCONF job bootstrap and operational File retrieval representation."""
import base64
import json
import os
from pathlib import Path
import subprocess
from xml.etree.ElementTree import Element, SubElement, tostring,fromstring
from pm import DATA,utc
ME='urn:3gpp:sa5:_3gpp-common-managed-element'

def restore_jobs(config):
    DATA.mkdir(parents=True,exist_ok=True)
    checkpoint=DATA/'jobs.xml'
    if not checkpoint.exists():
        root=Element(f'{{{ME}}}ManagedElement');SubElement(root,f'{{{ME}}}id').text=f"gnb-{config['GNB_ID']}"
        job=SubElement(root,f'{{{ME}}}PerfMetricJob');SubElement(job,f'{{{ME}}}id').text='default-pm'
        attrs=SubElement(job,f'{{{ME}}}attributes')
        for name,value in [('jobId','default-pm'),('administrativeState','UNLOCKED'),('performanceMetrics','AIRAN.ALL'),('granularityPeriod','60'),('fileReportingPeriod','1'),('fileLocation','ftp://140.96.102.9'+config.get('FTP_DIRECTORY','/pm'))]:
            SubElement(attrs,f'{{{ME}}}{name}').text=value
        checkpoint.write_bytes(tostring(root))
    if checkpoint.stat().st_size:
        subprocess.run(['sysrepocfg','--edit='+str(checkpoint),'-d','running','-f','xml','-m','_3gpp-common-managed-element'],check=True)

def decorate(root,config):
    status=DATA/'pm-status.json'
    if not status.exists():return
    data=json.loads(status.read_text())
    for job in data.get('jobs',[]):
        node=SubElement(root,f'{{{ME}}}PerfMetricJob');SubElement(node,f'{{{ME}}}id').text=job['id']
        attrs=SubElement(node,f'{{{ME}}}attributes')
        SubElement(attrs,f'{{{ME}}}operationalState').text='ENABLED' if job['admin']=='UNLOCKED' else 'DISABLED'
        job_dn=f"ManagedElement=gnb-{config['GNB_ID']},PerfMetricJob={job['id']}"
        SubElement(attrs,f'{{{ME}}}_linkToFiles').text=job_dn+',Files=pm'
        files=SubElement(node,f'{{{ME}}}Files');SubElement(files,f'{{{ME}}}id').text='pm'
        fa=SubElement(files,f'{{{ME}}}attributes')
        items=[f for f in data.get('files',[]) if f['job']==job['id']]
        SubElement(fa,f'{{{ME}}}numberOfFiles').text=str(len(items))
        SubElement(fa,f'{{{ME}}}jobRef').text=job_dn
        SubElement(fa,f'{{{ME}}}jobId').text=job['jobId']
        for item in items:
            path=Path(item['path'])
            if not path.is_file():continue
            file=SubElement(files,f'{{{ME}}}File');SubElement(file,f'{{{ME}}}id').text=item['name']
            attrs=SubElement(file,f'{{{ME}}}attributes')
            for key,value in [('fileContent',base64.b64encode(path.read_bytes()).decode()),('fileSize',str(path.stat().st_size)),
                              ('fileDataType','PERFORMANCE'),('fileFormat','XML'),('fileReadyTime',utc(item['created'])),('jobRef',job_dn),('jobId',job['jobId'])]:
                SubElement(attrs,f'{{{ME}}}{key}').text=value
