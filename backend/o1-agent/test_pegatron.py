import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree.ElementTree import fromstring, parse
from pm import Store, write_report, validate_jobs
from pegatron import CATALOG, NS, reports, mapping
from netconf.smo_compat import to_smo, NS as NRM

class PegatronTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.store=Store(Path(self.tmp.name)/'db');self.addCleanup(self.store.db.close)
        self.config={'GNB_ID':'610','RU_IDS':'["RU1","RU2"]','O1_COMPAT_PROFILE':'pegatron'}
        self.cells=[{'id':'RU1','gnb_id':610,'nci':9994241,'pci':611,'plmn':'99966','frequency':'4850 MHz'},
                    {'id':'RU2','gnb_id':610,'nci':9994242,'pci':612,'plmn':'99966','frequency':'4850 MHz'}]
        self.store.write('pegatron_inventory',self.cells)
        self.job={'id':'default-pm','jobId':'default-pm','admin':'UNLOCKED','gran':60,'report':60,
                  'metrics':['AIRAN.ALL'],'objects':[],'roots':[],'destination':''}
        for t,avail in [(1,100),(2,0)]:
            row={'seconds':1,'metrics':{'RRC.ConnEstabAtt.sum':2,'RRC.ConnMean':3,'RRC.ConnMax':4,
                'RRU.PrbAvailDl':273,'RRU.PrbTotDl':50,'AIRAN.CellAvailableSeconds':avail/100}}
            self.store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',(t,str(t),t,json.dumps({'RU1':row,'RU2':row})))
        self.store.db.commit()
    def docs(self):return {k:fromstring(v) for k,v in reports(self.config,self.job,0,60,self.store).items()}
    def test_catalog_preserves_vendor_indices_and_adds_unique_extensions(self):
        base=Path(__file__).resolve().parent.parent
        files={'cu':'A20261028.2002+0000-2017+0000_141-cu.xml','du':'A20261028.2007+0000-2022+0000_141-du1.xml'}
        for role,name in files.items():
            items=parse(base/name).getroot().findall('.//{'+NS+'}measInfo/{'+NS+'}measType')
            self.assertTrue(all({'p':n.attrib['p'],'name':n.text} in CATALOG[role] for n in items))
            self.assertEqual(len(CATALOG[role]),len({i['p'] for i in CATALOG[role]}))
            self.assertEqual(len(CATALOG[role]),len({i['name'] for i in CATALOG[role]}))
    def test_cu_du_structure_fixed_indices_and_shared_window(self):
        docs=self.docs();q=lambda n:'{'+NS+'}'+n
        for role,root in docs.items():
            self.assertEqual(root.find(q('fileHeader')).get('fileformatversion'),'3GPP 28.532 V16.3.0 (2020-03)')
            self.assertIsNotNone(root.find('.//'+q('measuredEntity')))
            self.assertEqual(root.findtext('.//'+q('job')),'0')
            self.assertEqual(root.find('.//'+q('granPeriod')).get('duration'),'PT60S')
            self.assertEqual(root.find('.//'+q('repPeriod')).get('duration'),'')
            indices={n.get('p') for n in root.findall('.//'+q('measInfo')+'/'+q('measType'))}
            self.assertEqual(len(indices),len(CATALOG[role]))
        cu=docs['cu'];objects=cu.findall('.//'+q('measValue'))
        self.assertEqual(objects[0].findtext(q('r')+"[@p='10001']"),'4')
        self.assertGreater(len(objects[0]),5);self.assertGreaterEqual(len(objects[2]),4)
        self.assertTrue(objects[2].get('measObjLdn').endswith('GNBCUUPFunction=610'))
        self.assertEqual(objects[-1].findtext(q('measType')+"[@p='2075172']"),'50.0')
    def value(self, docs, role, name):
        pid=next(i['p'] for i in CATALOG[role] if i['name']==name)
        q=lambda n:'{'+NS+'}'+n
        return float(docs[role].findtext('.//'+q('r')+"[@p='"+pid+"']"))
    def test_events_rates_and_packet_weighting_are_exported(self):
        self.store.db.execute('DELETE FROM samples')
        for t,seconds,delivered,dropped,delay in [(1,1,1,3,10),(2,3,9,1,90)]:
            metrics={'RRC.ConnEstabSucc.sum':2,'RRC.ConnEstabAtt.0':3,
                     'DRB.EstabAtt.9':4,'MM.HoExeInterSucc':1,
                     'RRC.ReEstabSuccWithUeContext':2,'DRB.UEThpDl':100*t,
                     'AIRAN.DeliveredPacketsDl':delivered,'AIRAN.DroppedPacketsDl':dropped,
                     'AIRAN.DelaySumMsDl':delay,'AIRAN.DeliveredPacketsUl':delivered,
                     'AIRAN.DroppedPacketsUl':dropped}
            self.store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',
                (t,str(t),t,json.dumps({'RU1':{'seconds':seconds,'metrics':metrics}})))
        self.store.db.commit(); docs=self.docs()
        self.assertEqual(self.value(docs,'cu','RRC.ConnEstabSucc.sum'),4)
        self.assertEqual(self.value(docs,'cu','RRC.ConnEstabAtt.0'),6)
        self.assertEqual(self.value(docs,'cu','DRB.EstabAtt.5QI9'),8)
        self.assertEqual(self.value(docs,'cu','MM.HoExeInterSucc'),2)
        self.assertEqual(self.value(docs,'cu','RRC.ReEstabSuccWithUeContext.sum'),4)
        self.assertEqual(self.value(docs,'du','DRB.UEThpDl.5QI9'),175)
        self.assertEqual(self.value(docs,'du','DRB.AirIfDelayDlAvg.5QI9'),10)
        self.assertEqual(self.value(docs,'cu','DRB.PdcpPacketDropRateDl.5QI9'),285714)
        self.assertEqual(self.value(docs,'cu','DRB.PdcpPacketLossRateUl.5QI9'),285714)
        for name in ('SM.PDUSessionSetupReq','DRB.PacketLossRateUl.01000111',
                     'RRC.ReEstabSuccWithUeContext.otherFailure','HO.PrepAtt'):
            self.assertEqual(self.value(docs,'cu',name),0)
        self.assertEqual(self.value(docs,'du','DRB.UEThpDl.5QI1'),0)
    def test_output_alias_selection_does_not_require_source_name(self):
        self.job['metrics']=['DRB.EstabAtt.5QI9']
        # Explicit selection of alias must resolve to its source, not bypass the filter.
        with patch('pm.aggregate',return_value=7) as agg:
            docs=self.docs()
        self.assertEqual(self.value(docs,'cu','DRB.EstabAtt.5QI9'),7)
        self.assertEqual(self.value(docs,'cu','RRC.ConnEstabAtt.sum'),0)
        self.assertIn('DRB.EstabAtt.9',[call.args[2] for call in agg.call_args_list])
    def test_job_accepts_compatibility_metric_names(self):
        self.job['metrics']=['DRB.AirIfDelayDlAvg.5QI9','DRB.EstabAtt.5QI9']
        validate_jobs([self.job],'610')
    def test_device_metric_can_be_selected_by_output_name(self):
        self.job['metrics']=['CU_availability']
        q=lambda n:'{'+NS+'}'+n
        self.assertEqual(self.docs()['cu'].findtext('.//'+q('measType')+"[@p='2075172'][.='50.0']"),'50.0')
    def test_datastore_and_pm_cell_identity_agree(self):
        root=fromstring(to_smo(self.config,{'rus':self.cells,'ues':[]}))
        for role,doc in self.docs().items():
            ids=[c.findtext('{'+NRM+'}id') for c in root.findall('.//{'+NRM+'}NRCell'+role.upper())]
            dns=[c.get('measObjLdn') for c in doc.findall('.//{'+NS+'}measValue')]
            for identity in ids:self.assertIn('ManagedElement=gnb-610, NRCell'+role.upper()+'='+identity,dns)
    def test_missing_inventory_and_duplicate_identity_fail(self):
        for cells in [[],[self.cells[0]], [self.cells[0],{**self.cells[1],'nci':9994241}]]:
            self.store.write('pegatron_inventory',cells)
            with self.assertRaises(ValueError):self.docs()
    def test_scope_and_metric_selection_are_respected(self):
        self.job['objects']=['ManagedElement=gnb-610,GNBDUFunction=610,NRCellDU=RU2']
        self.job['metrics']=['RRC.ConnMean']
        cu=self.docs()['cu'];q=lambda n:'{'+NS+'}'+n
        objects=cu.findall('.//'+q('measValue'))
        self.assertEqual(len(objects),3)
        self.assertEqual(objects[0].findtext(q('r')+"[@p='10001']"),'0')
        self.assertEqual(objects[0].findtext(q('r')+"[@p='70001']"),'3')
    def test_pair_registered_and_standard_path_retained(self):
        with patch('pm.subprocess.run') as validate:
            write_report(self.store,self.config,self.job,0,60,Path(self.tmp.name))
            self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM files').fetchone()[0],2)
            self.assertTrue((Path(self.tmp.name)/'A19700101.0000+0000-0001+0000_610-du1.xml').exists())
            validate.assert_not_called()
            write_report(self.store,{**self.config,'O1_COMPAT_PROFILE':'standard'},self.job,0,60,Path(self.tmp.name))
            self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM files').fetchone()[0],3)
            validate.assert_called_once()
    def test_new_runs_align_to_minutes_and_do_not_reuse_completed_window(self):
        from pm import reporting_start,finalize_run
        self.assertEqual(reporting_start(self.store,self.config,13),60)
        write_report(self.store,self.config,self.job,0,60,Path(self.tmp.name))
        self.assertEqual(reporting_start(self.store,self.config,13),60)
        self.store.write('pegatron_next_start',120)
        self.assertEqual(reporting_start(self.store,self.config,13),120)
        self.assertEqual(reporting_start(self.store,{'O1_COMPAT_PROFILE':'standard'},13),13)
    def test_vendor_partial_tail_is_not_written_with_duplicate_minute_name(self):
        from pm import finalize_run
        self.store.write('job:default-pm',{'start':0,'job':self.job})
        with patch('pm.write_report') as writer:
            finalize_run(self.store,self.config,Path(self.tmp.name),3)
        writer.assert_not_called()
    def test_unsupported_counters_explicitly_zero_and_documented(self):
        root=self.docs()['du'];q=lambda n:'{'+NS+'}'+n
        self.assertEqual(root.findtext('.//'+q('r')+"[@p='3090001']"),'0')
        info=next(i for i in mapping()['du'] if i['p']=='3090001')
        self.assertTrue(info['source'].startswith('zero-filled'))

if __name__=='__main__':unittest.main()
