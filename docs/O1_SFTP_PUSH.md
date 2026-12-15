> 目前上傳目的地已改為 `140.96.102.9:22/home/k200/emu`；本文中的 `140.96.102.38:/tmp` 是先前驗證設定。

> 2026-11-13：新增 O-RAN PM 相容介面後，SFTP開關、目的地與週期優先採用 O-RAN 配置。請參考 [O1_ORAN_PM.md](O1_ORAN_PM.md)。

# O1 PM delivery: NETCONF configuration + outbound SFTP

Updated 2026-11-12. O1 Agent actively uploads PM XML via SFTP to the configured PM
server after the first authenticated NETCONF session starts in the current Pod
lifetime. Closing that session does not stop periodic reporting. Any authorized
NETCONF client (including the smoke test) can trigger the first connection marker;
this is not an assertion that the SMO itself connected.

Live defaults: host `140.96.102.38`, port `22`, user `k200`, directory `/tmp`.
Credentials are held in `ranemu/o1-agent-credentials` keys `PM_SFTP_USER` and
`PM_SFTP_PASSWORD`. The inbound FTP username/password are unrelated. Inbound FTP
is disabled by deployment env. Legacy Service ports may remain allocated but do
not provide a listener. Existing NETCONF endpoints and accounts remain unchanged.

## Data flow

1. The native Sysrepo provider subscribes to `netconf-session-start`; it writes
   `/var/lib/o1/netconf-connected` and logs the trigger without credentials.
2. `pm.py` keeps producing the existing KPI XML files into the persistent outbox.
3. After a session has started, every 15 seconds it attempts up to four pending
   files, using NETCONF PMControl when present, otherwise deployment defaults.
4. Paramiko verifies the SSH host key using the mounted `o1-sftp-hostkeys` Secret.
   Files upload as `.part` then rename atomically. Only confirmed uploads are
   marked sent; failures remain queued. Successful transfers log `PM SFTP uploaded`.
5. This uses the existing sent-file retention policy (100 local delivered files).
   Existing pending files are sent oldest first; old backlog can delay new files.

The client does not create the remote directory or a remote system account. The
SSH/SFTP server must allow the specified account to write the chosen directory.
The requested host is the emulator machine's current external IP; change it if
the actual PM receiver is elsewhere. An SSH host key for each new destination
must be verified and added to `o1-sftp-hostkeys` before it can be used.

## NETCONF configuration

The supplied vendor YANG package has no `SMO/PMControl/pMServer*` definitions.
We preserve its original sources and augment the vendor ME using the new
`airan-smo-pm` module. Its namespace is required on SMO; the previously supplied
XML with every node in the vendor namespace is NOT accepted unchanged.

Use NETCONF `edit-config` targeting running, with this config subtree:

```xml
<ME xmlns="urn:3gpp:tsg:sa5:nrm:ngran">
  <SMO xmlns="urn:airan:smo:pm:1.0">
    <PMControl>
      <pMServerIpAddress>140.96.102.38</pMServerIpAddress>
      <pMServerPort>22</pMServerPort>
      <pMServerUser>k200</pMServerUser>
      <pMServerPassword>REPLACE_WITH_SFTP_PASSWORD</pMServerPassword>
      <pMServerPath>/tmp</pMServerPath>
    </PMControl>
  </SMO>
</ME>
```

Only PMControl is writable. Radio inventory remains read-only; original Rel-17
PM Jobs remain writable. The password is excluded from NETCONF reads and logs.
Accepted configuration checkpoints (`pm-control.xml`, `sftp-config.json`) have
0600 permissions in the persistent volume and survive restarts/inventory refresh.
Deleting PMControl returns to deployment defaults. Running datastore writes are
captured; writing candidate without commit does not activate a destination.

The extension does NOT implement vendor `MeasurementControl` period settings;
use existing Rel-17 PerfMetricJob granularity/report period configuration. It
also does not implement vendor file-ready notifications. Existing per-job legacy
fileLocation values are not the SFTP target: PMControl/default SFTP settings are
the authoritative destination in SFTP mode. It does not change the PM XML schema
or guarantee acceptance by an external SMO parser.

## Build / upgrade

From `backend/o1-agent`:

```bash
minikube image build -t airan-o1-agent:v11-sftp-push -f netconf/Dockerfile.sftp .
python3 tools/enable_sftp.py --known-hosts /path/to/verified_known_hosts
```

Helper prompts for credentials, creates/updates verified-host-key Secret, preserves
NETCONF ports and upgrades existing Agents. Backend template uses v11 by default.
The backend JAR has been repackaged; restart the backend with the new JAR before
it provisions Agents again to avoid restoring an old embedded template.

## Verify

```bash
kubectl logs -n ranemu deployment/gnb-610-o1agent -c o1-agent --since=10m -f
```

Expected:

```text
NETCONF session established; PM SFTP delivery enabled
NETCONF PMControl committed (credentials hidden)
NETCONF PMControl received: host=... port=22 directory=... (credentials hidden)
PM SFTP uploaded pm-gnb-610-...xml host=... port=22 directory=...
```

The PMControl messages appear only for an actual configuration change, not for
ordinary get/get-config. `PM SFTP pending ... reason=AuthenticationException`
means login failed; `SSHException` can indicate untrusted host key/SSH issue;
`FileNotFoundError` or `PermissionError` can indicate a remote path/access issue.

Tests: isolated NETCONF integration covers PMControl writes/checkpoint/refresh,
password read denial, connection trigger, dual-model discovery and original PM
Job permissions. Python tests cover waiting for NETCONF, failed-upload retry,
sent checkpoint, NETCONF override, secret file permissions and redacted logging.

## Verification result (2026-11-12)

Both live Agents rolled to v11 and passed NETCONF smoke checks. The gNB 610
Pod logged successful PM XML uploads to `140.96.102.38:22 /tmp`. Direct SFTP
upload using the requested credentials also passed. This confirms file delivery,
not acceptance by an external SMO parser. Live PMControl reception from the SMO
has not yet been observed/confirmed; PMControl write behavior was validated in
the isolated NETCONF integration test. Backend restart is still pending.
