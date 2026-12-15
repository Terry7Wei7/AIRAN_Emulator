import copy
import math
import unittest
from engine import SionnaEngine, wall_mesh, frequency_hz


def scene():
    return {'meta': {'carrier': {'frequency': '4850 MHz'}},
            'ru_list': [{'ru_id': 'RU1', 'position': {'x_m': 0, 'y_m': 0, 'height_m': 3}}],
            'ue_list': [{'ue_id': 'UE1', 'position': {'x_m': 20, 'y_m': 0, 'height_m': 1.5}}],
            'topology': {'walls': []}}


def wall(height=4, thickness=.2, material='concrete'):
    return {'x1_m': 10, 'y1_m': -5, 'x2_m': 10, 'y2_m': 5,
            'height_m': height, 'thickness_m': thickness, 'material': material}


class GeometryTest(unittest.TestCase):
    def test_dimensions_and_units(self):
        self.assertIn('v 10.0 5.0 4.0', wall_mesh(wall()))
        self.assertEqual(4.85e9, frequency_hz('4.85 GHz'))
        self.assertEqual(4.85e9, frequency_hz('4850 MHz'))
        with self.assertRaises(ValueError): frequency_hz('4850')
        with self.assertRaises(ValueError): wall_mesh(wall(-1))


class RayTracingTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = SionnaEngine()

    def gain(self, data):
        return self.engine.compute(data)['links'][0]['channel_gain_db']

    def test_los_matches_free_space_and_empty_inactive_scenes(self):
        data = scene()
        expected = -20 * math.log10(4 * math.pi * math.hypot(20, 1.5) * 4.85e9 / 299792458)
        self.assertAlmostEqual(expected, self.gain(data), delta=.05)
        data['ru_list'][0]['enabled'] = False
        self.assertEqual([], self.engine.compute(data)['links'])
        data = scene(); data['ue_list'][0]['active'] = False
        self.assertEqual([], self.engine.compute(data)['links'])

    def test_wall_material_thickness_and_height_affect_real_channel(self):
        data = scene(); open_gain = self.gain(data)
        data['topology']['walls'] = [wall()]
        blocked = self.gain(data)
        self.assertGreater(open_gain - blocked, 10)
        data['topology']['walls'] = [wall(height=1)]
        self.assertAlmostEqual(open_gain, self.gain(data), delta=.1)
        data['topology']['walls'] = [wall(thickness=.4)]
        self.assertLess(self.gain(data), blocked)
        data['topology']['walls'] = [wall(material='calcium_silicate')]
        self.assertGreater(self.gain(data), blocked)

    def test_multiple_devices_and_carriers_keep_link_ids_aligned(self):
        data = scene()
        data['ru_list'].append({'ru_id': 'RU2', 'frequency': '5000 MHz', 'position': {'x_m': 80, 'y_m': 0, 'height_m': 3}})
        data['ue_list'].append({'ue_id': 'UE2', 'position': {'x_m': 60, 'y_m': 0, 'height_m': 1.5}})
        links = self.engine.compute(data)['links']
        keyed = {(row['ue_id'], row['ru_id']): row for row in links}
        self.assertEqual(4, len(keyed))
        self.assertGreater(keyed['UE1', 'RU1']['channel_gain_db'], keyed['UE2', 'RU1']['channel_gain_db'])
        self.assertGreater(keyed['UE2', 'RU2']['channel_gain_db'], keyed['UE1', 'RU2']['channel_gain_db'])
        self.assertEqual(5e9, keyed['UE1', 'RU2']['frequency_hz'])

    def test_floor_can_contribute_additional_paths(self):
        data = scene()
        data['ru_list'][0]['position']['y_m'] = 5
        data['ue_list'][0]['position']['y_m'] = 5
        data['meta']['area'] = {'width_m': 100, 'height_m': 60}
        result = self.engine.compute(data)['links'][0]
        self.assertGreaterEqual(result['path_count'], 1)
        self.assertTrue(math.isfinite(result['channel_gain_db']))


if __name__ == '__main__':
    unittest.main()
