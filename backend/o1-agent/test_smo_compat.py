import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree.ElementTree import fromstring
from netconf.smo_compat import to_smo, publish_smo, nci_hex, NS
from netconf.nrm import to_nrm, ME

class SmoCompatTest(unittest.TestCase):
    config={'GNB_ID':'610','SCENE_ID':'19','RU_IDS':'["RU1","RU2"]'}
    def payload(self):
        return {'tick':1,'updated_at':'2026-11-11','rus':[{'id':'RU1','gnb_id':610,'nci':9994241,'cell_id':1,'pci':611,'plmn':'99966','frequency':'4850 MHz'},
                       {'id':'RU2','gnb_id':610,'nci':9994242,'cell_id':2,'pci':612,'plmn':'99966','frequency':'4850 MHz','enabled':False}], 'ues':[]}
    def test_both_models_project_the_same_identity_without_mutating_input(self):
        payload=self.payload();before=deepcopy(payload)
        root=fromstring(to_smo(self.config,payload));ns={'v':NS}
        self.assertEqual(root.tag,f'{{{NS}}}ME')
        self.assertEqual(root.findtext('v:id',namespaces=ns),'gnb-610')
        self.assertEqual(root.findtext('v:GNBDUFunction/v:gNBId',namespaces=ns),'610')
        cells=root.findall('v:GNBDUFunction/v:NRCellDU',ns)
        self.assertEqual(len(cells),2);self.assertEqual(cells[0].findtext('v:nCI',namespaces=ns),f'{9994241:09x}')
        self.assertEqual(cells[0].findtext('v:pLMNId/v:MCC',namespaces=ns),'999')
        self.assertEqual(cells[0].findtext('v:pLMNId/v:MNC',namespaces=ns),'66')
        self.assertEqual(cells[0].findtext('v:arfcnDL',namespaces=ns),'723333')
        self.assertEqual(cells[1].findtext('v:administrativeState',namespaces=ns),'Locked')
        self.assertEqual(cells[1].findtext('v:operationalState',namespaces=ns),'Disabled')
        self.assertEqual(len(root.findall('v:GNBCUFunction/v:NRCellCU',ns)),2)
        standard=fromstring(to_nrm(self.config,payload))
        self.assertEqual(standard.tag,f'{{{ME}}}ManagedElement');self.assertEqual(payload,before)
    def test_running_excludes_operational_fields_but_retains_radio_configuration(self):
        root=fromstring(to_smo(self.config,self.payload(),False))
        self.assertIsNone(root.find(f'.//{{{NS}}}operationalState'))
        self.assertIsNotNone(root.find(f'.//{{{NS}}}nRPCI'))
    def test_foreign_gnb_and_unassigned_rus_are_excluded(self):
        p=self.payload();p['rus'].append({**p['rus'][0],'id':'RU3'})
        p['rus'].append({**p['rus'][0],'id':'RU4','gnb_id':999})
        root=fromstring(to_smo(self.config,p))
        self.assertEqual(len(root.findall(f'{{{NS}}}GNBDUFunction/{{{NS}}}NRCellDU')),2)
    def test_waiting_state_contains_inventory_but_no_fake_cells(self):
        root=fromstring(to_smo(self.config))
        self.assertIsNotNone(root.find(f'{{{NS}}}GNBDUFunction'))
        self.assertIsNone(root.find(f'.//{{{NS}}}NRCellDU'))
    def test_invalid_identity_and_limits_are_rejected(self):
        for n in [-1,2**36,None,True,1.5]:
            with self.assertRaises(ValueError):nci_hex(n)
        p=self.payload();p['rus'][0]['plmn']='wrong'
        with self.assertRaises(ValueError):to_smo(self.config,p)
        p=self.payload();p['rus']=[{**p['rus'][0],'id':f'RU{i}'} for i in range(22)]
        with self.assertRaises(ValueError):to_smo({'GNB_ID':'610'},p)
    def test_atomic_publish_removes_old_cells(self):
        with TemporaryDirectory() as d:
            path=Path(d)/'state.xml';publish_smo(self.config,self.payload(),path)
            p=self.payload();p['rus']=p['rus'][:1];publish_smo(self.config,p,path)
            self.assertEqual(len(fromstring(path.read_bytes()).findall(f'.//{{{NS}}}NRCellDU')),1)
            self.assertFalse(path.with_suffix('.tmp').exists())
