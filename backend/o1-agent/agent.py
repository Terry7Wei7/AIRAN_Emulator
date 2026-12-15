"""Per-gNB simulation snapshot exporter (JSON PM prototype, not 3GPP XML)."""
import ftplib
import io
import json
import logging
import os
import time
from datetime import datetime, timezone


def field(row, *names):
    return next((row[name] for name in names if row.get(name) is not None), None)


def snapshot(row, scene_id, gnb_id, ru_ids):
    data = json.loads(row["simulation_json"])
    rus = [r for r in data.get("rus", [])
           if str(field(r, "id", "ruId", "ru_id")) in ru_ids and str(field(r, "gnb_id", "gnbId")) == str(gnb_id)]
    serving_ids = {str(field(r, "id", "ruId", "ru_id")) for r in rus}
    ues = [u for u in data.get("ues", [])
           if str(field(u, "servingRuId", "serving_ru_id", "servingRu")) in serving_ids]
    if not rus:
        return None  # Never upload an unfiltered scene if the RU cannot be matched.
    return {"format": "airan-o1-pm-json-v1", "scene_id": scene_id,
            "gnb_id": gnb_id, "ru_ids": sorted(serving_ids), "tick": row["tick"],
            "updated_at": str(row["updated_at"]), "rus": rus, "ues": ues,
            "pm_run_id": data.get("pm_run_id"), "pm": data.get("pm")}


def upload(payload, config):
    safe_gnb = str(int(payload["gnb_id"]))
    filename = (f'pm-scene-{payload["scene_id"]}-gnb-{safe_gnb}-'
                f'{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}.json')
    content = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
    with ftplib.FTP(timeout=15) as ftp:
        ftp.connect(config["FTP_HOST"], int(config.get("FTP_PORT", "21")))
        ftp.login(config["FTP_USER"], config["FTP_PASSWORD"])
        ftp.set_pasv(True)
        ftp.cwd(config["FTP_DIRECTORY"])
        ftp.storbinary("STOR " + filename + ".part", io.BytesIO(content))
        ftp.rename(filename + ".part", filename)
    return filename


def read_snapshot(config):
    import pymysql
    with pymysql.connect(host=config["DB_HOST"], port=int(config.get("DB_PORT", "3306")),
                         user=config["DB_USER"], password=config["DB_PASSWORD"],
                         database=config.get("DB_NAME", "oran_twin_shared"), charset="utf8mb4",
                         connect_timeout=5, read_timeout=5, init_command="SET time_zone='+00:00'",
                         cursorclass=pymysql.cursors.DictCursor) as db:
        with db.cursor() as cursor:
            cursor.execute("SELECT tick, simulation_json, updated_at FROM simulation_state WHERE scene_id=%s", (int(config["SCENE_ID"]),))
            row = cursor.fetchone()
    return snapshot(row, int(config["SCENE_ID"]), int(config["GNB_ID"]), set(json.loads(config["RU_IDS"]))) if row else None


def read_pm_samples(config, run_id, after_id=0):
    import pymysql
    with pymysql.connect(host=config["DB_HOST"], port=int(config.get("DB_PORT", "3306")),
                         user=config["DB_USER"], password=config["DB_PASSWORD"],
                         database=config.get("DB_NAME", "oran_twin_shared"), charset="utf8mb4",
                         connect_timeout=5, read_timeout=10, init_command="SET time_zone='+00:00'",
                         cursorclass=pymysql.cursors.DictCursor) as db:
        with db.cursor() as cursor:
            cursor.execute("SELECT id, tick, recorded_at, cells_json, "
                           "JSON_UNQUOTE(JSON_EXTRACT(runtime_json, '$.pm.recordedAtEpochMs')) AS recorded_at_epoch_ms FROM pm_tick_sample "
                           "WHERE scene_id=%s AND run_id=%s AND id>%s ORDER BY id LIMIT 1000",
                           (int(config['SCENE_ID']), run_id, after_id))
            rows = cursor.fetchall()
    allowed = set(json.loads(config['RU_IDS']))
    from pm_time import sample_timestamp
    offset = int(config.get('PM_LEGACY_TIMESTAMP_OFFSET_SECONDS', '0'))
    for row in rows:
        row['recorded_at'] = sample_timestamp(row, offset)
        row['cells'] = {rid: c for rid, c in json.loads(row.pop('cells_json')).items()
                        if rid in allowed and str(c.get('gnb_id')) == str(config['GNB_ID'])}
    return rows


def handler(config):
    import base64
    import hmac
    from http.server import BaseHTTPRequestHandler

    class Handler(BaseHTTPRequestHandler):
        def send_json(self, status, value):
            body = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            if status == 401:
                self.send_header("WWW-Authenticate", 'Basic realm="O1"')
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/health":
                return self.send_json(200, {"status": "up"})
            if not config.get("MGMT_USER") or not config.get("MGMT_PASSWORD"):
                return self.send_json(503, {"error": "Management credentials not configured"})
            expected = "Basic " + base64.b64encode((config["MGMT_USER"] + ":" + config["MGMT_PASSWORD"]).encode()).decode()
            if not hmac.compare_digest(self.headers.get("Authorization", ""), expected):
                return self.send_json(401, {"error": "Authentication required"})
            if self.path == "/api/status":
                return self.send_json(200, {"gnb_id": int(config["GNB_ID"]),
                    "scene_id": int(config["SCENE_ID"]), "ru_ids": json.loads(config["RU_IDS"]),
                    "ftp_configured": bool(config.get("FTP_USER") and config.get("FTP_PASSWORD"))})
            if self.path == "/api/pm/latest":
                try:
                    data = read_snapshot(config)
                    return self.send_json(200 if data else 404, data or {"error": "No matching simulation snapshot"})
                except Exception:
                    return self.send_json(503, {"error": "Simulation database unavailable"})
            if self.path in ("/api/pm/files", "/api/pm/counters") or self.path.startswith("/api/pm/files/"):
                from pathlib import Path
                directory = Path(config.get("PM_DATA_DIR", "/var/lib/o1"))
                if self.path == "/api/pm/counters":
                    target=directory/"counter-mapping.json"
                elif self.path == "/api/pm/files":
                    target=directory/"pm-status.json"
                else:
                    name=self.path.removeprefix("/api/pm/files/")
                    if not name or "/" in name or ".." in name or not name.endswith(".xml"):
                        return self.send_json(400,{"error":"Invalid filename"})
                    target=directory/"files"/name
                if not target.is_file(): return self.send_json(404,{"error":"Not found"})
                body=target.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type","application/xml" if target.suffix==".xml" else "application/json")
                self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
                return
            self.send_json(404, {"error": "Not found"})

        def log_message(self, fmt, *args):
            logging.info("HTTP %s", fmt % args)
    return Handler


def main():
    from http.server import ThreadingHTTPServer
    from threading import Thread
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config = os.environ
    server = ThreadingHTTPServer(("0.0.0.0", 8080), handler(config))
    server.daemon_threads = True
    Thread(target=server.serve_forever, daemon=True).start()
    logging.info("O1 HTTP listening on :8080; gNB=%s", config["GNB_ID"])
    # Standard XML PM production/upload is owned by pm.py, independently of HTTP.
    while True:
        time.sleep(60)


if __name__ == "__main__":
    main()
