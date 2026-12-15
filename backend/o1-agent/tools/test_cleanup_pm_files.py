import os
from pathlib import Path
import tempfile
import unittest
from cleanup_pm_files import cleanup, measurement_end


class CleanupPMTest(unittest.TestCase):
    def test_keeps_measurement_newest_even_when_old_backlog_arrives_later(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            old = root / 'pm-gnb-610-default-pm-legacy-1794995791-1794995851-2325a82b.xml'
            old.write_text('old')
            newer = root / 'A20261202.0351+0000-0352+0000_610-cu.xml'
            newer.write_text('new')
            os.utime(newer, (0, 0))
            self.assertEqual(cleanup(root, keep=1)['removed'], 1)
            self.assertTrue(newer.exists())
            self.assertFalse(old.exists())

    def test_preserves_non_pm_files_partial_uploads_symlinks_and_subdirectories(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ('config.json', 'batch_import.sh', 'other.xml', 'A20261202.0351+0000-0352+0000_610-cu.xml.part'):
                (root / name).write_text('keep')
            (root / 'log').mkdir()
            link = root / 'A20261202.0350+0000-0351+0000_510-cu.xml'
            link.symlink_to(root / 'config.json')
            for index in range(25):
                (root / f'A20261202.03{index:02d}+0000-03{index+1:02d}+0000_610-cu.xml').write_text('pm')
            result = cleanup(root)
            self.assertEqual(result['kept'], 20)
            self.assertEqual(result['removed'], 5)
            self.assertTrue(link.is_symlink())
            self.assertTrue((root / 'config.json').exists())
            self.assertTrue((root / 'log').is_dir())
            self.assertTrue((root / 'other.xml').exists())

    def test_preview_does_not_delete_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for suffix in ('cu', 'du1'):
                (root / f'A20261202.0351+0000-0352+0000_610-{suffix}.xml').write_text('pm')
            cleanup(root, keep=1, dry_run=True)
            self.assertEqual(len(list(root.iterdir())), 2)

    def test_midnight_rollover_and_invalid_date(self):
        self.assertGreater(measurement_end('A20261202.2359+0000-0000+0000_510-du1.xml'),
                           measurement_end('A20261202.2358+0000-2359+0000_510-cu.xml'))
        self.assertIsNone(measurement_end('A20261302.0351+0000-0352+0000_510-cu.xml'))


if __name__ == '__main__':
    unittest.main()
