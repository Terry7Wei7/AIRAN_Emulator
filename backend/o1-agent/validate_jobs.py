import json,os,sys
from pm import jobs_from_tree,validate_jobs,get
try:
    tree=json.load(sys.stdin)
    for me in get(tree,'ManagedElement',[]):
        for job in get(me,'PerfMetricJob',[]):
            attrs=get(job,'attributes',{})
            if get(attrs,'streamTarget') is not None or get(attrs,'notificationRecipientAddress') is not None:
                raise ValueError('Only file reporting without notifications is supported')
    gnb=os.environ['GNB_ID'];prefix=f'ManagedElement=gnb-{gnb}'
    cells=set();roots={prefix}
    for me in get(tree,'ManagedElement',[]):
        for du in get(me,'GNBDUFunction',[]):
            parent=prefix+',GNBDUFunction='+str(get(du,'id'));roots.add(parent)
            for cell in get(du,'NRCellDU',[]):cells.add(parent+',NRCellDU='+str(get(cell,'id')))
    jobs=jobs_from_tree(tree);validate_jobs(jobs,gnb)
    for job in jobs:
        if any(scope not in cells for scope in job['objects']) or any(scope not in roots|cells for scope in job['roots']):
            raise ValueError('PM scope references an unknown or unsupported resource')
except Exception as exc:
    print('PM Job validation:',str(exc),file=sys.stderr)
    sys.exit(1)
