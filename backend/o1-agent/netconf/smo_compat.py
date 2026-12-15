"""Read-only projection into the supplied Radisys/ITRI SMO NRM module.
No independent mutable copy of the emulator configuration is introduced.
"""
import json
import os
import re
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, tostring
try:
    from .nrm import arfcn, number
except ImportError:
    from nrm import arfcn, number

NS = 'urn:3gpp:tsg:sa5:nrm:ngran'
MODULE = '_3gpp_nr_nrm'

def leaf(parent, name, value):
    if value is not None:
        SubElement(parent, f'{{{NS}}}{name}').text = str(value)

def plmn(parent, text):
    if not re.fullmatch(r'[0-9]{5,6}', str(text)):
        raise ValueError('SMO projection requires a 5/6-digit PLMN')
    node = SubElement(parent, f'{{{NS}}}pLMNId')
    leaf(node, 'MCC', str(text)[:3]); leaf(node, 'MNC', str(text)[3:])

def nci_hex(value):
    if isinstance(value, bool) or value is None:
        raise ValueError('SMO projection requires a 36-bit NCI')
    # Runtime NCI values are decimal integers, never reinterpret decimal text as hex.
    n = int(value)
    if n != float(value) or not 0 <= n < 2**36:
        raise ValueError('SMO NCI is outside 36-bit range')
    return f'{n:09x}'

def scoped_rus(config, payload):
    if not payload:
        return []
    allowed = set(json.loads(config.get('RU_IDS', '[]')))
    rus = [r for r in payload.get('rus', [])
           if str(r.get('gnb_id', r.get('gnbId'))) == str(config['GNB_ID'])
           and (not allowed or str(r.get('id', r.get('ru_id'))) in allowed)]
    if len(rus) > 21:
        raise ValueError('SMO vendor model permits at most 21 cells per gNB')
    ids = [str(r.get('id', r.get('ru_id', ''))) for r in rus]
    if any(not value for value in ids) or len(ids) != len(set(ids)):
        raise ValueError('SMO cells require unique, nonempty RU ids')
    return rus

def to_smo(config, payload=None, operational=True):
    root = Element(f'{{{NS}}}ME')
    gnb = int(config['GNB_ID'])
    if not 0 <= gnb < 2**22:
        raise ValueError('Emulator gNB uses 22-bit identity')
    from pegatron import enabled, managed_element, cell_identity
    pegatron = enabled(config)
    label = f'AIRAN gNB {gnb}'
    leaf(root, 'id', managed_element(config) if pegatron else f'gnb-{gnb}')
    leaf(root, 'vendorName', 'AIRAN Emulator')
    leaf(root, 'swVersion', 'v9-smo-dual')
    leaf(root, 'userLabel', label)
    leaf(root, 'managedElementTypeList', 'gNB')
    du = SubElement(root, f'{{{NS}}}GNBDUFunction')
    leaf(du, 'id', gnb); leaf(du, 'userLabel', label+' DU')
    leaf(du, 'gNBDUId', int(config.get('GNB_DU_ID', '0')))
    leaf(du, 'gNBDUName', label+' DU'); leaf(du, 'gNBId', gnb); leaf(du, 'gNBIdLength', 22)
    cu = SubElement(root, f'{{{NS}}}GNBCUFunction')
    leaf(cu, 'id', gnb); leaf(cu, 'userLabel', label+' virtual CU projection')
    leaf(cu, 'gNBCUName', label+' virtual CU'); leaf(cu, 'gNBId', gnb); leaf(cu, 'gNBIdLength', 22)
    leaf(cu, 'gNB-type', 'SA')
    rus = scoped_rus(config, payload)
    for ru in rus:
        rid = str(ru.get('id', ru.get('ru_id')))
        nci = nci_hex(ru.get('nci'))
        pci = number(ru, 'pci')
        if pci is None or int(pci) != pci or not 0 <= pci <= 1007:
            raise ValueError('SMO cell requires PCI 0..1007')
        enabled = ru.get('enabled') is not False
        cell = SubElement(du, f'{{{NS}}}NRCellDU')
        leaf(cell, 'id', cell_identity(ru) if pegatron else rid); leaf(cell, 'userLabel', rid)
        leaf(cell, 'nCI', nci); plmn(cell, ru.get('plmn'))
        leaf(cell, 'nRPCI', int(pci))
        leaf(cell, 'arfcnDL', arfcn(ru)); leaf(cell, 'arfcnUL', arfcn(ru))
        leaf(cell, 'administrativeState', 'Unlocked' if enabled else 'Locked')
        if operational:
            leaf(cell, 'operationalState', 'Enabled' if enabled else 'Disabled')
            leaf(cell, 'cellState', 'Active' if enabled else 'Inactive')
        bandwidth = ru.get('bandwidth_mhz')
        if bandwidth is None:
            match = re.fullmatch(r'\s*(\d+)\s*MHz\s*', str(ru.get('bandwidth','')), re.I)
            if match: bandwidth = match[1]
        if bandwidth is not None:
            leaf(cell, 'bSChannelBwDL', int(bandwidth)); leaf(cell, 'bSChannelBwUL', int(bandwidth))
        cu_cell = SubElement(cu, f'{{{NS}}}NRCellCU')
        leaf(cu_cell, 'id', cell_identity(ru) if pegatron else rid); leaf(cu_cell, 'userLabel', rid+' virtual CU cell')
        leaf(cu_cell, 'nCI', nci); plmn(cu_cell, ru.get('plmn'))
    return tostring(root, encoding='utf-8', xml_declaration=True)

def publish_smo(config, payload=None, path='/run/o1/smo.xml'):
    target=Path(path);temporary=target.with_suffix('.tmp')
    temporary.write_bytes(to_smo(config,payload,operational=True))
    os.replace(temporary,target)
