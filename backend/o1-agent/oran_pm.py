"""O-RAN PM config adapter. Physical O-RU counters are never fabricated from UE KPIs."""
import hashlib
import json
import logging
import math
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
from urllib.parse import urlsplit, unquote
from xml.etree.ElementTree import Element, SubElement, fromstring, tostring

NS='urn:o-ran:performance-management:1.0'
EXT='urn:airan:oran-pm:1.0'
ROOT='performance-measurement-objects'
# Source metric -> explicitly labelled unit (all quantities remain simulated).
METRICS={'RRC.ConnMean':'UE','RRC.ConnMax':'UE','AIRAN.CellThpDlKbps':'kbps','AIRAN.CellThpUlKbps':'kbps',
         'RRU.PrbTotDl':'percent','RRU.PrbTotUl':'percent','Sys.CellAvail':'percent',
         'AIRAN.DelayDlMs':'ms','AIRAN.DelayUlMs':'ms','AIRAN.PacketLossDlPct':'percent',
         'AIRAN.PacketLossUlPct':'percent','AIRAN.DeliveredPacketsDl':'packets','AIRAN.DeliveredPacketsUl':'packets'}


def local(tag): return tag.split('}')[-1].split(':')[-1]
def get(node,key,default=None): return next((v for k,v in node.items() if local(k)==key),default)
def flag(value): return value is True or value=='true'


def decode(tree):
    data=get(tree,ROOT,{})
    if not isinstance(data,dict): raise ValueError('Invalid O-RAN PM root')
    if flag(get(data,'enable-random-file-upload',False)):
        raise ValueError('Random upload is not supported; use deterministic file-upload-interval')
    enabled=flag(get(data,'enable-SFTP-upload',False))
    interval=int(get(data,'file-upload-interval',60))
    notify=int(get(data,'notification-interval',0))
    active=flag(get(data,'simulation-measurement-active',True))
    sample=int(get(data,'simulation-measurement-interval',10))
    if not 0<=interval<=65535 or not 0<=notify<=65535 or not 1<=sample<=3600:
        raise ValueError('Invalid upload, notification or simulation measurement interval')
    if enabled and interval==0: raise ValueError('Enabled SFTP requires file-upload-interval > 0')
    for group in ('transceiver-measurement-objects','rx-window-measurement-objects','tx-measurement-objects','epe-measurement-objects'):
        for item in get(data,group,[]):
            if flag(get(item,'active',False)):
                raise ValueError('Physical O-RU measurement unsupported; use AIRAN simulation measurements')
    destinations=[]
    for dest in get(data,'remote-SFTP-uploads',[]):
        raw=get(dest,'remote-SFTP-upload-path','')
        # Accept the legacy presentation's user@host:/path spelling as well as inet:uri SFTP syntax.
        if '://' not in raw and '@' in raw and ':/' in raw:
            left,path=raw.split(':/',1);raw='sftp://'+left+'/'+path
        uri=urlsplit(raw)
        if uri.scheme!='sftp' or not uri.hostname or not uri.username or uri.password or uri.query or uri.fragment:
            raise ValueError('Destination must be sftp://user@host[:port]/absolute/path without embedded password')
        path=unquote(uri.path)
        if not path.startswith('/') or '..' in path.split('/'):
            raise ValueError('SFTP path must be absolute without ..')
        secret=get(dest,'password',{})
        password=get(secret,'password','') if isinstance(secret,dict) else ''
        if not password or get(dest,'certificate') is not None or get(dest,'server'):
            raise ValueError('Only password authentication with pre-provisioned known_hosts is supported')
        port=uri.port or 22
        if not 1<=port<=65535:raise ValueError('Invalid SFTP port')
        destinations.append({'host':uri.hostname,'port':port,'user':unquote(uri.username),'password':password,'path':path})
    if len(destinations)>4:raise ValueError('At most four SFTP destinations are supported')
    if enabled and not destinations:raise ValueError('Enabled SFTP requires remote-SFTP-uploads')
    return {'enabled':enabled,'upload_interval':interval,'notification_interval':notify,
            'active':active,'measurement_interval':sample,'destinations':destinations}


def xml_tree(content):
    node=fromstring(content)
    def value(el):
        children=list(el)
        if not children:return el.text or ''
        result={}
        lists={'remote-SFTP-uploads','transceiver-measurement-objects','rx-window-measurement-objects','tx-measurement-objects','epe-measurement-objects'}
        for child in children:
            key=local(child.tag)
            if key in lists:result.setdefault(key,[]).append(value(child))
            else:result[key]=value(child)
        return result
    return {ROOT:value(node)}


def settings(directory):
    path=Path(directory)/'oran-pm.xml'
    return decode(xml_tree(path.read_bytes())) if path.exists() else None


def restore(config):
    directory=Path(config.get('PM_DATA_DIR','/var/lib/o1'));directory.mkdir(parents=True,exist_ok=True)
    path=directory/'oran-pm.xml'
    if not path.exists():
        root=Element(f'{{{NS}}}{ROOT}')
        for key,value in [('enable-SFTP-upload','false'),('file-upload-interval','60'),('notification-interval','0')]:
            SubElement(root,f'{{{NS}}}{key}').text=value
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'wb') as stream:stream.write(tostring(root))
    decode(xml_tree(path.read_bytes()))
    subprocess.run(['sysrepocfg','--import='+str(path),'-d','running','-f','xml','-m','o-ran-performance-management'],check=True)


