"""Phase-one simulation PM contract. Throughput is kbps; utilization is percent.
Counters are per-tick deltas, gauges are duration-weighted, maxima remain maxima.
"""
BASE_METRICS = {
    'RRC.ConnMean', 'RRC.ConnMax', 'DRB.UEThpDl', 'DRB.UEThpUl',
    'PDCP.UEThpDl', 'PDCP.UEThpUl', 'RRU.PrbUsedDl', 'RRU.PrbUsedUl',
    'RRU.PrbTotDl', 'RRU.PrbTotUl', 'RRU.PrbAvailDl', 'RRU.PrbAvailUl',
    'Sys.CellAvail', 'RRC.ConnEstabAtt.sum', 'RRC.ConnEstabSucc.sum',
    'DRB.EstabAtt.sum', 'DRB.EstabSucc.sum',
    'MM.HoExeIntraReq', 'MM.HoExeIntraSucc', 'MM.HoExeIntraFail',
    'MM.HoExeInterReq', 'MM.HoExeInterSucc', 'MM.HoExeInterFail',
    'AIRAN.CellThpDlKbps', 'AIRAN.CellThpUlKbps',
    'AIRAN.VolumeDlBytes', 'AIRAN.VolumeUlBytes',
    'AIRAN.CellAvailableSeconds', 'AIRAN.MeasurementSeconds',
    'AIRAN.AccessibilityPct', 'AIRAN.DrbSetupSuccessPct', 'AIRAN.HoIntraSuccessPct', 'AIRAN.HoInterSuccessPct',
    'AIRAN.CellThpDlKbpsMax', 'AIRAN.CellThpUlKbpsMax', 'AIRAN.PrbUtilDlPctMax', 'AIRAN.PrbUtilUlPctMax',
}
METRICS = BASE_METRICS | {f'RRC.ConnEstab{result}.{i}' for result in ('Att', 'Succ') for i in range(16)} | {
    f'DRB.Estab{result}.{i}' for result in ('Att', 'Succ') for i in list(range(1, 10)) + ['01000111']}

from pm_phase_two import METRICS as PHASE_TWO_METRICS, COUNTERS as PHASE_TWO_COUNTERS, aggregate as aggregate_phase_two
METRICS |= PHASE_TWO_METRICS

def is_counter(name):
    return (name in PHASE_TWO_COUNTERS or 'EstabAtt' in name or 'EstabSucc' in name or name.startswith('MM.Ho')
            or name.endswith('Bytes') or name.endswith('Seconds'))

def aggregate(rows, name):
    if not rows:
        return 0
    phase_two = aggregate_phase_two(rows, name)
    if phase_two is not None:
        return phase_two
    ratios = {'AIRAN.AccessibilityPct': ('RRC.ConnEstabSucc.sum', 'RRC.ConnEstabAtt.sum'),
              'AIRAN.DrbSetupSuccessPct': ('DRB.EstabSucc.sum', 'DRB.EstabAtt.sum'),
              'AIRAN.HoIntraSuccessPct': ('MM.HoExeIntraSucc', 'MM.HoExeIntraReq'),
              'AIRAN.HoInterSuccessPct': ('MM.HoExeInterSucc', 'MM.HoExeInterReq')}
    if name in ratios:
        succ, att = ratios[name]
        attempts = sum(r.get('metrics', {}).get(att, 0) for r in rows)
        return 100 * sum(r.get('metrics', {}).get(succ, 0) for r in rows) / attempts if attempts else 100
    peaks = {'AIRAN.CellThpDlKbpsMax': 'AIRAN.CellThpDlKbps', 'AIRAN.CellThpUlKbpsMax': 'AIRAN.CellThpUlKbps',
             'AIRAN.PrbUtilDlPctMax': 'RRU.PrbTotDl', 'AIRAN.PrbUtilUlPctMax': 'RRU.PrbTotUl'}
    if name in peaks:
        return max(r.get('metrics', {}).get(peaks[name], 0) for r in rows)
    if is_counter(name):
        return sum(r.get('metrics', {}).get(name, 0) for r in rows)
    if name == 'RRC.ConnMax':
        return max(r.get('metrics', {}).get(name, 0) for r in rows)
    if name == 'Sys.CellAvail':
        seconds = sum(r.get('seconds', 0) for r in rows)
        return (100 * sum(r.get('metrics', {}).get('AIRAN.CellAvailableSeconds', 0) for r in rows) / seconds
                if seconds else rows[-1].get('metrics', {}).get(name, 0))
    duration = sum(r.get('seconds', 0) for r in rows)
    return (sum(r.get('metrics', {}).get(name, 0) * r.get('seconds', 0) for r in rows) / duration
            if duration else rows[-1].get('metrics', {}).get(name, 0))
