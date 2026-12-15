"""Durable, sampled simulation PM. Counter approximations are intentionally explicit."""
import csv
import ftplib
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit, unquote
from xml.etree.ElementTree import Element, SubElement, tostring

ROOT=Path(__file__).parent
DATA=Path(os.environ.get('PM_DATA_DIR','/var/lib/o1'))
NS='http://www.3gpp.org/ftp/specs/archive/28_series/28.532#measData'
from pm_phase_one import METRICS as PHASE_ONE_METRICS, aggregate as aggregate_phase_one
CATALOG=list(dict.fromkeys([r['Parameter'].strip() for r in csv.DictReader((ROOT/'pmcounter.csv').open(newline=''))] + sorted(PHASE_ONE_METRICS)))
MAPPED={'RRC.ConnMean':'mean_serving_ues','RRC.ConnMax':'max_serving_ues',
 'DRB.UEThpDl':'mean_per_ue_dl_kbps','DRB.UEThpUl':'mean_per_ue_ul_kbps',
 'PDCP.UEThpDl':'mean_per_ue_dl_kbps','PDCP.UEThpUl':'mean_per_ue_ul_kbps',
 'RRU.PrbUsedDl':'mean_allocated_prbs_dl','RRU.PrbUsedUl':'mean_allocated_prbs_ul'}
LEGACY_MAPPED=set(MAPPED)
MAPPED.update({name:'simulated-event/packet-queue/gauge' for name in PHASE_ONE_METRICS})
# Allow explicit PM jobs to select the compatibility output names as well as source metrics.
from pegatron import CATALOG as PEGATRON_CATALOG
CATALOG = list(dict.fromkeys(CATALOG + [i['name'] for items in PEGATRON_CATALOG.values() for i in items]))
GRANULARITIES=(5,10,15,30,60,300,900,1800,3600)

def alias(name):
    return name if re.fullmatch('[A-Za-z_][A-Za-z0-9_.-]*',name) else 'pm_'+re.sub('[^A-Za-z0-9_.-]','_',name)

