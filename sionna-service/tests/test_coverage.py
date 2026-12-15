import copy
import math
import unittest
from coverage import coverage_grid, link_metrics, CoverageCalculator
from engine import SionnaEngine


def request():
    return {'topology': {'meta': {'carrier': {'frequency': '4850 MHz'}, 'area': {'width_m': 20, 'height_m': 10}},
            'ru_list': [{'ru_id': 'RU1', 'tx_power_dbm': 30, 'position': {'x_m': 2, 'y_m': 5, 'height_m': 3}}],
            'topology': {'walls': []}}, 'radio': {'n_prb': 273, 'scs_khz': 30, 'noise_figure_db': 7, 'tx_power_dbm': 30},
            'cell_size_m': 2, 'sample_height_m': 1.5}


class CoverageUnitTest(unittest.TestCase):
    def test_grid_bounds_orientation_and_limit(self):
        grid, points = coverage_grid({'width_m': 20, 'height_m': 10}, 2, 1.5)
        self.assertEqual((10, 5), (grid['columns'], grid['rows']))
        self.assertEqual({'x_m': 1, 'y_m': 1, 'height_m': 1.5}, points[0]['position'])
        self.assertEqual({'x_m': 19, 'y_m': 9, 'height_m': 1.5}, points[-1]['position'])
        _, points = coverage_grid({'width_m': 1000, 'height_m': 300}, .5, 2)
        self.assertLessEqual(len(points), 1024)
        with self.assertRaises(ValueError): coverage_grid({'width_m': 0, 'height_m': 10}, 2, 1.5)
        with self.assertRaises(ValueError): coverage_grid({'width_m': 10, 'height_m': 10}, 2, float('nan'))

    def test_prb_power_and_same_carrier_sinr_match_java_conventions(self):
        ru = {'RU1': {'tx_power_dbm': 30}, 'RU2': {'tx_power_dbm': 30}}
        a = {'ru_id': 'RU1', 'channel_gain_db': -80, 'path_count': 1, 'frequency_hz': 4.85e9}
        b = {'ru_id': 'RU2', 'channel_gain_db': -80, 'path_count': 1, 'frequency_hz': 4.85e9}
        rsrp, same = link_metrics([a, b], ru, request()['radio'])
        self.assertAlmostEqual(30 - 10*math.log10(273) - 80, rsrp)
        b['frequency_hz'] = 5e9
        _, different = link_metrics([a, b], ru, request()['radio'])
        self.assertGreater(different, same)
        a['path_count'] = 0
        self.assertEqual((None, None), link_metrics([a], ru, request()['radio']))

    def test_cache_ignores_ue_positions_and_invalidates_radio_or_geometry(self):
        class FakeEngine:
            calls = 0
            def compute(self, data):
                self.calls += 1
                return {'links': []}
        engine = FakeEngine(); c = CoverageCalculator(engine); r = request()
        self.assertFalse(c.compute(r)['cache_hit'])
        r['topology']['ue_list'] = [{'ue_id': 'UE1', 'position': {'x_m': 99}}]
        self.assertTrue(c.compute(r)['cache_hit']); self.assertEqual(1, engine.calls)
        r['topology']['ru_list'][0]['tx_power_dbm'] = 20
        self.assertFalse(c.compute(r)['cache_hit']); self.assertEqual(2, engine.calls)
        r['sample_height_m'] = 2
        self.assertFalse(c.compute(r)['cache_hit'])


class RealCoverageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.coverage = CoverageCalculator(SionnaEngine())

    def test_real_map_wall_shadow_and_all_ru_off(self):
        r = request(); open_map = self.coverage.compute(r)
        self.assertEqual(50, len(open_map['rsrp_dbm']))
        self.assertTrue(all(isinstance(value, float) for value in open_map['rsrp_dbm']))
        r['topology']['topology']['walls'] = [{'x1_m': 10, 'y1_m': 0, 'x2_m': 10, 'y2_m': 10, 'height_m': 4, 'thickness_m': .2, 'material': 'concrete'}]
        blocked = self.coverage.compute(r)
        # Row 2 col 8 is across the wall, same grid center in both maps.
        self.assertGreater(open_map['rsrp_dbm'][28] - blocked['rsrp_dbm'][28], 10)
        self.assertEqual(blocked['rows'] * blocked['columns'], len(blocked['sinr_db']))
        r['topology']['ru_list'][0]['enabled'] = False
        off = self.coverage.compute(r)
        self.assertTrue(all(value is None for value in off['rsrp_dbm']))
        self.assertTrue(all(value is None for value in off['sinr_db']))


if __name__ == '__main__': unittest.main()
