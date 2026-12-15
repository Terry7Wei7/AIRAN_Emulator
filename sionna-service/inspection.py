"""Selected-UE paths and co-channel interference, same PRB convention as Java."""
import copy
import math
from coverage import finite


def analyze_links(links, rus, radio, preferred_serving=None):
    powers = []
    for link in links:
        if link['path_count'] <= 0: continue
        ru = rus[link['ru_id']]
        dbm = finite(ru.get('tx_power_dbm'), radio['tx_power_dbm']) - 10 * math.log10(radio['n_prb'])
        dbm += link['channel_gain_db'] + finite((ru.get('antenna') or {}).get('gain_dbi'), 0)
        powers.append({**link, 'rsrp_dbm': dbm})
    noise_dbm = -174 + 10*math.log10(12*radio['scs_khz']*1000) + radio.get('noise_figure_db', 7)
    if not powers:
        return {'serving_ru_id': None, 'signal_dbm': None, 'sinr_db': None, 'interference_dbm': None, 'noise_dbm': noise_dbm, 'ranking': []}
    serving = next((row for row in powers if row['ru_id'] == preferred_serving), max(powers, key=lambda row: row['rsrp_dbm']))
    neighbors = []
    for row in powers:
        if row['ru_id'] == serving['ru_id']: continue
        cochannel = abs(row['frequency_hz'] - serving['frequency_hz']) < 1000
        watts = 10 ** ((row['rsrp_dbm'] - 30)/10) * .5 if cochannel else 0
        neighbors.append({**row, 'cochannel': cochannel, 'interference_w': watts,
                          'interference_dbm': 10*math.log10(watts)+30 if watts > 0 else None})
    total = sum(row['interference_w'] for row in neighbors)
    neighbors.sort(key=lambda row: row['interference_w'], reverse=True)
    rank = 0
    for row in neighbors:
        if row['cochannel']: rank += 1
        row['rank'] = rank if row['cochannel'] else None
        row['share_pct'] = row['interference_w']/total*100 if total > 0 else 0
    signal = 10 ** ((serving['rsrp_dbm']-30)/10)
    sinr = 10*math.log10(signal/(total + 10**((noise_dbm-30)/10)))-2
    return {'serving_ru_id': serving['ru_id'], 'signal_dbm': serving['rsrp_dbm'],
            'sinr_db': max(-20, min(35, sinr)), 'interference_dbm': 10*math.log10(total)+30 if total > 0 else None,
            'noise_dbm': noise_dbm, 'ranking': neighbors, 'interference_activity': .5}


class InspectionCalculator:
    def __init__(self, engine): self.engine = engine

    def compute(self, request):
        data = copy.deepcopy(request['topology'])
        ue = next((ue for ue in data.get('ue_list', []) if ue['ue_id'] == request['ue_id']), None)
        if ue is None or ue.get('active') is False: raise ValueError('Selected UE missing or inactive')
        data['ue_list'] = [ue]
        result = self.engine.compute(data, include_paths=True)
        radio = request['radio']
        rus = {ru['ru_id']: ru for ru in data['ru_list'] if ru.get('enabled') is not False}
        analysis = analyze_links(result['links'], rus, radio, ue.get('serving_ru_id'))
        paths = result.get('paths', [])
        for path in paths:
            ru = rus[path['ru_id']]
            path['power_dbm'] = finite(ru.get('tx_power_dbm'), radio['tx_power_dbm']) - 10*math.log10(radio['n_prb'])
            path['power_dbm'] += path['channel_gain_db'] + finite((ru.get('antenna') or {}).get('gain_dbi'), 0)
        return {**result, 'ue_id': ue['ue_id'], 'position': ue['position'], 'analysis': analysis,
                'paths': paths, 'paths_per_ru_limit': 8}
