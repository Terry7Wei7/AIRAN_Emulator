"""Actual Sionna RT adapter. Coordinates are metres, Z is height.

Walls are single vertical mesh surfaces with electromagnetic slab thickness;
extruding both faces would incorrectly apply slab transmission twice.
"""
import math
import os
import tempfile
from pathlib import Path


def wall_mesh(wall):
    coords = [float(wall[k]) for k in ('x1_m', 'y1_m', 'x2_m', 'y2_m')]
    if not all(math.isfinite(x) for x in coords):
        raise ValueError('Wall coordinates must be finite')
    x1, y1, x2, y2 = coords
    if math.hypot(x2-x1, y2-y1) < 1e-6:
        return None
    height = float(wall.get('height_m') or 3)
    thickness = float(wall.get('thickness_m') or .2)
    if not 0 < height <= 100 or not 0 < thickness <= 10:
        raise ValueError('Wall dimensions out of range')
    return f'v {x1} {y1} 0\nv {x2} {y2} 0\nv {x2} {y2} {height}\nv {x1} {y1} {height}\nf 1 2 3\nf 1 3 4\n'


def frequency_hz(value):
    import re
    match = re.fullmatch(r'([0-9]+(?:\.[0-9]+)?)\s*(MHz|GHz)', value.strip(), re.I)
    if not match:
        raise ValueError('Frequency must include MHz/GHz')
    frequency = float(match[1]) * (1e9 if match[2].lower() == 'ghz' else 1e6)
    if not 1e8 <= frequency <= 1e11:
        raise ValueError('Frequency out of range')
    return frequency


def position(device, default_height):
    p = device['position']
    values = [float(p['x_m']), float(p['y_m']), float(p.get('height_m') or default_height)]
    if not all(math.isfinite(v) and abs(v) < 100000 for v in values) or values[2] <= 0:
        raise ValueError('Invalid device position')
    return values


def antenna_pattern(ru):
    antenna = ru.get('antenna') or {}
    pattern = antenna.get('pattern') or ('tr38901' if antenna else 'iso')
    if pattern not in ('iso', 'tr38901'):
        raise ValueError('Unsupported antenna pattern')
    return pattern


def antenna_orientation(ru):
    antenna = ru.get('antenna') or {}
    azimuth = float(antenna.get('azimuth_deg') or 0)
    tilt = float(antenna.get('tilt_deg') or 0)
    if not math.isfinite(azimuth) or not math.isfinite(tilt) or not -90 <= tilt <= 90:
        raise ValueError('Invalid azimuth or downtilt')
    # Sionna +X boresight; positive rotation about Y tips +X down toward -Z.
    return [math.radians(azimuth % 360), math.radians(tilt), 0]


def path_kind(interactions):
    kinds = set(interactions)
    if not kinds: return 'los'
    if kinds == {'reflection'}: return 'reflection'
    if kinds == {'refraction'}: return 'refraction'
    return 'mixed'


