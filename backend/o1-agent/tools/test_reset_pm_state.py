import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from pm import Store
from tools.reset_pm_state import reset

class ResetTest(unittest.TestCase):
    def test_archives_before_reset_and_preserves_configuration_and_cursor(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);out=root/'files';out.mkdir()
            (out/'old.xml').write_text('old');(root/'pm-control.xml').write_text('keep')
            store=Store(root/'pm.sqlite')
            store.write('journal_cursor',100);store.write('journal_run','run')
            store.write('journal_initial_jobs',['default-pm'])
            store.db.execute('INSERT INTO files VALUES(?,?,?,?,?,?)',('old.xml','default-pm',str(out/'old.xml'),'',0,0));store.db.commit()
            store.db.close()
            result=reset(root,[{'id':'default-pm','admin':'UNLOCKED','report':60}],now=13)
            self.assertEqual(result['archivedFiles'],1)
            self.assertFalse((out/'old.xml').exists())
            self.assertEqual((Path(result['backup'])/'files/old.xml').read_text(),'old')
            self.assertEqual((root/'pm-control.xml').read_text(),'keep')
            with sqlite3.connect(Path(result['backup'])/'pm.sqlite') as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM files').fetchone()[0],1)
            store=Store(root/'pm.sqlite')
            self.assertEqual(store.read('journal_cursor'),100)
            self.assertEqual(store.read('journal_run'),'run')
            self.assertEqual(store.read('journal_initial_jobs'),[])
            self.assertEqual(store.read('job:default-pm')['start'],120)
            self.assertEqual(store.db.execute('SELECT COUNT(*) FROM files').fetchone()[0],0)
            store.db.close()

    def test_reload_journal_clears_cursor_only_when_explicit(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);store=Store(root/'pm.sqlite')
            store.write('journal_cursor',99);store.write('journal_run','run')
            store.db.close()
            reset(root,[],now=13,reload_journal=True)
            store=Store(root/'pm.sqlite')
            self.assertEqual(store.read('journal_cursor'),0)
            self.assertEqual(store.read('journal_run'),'run')
            store.db.close()
