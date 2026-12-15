"""Run on 140.96.102.38: reconcile one host port-forward per O1 Service."""
import argparse
import json
import logging
import signal
import subprocess
import time


def service_mappings(items):
    mappings = {}
    for service in items:
        for port in service["spec"].get("ports", []):
            if port.get("nodePort"):
                mappings[(service["metadata"]["name"], port["name"])] = (port["nodePort"], port["port"])
    return mappings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--address", default="140.96.102.38")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    processes = {}
    stopping = False

    def stop(*_):
        nonlocal stopping
        stopping = True
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        while not stopping:
            try:
                result = subprocess.run(["kubectl", "get", "svc,pods", "-n", "ranemu", "-l",
                    "app=o1-pm-agent", "-o", "json", "--request-timeout=5s"],
                    check=True, capture_output=True, text=True, timeout=10)
                items = json.loads(result.stdout)["items"]
                desired = service_mappings(items)
                uids = {pod["metadata"].get("labels", {}).get("agent"): pod["metadata"]["uid"]
                        for pod in items if pod.get("kind") == "Pod"
                        and not pod["metadata"].get("deletionTimestamp")
                        and pod.get("status", {}).get("phase") == "Running"}
                desired = {key: (*value, uids.get(key[0])) for key, value in desired.items()}
                for name in list(processes):
                    process, port = processes[name]
                    if name not in desired or desired[name] != port or process.poll() is not None:
                        if process.poll() is None:
                            process.terminate()
                        process.wait(timeout=5)
                        del processes[name]
                for name, port in desired.items():
                    if name not in processes:
                        logging.info("Exposing %s %s:%s -> %s:%s", name[1], args.address, port[0], name[0], port[1])
                        process = subprocess.Popen(["kubectl", "port-forward", "-n", "ranemu",
                            "--address", args.address, "svc/" + name[0], f"{port[0]}:{port[1]}"])
                        processes[name] = process, port
            except (subprocess.SubprocessError, OSError, ValueError, KeyError):
                logging.exception("Gateway reconciliation failed; retrying")
            for _ in range(5):
                if stopping:
                    break
                time.sleep(1)
    finally:
        for process, _ in processes.values():
            process.terminate()
        for process, _ in processes.values():
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == "__main__":
    main()
