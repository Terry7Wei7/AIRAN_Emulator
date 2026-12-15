import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree.ElementTree import fromstring
from pm import CATALOG,alias,Store,report,aggregate,validate_jobs,advance,NS

class PMTest(unittest.TestCase):
    def job(self):return {'id':'a','jobId':'a','admin':'UNLOCKED','gran':60,'report':60,'metrics':['AIRAN.ALL'],'objects':[],'roots':[],'destination':''}
    def test_catalog_preserved_and_xml_names_are_unique(self):
        self.assertGreaterEqual(len(CATALOG),4734)
        self.assertEqual(len(set(map(alias,CATALOG))),len(CATALOG))
        self.assertEqual(sum(alias(n)!=n for n in CATALOG),20)
    def test_aggregation_deduplication_zero_fill_and_utc_windows(self):
        with tempfile.TemporaryDirectory() as d:
            store=Store(Path(d)/'db')
            payload={'scene_id':19,'tick':1,'updated_at':'x','rus':[{'id':'RU1'}],
                'ues':[{'id':'UE1','servingRuId':'RU1','dlThroughput':2,'ulThroughput':1,'rbWidth':10}]}
            store.sample(payload,10);store.sample(payload,11)
            self.assertEqual(len(store.samples(0,60)),1)
            self.assertEqual(aggregate(store.samples(0,60),'RU1','DRB.UEThpDl'),2000)
            xml=fromstring(report({'GNB_ID':'610','RU_IDS':'["RU1"]'},self.job(),0,60,store))
            ns={'m':NS}
            self.assertEqual(len(xml.findall('.//m:measType',ns)),len(CATALOG))
            values=xml.findall('.//m:r',ns);self.assertEqual(len(values),len(CATALOG))
            self.assertEqual(values[CATALOG.index('RRC.ConnMean')].text,'1.000000')
            self.assertEqual(values[0].text,'0.000000')
            self.assertEqual(xml.findtext('.//m:suspect',namespaces=ns),'true')
            store.db.close()
    def test_rejects_unsupported_destination_metrics_and_period(self):
        for patch_ in ({'destination':'ftp://attacker.example/'},{'metrics':['missing']},{'gran':7},{'roots':['ManagedElement=gnb-999']}):
            job={**self.job(),**patch_}
            with self.assertRaises(ValueError):validate_jobs([job],'610')
    @patch('pm.subprocess.run')
    def test_job_change_boundary_lock_and_restart_cursor(self,verify):
        with tempfile.TemporaryDirectory() as d:
            store=Store(Path(d)/'db');job=self.job();config={'GNB_ID':'610','RU_IDS':'["RU1"]'}
            advance(store,job,config,100,Path(d))
            changed={**job,'gran':30}
            advance(store,changed,config,159,Path(d));self.assertEqual(store.read('job:a')['job']['gran'],60)
            advance(store,changed,config,160,Path(d));self.assertEqual(store.read('job:a')['job']['gran'],30)
            self.assertEqual(store.db.execute('SELECT count(*) FROM files').fetchone()[0],1)
            advance(store,{**changed,'admin':'LOCKED'},config,170,Path(d));self.assertIsNone(store.read('job:a'))
            store.db.close()
