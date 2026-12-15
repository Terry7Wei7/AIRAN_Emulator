"""Run INSIDE an O1 Pod. Back up and reset PM output only; preserve management config.
Explicit --apply required. Stops the PM worker briefly with SIGSTOP, always resumes it.
"""
import argparse
import json
import math
import os
from pathlib import Path
import signal
import sqlite3
import subprocess
import sys
import time


def reset(directory, jobs, now=None, reload_journal=False):
    now=time.time() if now is None else now
    root=Path(directory).resolve()
    backup=root/'maintenance-backups'/time.strftime('%Y%m%dT%H%M%SZ',time.gmtime(now))
    backup.mkdir(parents=True,mode=0o700,exist_ok=False)
    backup.chmod(0o700)
    db=sqlite3.connect(root/'pm.sqlite',timeout=20)
    moved=[]
    try:
        with sqlite3.connect(backup/'pm.sqlite') as dst: db.backup(dst)
        (backup/'pm.sqlite').chmod(0o600)
        saved=backup/'files';saved.mkdir(mode=0o700)
        # Wait until the next full minute plus one minute for the rolling restart.
        start=math.ceil(now/60)*60+60
        files=db.execute('SELECT COUNT(*) FROM files').fetchone()[0]
        db.execute('BEGIN IMMEDIATE')
        outbox=root/'files'
        for path in outbox.iterdir() if outbox.exists() else []:
            if path.is_file() and not path.is_symlink() and path.suffix in ('.xml','.part'):
                target=saved/path.name;path.rename(target);moved.append((path,target))
        db.execute('DELETE FROM files');db.execute('DELETE FROM samples')
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='sftp_receipts'").fetchone():
            db.execute('DELETE FROM sftp_receipts')
        db.execute("DELETE FROM state WHERE k LIKE 'job:%' OR k IN ('oran-upload-schedule','delivery-status')")
        for k,v in [('journal_initial_jobs',[]),('pm_resume_at',start),('pegatron_next_start',start)]:
            db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',(k,json.dumps(v)))
        if reload_journal:
            db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',('journal_cursor','0'))
        for job in jobs:
            db.execute('INSERT OR REPLACE INTO state VALUES(?,?)',
                       ('job:'+job['id'],json.dumps({'start':start,'job':job}) if job['admin']!='LOCKED' else 'null'))
        db.commit()
        return {'backup':str(backup),'archivedFiles':len(moved),'clearedQueueEntries':files,
                'resumeAtUtc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(start))}
    except BaseException:
        db.rollback()
        for original,saved in reversed(moved):
            if saved.exists(): saved.rename(original)
        raise
    finally: db.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--reload-journal',action='store_true',help='Re-read current run after changing the timestamp contract')
    args=parser.parse_args()
    if not args.apply: parser.error('Use --apply to archive PM files and reset the PM queue.')
    sys.path.insert(0,'/app')
    from pm import jobs_from_tree,validate_jobs
    workers=[]
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit(): continue
        try:
            argv=(proc/'cmdline').read_bytes().split(b'\0')
            if b'/app/pm.py' in argv:workers.append(int(proc.name))
        except (FileNotFoundError,PermissionError): pass
    if len(workers)!=1:raise RuntimeError('Expected exactly one PM worker; no changes made')
    pid=workers[0];os.kill(pid,signal.SIGSTOP)
    try:
        raw=subprocess.check_output(['sysrepocfg','-X','-d','running','-f','json','-x',
             '/_3gpp-common-managed-element:ManagedElement/PerfMetricJob'],text=True,timeout=15)
        jobs=jobs_from_tree(json.loads(raw or '{}'));validate_jobs(jobs,os.environ['GNB_ID'])
        print(json.dumps(reset(os.environ.get('PM_DATA_DIR','/var/lib/o1'),jobs,reload_journal=args.reload_journal)))
    finally:os.kill(pid,signal.SIGCONT)

if __name__=='__main__':main()
