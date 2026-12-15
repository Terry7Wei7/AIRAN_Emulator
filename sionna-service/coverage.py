"""Coverage sampling using the same Sionna PathSolver/CIR as UE measurements."""
import copy
import json
import math
from collections import OrderedDict

MAX_CELLS = 1024


def finite(value, default=None):
    if value is None:
        value = default
    number = float(value)
    if not math.isfinite(number):
        raise ValueError('Coverage parameters must be finite')
    return number


def coverage_grid(area, cell_size, height):
    width, depth = finite(area['width_m']), finite(area['height_m'])
    cell_size, height = finite(cell_size, 2), finite(height, 1.5)
    if not 0 < width <= 100000 or not 0 < depth <= 100000 or not .5 <= cell_size <= 20 or not .1 <= height <= 100:
        raise ValueError('Invalid coverage area, resolution or sample height')
    columns, rows = math.ceil(width / cell_size), math.ceil(depth / cell_size)
    if columns * rows > MAX_CELLS:
        scale = math.sqrt(MAX_CELLS / (columns * rows))
        columns, rows = max(1, int(columns * scale)), max(1, int(rows * scale))
        while columns * rows > MAX_CELLS:
            if columns >= rows: columns -= 1
            else: rows -= 1
    points = [{'ue_id': f'coverage-{row * columns + col}', 'position': {
        'x_m': (col + .5) * width / columns, 'y_m': (row + .5) * depth / rows, 'height_m': height}}
        for row in range(rows) for col in range(columns)]
    return {'columns': columns, 'rows': rows, 'width_m': width, 'depth_m': depth,
            'cell_width_m': width / columns, 'cell_depth_m': depth / rows, 'sample_height_m': height}, points


def link_metrics(links, rus, radio):
    n_prb = finite(radio['n_prb'])
    scs = finite(radio['scs_khz'])
    nf = finite(radio.get('noise_figure_db'), 7)
    if not 1 <= n_prb <= 4000 or not 1 <= scs <= 1000 or not 0 <= nf <= 100:
        raise ValueError('Invalid radio configuration')
    powers = []
    for link in links:
        if link['path_count'] <= 0: continue
        ru = rus[link['ru_id']]
        tx = finite(ru.get('tx_power_dbm'), radio.get('tx_power_dbm', 23))
        gain = finite((ru.get('antenna') or {}).get('gain_dbi'), 0)
        dbm = tx - 10 * math.log10(n_prb) + finite(link['channel_gain_db']) + gain
        powers.append((dbm, link['frequency_hz']))
    if not powers: return None, None
    best = max(range(len(powers)), key=lambda index: powers[index][0])
    signal_dbm, frequency = powers[best]
    noise_dbm = -174 + 10 * math.log10(12 * scs * 1000) + nf
    noise = 10 ** ((noise_dbm - 30) / 10)
    interference = sum(10 ** ((power - 30) / 10) * .5 for i, (power, f) in enumerate(powers)
                       if i != best and abs(f - frequency) < 1000)
    sinr = 10 * math.log10(10 ** ((signal_dbm - 30) / 10) / (interference + noise)) - 2
    return signal_dbm, max(-20, min(35, sinr))


class CoverageCalculator:
    def __init__(self, engine):
        self.engine = engine
        self.cache = OrderedDict()

    def compute(self, request):
        data = copy.deepcopy(request['topology'])
        # UE positions, traffic, tick and model do not affect this spatial coverage map.
        data = {key: data.get(key) for key in ('meta', 'ru_list', 'topology')}
        data['meta'] = {key: data['meta'].get(key) for key in ('carrier', 'area', 'tx_power_dbm')}
        grid, points = coverage_grid(data['meta']['area'], request.get('cell_size_m', 2), request.get('sample_height_m', 1.5))
        radio = request['radio']
        key = json.dumps([data, grid, radio], sort_keys=True, allow_nan=False)
        if key in self.cache:
            self.cache.move_to_end(key)
            return {**self.cache[key], 'cache_hit': True}
        rus = {ru['ru_id']: ru for ru in data.get('ru_list') or [] if ru.get('enabled') is not False}
        rsrp, sinr = [], []
        for start in range(0, len(points), 256):
            batch = points[start:start + 256]
            data['ue_list'] = batch
            traced = self.engine.compute(data)
            by_ue = {ue['ue_id']: [] for ue in batch}
            for link in traced['links']:
                by_ue[link['ue_id']].append(link)
            for ue in batch:
                r, s = link_metrics(by_ue[ue['ue_id']], rus, radio)
                rsrp.append(r); sinr.append(s)
        result = {**grid, 'engine': 'sionna-rt', 'version': '2.0.1', 'rsrp_dbm': rsrp, 'sinr_db': sinr,
                  'sampling': 'PathSolver grid centers; sum_abs_cir_squared', 'cache_hit': False}
        self.cache[key] = result
        while len(self.cache) > 4: self.cache.popitem(last=False)
        return result
