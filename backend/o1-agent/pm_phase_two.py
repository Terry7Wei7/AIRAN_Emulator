"""FIFO/connection-recovery simulation metrics; packet-weighted across PM samples.
UL loss proxy uses the TS 28.552 scaling (integer ppm), not percent.
"""
COUNTERS = {'RRC.ReEstabAtt', 'RRC.ReEstabSuccWithUeContext', 'RRC.ReEstabSuccWithoutUeContext',
            'RRC.ReEstabSuccWithoutUeContext.sum', 'AIRAN.ReestabFailureCount',
            'AIRAN.RadioLinkFailureCount', 'AIRAN.RecoveredCount', 'AIRAN.CallDropCount'}
for suffix in ('Dl', 'Ul'):
    COUNTERS |= {'AIRAN.' + key + suffix for key in ('OfferedPackets', 'DeliveredPackets', 'DroppedPackets',
                 'OverflowDrops', 'TimeoutDrops', 'RadioDrops', 'ReleaseDrops', 'DelaySumMs', 'TransferredInPackets', 'TransferredOutPackets')}
DERIVED = {'AIRAN.DelayDlMs', 'AIRAN.DelayUlMs', 'AIRAN.PacketLossDlPct', 'AIRAN.PacketLossUlPct',
           'AIRAN.PendingPacketsDl', 'AIRAN.PendingPacketsUl', 'DRB.PacketLossRateUl', 'DRB.PacketLossRateUl.9',
           'AIRAN.ReestabFailurePct', 'AIRAN.RetainabilityPct', 'AIRAN.CallDropRatePct'}
METRICS = COUNTERS | DERIVED


def aggregate(rows, name):
    if name not in METRICS:
        return None
    def total(key):
        return sum(row.get('metrics', {}).get(key, 0) for row in rows)
    if name in COUNTERS:
        return total(name)
    if name.startswith('AIRAN.PendingPackets'):
        return rows[-1].get('metrics', {}).get(name, 0)
    if name == 'AIRAN.ReestabFailurePct':
        attempts = total('RRC.ReEstabAtt')
        return 100 * total('AIRAN.ReestabFailureCount') / attempts if attempts else 0
    if name in ('AIRAN.RetainabilityPct', 'AIRAN.CallDropRatePct'):
        drops = total('AIRAN.CallDropCount')
        resolved = drops + total('AIRAN.RecoveredCount')
        rate = 100 * drops / resolved if resolved else 0
        return 100 - rate if name.endswith('RetainabilityPct') else rate
    suffix = 'Ul' if ('Ul' in name or name.startswith('DRB.PacketLossRateUl')) else 'Dl'
    delivered = total('AIRAN.DeliveredPackets' + suffix)
    if name.startswith('AIRAN.Delay'):
        return total('AIRAN.DelaySumMs' + suffix) / delivered if delivered else 0
    dropped = total('AIRAN.DroppedPackets' + suffix)
    ratio = dropped / (delivered + dropped) if delivered + dropped else 0
    return round(ratio * 1e6) if name.startswith('DRB.PacketLossRateUl') else ratio * 100
