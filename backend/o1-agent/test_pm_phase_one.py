import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from pm import Store, aggregate, CATALOG, validate_jobs
from pm_phase_one import METRICS

class PhaseOnePMTest(unittest.TestCase):
    def test_counter_sum_gauge_weighting_and_availability(self):
        rows=[(1,{'RU1':{'seconds':1,'metrics':{'MM.HoExeIntraReq':2,'RRU.PrbTotDl':20,'AIRAN.CellAvailableSeconds':1}}}),
              (2,{'RU1':{'seconds':3,'metrics':{'MM.HoExeIntraReq':1,'RRU.PrbTotDl':60,'AIRAN.CellAvailableSeconds':0}}})]
        self.assertEqual(aggregate(rows,'RU1','MM.HoExeIntraReq'),3)
        self.assertEqual(aggregate(rows,'RU1','RRU.PrbTotDl'),50)
        self.assertEqual(aggregate(rows,'RU1','Sys.CellAvail'),25)
    def test_journal_replay_and_restart_checkpoint_do_not_duplicate_events(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'pm.db';store=Store(path)
            row={'id':17,'tick':2,'recorded_at':datetime.utcnow(),
                 'cells':{'RU1':{'seconds':1,'metrics':{'RRC.ConnEstabAtt.sum':1}}}}
            store.journal_sample('run-a',row);store.journal_sample('run-a',row);store.db.close()
            store=Store(path)
            self.assertEqual(store.read('journal_cursor'),17)
            self.assertEqual(aggregate(store.samples(0,2e9),'RU1','RRC.ConnEstabAtt.sum'),1)
            store.db.close()
    def test_expanded_catalog_retains_original_and_new_metrics(self):
        self.assertTrue(METRICS.issubset(CATALOG))
        self.assertIn('5QI1QoSflow.Rel.AbnnormCallDuration.11To30Sec',CATALOG)
        validate_jobs([{'id':'phase1','gran':60,'report':60,'metrics':['Sys.CellAvail','AIRAN.CellThpDlKbps'],
                        'objects':[],'roots':[],'destination':''}],'510')
    def test_ratios_use_summed_counts_and_no_attempt_rule(self):
        rows=[(1,{'RU1':{'seconds':1,'metrics':{'RRC.ConnEstabAtt.sum':10,'RRC.ConnEstabSucc.sum':9}}}),
              (2,{'RU1':{'seconds':1,'metrics':{'RRC.ConnEstabAtt.sum':1,'RRC.ConnEstabSucc.sum':0}}})]
        self.assertAlmostEqual(aggregate(rows,'RU1','AIRAN.AccessibilityPct'),900/11)
        self.assertEqual(aggregate(rows,'RU1','AIRAN.HoIntraSuccessPct'),100)
    def test_legacy_snapshot_never_invents_events_from_rb_width(self):
        rows=[(1,{'RU1':{'n':1,'dl':10,'ul':2,'rbDl':20,'rbUl':30}})]
        self.assertEqual(aggregate(rows,'RU1','RRC.ConnEstabAtt.sum'),0)
    def test_run_switch_flushes_partial_window_with_attempt_counts(self):
        from unittest.mock import patch
        from xml.etree.ElementTree import fromstring
        from pm import finalize_run, NS
        with tempfile.TemporaryDirectory() as directory:
            store=Store(Path(directory)/'pm.db')
            store.write('journal_run','run-a')
            # Timestamp is intentionally synthetic; insert directly for deterministic windows.
            import json
            store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',(10.5,'a:1',0,json.dumps({'RU1':{'seconds':0,'metrics':{'RRC.ConnEstabAtt.sum':1}}})))
            job={'id':'a','jobId':'a','admin':'UNLOCKED','gran':60,'report':60,
                 'metrics':['RRC.ConnEstabAtt.sum'],'objects':[],'roots':[],'destination':''}
            store.write('job:a',{'start':10,'job':job})
            with patch('pm.subprocess.run'):
                finalize_run(store,{'GNB_ID':'510','RU_IDS':'["RU1"]'},Path(directory),11)
            path=next(Path(directory).glob('*.xml'))
            xml=fromstring(path.read_bytes())
            self.assertEqual(xml.findtext('.//{'+NS+'}r'),'1.000000')
            self.assertEqual(xml.find('.//{'+NS+'}granPeriod').attrib['duration'],'PT1S')
            self.assertIn('run-a',path.name)
            store.db.close()