def utc(timestamp):return datetime.fromtimestamp(timestamp,timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
def dn(gnb,ru):return f'ManagedElement=gnb-{gnb},GNBDUFunction={gnb},NRCellDU={ru}'
def local(key):return key.split(':')[-1]
def get(node,key,default=None):return next((v for k,v in node.items() if local(k)==key),default)

def jobs_from_tree(tree):
    result=[]
    for me in get(tree,'ManagedElement',[]):
        for job in get(me,'PerfMetricJob',[]):
            attrs=get(job,'attributes',{})
            result.append({'id':get(job,'id'),'jobId':get(attrs,'jobId',get(job,'id')),
                'admin':get(attrs,'administrativeState','UNLOCKED'),
                'gran':int(get(attrs,'granularityPeriod',60)),
                'report':int(get(attrs,'fileReportingPeriod',1))*60,
                'metrics':get(attrs,'performanceMetrics',[]),
                'objects':get(attrs,'objectInstances',[]),'roots':get(attrs,'rootObjectInstances',[]),
                'destination':get(attrs,'fileLocation','')})
    return result

def validate_jobs(jobs,gnb=None):
    if len(jobs)>4:raise ValueError('At most four PM jobs are supported')
    for job in jobs:
        if not isinstance(job['id'],str) or not re.fullmatch('[A-Za-z0-9_.-]{1,64}',job['id']):raise ValueError('Invalid PM job id')
        if job['gran'] not in GRANULARITIES or not 60<=job['report']<=86400 or job['report']%job['gran']:raise ValueError('Unsupported granularity/reporting period')
        if not job['metrics'] or len(job['metrics'])>len(CATALOG) or any(n not in CATALOG and n!='AIRAN.ALL' for n in job['metrics']):raise ValueError('Unknown performance metric')
        effective=len(CATALOG) if 'AIRAN.ALL' in job['metrics'] else len(job['metrics'])
        cells=len(json.loads(os.environ.get('RU_IDS','["RU1","RU2"]')))
        if job['report']//job['gran']>12 or effective*(job['report']//job['gran'])*max(1,cells)>100000:
            raise ValueError('Reporting combination too large: at most 12 granules and 100000 values per file')
        if job['destination']:
            uri=urlsplit(job['destination'])
            if uri.scheme!='ftp' or uri.hostname!='140.96.102.9' or uri.port not in (None,21) or uri.username or uri.password or uri.query or uri.fragment or '..' in unquote(uri.path).split('/'):
                raise ValueError('PM destination must be ftp://140.96.102.9:21/directory without embedded credentials')
        if gnb is not None:
            prefix=f'ManagedElement=gnb-{gnb}'
            if any(not (n==prefix or n.startswith(prefix+',')) for n in job['objects']+job['roots']):raise ValueError('PM object scope must belong to this gNB')

def compact(payload):
    cells={}
    for ru in payload['rus']:
        rid=ru.get('id',ru.get('ru_id'))
        ues=[u for u in payload['ues'] if u.get('servingRuId',u.get('serving_ru_id'))==rid and u.get('active') is not False]
        def total(*keys):
            values=[next((u[k] for k in keys if isinstance(u.get(k),(float,int)) and math.isfinite(u[k])),0) for u in ues]
            return sum(values)
        cells[rid]={'n':len(ues),'dl':total('dlThroughput','dl_throughput'), 'ul':total('ulThroughput','ul_throughput'),
                    'rbDl':total('rbWidth','rb_width'),'rbUl':total('rbWidthUl','rb_width_ul')}
    return cells

class Store:
    def __init__(self,path):
        self.db=sqlite3.connect(path)
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS samples(t REAL, version TEXT UNIQUE, tick INTEGER, cells TEXT);
          CREATE INDEX IF NOT EXISTS samples_time ON samples(t);
          CREATE TABLE IF NOT EXISTS state(k TEXT PRIMARY KEY,v TEXT);
          CREATE TABLE IF NOT EXISTS files(name TEXT PRIMARY KEY,job TEXT,path TEXT,destination TEXT,sent INTEGER DEFAULT 0,created REAL);''')
    def sample(self,payload,now):
        version=hashlib.sha256(json.dumps([payload['scene_id'],payload['tick'],payload['updated_at'],payload['rus'],payload['ues']],sort_keys=True).encode()).hexdigest()
        self.db.execute('INSERT OR IGNORE INTO samples VALUES(?,?,?,?)',(now,version,payload['tick'],json.dumps(compact(payload))))
        self.db.execute('DELETE FROM samples WHERE t<?',(now-90000,)); self.db.commit()
    def journal_sample(self,run_id,row):
        from datetime import timezone
        t=row['recorded_at']
        timestamp=(t.replace(tzinfo=timezone.utc) if t.tzinfo is None else t.astimezone(timezone.utc)).timestamp()
        self.db.execute('INSERT OR IGNORE INTO samples VALUES(?,?,?,?)',
                        (timestamp,f"{run_id}:{row['id']}",row['tick'],json.dumps(row['cells'])))
        # Checkpoint and sample commit together; restart/retry cannot double count.
        self.db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',('journal_cursor',json.dumps(row['id'])))
        self.db.execute('DELETE FROM samples WHERE t<?',(time.time()-90000,))
        self.db.commit()
    def read(self,key,default=None):
        row=self.db.execute('SELECT v FROM state WHERE k=?',(key,)).fetchone()
        return json.loads(row[0]) if row else default
    def write(self,key,value):
        self.db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',(key,json.dumps(value)));self.db.commit()
    def samples(self,start,end):return [(t,json.loads(c)) for t,c in self.db.execute('SELECT t,cells FROM samples WHERE t>=? AND t<? ORDER BY t',(start,end))]


def aggregate(samples,ru,name):
    rows=[cells[ru] for _,cells in samples if ru in cells]
    if not rows or name not in MAPPED:return 0
    if all('metrics' in r for r in rows):return aggregate_phase_one(rows,name)
    if name not in LEGACY_MAPPED:return 0
    if name=='RRC.ConnMax':return max(r['n'] for r in rows)
    if name=='RRC.ConnMean':return sum(r['n'] for r in rows)/len(rows)
    if name.endswith('ThpDl'):values=[r['dl']*1000/r['n'] for r in rows if r['n']]
    elif name.endswith('ThpUl'):values=[r['ul']*1000/r['n'] for r in rows if r['n']]
    else:values=[r['rbDl' if name.endswith('Dl') else 'rbUl'] for r in rows]
    return sum(values)/len(values) if values else 0


def report(config,job,start,end,store):
    metrics=CATALOG if 'AIRAN.ALL' in job['metrics'] else job['metrics']
    root=Element('measDataFile',xmlns=NS)
    header=SubElement(root,'fileHeader',fileFormatVersion='28.532',vendorName='AIRAN Emulator')
    SubElement(header,'fileSender',senderName=f"gnb-{config['GNB_ID']}",senderType='GNBDUFunction')
    SubElement(header,'measData',beginTime=utc(start))
    data=SubElement(root,'measData')
    SubElement(data,'measEntity',localDn=f"ManagedElement=gnb-{config['GNB_ID']}",userLabel='AIRAN simulated measurements run='+str(store.read('journal_run','legacy')),swVersion='v8-pm-phase2')
    for index,left in enumerate(range(int(start),int(end),job['gran'])):
        right=min(left+job['gran'],int(end));samples=store.samples(left,right)
        info=SubElement(data,'measInfo',measInfoId=f"{job['id']}-{index}")
        SubElement(info,'job',jobId=job['jobId'])
        SubElement(info,'granPeriod',duration=f"PT{right-left}S",endTime=utc(right))
        SubElement(info,'repPeriod',duration=f"PT{job['report']}S")
        for p,name in enumerate(metrics,1):SubElement(info,'measType',p=str(p)).text=alias(name)
        for ru in json.loads(config['RU_IDS']):
            obj=dn(config['GNB_ID'],ru)
            if job['objects'] or job['roots']:
                if obj not in job['objects'] and not any(obj==n or obj.startswith(n+',') for n in job['roots']):continue
            value=SubElement(info,'measValue',measObjLdn=obj)
            for p,name in enumerate(metrics,1):SubElement(value,'r',p=str(p)).text=f'{aggregate(samples,ru,name):.6f}'
            # Simulation approximations/zero-filled counters are never presented as certified real PM.
            SubElement(value,'suspect').text='true'
    footer=SubElement(root,'fileFooter');SubElement(footer,'measData',endTime=utc(end))
    return tostring(root,encoding='utf-8',xml_declaration=True)


def ftp_send(path,destination,config):
    uri=urlsplit(destination) if destination else None
    directory=unquote(uri.path) if uri else config.get('FTP_DIRECTORY','/pm')
    with ftplib.FTP(timeout=10) as ftp:
        ftp.connect('140.96.102.9',21);ftp.login(config['FTP_USER'],config['FTP_PASSWORD']);ftp.set_pasv(True);ftp.cwd(directory or '/')
        with path.open('rb') as data:ftp.storbinary('STOR '+path.name+'.part',data)
        ftp.rename(path.name+'.part',path.name)


def write_report(store,config,job,start,end,outbox):
    now=time.time()
    from pegatron import enabled, reports
    signature=hashlib.sha256(json.dumps(job,sort_keys=True).encode()).hexdigest()[:8]
    run_suffix=str(store.read('journal_run','legacy'))[:36]
    if enabled(config):
        begin=datetime.fromtimestamp(start,timezone.utc).strftime('%Y%m%d.%H%M+0000')
        finish=datetime.fromtimestamp(end,timezone.utc).strftime('%H%M+0000')
        documents={f"A{begin}-{finish}_{int(config['GNB_ID'])}-{'cu' if role=='cu' else 'du1'}.xml":content
                   for role,content in reports(config,job,start,end,store).items()}
    else:
        name=f"pm-gnb-{config['GNB_ID']}-{job['id']}-{run_suffix}-{int(start)}-{int(end)}-{signature}.xml"
        documents={name:report(config,job,start,end,store)}
    paths=[]
    for name,content in documents.items():
        path=outbox/name
        if enabled(config) and path.exists() and path.read_bytes()!=content:
            raise ValueError('Pegatron filename collision: use one reporting job and avoid sub-minute run restarts')
        temporary=path.with_suffix('.part');temporary.write_bytes(content)
        if not enabled(config):
            subprocess.run(['xmllint','--nonet','--noout','--schema',str(ROOT/'netconf/measData.xsd'),str(temporary)],check=True,capture_output=True)
        paths.append((name,path,temporary))
    import logging
    for name,path,temporary in paths:
        os.replace(temporary,path)
        logging.info('PM XML ready %s profile=%s',name,config.get('O1_COMPAT_PROFILE','standard'))
        store.db.execute('INSERT OR IGNORE INTO files(name,job,path,destination,created) VALUES(?,?,?,?,?)',(name,job['id'],str(path),job['destination'],now))
    if enabled(config):
        store.db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',
                         ('pegatron_next_start',json.dumps(max(end,store.read('pegatron_next_start',0)))))
    store.db.commit()



def reporting_start(store, config, timestamp):
    from pegatron import enabled
    if not enabled(config): return math.floor(timestamp)
    # Vendor names have minute precision. Partial/sub-minute windows collide.
    floor = max(timestamp, store.read('pm_resume_at', 0), store.read('pegatron_next_start', 0))
    return math.ceil(floor / 60) * 60


def finalize_run(store,config,outbox,now):
    from pegatron import enabled
    last=store.db.execute('SELECT MAX(t) FROM samples').fetchone()[0]
    if last is None:return
    for key, in store.db.execute("SELECT k FROM state WHERE k LIKE 'job:%'").fetchall():
        state=store.read(key)
        if not state:continue
        start=state['start'];job=state['job']
        # XML timestamps have second precision; include the last sub-second sample.
        end=math.floor(last)+1
        if enabled(config):
            # Flush complete report windows only. Partial tails cannot get unique vendor names.
            end=start+max(0,math.floor((end-start)/job['report']))*job['report']
        while start<end:
            right=min(start+job['report'],end)
            write_report(store,config,job,start,right,outbox);start=right


def advance(store,job,config,now,outbox):
    key='job:'+job['id'];state=store.read(key)
    if job['admin']=='LOCKED':
        store.write(key,None);return
    if state is None:
        start=reporting_start(store,config,now);state={'start':start,'job':job};store.write(key,state);return
    active=state['job'];start=state['start'];end=start+active['report']
    # Attribute changes take effect at the next reporting boundary.
    if now<end:return
    write_report(store,config,active,start,end,outbox)
    store.write(key,{'start':end,'job':job})


def main():
    import logging
    from agent import read_snapshot
    logging.basicConfig(level=logging.INFO)
    DATA.mkdir(parents=True,exist_ok=True);outbox=DATA/'files';outbox.mkdir(exist_ok=True)
    store=Store(DATA/'pm.sqlite')
    if store.read('scene')!=os.environ['SCENE_ID']:
        store.db.execute('DELETE FROM samples');store.db.execute("DELETE FROM state WHERE k LIKE 'job:%'")
        store.write('scene',os.environ['SCENE_ID'])
    mapping={'source':'pmcounter.csv','simulated':True,'count':len(CATALOG),'zeroFilled':len(CATALOG)-len(MAPPED),
             'counters':[{'name':n,'xmlName':alias(n),'source':MAPPED.get(n,'zero-filled')} for n in CATALOG]}
    (DATA/'counter-mapping.json').write_text(json.dumps(mapping,ensure_ascii=False))
    config=os.environ;last_poll=0
    from pegatron import enabled, mapping
    if enabled(config):
        (DATA/'pegatron-counter-mapping.json').write_text(json.dumps(mapping(),ensure_ascii=False,indent=2))
    while True:
        now=time.time()
        try:
            raw=subprocess.check_output(['sysrepocfg','-X','-d','running','-f','json','-x','/_3gpp-common-managed-element:ManagedElement/PerfMetricJob'],timeout=10,text=True)
            jobs=jobs_from_tree(json.loads(raw or '{}'));validate_jobs(jobs,config['GNB_ID'])
            if enabled(config) and sum(j['admin']!='LOCKED' for j in jobs)>1:
                raise ValueError('Pegatron sample filenames support one unlocked PM job per gNB')
            try:
                payload=read_snapshot(config)
            except Exception as exc:
                logging.warning('PM source unavailable (%s); missing measurements will be zero-filled',type(exc).__name__)
                payload=None
            if payload and payload.get('pm_run_id'):
                from agent import read_pm_samples
                run_id=payload['pm_run_id']
                if store.read('journal_run')!=run_id:
                    finalize_run(store,config,outbox,now)
                    store.db.execute('DELETE FROM samples')
                    store.db.execute("DELETE FROM state WHERE k LIKE 'job:%'")
                    store.write('journal_cursor',0);store.write('journal_run',run_id)
                    store.write('journal_initial_jobs',[job['id'] for job in jobs])
                store.write('pegatron_inventory',payload['rus'])
                for row in read_pm_samples(config,run_id,store.read('journal_cursor',0)):
                    store.journal_sample(run_id,row)
            elif payload:
                store.write('pegatron_inventory',payload['rus'])
                previous=store.db.execute('SELECT tick FROM samples ORDER BY t DESC LIMIT 1').fetchone()
                if previous and payload['tick']<previous[0]:
                    store.db.execute('DELETE FROM samples');store.db.execute("DELETE FROM state WHERE k LIKE 'job:%'");store.db.commit()
                store.sample(payload,now)
            ids={job['id'] for job in jobs}
            for key, in store.db.execute("SELECT k FROM state WHERE k LIKE 'job:%'").fetchall():
                if key[4:] not in ids:store.db.execute('DELETE FROM state WHERE k=?',(key,))
            store.db.commit()
            for job in jobs:
                if payload and payload.get('pm_run_id') and job['id'] in store.read('journal_initial_jobs',[]):
                    first=store.db.execute('SELECT MIN(t) FROM samples').fetchone()[0]
                    if first is not None:
                        # Include tick-zero attempts even when the first poll arrives late.
                        anchor=reporting_start(store,config,first)
                        store.write('job:'+job['id'],{'start':anchor,'job':job})
                        store.write('journal_initial_jobs',[j for j in store.read('journal_initial_jobs',[]) if j!=job['id']])
                advance(store,job,config,now,outbox)
            status={'jobs':jobs,'files':[dict(zip(('name','job','path','created'),row)) for row in store.db.execute('SELECT f.name,f.job,f.path,f.created FROM files f WHERE f.created=(SELECT MAX(f2.created) FROM files f2 WHERE f2.job=f.job)')]}
            tmp=DATA/'pm-status.tmp';tmp.write_text(json.dumps(status));os.replace(tmp,DATA/'pm-status.json')
        except Exception as exc:
            # Do not log arbitrary exception text: destination settings may contain credentials.
            import traceback
            frames = traceback.extract_tb(exc.__traceback__)
            origin = frames[-1] if frames else None
            reason = ('filename-collision' if isinstance(exc,ValueError) and str(exc).startswith('Pegatron filename collision:') else
                      'incomplete-cell-inventory' if isinstance(exc,ValueError) and str(exc).startswith('Pegatron PM requires') else
                      'invalid-job-or-measurement' if isinstance(exc,ValueError) else 'processing-error')
            logging.error('PM collection/job processing failed (%s) reason=%s at=%s:%s',
                          type(exc).__name__,reason,Path(origin.filename).name if origin else '?',
                          origin.lineno if origin else 0)
        if config.get('PM_DELIVERY_MODE') == 'sftp' and ((DATA/'oran-pm.xml').exists() or now-last_poll >= 15):
            last_poll = now
            try:
                from netconf.pm_control import capture
                checkpoint = DATA / 'pm-control.xml'
                if checkpoint.exists(): capture(checkpoint.read_bytes(), DATA)
                from sftp_delivery import send_pending
                status = send_pending(store, config, DATA)
                if status != 'ready' and status != store.read('delivery-status'):
                    logging.info('PM SFTP delivery status=%s', status)
                store.write('delivery-status', status)
            except Exception as exc:
                logging.warning('PM SFTP configuration unavailable (%s)', type(exc).__name__)
        if config.get('PM_DELIVERY_MODE') != 'sftp' and now-last_poll>=15 and config.get('FTP_USER') and config.get('FTP_PASSWORD'):
            last_poll=now
            for name,path,destination in store.db.execute('SELECT name,path,destination FROM files WHERE sent=0 ORDER BY created LIMIT 4').fetchall():
                try:
                    ftp_send(Path(path),destination,config)
                    store.db.execute('UPDATE files SET sent=1 WHERE name=?',(name,));store.db.commit()
                    logging.info('PM FTP uploaded %s',name)
                except Exception as exc:logging.warning('PM FTP pending %s (%s)',name,type(exc).__name__)
        # Bound retained reports; never silently delete a pending file to make space.
        for name,path in store.db.execute('SELECT name,path FROM files WHERE sent=1 ORDER BY created DESC LIMIT -1 OFFSET 100').fetchall():
            Path(path).unlink(missing_ok=True);store.db.execute('DELETE FROM files WHERE name=?',(name,))
        if store.db.execute("SELECT 1 FROM sqlite_master WHERE name='sftp_receipts'").fetchone():
            store.db.execute('DELETE FROM sftp_receipts WHERE name NOT IN (SELECT name FROM files)')
        store.db.commit();time.sleep(1)

if __name__=='__main__':main()
