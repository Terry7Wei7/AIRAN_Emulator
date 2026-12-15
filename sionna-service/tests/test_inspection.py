import math
import unittest
from engine import SionnaEngine, antenna_orientation
from inspection import InspectionCalculator, analyze_links
from coverage import CoverageCalculator


def request():
    return {'topology': {'meta': {'carrier': {'frequency': '4850 MHz'}, 'area': {'width_m': 40, 'height_m': 20}},
            'ru_list': [{'ru_id': 'RU1', 'tx_power_dbm': 30, 'position': {'x_m': 2, 'y_m': 5, 'height_m': 3},
                         'antenna': {'pattern': 'tr38901', 'azimuth_deg': 0, 'tilt_deg': 0, 'gain_dbi': 10}}],
            'ue_list': [{'ue_id': 'UE1', 'position': {'x_m': 22, 'y_m': 5, 'height_m': 1.5}}], 'topology': {'walls': []}},
            'ue_id': 'UE1', 'radio': {'n_prb': 273, 'scs_khz': 30, 'noise_figure_db': 7, 'tx_power_dbm': 30}}


class AnalysisTest(unittest.TestCase):
    def test_rank_only_same_frequency_and_preserve_serving(self):
        rus = {f'RU{i}': {'tx_power_dbm': 30} for i in range(1, 5)}
        links = [{'ru_id': f'RU{i}', 'channel_gain_db': gain, 'path_count': 1, 'frequency_hz': f}
                 for i, gain, f in [(1, -70, 4.85e9), (2, -75, 4.85e9), (3, -85, 4.85e9), (4, -60, 5e9)]]
        result = analyze_links(links, rus, request()['radio'], 'RU1')
        self.assertEqual('RU1', result['serving_ru_id'])
        self.assertEqual(['RU2', 'RU3', 'RU4'], [row['ru_id'] for row in result['ranking']])
        self.assertAlmostEqual(1000/11, result['ranking'][0]['share_pct'])
        self.assertFalse(result['ranking'][2]['cochannel']); self.assertIsNone(result['ranking'][2]['rank'])
        self.assertAlmostEqual(30-10*math.log10(273)-75+10*math.log10(.5), result['ranking'][0]['interference_dbm'])
        after = analyze_links([links[0], links[2], links[3]], rus, request()['radio'], 'RU1')
        self.assertGreater(after['sinr_db'], result['sinr_db']); self.assertLess(after['interference_dbm'], result['interference_dbm'])
        self.assertEqual('RU4', analyze_links(links, rus, request()['radio'])['serving_ru_id'])

    def test_orientation_units_and_bad_tilt(self):
        actual = antenna_orientation({'antenna': {'azimuth_deg': 90, 'tilt_deg': 30}})
        self.assertAlmostEqual(math.pi/2, actual[0]); self.assertAlmostEqual(math.pi/6, actual[1])
        with self.assertRaises(ValueError): antenna_orientation({'antenna': {'tilt_deg': 91}})


class ActualInspectionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = SionnaEngine(); cls.inspector = InspectionCalculator(cls.engine)

    def test_path_vertices_delays_and_wall_interactions_are_real(self):
        r = request(); result = self.inspector.compute(r)
        kinds = {path['kind'] for path in result['paths']}
        self.assertIn('los', kinds); self.assertIn('reflection', kinds)
        for path in result['paths']:
            self.assertEqual([2, 5, 3], path['points'][0]); self.assertEqual([22, 5, 1.5], path['points'][-1])
            self.assertGreater(path['delay_ns'], 0); self.assertEqual(len(path['interactions'])+2, len(path['points']))
        r['topology']['topology']['walls'] = [{'x1_m': 10, 'y1_m': 0, 'x2_m': 10, 'y2_m': 20, 'height_m': 4, 'material': 'concrete', 'thickness_m': .2}]
        blocked = self.inspector.compute(r)
        self.assertTrue(any('refraction' in path['interactions'] for path in blocked['paths']))
        self.assertLess(blocked['analysis']['signal_dbm'], result['analysis']['signal_dbm'])

    def test_azimuth_tilt_and_heatmap_normalization(self):
        r = request(); front = self.inspector.compute(r)['links'][0]['channel_gain_db']
        r['topology']['ru_list'][0]['antenna']['azimuth_deg'] = 180
        back = self.inspector.compute(r)['links'][0]['channel_gain_db']; self.assertGreater(front-back, 25)
        r['topology']['ru_list'][0]['antenna']['azimuth_deg'] = 0
        r['topology']['ru_list'][0]['antenna']['tilt_deg'] = 70
        self.assertLess(self.inspector.compute(r)['links'][0]['channel_gain_db'], front-8)
        r['topology']['ru_list'][0]['antenna']['pattern'] = 'iso'
        iso = self.inspector.compute(r)['links'][0]['channel_gain_db']; self.assertLess(abs(iso-front), 2)
        c = CoverageCalculator(self.engine); r = request(); r['cell_size_m'] = 10
        a = c.compute(r); r['topology']['ru_list'][0]['antenna']['azimuth_deg'] = 180
        b = c.compute(r); self.assertFalse(b['cache_hit']); self.assertGreater(a['rsrp_dbm'][2]-b['rsrp_dbm'][2], 15)

    def test_mixed_patterns_and_before_after_ru_off(self):
        r = request(); r['topology']['ue_list'][0]['serving_ru_id'] = 'RU1'
        r['topology']['ru_list'].append({'ru_id': 'RU2', 'frequency': '4850 MHz', 'tx_power_dbm': 30,
            'position': {'x_m': 30, 'y_m': 5, 'height_m': 3}, 'antenna': {'pattern': 'iso'}})
        before = self.inspector.compute(r); self.assertEqual(2, len(before['links']))
        self.assertEqual('RU2', before['analysis']['ranking'][0]['ru_id'])
        r['topology']['ru_list'][1]['enabled'] = False
        after = self.inspector.compute(r); self.assertIsNone(after['analysis']['interference_dbm'])
        self.assertGreater(after['analysis']['sinr_db'], before['analysis']['sinr_db'])
        r['topology']['ru_list'][0]['enabled'] = False
        none = self.inspector.compute(r); self.assertEqual([], none['paths']); self.assertIsNone(none['analysis']['serving_ru_id'])


if __name__ == '__main__': unittest.main()
