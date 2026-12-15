import unittest
from datetime import datetime,timezone,timedelta
from pm_time import sample_timestamp
class TimestampTest(unittest.TestCase):
    def test_canonical_epoch_overrides_legacy_wall_time_without_double_offset(self):
        expected=datetime(2026,12,7,9,0,tzinfo=timezone.utc)
        row={'recorded_at_epoch_ms':str(int(expected.timestamp()*1000)), 'recorded_at':datetime(2026,12,7,1,0)}
        self.assertEqual(sample_timestamp(row,28800),expected)
    def test_known_legacy_correction_is_opt_in(self):
        row={'recorded_at':datetime(2026,12,7,1,0)}
        self.assertEqual(sample_timestamp(row).hour,1)
        self.assertEqual(sample_timestamp(row,28800).hour,9)
    def test_aware_timestamps_keep_their_instant(self):
        row={'recorded_at':datetime(2026,12,7,17,0,tzinfo=timezone(timedelta(hours=8)))}
        self.assertEqual(sample_timestamp(row,28800),datetime(2026,12,7,9,0,tzinfo=timezone.utc))
    def test_invalid_epoch_is_rejected_without_silent_fallback(self):
        for value in ['NaN','inf','invalid',-1]:
            with self.assertRaises(ValueError):sample_timestamp({'recorded_at_epoch_ms':value})

class JournalTimestampTest(unittest.TestCase):
    def test_store_keeps_aware_sample_instant(self):
        import tempfile
        from pathlib import Path
        from pm import Store
        with tempfile.TemporaryDirectory() as directory:
            store=Store(Path(directory)/'pm.sqlite')
            value=datetime(2026,12,7,17,0,tzinfo=timezone(timedelta(hours=8)))
            store.journal_sample('run',{'id':1,'tick':0,'recorded_at':value,'cells':{}})
            self.assertEqual(store.db.execute('select t from samples').fetchone()[0],datetime(2026,12,7,9,0,tzinfo=timezone.utc).timestamp())
            store.db.close()
