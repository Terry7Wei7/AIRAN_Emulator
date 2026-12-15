> Superseded on 2026-11-12: live Agents now push PM via SFTP; see [O1_SFTP_PUSH.md](O1_SFTP_PUSH.md). The FTP endpoints below are historical and their listener is disabled.

# O1 inbound FTP for SMO

SMO connects to O1 Agent and downloads PM XML. This is separate from the legacy
outbound FTP exporter (`FTP_USER`/`FTP_PASSWORD`), which is not required here.

## Live configuration (2026-11-11)

Host: `140.96.102.38`, FTP passive mode, username `k200`.
Password is stored in Kubernetes Secret `ranemu/o1-agent-credentials` under
`FTP_SERVER_PASSWORD`; it is not embedded in source or image.

| gNB | Control port | Passive data ports |
| --- | --- | --- |
| 510 | 30698 | 32483, 30656, 31223, 31925 |
| 610 | 32445 | 30462, 30233, 31624, 30183 |

FTP remote directory `/` maps directly to `/var/lib/o1/files` in each Agent's PVC.
It is NOT `/pm` (that is the old outbound destination setting).
Allow the control and all passive ports through the host/network firewall.
Use plain FTP with passive PASV/EPSV. There is no FTPS support in this version.
The existing host gateway (`expose.py`) must remain running.

Permissions: list, download, upload, rename, delete, mkdir/rmdir within the PM file
root. Journal and other application directories are not exposed. Do not remove
or overwrite PM XML unless intentionally consuming it; deleting a file does not
regenerate it. Uploaded files do not change NETCONF/PM Job configuration.

Verification on the host passed for both Agents: login, listing, PM XML download,
upload, download of test file, delete test file. External SMO connectivity still
requires a test from the SMO device. This change does not add vendor PM Job or
notifyFileReady integration; SMO must be configured to poll/download via FTP.

## Build and upgrade

From `backend/o1-agent`:

```bash
minikube image build -t airan-o1-agent:v10-ftp-server -f netconf/Dockerfile.ftp .
python3 tools/enable_ftp.py
```

The helper prompts for credentials, patches only inbound FTP Secret keys,
preserves HTTP/NETCONF ports, allocates four passive NodePorts per Agent and
updates existing Deployments to v10. Each passive port uses the same external,
Service and container port number so PASV and EPSV work through the gateway.

For new deployments the backend provisions these ports automatically. The new
backend JAR was packaged but the running backend was NOT restarted. Restart the
backend using the new JAR before the next topology deployment, or an old embedded
template may restore the previous image. New JAR: `backend/target/digital-twin-1.0.0.jar`.

## Logs

```bash
kubectl logs -n ranemu deployment/gnb-610-o1agent -c o1-agent --since=10m -f
```

Look for FTP login, `RETR`, `STOR`, `DELE` and completion bytes. FTP transfer
success does not guarantee that the SMO parser accepts the XML; inspect its
parser logs and expected PM schema separately.

## Tests

```bash
minikube image build -t airan-o1-agent:ftp-test -f netconf/Dockerfile.ftp-test .
```

Isolated FTP test covers wrong-password denial, listing, upload/download,
rename/delete and parent-directory isolation. Existing O1 provisioning tests pass.
