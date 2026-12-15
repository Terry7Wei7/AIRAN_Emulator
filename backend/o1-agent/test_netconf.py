import tempfile
import unittest
from pathlib import Path
from xml.etree.ElementTree import fromstring
from netconf.state import to_xml, publish, NS
from expose import service_mappings

class YangStateTest(unittest.TestCase):
    def test_metrics_escape_identifiers_and_use_only_actual_throughput(self):
        payload = {"tick":9,"updated_at":"2026-10-30", "rus":[{"id":"RU1", "pci":611,"nci":9994241}],
            "ues":[{"id":"UE&1", "servingRuId":"RU1", "dlThroughput":12.3456, "dl_demand":100,
                    "calculatedSinr":float('nan'),"cqi":8,
                    "cell_measurements":[{"ru_id":"RU1", "path_loss_db":72.31}]}]}
        xml = fromstring(to_xml({"GNB_ID":"610", "SCENE_ID":"19"}, payload, "ready"))
        def value(path): return xml.findtext(path, namespaces={"a":NS})
        self.assertEqual(value("a:ue/a:ue-id"), "UE&1")
        self.assertEqual(value("a:ue/a:dl-throughput-mbps"), "12.346")
        self.assertEqual(value("a:ue/a:path-loss-db"), "72.310")
        self.assertIsNone(value("a:ue/a:sinr-db"))
    def test_unavailable_never_publishes_stale_values(self):
        xml=fromstring(to_xml({"GNB_ID":"610","SCENE_ID":"19"}, status="unavailable"))
        self.assertEqual(xml.findtext(f"{{{NS}}}data-status"), "unavailable")
        self.assertIsNone(xml.find(f"{{{NS}}}tick"))
        with tempfile.TemporaryDirectory() as directory:
            path=str(Path(directory)/"state.xml")
            publish({"GNB_ID":"610","SCENE_ID":"19"},path=path)
            self.assertTrue(Path(path).exists())
            self.assertFalse(Path(path).with_suffix('.tmp').exists())
    def test_gateway_maps_both_ports_independently(self):
        self.assertEqual(service_mappings([{"metadata":{"name":"gnb-610-o1agent"},"spec":{"ports":[
            {"name":"http","port":8080,"nodePort":31201}, {"name":"netconf","port":830,"nodePort":31202}]}}]), {
                ("gnb-610-o1agent","http"):(31201,8080), ("gnb-610-o1agent","netconf"):(31202,830)})
