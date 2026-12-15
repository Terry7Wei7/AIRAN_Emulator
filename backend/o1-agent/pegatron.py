"""Pegatron parser profile. Vendor layout, not a claim of 3GPP conformance.
Unsupported or unit-unverified counters deliberately remain zero.
"""
import json
import math
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, tostring, fromstring

NS = 'www.radisys.com/5G/CUmeasData'
CATALOG = json.loads((Path(__file__).with_name('pegatron-counters.json')).read_text())
from pm_phase_one import METRICS
DIRECT = set(METRICS)
ALIASES = {'OR.UESA.MaxRrcConnectedUes': 'RRC.ConnMax',
           'gnb.PEE.CellAvailPer': 'Sys.CellAvail',
           'RRC.ConnEstabAtt': 'RRC.ConnEstabAtt.sum',
           'RRC.ConnEstabSucc': 'RRC.ConnEstabSucc.sum',
           'RRC.ReEstabSuccWithUeContext.sum': 'RRC.ReEstabSuccWithUeContext',
           'DRB.EstabAtt.5QI9': 'DRB.EstabAtt.9',
           'DRB.EstabSucc.5QI9': 'DRB.EstabSucc.9',
           'DRB.EstabAtt.5QI.sum': 'DRB.EstabAtt.sum',
           'DRB.EstabSucc.5QI.sum': 'DRB.EstabSucc.sum'}
# Current simulator has one traffic class (default 5QI 9), not independent bearers.
for direction in ('Dl', 'Ul'):
    ALIASES['DRB.UEThp'+direction+'.5QI9'] = 'DRB.UEThp'+direction
    for name in ('DRB.AirIfDelay'+direction, 'DRB.AirIfDelay'+direction+'Avg.5QI9'):
        ALIASES[name] = 'AIRAN.Delay'+direction+'Ms'
ALIASES['DRB.PdcpPacketLossRateUl.5QI9'] = 'DRB.PacketLossRateUl'
ALIASES['DRB.PdcpPacketDropRateDl'] = 'AIRAN.PacketLossDlPct'
ALIASES['DRB.PdcpPacketDropRateDl.5QI9'] = 'AIRAN.PacketLossDlPct'
PROXIES = {name for name, source in ALIASES.items()
           if source.startswith('AIRAN.Delay') or 'Packet' in name}
DEVICE = {'CU_availability', 'DU_availability', 'RU_availability'}

def source_for(name):
    return ALIASES.get(name, name if name in DIRECT else None)

def specification(name):
    source = source_for(name)
    if name in DEVICE:
        return {'source': 'Sys.CellAvail (device aggregate)', 'status': 'simulated',
                'unit': 'percent (RU_availability: NCI to percent JSON)'}
    if source:
        unit = ('ms' if source.startswith('AIRAN.Delay') else
                'integer ppm' if 'PacketLoss' in name or 'PacketDrop' in name else
                'kbps' if 'Thp' in source else
                'percent' if source.startswith('RRU.PrbTot') or source == 'Sys.CellAvail' else
                'PRB' if source.startswith('RRU.Prb') else 'count')
        return {'source': source, 'status': 'simulation-proxy' if name in PROXIES else 'simulated',
                'unit': unit,
                'note': ('FIFO end-to-end delay / total queue loss proxy; no separate air-interface or PDCP layer.'
                         if name in PROXIES else 'Default traffic class is 5QI 9.' if '.5QI' in name else '')}
    reason = ('No PDU-session / S-NSSAI lifecycle model.' if name.startswith('SM.') else
              'No independent S-NSSAI packet statistics.' if name.endswith('.01000111') else
              'No F1-U interface / bearer volume model.' if 'F1u' in name else
              'No handover preparation / resource-allocation procedure model.' if name.startswith(('HO.', 'HoPrep', 'HoRes')) else
              'No hardware power / temperature model.' if name.startswith('PEE.') else
              'No independently simulated 5QI 1 traffic.' if '.5QI1' in name else
              'No re-establishment cause classification.' if name.endswith('.otherFailure') else
              'No availability attempt/success procedure.' if name.startswith('Availability.') else
              'Unsupported or unit-unverified metric.')
    return {'source': 'zero-filled: '+reason, 'status': 'unsupported', 'unit': 'unverified', 'note': reason}

def enabled(config):
    profile = config.get('O1_COMPAT_PROFILE', 'standard')
    if profile not in ('standard', 'pegatron'):
        raise ValueError('Unknown O1_COMPAT_PROFILE')
    return profile == 'pegatron'

def managed_element(config):
    return config.get('PEGATRON_MANAGED_ELEMENT', 'gnb-' + str(int(config['GNB_ID'])))

def cell_identity(ru):
    from netconf.smo_compat import nci_hex
    return nci_hex(ru.get('nci'))

def inventory(config, store):
    from netconf.smo_compat import scoped_rus
    cells = scoped_rus(config, {'rus': store.read('pegatron_inventory', [])})
    if len({cell_identity(r) for r in cells}) != len(cells):
        raise ValueError('Duplicate NCI in Pegatron inventory')
    if {str(r['id']) for r in cells} != set(json.loads(config['RU_IDS'])):
        raise ValueError('Pegatron PM requires complete runtime cell inventory')
    return cells

