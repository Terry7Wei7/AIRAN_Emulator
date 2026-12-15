from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from pm import Store
from netconf.pm_control import capture, merge_checkpoint, NS
from sftp_delivery import delivery_config, send_pending


class DeliveryTests(unittest.TestCase):
    def test_waits_for_netconf_and_retries_failed_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); store=Store(root/'journal.sqlite')
            path=root/'report.xml';path.write_text('<pm/>')
            store.db.execute('INSERT INTO files VALUES(?,?,?,?,?,?)',('report.xml','job',str(path),'',0,1));store.db.commit()
            config={'PM_SFTP_HOST':'host','PM_SFTP_USER':'user','PM_SFTP_PASSWORD':'secret','PM_DATA_DIR':directory}
            with patch('sftp_delivery.upload') as upload:
                self.assertEqual('waiting-netconf',send_pending(store,config,root));upload.assert_not_called()
                (root/'netconf-connected').touch()
                upload.side_effect=OSError('connection failed')
                send_pending(store,config,root)
                self.assertEqual(0,store.db.execute('SELECT sent FROM files').fetchone()[0])
                upload.side_effect=None
                send_pending(store,config,root)
                self.assertEqual(1,store.db.execute('SELECT sent FROM files').fetchone()[0])
            store.db.close()

    def test_netconf_override_persistence_and_no_password_logging(self):
        with tempfile.TemporaryDirectory() as directory:
            xml=f'<ME xmlns="urn:3gpp:tsg:sa5:nrm:ngran"><SMO xmlns="{NS}"><PMControl><pMServerIpAddress>example</pMServerIpAddress><pMServerPort>2222</pMServerPort><pMServerUser>u</pMServerUser><pMServerPassword>secret-test</pMServerPassword><pMServerPath>/incoming</pMServerPath></PMControl></SMO></ME>'
            with self.assertLogs(level='INFO') as logs:capture(xml,directory)
            self.assertNotIn('secret-test',''.join(logs.output))
            self.assertEqual(0,(Path(directory)/'sftp-config.json').stat().st_mode & 0o077)
            self.assertEqual(2222,delivery_config({},directory)['port'])
            (Path(directory)/'pm-control.xml').write_text(xml)
            self.assertIn(b'PMControl',merge_checkpoint(b'<ME xmlns="urn:3gpp:tsg:sa5:nrm:ngran"/>',directory))
            capture('<ME/>',directory)
            self.assertFalse((Path(directory)/'sftp-config.json').exists())


if __name__ == '__main__':unittest.main()