def snapshot(directory,start,end):
    database=Path(directory)/'pm.sqlite'
    if not database.exists():return [],0
    with sqlite3.connect('file:'+str(database)+'?mode=ro',uri=True,timeout=2) as db:
        rows=db.execute('SELECT t,cells FROM samples WHERE t>? AND t<=? ORDER BY t',(start,end)).fetchall()
    cells={}
    for _,raw in rows:
        for ru,data in json.loads(raw).items():cells.setdefault(ru,[]).append(data)
    from pm_phase_one import aggregate
    result=[]
    for ru,values in sorted(cells.items()):
        metrics={}
        if all('metrics' in v for v in values):
            available=set().union(*(v['metrics'].keys() for v in values))
            metrics={k:aggregate(values,k) for k in METRICS if k in available}
        else:
            # Legacy snapshots have throughput and UE count only; do not invent delay/loss/PRB %.
            for key,field,scale in [('RRC.ConnMean','n',1),('AIRAN.CellThpDlKbps','dl',1000),('AIRAN.CellThpUlKbps','ul',1000)]:
                metrics[key]=sum(v.get(field,0) for v in values)/len(values)*scale
        result.append((ru,metrics))
    return result,len(rows)


def measurement(parent,directory,start,end,active=True):
    from pm import utc
    result=SubElement(parent,f'{{{EXT}}}simulation-measurement-result')
    cells,count=snapshot(directory,start,end) if active else ([],0)
    for name,value in [('start-time',utc(start)),('end-time',utc(end)),('sample-count',str(count)),
                       ('source','AIRAN simulated KPI journal; not physical O-RU measurements')]:
        SubElement(result,f'{{{EXT}}}{name}').text=value
    for ru,metrics in cells:
        cell=SubElement(result,f'{{{EXT}}}cell');SubElement(cell,f'{{{EXT}}}ru-id').text=ru
        for key,value in metrics.items():
            if not math.isfinite(value):continue
            metric=SubElement(cell,f'{{{EXT}}}metric')
            for name,text in [('name',key),('value',f'{value:.6f}'),('unit',METRICS[key])]:SubElement(metric,f'{{{EXT}}}{name}').text=text


def publish(directory,now=None):
    now=time.time() if now is None else now
    control=settings(directory) or {'measurement_interval':10,'active':False}
    root=Element(f'{{{NS}}}{ROOT}')
    SubElement(root,f'{{{NS}}}max-bin-count').text='1'
    SubElement(root,f'{{{NS}}}measurement-capabilitites')  # Exact spelling in supplied v3.0 YANG.
    capabilities=SubElement(root,f'{{{EXT}}}simulation-capabilities')
    SubElement(capabilities,f'{{{EXT}}}description').text='Simulation KPI only. Physical optical, eCPRI, timing and EPE measurements unsupported.'
    for key in METRICS:SubElement(capabilities,f'{{{EXT}}}supported-metric').text=key
    measurement(root,directory,now-control['measurement_interval'],now,control['active'])
    tmp=Path('/run/o1/oran-state.tmp');tmp.write_bytes(tostring(root));os.replace(tmp,tmp.with_name('oran-state.xml'))


def worker(config):
    directory=Path(config.get('PM_DATA_DIR','/var/lib/o1'))
    last=None;notify_at=time.time();window_start=notify_at
    while True:
        try:
            control=settings(directory)
            signature=json.dumps(control,sort_keys=True)
            now=time.time()
            if signature!=last:
                logging.info('O-RAN PM applied: upload=%s interval=%s notification=%s simulation-active=%s (credentials hidden)',
                    control['enabled'],control['upload_interval'],control['notification_interval'],control['active'])
                last=signature;notify_at=now;window_start=now
            publish(directory,now)
            if control['active'] and control['notification_interval'] and now-notify_at>=control['notification_interval']:
                root=Element(f'{{{NS}}}measurement-result-stats')
                measurement(root,directory,window_start,now)
                tmp=Path('/run/o1/oran-notification.tmp');tmp.write_bytes(tostring(root));os.replace(tmp,tmp.with_name('oran-notification.xml'))
                window_start=notify_at=now
        except Exception as exc:logging.warning('O-RAN PM adapter unavailable (%s)',type(exc).__name__)
        time.sleep(1)


if __name__=='__main__':
    logging.basicConfig(level=logging.INFO)
    if len(sys.argv)>1 and sys.argv[1]=='validate':
        try:decode(json.load(sys.stdin))
        except Exception as exc:
            # All explicit validation messages are credential-free; parser exceptions might contain input.
            print('Unsupported O-RAN PM configuration: '+(str(exc) if isinstance(exc,ValueError) and not isinstance(exc,json.JSONDecodeError) else type(exc).__name__),file=sys.stderr)
            sys.exit(1)
    else:worker(os.environ)
