"""Validate sample running and operational projections against the real schemas."""
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from nrm import to_nrm, to_nrm_config

root=Path(__file__).parent
schemas=[str(root/'3gpp-rel17'/f'{name}.yang') for name in (
    '_3gpp-common-managed-element','_3gpp-nr-nrm-gnbdufunction','_3gpp-nr-nrm-nrcelldu')]
schemas += [str(root/'airan-3gpp-profile.yang'),str(root/'airan-3gpp-pm.yang')]
config={'GNB_ID':'610','SCENE_ID':'19'}
payload={'tick':1,'updated_at':'2026-11-02','rus':[{'id':'RU1','cell_id':1,'nci':9994241,'pci':611,'frequency':'4850 MHz','plmn':'99966','bandwidth':'100 MHz'}],
         'ues':[{'id':'UE1','servingRuId':'RU1','dlThroughput':25,'ulThroughput':5,'calculatedSinr':12}]}
with TemporaryDirectory() as directory:
    for kind,content in [('config',to_nrm_config(config,payload)),('data',to_nrm(config,payload,'ready'))]:
        target=Path(directory)/f'{kind}.xml';target.write_bytes(content)
        subprocess.run(['yanglint','-p',str(root/'3gpp-rel17'),'-t',kind,*schemas,str(target)],check=True)
