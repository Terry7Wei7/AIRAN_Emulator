"""Offline validation of vendor + Rel-17 schema coexistence and data projections."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import json
import hashlib
from smo_compat import to_smo
from nrm import to_nrm, to_nrm_config
root=Path(__file__).parent
vendor=root/'smo-vendor';standard=root/'3gpp-rel17'
manifest=json.loads((vendor/'SOURCE.json').read_text())
for name, expected in manifest['original_sha256'].items():
    assert hashlib.sha256((vendor/name).read_bytes()).hexdigest()==expected, name
schemas=[str(vendor/'_3gpp_nr_nrm.yang'),str(vendor/'_3gpp_common_fm.yang')]+[str(standard/(n+'.yang')) for n in
    ('_3gpp-common-managed-element','_3gpp-nr-nrm-gnbdufunction','_3gpp-nr-nrm-nrcelldu')]+[str(root/'airan-3gpp-profile.yang'),str(root/'airan-3gpp-pm.yang')]
config={'GNB_ID':'610','SCENE_ID':'19','RU_IDS':'["RU1","RU2"]'}
payload={'tick':1,'updated_at':'2026-11-11','rus':[
    {'id':'RU1','gnb_id':610,'cell_id':1,'nci':9994241,'pci':611,'plmn':'99966','frequency':'4850 MHz','bandwidth':'100 MHz'},
    {'id':'RU2','gnb_id':610,'cell_id':2,'nci':9994242,'pci':612,'plmn':'99966','frequency':'4850 MHz','enabled':False}], 'ues':[]}
with TemporaryDirectory() as directory:
    for label,p in [('populated',payload),('waiting',None)]:
        for kind in ['config','data']:
            # Both roots in the same XML input prove there are no QName collisions.
            vendor_data=to_smo(config,p,operational=kind=='data')
            standard_data=to_nrm_config(config,p) if kind=='config' else to_nrm(config,p)
            from xml.etree.ElementTree import fromstring,tostring
            data=b'\n'.join(tostring(fromstring(content)) for content in [vendor_data,standard_data])
            target=Path(directory)/f'{label}-{kind}.xml';target.write_bytes(data)
            subprocess.run(['yanglint','-p',str(vendor),'-p',str(standard),'-t',kind,*schemas,str(target)],check=True)
print('SMO vendor + Rel-17 projections validated (waiting/populated, config/operational)')
