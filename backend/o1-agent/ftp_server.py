"""Inbound FTP for SMO, jailed to this agent's PM files (not its journal/DB)."""
import logging
import os
from pathlib import Path
from pyftpdlib.authorizers import DummyAuthorizer
from pyftpdlib.handlers import FTPHandler
from pyftpdlib.servers import FTPServer


def create_server(config, address=('0.0.0.0', 2121)):
    user = config.get('FTP_SERVER_USER', '')
    password = config.get('FTP_SERVER_PASSWORD', '')
    if not user or not password:
        raise ValueError('FTP_SERVER_USER and FTP_SERVER_PASSWORD are required')
    ports = [int(p) for p in config['FTP_SERVER_PASSIVE_PORTS'].split(',')]
    if not ports or any(p < 1024 or p > 65535 for p in ports):
        raise ValueError('Invalid FTP passive ports')
    home = Path(config.get('PM_DATA_DIR', '/var/lib/o1')) / 'files'
    home.mkdir(parents=True, exist_ok=True)
    authorizer = DummyAuthorizer()
    authorizer.add_user(user, password, str(home), perm='elradfmwMT')

    class Handler(FTPHandler):
        # Active FTP and foreign data addresses are deliberately disabled.
        def ftp_PORT(self, line):
            self.respond('502 Use passive FTP (PASV/EPSV).')

        def ftp_EPRT(self, line):
            self.respond('502 Use passive FTP (PASV/EPSV).')

    Handler.authorizer = authorizer
    Handler.passive_ports = ports
    Handler.masquerade_address = config['FTP_SERVER_PUBLIC_HOST']
    Handler.permit_foreign_addresses = False
    Handler.banner = 'RAN Emulator O1 PM FTP'
    server = FTPServer(address, Handler)
    server.max_cons = 32
    server.max_cons_per_ip = 8
    return server


def main():
    logging.basicConfig(level=logging.INFO)
    server = create_server(os.environ)
    logging.info('O1 inbound FTP ready on :2121; PM directory exposed as /; passive ports=%s',
                 os.environ['FTP_SERVER_PASSIVE_PORTS'])
    server.serve_forever()


if __name__ == '__main__':
    main()
