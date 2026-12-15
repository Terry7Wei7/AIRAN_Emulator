import json
import unittest
from unittest.mock import patch
from agent import snapshot, upload


class ExportTest(unittest.TestCase):
    def test_only_target_ru_and_serving_ues_are_exported(self):
        row = dict(tick=7, updated_at="now", simulation_json=json.dumps({
            "rus": [{"id": "RU1", "gnb_id": 610}, {"id": "RU2", "gnb_id": 610}, {"id": "RU3", "gnb_id": 620}],
            "ues": [{"id": "UE1", "servingRuId": "RU1"},
                    {"id": "UE2", "serving_ru_id": "RU2"}, {"id": "UE3", "servingRuId": "RU3"}]}))
        result = snapshot(row, 18, 610, {"RU1", "RU2"})
        self.assertEqual([r["id"] for r in result["rus"]], ["RU1", "RU2"])
        self.assertEqual([u["id"] for u in result["ues"]], ["UE1", "UE2"])
        self.assertIsNone(snapshot(row, 18, 620, {"RU1", "RU2"}))

    @patch("agent.ftplib.FTP")
    def test_upload_uses_temporary_file_then_rename(self, factory):
        ftp = factory.return_value.__enter__.return_value
        payload = {"scene_id": 18, "gnb_id": 610, "tick": 1}
        filename = upload(payload, dict(FTP_HOST="host", FTP_USER="user",
                                      FTP_PASSWORD="password", FTP_DIRECTORY="/pm"))
        self.assertEqual(ftp.storbinary.call_args.args[0], "STOR " + filename + ".part")
        ftp.rename.assert_called_once_with(filename + ".part", filename)
        ftp.storbinary.side_effect = OSError("offline")
        with self.assertRaises(OSError):
            upload(payload, dict(FTP_HOST="host", FTP_USER="user", FTP_PASSWORD="p", FTP_DIRECTORY="/pm"))

class HttpTest(unittest.TestCase):
    def setUp(self):
        from http.server import ThreadingHTTPServer
        from threading import Thread
        from agent import handler
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler({
            "MGMT_USER": "admin", "MGMT_PASSWORD": "test", "GNB_ID": "610",
            "SCENE_ID": "19", "RU_IDS": '["RU1","RU2"]'}))
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, path, authorized=False):
        import http.client
        client = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=2)
        try:
            headers = {"Authorization": "Basic YWRtaW46dGVzdA=="} if authorized else {}
            client.request("GET", path, headers=headers)
            response = client.getresponse()
            return response.status, json.loads(response.read())
        finally:
            client.close()

    def test_health_and_auth(self):
        self.assertEqual(self.request("/health")[0], 200)
        self.assertEqual(self.request("/api/status")[0], 401)
        status, data = self.request("/api/status", True)
        self.assertEqual(status, 200)
        self.assertEqual(data["ru_ids"], ["RU1", "RU2"])
        self.assertFalse(data["ftp_configured"])

    @patch("agent.read_snapshot")
    def test_pm_success_absent_and_db_failure(self, reader):
        reader.return_value = {"gnb_id": 610, "tick": 9}
        self.assertEqual(self.request("/api/pm/latest", True), (200, reader.return_value))
        reader.return_value = None
        self.assertEqual(self.request("/api/pm/latest", True)[0], 404)
        reader.side_effect = OSError("secret details")
        status, data = self.request("/api/pm/latest", True)
        self.assertEqual(status, 503)
        self.assertNotIn("secret", json.dumps(data))
