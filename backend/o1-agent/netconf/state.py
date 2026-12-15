import math
import os
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, tostring

NS = "urn:airan:params:xml:ns:yang:airan-o1"

def to_xml(config, payload=None, status="waiting"):
    root = Element("network-element", xmlns=NS)
    def leaf(parent, name, value):
        if value is not None:
            SubElement(parent, name).text = str(value)
    leaf(root, "name", f'gnb-{config["GNB_ID"]}-o1agent')
    leaf(root, "gnb-id", config["GNB_ID"])
    leaf(root, "scene-id", config["SCENE_ID"])
    leaf(root, "data-status", status)
    if payload is not None:
        leaf(root, "tick", payload["tick"])
        leaf(root, "updated-at", payload["updated_at"])
        for ru in payload["rus"]:
            node = SubElement(root, "ru")
            leaf(node, "ru-id", ru.get("id", ru.get("ru_id")))
            leaf(node, "pci", ru.get("pci"))
            leaf(node, "nci", ru.get("nci"))
            leaf(node, "enabled", "false" if ru.get("enabled") is False else "true")
        for ue in payload["ues"]:
            node = SubElement(root, "ue")
            leaf(node, "ue-id", ue.get("id"))
            leaf(node, "serving-ru-id", ue.get("servingRuId", ue.get("serving_ru_id")))
            serving = ue.get("servingRuId", ue.get("serving_ru_id"))
            measurement = next((m for m in ue.get("cell_measurements", [])
                                if m.get("ru_id", m.get("ruId")) == serving), {})
            for name, keys in {
                "dl-throughput-mbps": ("dlThroughput", "dl_throughput"),
                "ul-throughput-mbps": ("ulThroughput", "ul_throughput"),
                "rsrp-dbm": ("calculatedRsrp", "calculated_rsrp"),
                "sinr-db": ("calculatedSinr", "calculated_sinr"),
                "path-loss-db": ("pathLoss", "path_loss", "pathLossDb", "path_loss_db", "calculatedPathLoss"),
            }.items():
                value = next((ue[key] for key in keys if ue.get(key) is not None), None)
                if value is None:
                    value = next((measurement[key] for key in keys if measurement.get(key) is not None), None)
                if isinstance(value, (int, float)) and math.isfinite(value):
                    leaf(node, name, f"{value:.3f}")
            for name, key in {"cqi": "cqi", "mcs": "mcsIndex", "rb-start": "rbStart", "rb-width": "rbWidth"}.items():
                value = ue.get(key)
                if isinstance(value, int) and value >= 0:
                    leaf(node, name, value)
    return tostring(root, encoding="utf-8", xml_declaration=True)


def publish(config, payload=None, status="waiting", path="/run/o1/state.xml"):
    target = Path(path)
    temporary = target.with_suffix(".tmp")
    temporary.write_bytes(to_xml(config, payload, status))
    os.replace(temporary, target)
