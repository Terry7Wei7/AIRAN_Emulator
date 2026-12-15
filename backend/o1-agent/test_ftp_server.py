import ftplib
import io
from pathlib import Path
import tempfile
import threading
import unittest
from ftp_server import create_server


class FtpTests(unittest.TestCase):
    def test_smo_read_write_and_jail(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'private-journal').write_text('not exposed')
            config = {'FTP_SERVER_USER': 'test', 'FTP_SERVER_PASSWORD': 'test-only',
                      'FTP_SERVER_PASSIVE_PORTS': '25001,25002,25003,25004',
                      'FTP_SERVER_PUBLIC_HOST': '127.0.0.1', 'PM_DATA_DIR': directory}
            server = create_server(config, ('127.0.0.1', 0))
            worker = threading.Thread(target=server.serve_forever, kwargs={'timeout': .05}, daemon=True)
            worker.start()
            try:
                ftp = ftplib.FTP()
                ftp.connect(*server.socket.getsockname())
                with self.assertRaises(ftplib.error_perm):
                    ftp.login('test', 'wrong')
                ftp.login('test', 'test-only')
                self.assertNotIn('private-journal', ftp.nlst())
                ftp.cwd('..')
                self.assertEqual('/', ftp.pwd())
                ftp.storbinary('STOR smo-test.xml', io.BytesIO(b'<pm/>'))
                received = io.BytesIO()
                ftp.retrbinary('RETR smo-test.xml', received.write)
                self.assertEqual(b'<pm/>', received.getvalue())
                ftp.rename('smo-test.xml', 'renamed.xml')
                ftp.delete('renamed.xml')
                self.assertFalse(Path(directory, 'files/renamed.xml').exists())
                with self.assertRaises(ftplib.error_perm):
                    ftp.retrbinary('RETR ../private-journal', lambda _: None)
                ftp.quit()
            finally:
                server.close_all()
                worker.join(timeout=3)


if __name__ == '__main__':
    unittest.main()
