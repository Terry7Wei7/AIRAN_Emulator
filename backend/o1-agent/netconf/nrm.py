"""Read-only 3GPP Rel-17 inventory plus explicitly vendor-namespaced instant KPIs."""
import math
import re
from pathlib import Path
import os
from xml.etree.ElementTree import Element, SubElement, tostring
ME = 'urn:3gpp:sa5:_3gpp-common-managed-element'
DU = 'urn:3gpp:sa5:_3gpp-nr-nrm-gnbdufunction'
CELL = 'urn:3gpp:sa5:_3gpp-nr-nrm-nrcelldu'
PM = 'urn:airan:params:xml:ns:yang:airan-3gpp-pm'


def leaf(parent, namespace, name, value):
    if value is not None:
        SubElement(parent, f'{{{namespace}}}{name}').text = str(value)


def number(row, *keys):
    value = next((row[k] for k in keys if row.get(k) is not None), None)
    return value if isinstance(value, (int,float)) and not isinstance(value,bool) and math.isfinite(value) else None


def arfcn(ru):
    value = number(ru,'arfcn')
    if value is not None and 0 <= value <= 3279165 and int(value) == value:
        return int(value)
    match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(MHz|GHz)\s*', str(ru.get('frequency',ru.get('Frequency',''))),re.I)
    if not match: raise ValueError('NRCellDU requires an ARFCN or frequency with MHz/GHz units')
    mhz = float(match[1]) * (1000 if match[2].lower() == 'ghz' else 1)
    if not 0 < mhz <= 100000: raise ValueError('Frequency out of range')
    rounded = lambda value: math.floor(value+.5)
    if mhz < 3000: return min(599999,rounded(mhz/.005))
    if mhz < 24250: return min(2016666,600000+rounded((mhz-3000)/.015))
    return max(2016667,2016667+rounded((mhz-24250.08)/.06))


def to_nrm(config, payload=None, status='waiting'):
    root = Element(f'{{{ME}}}ManagedElement')
    gnb = int(config['GNB_ID'])
    leaf(root,ME,'id',f'gnb-{gnb}')
    attrs=SubElement(root,f'{{{ME}}}attributes')
    leaf(attrs,ME,'userLabel',f'AIRAN gNB {gnb}')
    leaf(attrs,ME,'vendorName','AIRAN Emulator')
    leaf(attrs,ME,'managedElementTypeList','GNBDU')
    source=SubElement(root,f'{{{PM}}}simulation-source')
    leaf(source,PM,'scene-id',config['SCENE_ID'])
    leaf(source,PM,'data-status',status)
    if payload:
        leaf(source,PM,'tick',payload['tick'])
        leaf(source,PM,'updated-at',payload['updated_at'])
    du=SubElement(root,f'{{{DU}}}GNBDUFunction')
    leaf(du,DU,'id',str(gnb))
    attrs=SubElement(du,f'{{{DU}}}attributes')
    leaf(attrs,DU,'gNBId',gnb)
    leaf(attrs,DU,'gNBIdLength',22)  # Existing E2 deployment and NCI encoder use 22 bits.
    leaf(attrs,DU,'gNBDUId',int(config.get('GNB_DU_ID','0')))
    leaf(attrs,DU,'gNBDUName',f'AIRAN gNB {gnb} DU')
    if not payload: return tostring(root,encoding='utf-8',xml_declaration=True)
    for ru in payload['rus']:
        ru_id=ru.get('id',ru.get('ru_id'))
        local=number(ru,'cell_id','cellId')
        if local is None and isinstance(ru.get('nci'),int): local=ru['nci'] & 16383
        pci=number(ru,'pci')
        if not ru_id or local is None or int(local)!=local or not 0<=local<=16383 or pci is None or int(pci)!=pci or not 0<=pci<=1007:
            raise ValueError('Invalid NRCellDU identity')
        cell=SubElement(du,f'{{{CELL}}}NRCellDU')
        leaf(cell,CELL,'id',ru_id)
        attrs=SubElement(cell,f'{{{CELL}}}attributes')
        leaf(attrs,CELL,'userLabel',ru_id)
        leaf(attrs,CELL,'cellLocalId',int(local))
        leaf(attrs,CELL,'nRPCI',int(pci))
        enabled=ru.get('enabled') is not False
        leaf(attrs,CELL,'administrativeState','UNLOCKED' if enabled else 'LOCKED')
        leaf(attrs,CELL,'operationalState','ENABLED' if enabled else 'DISABLED')
        leaf(attrs,CELL,'cellState','ACTIVE' if enabled else 'INACTIVE')
        frequency=arfcn(ru)
        leaf(attrs,CELL,'arfcnDL',frequency)
        leaf(attrs,CELL,'arfcnUL',frequency)  # Emulator uses a shared TDD carrier.
        bandwidth=ru.get('bandwidth')
        match=re.fullmatch(r'\s*(\d+)\s*MHz\s*',str(bandwidth),re.I)
        if match:
            leaf(attrs,CELL,'bSChannelBwDL',match[1])
            leaf(attrs,CELL,'bSChannelBwUL',match[1])
        ues=[ue for ue in payload['ues'] if ue.get('servingRuId',ue.get('serving_ru_id'))==ru_id and ue.get('active') is not False]
        metrics=SubElement(cell,f'{{{PM}}}simulation-kpi')
        leaf(metrics,PM,'nci',number(ru,'nci'))
        plmn=str(ru.get('plmn',''))
        if re.fullmatch(r'[0-9]{5,6}',plmn):leaf(metrics,PM,'plmn-id',plmn)
        leaf(metrics,PM,'ue-count',len(ues))
        for name,keys in [('dl-throughput-mbps',('dlThroughput','dl_throughput')),('ul-throughput-mbps',('ulThroughput','ul_throughput')),
                          ('avg-rsrp-dbm',('calculatedRsrp','calculated_rsrp')),('avg-sinr-db',('calculatedSinr','calculated_sinr'))]:
            values=[number(ue,*keys) for ue in ues]
            values=[value for value in values if value is not None]
            value=(sum(values)/len(values) if name.startswith('avg-') else sum(values)) if values else (0 if not name.startswith('avg-') else None)
            if value is not None: leaf(metrics,PM,name,f'{value:.3f}')
    return tostring(root,encoding='utf-8',xml_declaration=True)


def publish_nrm(config,payload=None,status='waiting',path='/run/o1/nrm.xml'):
    target=Path(path); temp=target.with_suffix('.tmp')
    from xml.etree.ElementTree import fromstring
    from pm_jobs import decorate
    root=fromstring(to_nrm(config,payload,status))
    decorate(root,config)
    temp.write_bytes(tostring(root,encoding='utf-8',xml_declaration=True))
    os.replace(temp,target)


def to_nrm_config(config, payload=None):
    """Configuration projection for running; operational measurements stay separate."""
    from xml.etree.ElementTree import fromstring
    root=fromstring(to_nrm(config,payload))
    for parent in list(root.iter()):
        for child in list(parent):
            namespace, name=child.tag[1:].split('}',1)
            if namespace==PM or (namespace==ME and name in ('vendorName','managedElementTypeList')) or (
                    namespace==CELL and name in ('operationalState','cellState')):
                parent.remove(child)
    return tostring(root,encoding='utf-8',xml_declaration=True)
