"""Initialize Netopeer2 and supervise O1 services; no SSH shell is exposed."""
import logging
import os
from pathlib import Path
import pwd
import re
import signal
import subprocess
import sys
import threading
import time
from xml.etree.ElementTree import Element, SubElement, tostring
sys.path.insert(0, "/app")
from agent import read_snapshot
from state import publish
from nrm import publish_nrm, to_nrm_config
from smo_compat import publish_smo, to_smo
from pm_control import merge_checkpoint


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def install_config(module, data):
    path = Path("/run/o1/config.xml")
    path.write_bytes(data)
    path.chmod(0o600)
    try:
        run("sysrepocfg", "--import=" + str(path), "-d", "startup", "-f", "xml", "-m", module)
        run("sysrepocfg", "-C", "startup", "-m", module)
    finally:
        path.unlink(missing_ok=True)


def validate_credentials(user, password):
    # NETCONF/SSH usernames are case-sensitive; permit accounts such as K200.
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]{0,30}", user) or user.lower() == "root":
        raise ValueError("MGMT_USER must be a non-root account (letters, digits, _ or -)")
    if not password or any(ch in password for ch in "\r\n\0"):
        raise ValueError("MGMT_PASSWORD must be set and contain no newline")


def setup(config):
    Path("/run/o1").mkdir(parents=True, exist_ok=True)
    Path("/etc/ssh").mkdir(parents=True, exist_ok=True)
    Path("/etc/ssh/libssh_server_config").touch()
    user, password = config.get("MGMT_USER", ""), config.get("MGMT_PASSWORD", "")
    validate_credentials(user, password)
    try:
        account = pwd.getpwnam(user)
        if account.pw_uid < 1000:
            raise ValueError("Refusing to modify a system account")
    except KeyError:
        run("useradd", "-M", "-s", "/usr/sbin/nologin", user)
    run("chpasswd", input=f"{user}:{password}\n", text=True)
    env = {**os.environ, "NP2_MODULE_DIR": "/usr/local/share/yang/modules/netopeer2", "NP2_MODULE_PERMS": "600",
           "SYSREPOCTL_EXECUTABLE": "/usr/local/bin/sysrepoctl", "SYSREPOCFG_EXECUTABLE": "/usr/local/bin/sysrepocfg"}
    run("bash", "/usr/local/share/netopeer2/setup.sh", env=env)
    run("sysrepoctl", "-i", "/app/netconf/airan-o1.yang")
    run("sysrepoctl", "-s", "/app/netconf/3gpp-rel17",
        "-i", "/app/netconf/3gpp-rel17/_3gpp-common-measurements.yang",
        "-i", "/app/netconf/3gpp-rel17/_3gpp-common-managed-element.yang",
        "-i", "/app/netconf/3gpp-rel17/_3gpp-nr-nrm-gnbdufunction.yang",
        "-i", "/app/netconf/3gpp-rel17/_3gpp-nr-nrm-nrcelldu.yang",
        "-i", "/app/netconf/airan-3gpp-profile.yang",
        "-i", "/app/netconf/airan-3gpp-pm.yang")
    run("sysrepoctl", "-c", "_3gpp-common-managed-element", "-e", "MeasurementsUnderManagedElement")
    run("sysrepoctl", "-c", "_3gpp-common-measurements", "-e", "FilesUnderPerfMetricJob")
    # Importing FM groupings through NRM only loads schema dependencies. Explicit
    # installation implements its top-level notifications for SMO subscriptions.
    run("sysrepoctl", "-s", "/app/netconf/smo-vendor", "-i", "/app/netconf/smo-vendor/_3gpp_common_fm.yang")
    run("sysrepoctl", "-s", "/app/netconf/smo-vendor", "-i", "/app/netconf/smo-vendor/_3gpp_nr_nrm.yang")
    run("sysrepoctl", "-s", "/app/netconf/smo-vendor", "-i", "/app/netconf/airan-smo-pm.yang")
    logging.info("SMO compatibility model loaded: _3gpp_nr_nrm / ME; namespace=urn:3gpp:tsg:sa5:nrm:ngran; access=read-only")
    # The supplied processing-element schema has unconditional leafrefs into the
    # UDP/IP interface augment. Enable this schema prerequisite; no CU-plane service is exposed.
    run("sysrepoctl", "-s", "/app/netconf/oran-pm", "-i", "/app/netconf/oran-pm/o-ran-interfaces.yang")
    run("sysrepoctl", "-c", "o-ran-interfaces", "-e", "UDPIP-BASED-CU-PLANE")
    run("sysrepoctl", "-s", "/app/netconf/oran-pm", "-i", "/app/netconf/oran-pm/o-ran-performance-management.yang")
    run("sysrepoctl", "-s", "/app/netconf/oran-pm", "-i", "/app/netconf/airan-oran-pm.yang")
    private = Path("/run/ssh-hostkey/private.pem").read_text()
    public = subprocess.check_output(["openssl", "pkey", "-in", "/run/ssh-hostkey/private.pem", "-pubout"], text=True)
    def pem_data(pem):
        return "".join(line for line in pem.splitlines() if not line.startswith("---"))
    ks = Element("keystore", xmlns="urn:ietf:params:xml:ns:yang:ietf-keystore")
    key = SubElement(SubElement(ks, "asymmetric-keys"), "asymmetric-key")
    for name, value in [("name", "genkey"), ("algorithm", "rsa2048"), ("public-key", pem_data(public)), ("private-key", pem_data(private))]:
        SubElement(key, name).text = value
    install_config("ietf-keystore", tostring(ks))
    run("bash", "/usr/local/share/netopeer2/merge_config.sh", env=env)
    nacm = Element("nacm", xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-acm")
    for name, value in [("enable-nacm", "true"), ("read-default", "deny"), ("write-default", "deny"), ("exec-default", "deny")]:
        SubElement(nacm, name).text = value
    group = SubElement(SubElement(nacm, "groups"), "group")
    SubElement(group, "name").text = "o1-monitor"
    SubElement(group, "user-name").text = user
    rules = SubElement(nacm, "rule-list")
    SubElement(rules, "name").text = "o1-monitoring"
    SubElement(rules, "group").text = "o1-monitor"
    for index, (module, rpc) in enumerate([
        ("ietf-netconf", "get"), ("ietf-netconf", "get-config"), ("ietf-netconf", "edit-config"), ("ietf-netconf", "close-session"),
        ("notifications", "create-subscription"), ("ietf-netconf-monitoring", "get-schema"), ("ietf-netconf-nmda", "get-data")]):
        rule = SubElement(rules, "rule")
        for name, value in [("name", f"rpc-{index}"), ("module-name", module), ("rpc-name", rpc),
                            ("access-operations", "exec"), ("action", "permit")]:
            SubElement(rule, name).text = value
    rule = SubElement(rules, "rule")
    for name, value in [("name", "hide-sftp-password"), ("module-name", "*"),
                        ("path", "/nrm:ME/asp:SMO/asp:PMControl/asp:pMServerPassword"),
                        ("access-operations", "read"), ("action", "deny")]:
        node = SubElement(rule, name); node.text = value
        if name == "path":
            node.set("xmlns:nrm", "urn:3gpp:tsg:sa5:nrm:ngran")
            node.set("xmlns:asp", "urn:airan:smo:pm:1.0")
    rule = SubElement(rules, "rule")
    for name, value in [("name", "hide-oran-sftp-password"), ("module-name", "*"),
                        ("path", "/opm:performance-measurement-objects/opm:remote-SFTP-uploads/opm:password"),
                        ("access-operations", "read"), ("action", "deny")]:
        node = SubElement(rule, name); node.text = value
        if name == "path": node.set("xmlns:opm", "urn:o-ran:performance-management:1.0")
    for module in ["airan-o1", "ietf-yang-library", "ietf-netconf-monitoring", "ietf-netconf-nmda",
                   "_3gpp-common-managed-element", "_3gpp-nr-nrm-gnbdufunction", "_3gpp-nr-nrm-nrcelldu",
                   "airan-3gpp-pm", "airan-3gpp-profile", "_3gpp_nr_nrm", "_3gpp_common_fm", "airan-smo-pm", "o-ran-performance-management", "airan-oran-pm"]:
        rule = SubElement(rules, "rule")
        for name, value in [("name", "read-" + module), ("module-name", module),
                            ("access-operations", "read"), ("action", "permit")]:
            SubElement(rule, name).text = value
    rule = SubElement(rules, "rule")
    for name, value in [("name", "write-pm-jobs"), ("module-name", "_3gpp-common-managed-element"),
                        ("path", "/me:ManagedElement/me:PerfMetricJob"),
                        ("access-operations", "create update delete"), ("action", "permit")]:
        node = SubElement(rule, name); node.text = value
        if name == "path": node.set("xmlns:me", "urn:3gpp:sa5:_3gpp-common-managed-element")
    rule = SubElement(rules, "rule")
    for name, value in [("name", "write-sftp-pm-control"), ("module-name", "airan-smo-pm"),
                        ("path", "/nrm:ME/asp:SMO"),
                        ("access-operations", "create update delete"), ("action", "permit")]:
        node = SubElement(rule, name); node.text = value
        if name == "path":
            node.set("xmlns:nrm", "urn:3gpp:tsg:sa5:nrm:ngran")
            node.set("xmlns:asp", "urn:airan:smo:pm:1.0")
    rule = SubElement(rules, "rule")
    for name, value in [("name", "write-oran-pm"), ("module-name", "*"),
                        ("path", "/opm:performance-measurement-objects"),
                        ("access-operations", "create update delete"), ("action", "permit")]:
        node = SubElement(rule, name); node.text = value
        if name == "path": node.set("xmlns:opm", "urn:o-ran:performance-management:1.0")
    # Passwords have no read permission; only authenticated configuration writes are allowed.
    install_config("ietf-netconf-acm", tostring(nacm))
    publish(config)
    publish_nrm(config)
    inventory = Path("/run/o1/nrm-config.xml")
    inventory.write_bytes(to_nrm_config(config))
    run("sysrepocfg", "--edit=" + str(inventory), "-d", "running", "-f", "xml", "-m", "_3gpp-common-managed-element")

    publish_smo(config)
    refresh_smo_config(config)
    from pm_jobs import restore_jobs
    restore_jobs(config)
    from oran_pm import restore, publish as publish_oran
    restore(config)
    publish_oran(config.get("PM_DATA_DIR", "/var/lib/o1"))


def refresh_smo_config(config, payload=None):
    path=Path('/run/o1/smo-config.xml')
    path.write_bytes(merge_checkpoint(to_smo(config,payload,operational=False), config.get("PM_DATA_DIR", "/var/lib/o1")))
    path.chmod(0o600)
    # Replace the entire read-only projection to remove cells deleted from a scene.
    run('sysrepocfg','--import='+str(path),'-d','running','-f','xml','-m','_3gpp_nr_nrm')


def main():
    logging.basicConfig(level=logging.INFO)
    # /dev/shm survives container restarts in a Pod, while its writable image layer
    # (including the generated repository) does not. Never reuse stale sysrepo SHM.
    os.environ["SYSREPO_SHM_PREFIX"] = "airan_o1"
    for stale in Path("/dev/shm").glob("airan_o1_*"):
        stale.unlink()
    config = os.environ
    Path(config.get("PM_DATA_DIR", "/var/lib/o1"), "netconf-connected").unlink(missing_ok=True)
    setup(config)
    stop = threading.Event()
    def refresh():
        last_inventory = None
        last_smo_inventory = None
        while not stop.is_set():
            try:
                payload = read_snapshot(config)
                inventory = to_nrm_config(config, payload)
                if inventory != last_inventory:
                    path = Path("/run/o1/nrm-config.xml")
                    path.write_bytes(inventory)
                    run("sysrepocfg", "--edit=" + str(path), "-d", "running", "-f", "xml", "-m", "_3gpp-common-managed-element")
                    last_inventory = inventory
                try:
                    smo_inventory=to_smo(config,payload,operational=False)
                    if smo_inventory != last_smo_inventory:
                        refresh_smo_config(config,payload)
                        last_smo_inventory=smo_inventory
                    publish_smo(config,payload)
                except Exception as exc:
                    # Vendor limits (e.g. 21 cells) must not disable Rel-17/KPI publishing.
                    logging.warning("SMO projection unavailable: %s", type(exc).__name__)
                    publish_smo(config)
                publish_nrm(config, payload, "ready" if payload else "waiting")
                publish(config, payload, "ready" if payload else "waiting")
            except Exception as exc:
                logging.warning("YANG data unavailable: %s", type(exc).__name__)
                # Remove stale operational cells; retained config remains an inventory projection.
                publish_smo(config)
                publish(config, status="unavailable")
                publish_nrm(config, status="unavailable")
            stop.wait(2)
    threading.Thread(target=refresh, daemon=True).start()
    children = [subprocess.Popen(["airan-oper-provider"]),
                subprocess.Popen(["netopeer2-server", "-d", "-v", "2"]),
                subprocess.Popen([sys.executable, "/app/agent.py"]),
                subprocess.Popen([sys.executable, "/app/pm.py"]),
                subprocess.Popen([sys.executable, "/app/oran_pm.py"])]
    if config.get("FTP_SERVER_ENABLED", "false").lower() == "true":
        children.append(subprocess.Popen([sys.executable, "/app/ftp_server.py"]))
    def shutdown(*_):
        stop.set()
    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    failed = False
    try:
        while not stop.wait(1):
            if any(child.poll() is not None for child in children):
                logging.error("An O1 service exited; restarting the container")
                failed = True
                break
    finally:
        stop.set()
        for child in children:
            if child.poll() is None:
                child.terminate()
        for child in children:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
