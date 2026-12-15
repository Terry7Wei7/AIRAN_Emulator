import tempfile
import unittest
from pathlib import Path
from pm import Store, aggregate, report, CATALOG, NS
from pm_phase_two import METRICS
from xml.etree.ElementTree import fromstring

class PhaseTwoPMTest(unittest.TestCase):
    def samples(self):
        return [(1,{'RU1':{'seconds':1,'metrics':{'AIRAN.DeliveredPacketsUl':1,'AIRAN.DroppedPacketsUl':1,'AIRAN.DelaySumMsUl':100,
                    'RRC.ReEstabAtt':1,'AIRAN.ReestabFailureCount':1,'AIRAN.CallDropCount':0,'AIRAN.RecoveredCount':0,'AIRAN.PendingPacketsUl':20}}}),
                (2,{'RU1':{'seconds':1,'metrics':{'AIRAN.DeliveredPacketsUl':99,'AIRAN.DroppedPacketsUl':0,'AIRAN.DelaySumMsUl':99,
                    'RRC.ReEstabAtt':1,'RRC.ReEstabSuccWithUeContext':1,'AIRAN.CallDropCount':0,'AIRAN.RecoveredCount':1,'AIRAN.PendingPacketsUl':0}}})]
    def test_delay_is_packet_weighted_and_loss_uses_resolved_packets(self):
        rows=self.samples()
        self.assertAlmostEqual(aggregate(rows,'RU1','AIRAN.DelayUlMs'),1.99)
        self.assertAlmostEqual(aggregate(rows,'RU1','AIRAN.PacketLossUlPct'),100/101)
        self.assertEqual(aggregate(rows,'RU1','DRB.PacketLossRateUl'),9901)
        self.assertEqual(aggregate(rows,'RU1','AIRAN.PendingPacketsUl'),0)
    def test_failed_attempt_does_not_mean_final_call_drop(self):
        rows=self.samples()
        self.assertEqual(aggregate(rows,'RU1','AIRAN.ReestabFailurePct'),50)
        self.assertEqual(aggregate(rows,'RU1','AIRAN.CallDropRatePct'),0)
        self.assertEqual(aggregate(rows,'RU1','AIRAN.RetainabilityPct'),100)
        self.assertEqual(aggregate(rows,'RU1','RRC.ReEstabAtt'),2)
    def test_new_metrics_survive_full_xml_report(self):
        self.assertTrue(METRICS.issubset(CATALOG))
        with tempfile.TemporaryDirectory() as directory:
            store=Store(Path(directory)/'db')
            import json
            for i,(t,cells) in enumerate(self.samples()):
                store.db.execute('INSERT INTO samples VALUES(?,?,?,?)',(t,str(i),i,json.dumps(cells)))
            job={'id':'p2','jobId':'p2','gran':60,'report':60,'metrics':['AIRAN.DelayUlMs','DRB.PacketLossRateUl','RRC.ReEstabAtt'],'objects':[],'roots':[]}
            xml=fromstring(report({'GNB_ID':'510','RU_IDS':'["RU1"]'},job,0,60,store))
            values=[float(n.text) for n in xml.findall('.//{'+NS+'}r')]
            self.assertEqual(values,[1.99,9901,2])
            store.db.close()