def mapping():
    return {role: [{**item, **specification(item['name']),
                    'indexOrigin': 'AIRAN extension (not vendor-confirmed)' if int(item['p']) >= 9000000 else 'vendor sample'}
                   for item in items] for role, items in CATALOG.items()}

def reports(config, job, start, end, store):
    from pm import aggregate, dn, utc
    cells = inventory(config, store)
    selected = [r for r in cells if not (job['objects'] or job['roots']) or
                dn(config['GNB_ID'], r['id']) in job['objects'] or any(
                    dn(config['GNB_ID'], r['id']) == n or dn(config['GNB_ID'], r['id']).startswith(n+',')
                    for n in job['roots'])]
    result = {}
    for role, catalog in CATALOG.items():
        root = Element('measDataFile', xmlns=NS)
        header = SubElement(root, 'fileHeader', fileformatversion='3GPP 28.532 V16.3.0 (2020-03)',
                            vendorName='', dnPrefix='0')
        SubElement(header, 'fileSender', senderName='RSYS', senderType='NF performance data reporting service producer')
        SubElement(header, 'measData', beginTime=utc(start).replace('Z', '+00:00'))
        data = SubElement(root, 'measData')
        SubElement(data, 'measuredEntity', userLabel='', localDn='0', swVersion='')
        for left in range(int(start), int(end), job['gran']):
            right = min(left + job['gran'], int(end)); samples = store.samples(left, right)
            info = SubElement(data, 'measInfo')
            SubElement(info, 'job').text = str(config.get('PEGATRON_JOB_ID', '0'))
            SubElement(info, 'granPeriod', duration=f'PT{right-left}S', endTime=utc(right).replace('Z', '+00:00'))
            SubElement(info, 'repPeriod', duration='')
            for item in catalog:
                SubElement(info, 'measType', p=item['p']).text = item['name']
            device = [i for i in catalog if i['name'].startswith('PEE.') or i['name'] in
                      ('CU_availability', 'DU_availability', 'RU_availability')]
            cu_up = [i for i in catalog if role == 'cu' and 'Volume' in i['name']]
            per_cell = [i for i in catalog if i not in device and i not in cu_up]
            def value(ru, name):
                source = source_for(name)
                if source and ('AIRAN.ALL' in job['metrics'] or source in job['metrics'] or name in job['metrics']):
                    result = aggregate(samples, ru['id'], source)
                    # Internal DL queue loss is percent; exported loss/drop rates use integer ppm.
                    return round(result * 10000) if source == 'AIRAN.PacketLossDlPct' else result
                return 0
            for ru in selected:
                cell_dn = f"ManagedElement={managed_element(config)}, NRCell{role.upper()}={cell_identity(ru)}"
                node = SubElement(info, 'measValue', measObjLdn=cell_dn)
                for item in per_cell:
                    SubElement(node, 'r', p=item['p']).text = format(value(ru, item['name']), '.12g')
            # CU-UP volume units are not established by the sample: explicit zero until verified.
            if role == 'cu':
                node = SubElement(info, 'measValue', measObjLdn=f"ManagedElement={managed_element(config)}, GNBCUUPFunction={config['GNB_ID']}")
                for item in cu_up:
                    SubElement(node, 'r', p=item['p']).text = '0'
            if device:
                node = SubElement(info, 'measValue', measObjLdn='du')
                availability = {cell_identity(r): aggregate(samples, r['id'], 'Sys.CellAvail') for r in selected}
                for item in device:
                    name = item['name']; v = 0
                    if 'AIRAN.ALL' in job['metrics'] or 'Sys.CellAvail' in job['metrics'] or name in job['metrics']:
                        if name == 'RU_availability': v = json.dumps(availability, separators=(',', ':'))
                        elif name in ('CU_availability', 'DU_availability'):
                            v = sum(availability.values()) / len(availability) if availability else 0
                    SubElement(node, 'measType', p=item['p']).text = str(v)
        footer = SubElement(root, 'fileFooter')
        SubElement(footer, 'measData', endTime=utc(end).replace('Z', '+00:00'))
        content = tostring(root, encoding='utf-8', xml_declaration=True)
        validate(content, role)
        result[role] = content
    return result

def validate(content, role):
    root = fromstring(content); q = lambda n: '{'+NS+'}'+n
    if root.tag != q('measDataFile'): raise ValueError('Wrong vendor namespace')
    expected = {i['p']: i['name'] for i in CATALOG[role]}
    for info in root.findall('.//'+q('measInfo')):
        actual = {n.attrib['p']: n.text for n in info.findall(q('measType'))}
        if actual != expected: raise ValueError('Invalid vendor counter catalog')
        for node in info.findall(q('measValue')):
            seen = set()
            for item in node:
                key = item.attrib['p']
                if key not in expected or key in seen: raise ValueError('Invalid vendor measurement index')
                seen.add(key)
                if expected[key] == 'RU_availability':
                    values = json.loads(item.text).values() if item.text != '0' else [0]
                else: values = [float(item.text)]
                if any(not math.isfinite(float(v)) for v in values): raise ValueError('Nonfinite vendor PM')
