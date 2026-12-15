import tempfile,subprocess
from pathlib import Path
from pm import Store,report,CATALOG,alias
assert len(CATALOG)==len(set(map(alias,CATALOG)))
with tempfile.TemporaryDirectory() as directory:
    store=Store(Path(directory)/'pm.sqlite')
    job={'id':'validation','jobId':'validation','admin':'UNLOCKED','gran':60,'report':60,'metrics':['AIRAN.ALL'],'objects':[],'roots':[],'destination':''}
    path=Path(directory)/'sample.xml'
    path.write_bytes(report({'GNB_ID':'610','RU_IDS':'["RU1","RU2"]'},job,0,60,store))
    subprocess.run(['xmllint','--nonet','--noout','--schema','/app/netconf/measData.xsd',str(path)],check=True)