class SionnaEngine:
    def __init__(self):
        # LLVM CPU works without a CUDA GPU; environment can opt into CUDA.
        import mitsuba as mi
        mi.set_variant(os.getenv('SIONNA_VARIANT', 'llvm_ad_mono_polarized'))
        from sionna import rt
        import numpy as np
        self.rt, self.np = rt, np
        self.solver = rt.PathSolver()
        self.max_depth = min(6, max(1, int(os.getenv('SIONNA_MAX_DEPTH', '3'))))
        self.samples = min(1000000, max(1000, int(os.getenv('SIONNA_SAMPLES', '10000'))))

    def compute(self, data, include_paths=False):
        rt, np = self.rt, self.np
        rus = [r for r in data.get('ru_list', []) if r.get('enabled') is not False]
        ues = [u for u in data.get('ue_list', []) if u.get('active') is not False]
        walls = (data.get('topology') or {}).get('walls') or []
        if len(rus) > 64 or len(ues) > 512 or len(walls) > 1000:
            raise ValueError('Scene exceeds supported limits (64 RU / 512 UE / 1000 walls)')
        result = []
        displayed_paths = []
        if not rus or not ues:
            return {'links': result, 'engine': 'sionna-rt', 'version': rt.__version__ if hasattr(rt, '__version__') else '2.0.1'}
        default_frequency = data['meta']['carrier']['frequency']
        # One solver invocation per carrier; all co-frequency RUs share one scene.
        groups = {(frequency_hz(r.get('frequency') or default_frequency), antenna_pattern(r)) for r in rus}
        with tempfile.TemporaryDirectory(prefix='airan-rt-') as directory:
            for frequency, pattern in sorted(groups):
                scene = rt.load_scene()
                scene.frequency = frequency
                scene.tx_array = rt.PlanarArray(num_rows=1, num_cols=1, pattern=pattern, polarization='V')
                scene.rx_array = rt.PlanarArray(num_rows=1, num_cols=1, pattern='iso', polarization='V')
                objects = []
                for i, wall in enumerate(walls):
                    mesh = wall_mesh(wall)
                    if mesh is None:
                        continue
                    path = Path(directory) / f'wall-{i}.obj'
                    path.write_text(mesh)
                    # Silicate partition: plasterboard surrogate, not calibrated calcium silicate.
                    material = rt.ITURadioMaterial(name=f'mat-{i}', itu_type='concrete' if wall.get('material') == 'concrete' else 'plasterboard', thickness=float(wall.get('thickness_m') or .2))
                    objects.append(rt.SceneObject(fname=str(path), name=f'wall-{i}', radio_material=material))
                area = data.get('meta', {}).get('area') or {}
                if area.get('width_m') and area.get('height_m'):
                    width, depth = float(area['width_m']), float(area['height_m'])
                    if not all(math.isfinite(v) and 0 < v < 100000 for v in (width, depth)):
                        raise ValueError('Invalid floor dimensions')
                    floor = Path(directory) / 'floor.obj'
                    floor.write_text(f'v 0 0 0\nv {width} 0 0\nv {width} {depth} 0\nv 0 {depth} 0\nf 1 2 3\nf 1 3 4\n')
                    objects.append(rt.SceneObject(fname=str(floor), name='floor', radio_material=rt.ITURadioMaterial(name='floor-material', itu_type='concrete', thickness=.2)))
                if objects:
                    scene.edit(add=objects)
                transmitters = [r for r in rus if frequency_hz(r.get('frequency') or default_frequency) == frequency and antenna_pattern(r) == pattern]
                for i, ru in enumerate(transmitters):
                    scene.add(rt.Transmitter(name=f'tx-{i}', position=position(ru, 5), orientation=antenna_orientation(ru)))
                for i, ue in enumerate(ues):
                    scene.add(rt.Receiver(name=f'rx-{i}', position=position(ue, 1.5)))
                paths = self.solver(scene, max_depth=self.max_depth, samples_per_src=self.samples,
                                    los=True, specular_reflection=True, refraction=True, seed=42)
                coefficients, _ = paths.cir(out_type='numpy', normalize_delays=False)
                # [rx, rx_ant, tx, tx_ant, path, time]. Single isotropic antenna/time sample.
                power = np.abs(coefficients[:, 0, :, 0, :, 0]) ** 2
                # Built-in TR38901 peaks at +8 dBi. Keep only its directional shape;
                # Java / coverage add the user's configured RU gain exactly once.
                if pattern == 'tr38901': power = power / (10 ** .8)
                if include_paths:
                    vertices = np.asarray(paths.vertices)
                    interactions = np.asarray(paths.interactions)
                    delays = np.asarray(paths.tau)

                for ui, ue in enumerate(ues):
                    for ri, ru in enumerate(transmitters):
                        gains = power[ui, ri]
                        gain = float(np.sum(gains))
                        gain_db = 10 * math.log10(max(gain, 1e-30))
                        result.append({'ue_id': ue['ue_id'], 'ru_id': ru['ru_id'],
                                       'channel_gain_db': gain_db, 'path_count': int(np.count_nonzero(gains)),
                                       'frequency_hz': frequency})
                        if include_paths:
                            for pi in np.argsort(gains)[::-1][:8]:
                                if gains[pi] <= 0: continue
                                events, points = [], [position(ru, 5)]
                                for depth in range(interactions.shape[0]):
                                    event = int(interactions[depth, ui, ri, pi])
                                    if not event: continue
                                    events.append({1: 'reflection', 2: 'diffuse', 4: 'refraction', 8: 'diffraction'}.get(event, 'mixed'))
                                    points.append(vertices[depth, ui, ri, pi].tolist())
                                points.append(position(ue, 1.5))
                                delay = float(delays[ui, ri, pi] if delays.ndim == 3 else delays[ui, 0, ri, 0, pi])
                                if not np.isfinite(points).all() or not math.isfinite(delay): continue
                                displayed_paths.append({'ue_id': ue['ue_id'], 'ru_id': ru['ru_id'], 'path_index': int(pi),
                                    'kind': path_kind(events), 'interactions': events, 'points': points,
                                    'channel_gain_db': 10 * math.log10(float(gains[pi])), 'delay_ns': delay * 1e9})

        return {'links': result, **({'paths': displayed_paths} if include_paths else {}), 'engine': 'sionna-rt', 'version': '2.0.1',
                'settings': {'max_depth': self.max_depth, 'samples_per_src': self.samples,
                             'gain_definition': 'sum_abs_cir_squared', 'seed': 42,
                             'partition_material': 'ITU plasterboard surrogate', 'antenna_gain': 'unit-peak pattern; configured gain applied by KPI layer'}}
