import hashlib
import json
from pathlib import Path
import unittest
from xml.etree.ElementTree import fromstring
from netconf.nrm import to_nrm, to_nrm_config, arfcn, ME, DU, CELL, PM

class NrmTest(unittest.TestCase):
    def payload(self):
        return {'tick':14,'updated_at':'2026-11-02 10:00:00',
          'rus':[{'id':'RU1','cell_id':1,'pci':611,'nci':9994241,'frequency':'4850 MHz','bandwidth':'100 MHz','plmn':'99966'},
                 {'id':'RU2','cell_id':2,'pci':612,'nci':9994242,'frequency':'4850 MHz','enabled':False}],
          'ues':[{'id':'UE1','servingRuId':'RU1','dlThroughput':12.5,'ulThroughput':2,'dl_demand':100,'calculatedSinr':10},
                 {'id':'UE2','servingRuId':'RU1','dlThroughput':7.5,'ulThroughput':1,'calculatedSinr':20},
                 {'id':'UE3','servingRuId':'RU2','dlThroughput':50},
                 {'id':'UE4','servingRuId':'RU1','dlThroughput':90,'active':False}]}
    def test_official_namespaces_identity_and_cell_mapping(self):
        root=fromstring(to_nrm({'GNB_ID':'610','SCENE_ID':'19'},self.payload(),'ready'))
        ns={'me':ME,'du':DU,'cell':CELL,'pm':PM}
        self.assertEqual(root.tag,f'{{{ME}}}ManagedElement')
        self.assertEqual(root.findtext('du:GNBDUFunction/du:attributes/du:gNBId',namespaces=ns),'610')
        cells=root.findall('du:GNBDUFunction/cell:NRCellDU',ns)
        self.assertEqual(len(cells),2)
        attrs=cells[0].find('cell:attributes',ns)
        self.assertEqual(attrs.findtext('cell:cellLocalId',namespaces=ns),'1')
        self.assertEqual(attrs.findtext('cell:nRPCI',namespaces=ns),'611')
        self.assertEqual(attrs.findtext('cell:arfcnDL',namespaces=ns),'723333')
        self.assertEqual(cells[1].findtext('cell:attributes/cell:operationalState',namespaces=ns),'DISABLED')
        self.assertIsNone(attrs.find('cell:pLMNInfoList',ns)) # Never invent an S-NSSAI.
    def test_vendor_kpi_sums_actual_throughput_for_serving_active_ues_only(self):
        root=fromstring(to_nrm({'GNB_ID':'610','SCENE_ID':'19'},self.payload(),'ready'))
        metrics=root.find(f'.//{{{PM}}}simulation-kpi')
        self.assertEqual(metrics.findtext(f'{{{PM}}}ue-count'),'2')
        self.assertEqual(metrics.findtext(f'{{{PM}}}dl-throughput-mbps'),'20.000')
        self.assertEqual(metrics.findtext(f'{{{PM}}}avg-sinr-db'),'15.000')
        self.assertEqual(metrics.findtext(f'{{{PM}}}nci'),'9994241')
        self.assertEqual(metrics.findtext(f'{{{PM}}}plmn-id'),'99966')
    def test_unavailable_preserves_identity_without_stale_cells_or_metrics(self):
        root=fromstring(to_nrm({'GNB_ID':'610','SCENE_ID':'19'},status='unavailable'))
        self.assertEqual(root.findtext(f'.//{{{PM}}}data-status'),'unavailable')
        self.assertIsNone(root.find(f'.//{{{CELL}}}NRCellDU'))
    def test_running_projection_excludes_state_and_preserves_configuration(self):
        root=fromstring(to_nrm_config({'GNB_ID':'610','SCENE_ID':'19'},self.payload()))
        self.assertEqual(root.findtext(f'.//{{{DU}}}gNBId'),'610')
        self.assertEqual(root.findtext(f'.//{{{CELL}}}nRPCI'),'611')
        self.assertIsNone(root.find(f'.//{{{CELL}}}operationalState'))
        self.assertIsNone(root.find(f'.//{{{PM}}}simulation-kpi'))
        self.assertIsNone(root.find(f'.//{{{ME}}}vendorName'))
    def test_arfcn_matches_existing_java_raster_and_rejects_missing_frequency(self):
        self.assertEqual(arfcn({'frequency':'4.85 GHz'}),723333)
        self.assertEqual(arfcn({'frequency':'2500 MHz'}),500000)
        self.assertEqual(arfcn({'arfcn':723333}),723333)
        with self.assertRaises(ValueError): arfcn({})
    def test_official_files_match_pinned_source_checksums(self):
        path=Path(__file__).parent/'netconf/3gpp-rel17'
        source=json.loads((path/'SOURCE.json').read_text())
        self.assertEqual(source['branch'],'Rel-17')
        for name,digest in source['sha256'].items():
            self.assertEqual(hashlib.sha256((path/name).read_bytes()).hexdigest(),digest)
