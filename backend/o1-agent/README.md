> Current version: **v6-pm** adds writable standard PM Jobs and 3GPP PM XML.
> See [PM_JOBS.md](PM_JOBS.md) for current build, configuration and limitations.
> The older version sections below describe the earlier JSON exporter.

# Per-gNB O1 PM exporter

The saved scene deployment endpoint deploys E2 and O1 together. O1 is enabled by
 default; set O1_AGENT_ENABLED=false to skip it with an explicit backend log.
Each distinct gnb_id gets one Deployment named gnb-<id>-o1agent in ranemu. Its
single Pod reads simulation_state for SCENE_ID every 15 seconds, selecting only
configured RU_IDS belonging to GNB_ID and the UEs they currently serve. The
latest deployed scene wins if another scene uses the same gNB, matching E2's
release identity. This is JSON PM, not standardized 3GPP PM XML.

## Build and enable

Run from the repository root:

```bash
minikube image build -t airan-o1-agent:v3 backend/o1-agent
mvn -f backend/pom.xml -DskipTests package
```

Create/update ranemu/o1-agent-credentials from a protected file containing
DB_USER, DB_PASSWORD, FTP_USER, FTP_PASSWORD. Do not commit that file. Use a
SELECT-only account for oran_twin_shared.simulation_state when available.

```bash
kubectl create secret generic o1-agent-credentials -n ranemu --from-env-file=/path/to/protected/o1.env --dry-run=client -o yaml | kubectl apply -f -
```

Restart the backend (stop the old process first):

```bash
O1_AGENT_ENABLED=true O1_AGENT_FTP_DIRECTORY=/pm java -jar backend/target/digital-twin-1.0.0.jar
```

Select a saved scene and start simulation. Inspect:

```bash
kubectl get pods -n ranemu -l app=o1-pm-agent -o wide
kubectl logs -n ranemu -l app=o1-pm-agent --prefix --tail=50
```

The image must be rebuilt: v1/v2 do not provide the HTTP management service.
No manual kubectl apply of the template: it contains backend-rendered variables.
The template is packaged in the JAR, so rebuild/restart after changing it.

The Pod can start with missing credentials and will log which Secret keys are
missing instead of exiting. After changing Secret values, restart Deployments
because environment variables in existing Pods do not refresh automatically:

```bash
kubectl rollout restart deployment -n ranemu -l app=o1-pm-agent
```

FTP defaults to 140.96.102.9:21, passive mode, directory /pm. The receiver must
provide a writable existing directory, accept JSON, support rename, and allow
the FTP control and passive data connections. Missing/invalid FTP configuration
never causes fake success; it waits or retries. Logs distinguish Deployment
submission from actual Pod readiness and successful upload.

Unchanged successful snapshots are skipped. Uploads use .part then rename to
.json. A restart may resend a snapshot; deduplicate using scene/gNB/tick/updated_at.
This exports latest snapshots, not every intermediate tick. A management Service is created; no Ingress, database or AI Pod is created. No live deployment/FTP transfer is part
of unit testing. Old per-RU o1-s<scene>-<hash> Deployments are not removed
automatically: inspect before deleting them manually. Removed gNBs also require
manual cleanup. FTP credentials are provided by the receiver administrator.

## External HTTP management (v3)

Each gNB has a stable NodePort Service allocated by Kubernetes (default range
30000-32767). Do not derive a port by adding the gNB ID: allocation avoids
collisions and survives Pod restarts. Deleting the Service can change its port.
The backend automatically generates missing MGMT_USER/MGMT_PASSWORD keys in
ranemu/o1-agent-credentials; existing keys are preserved. These are distinct from
DB/FTP credentials. All management APIs require HTTP Basic authentication;
/health is a public process readiness check only (not DB/FTP health).

- GET /health: process readiness
- GET /api/status: gNB, scene, RUs and whether FTP credentials are configured
- GET /api/pm/latest: read the latest filtered snapshot directly from MySQL;
  404 when absent, 503 when the database is unavailable

Build v3 and rebuild/restart the backend for future automatic deployments:

```bash
minikube image build -t airan-o1-agent:v3 backend/o1-agent
mvn -f backend/pom.xml -DskipTests package
```

A NodePort is bound to the Minikube node, not automatically to the physical
host. On 140.96.102.38 run expose.py to forward the same port on the host to
each Service. It discovers additions/removals every five seconds and reconnects
when port-forward exits after Pod replacement. It depends on this user's working
kubectl context and cluster credentials.

```bash
python3 backend/o1-agent/expose.py --address 140.96.102.38
kubectl get svc -n ranemu -l app=o1-pm-agent
```

Optional persistent user service (unit paths assume /home/k200/terry):

```bash
mkdir -p ~/.config/systemd/user
cp backend/o1-agent/airan-o1-gateway.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now airan-o1-gateway
journalctl --user -u airan-o1-gateway -n 30
```

User services normally require the user manager to be active. For operation
across logout/reboot without login, administrator-configured lingering or a
system service is required. Do not run a second copy on the same host ports.
The gateway binds specifically to 140.96.102.38. Firewall rules must permit the
allocated ports from SMO 140.96.102.9; do not disable the firewall globally.
This is plain HTTP for the development network: Basic credentials are not
encrypted; use HTTPS termination before using untrusted networks.

Retrieve credentials locally (do not commit/share the output):

```bash
kubectl get secret o1-agent-credentials -n ranemu -o jsonpath='{.data.MGMT_USER}' | base64 -d; echo
kubectl get secret o1-agent-credentials -n ranemu -o jsonpath='{.data.MGMT_PASSWORD}' | base64 -d; echo
```

Use the allocated port in these examples:

```bash
curl http://140.96.102.38:PORT/health
curl -u o1admin http://140.96.102.38:PORT/api/status
curl -u o1admin http://140.96.102.38:PORT/api/pm/latest
```

This is an HTTP interface, not a NETCONF/SSH/RESTCONF endpoint. SMO must support
these routes/authentication or use an adapter. A healthy HTTP server does not
mean that FTP export succeeded. Management passwords are currently shared by
the O1 Pods through the Secret; per-agent credentials can be added later.

## NETCONF / Netopeer2 (v4-netconf)

Each O1 Pod now also runs the real Netopeer2 SSH NETCONF server on container port
830, with Sysrepo and a read-only operational provider. The gNB Service keeps its
existing HTTP NodePort and receives a separate Kubernetes-allocated `netconf`
NodePort. The host gateway forwards both independently on 140.96.102.38.

Build from the repository root (the Dockerfile path is relative to its context):

```bash
minikube image build -t airan-o1-agent:v4-netconf -f netconf/Dockerfile backend/o1-agent
mvn -f backend/pom.xml -Dtest=O1AgentProvisioningServiceTest test package
```

Restart the newly built backend, then start a saved scene to provision the new
image, host key Secret and Service port. Restart the host gateway after updating
its script:

```bash
systemctl --user restart airan-o1-gateway
kubectl get service -n ranemu -l app=o1-pm-agent
```

For SMO registration use IP 140.96.102.38 and the Service's **netconf** NodePort,
not the HTTP port and not the container's 830. Management username/password are
MGMT_USER/MGMT_PASSWORD in ranemu/o1-agent-credentials, also used by HTTP. This is
password-authenticated NETCONF over SSH; no ordinary SSH shell is exposed. The
account must be a non-root POSIX name. The launcher creates its account inside
the container only; it does not modify the host's accounts.

Each gNB has a dedicated `<deployment>-ssh-hostkey` Secret. Keep it across Pod
restarts to keep SMO host key verification stable. Deleting it and reprovisioning
changes the host identity, requiring a trusted update in the SMO known-hosts.
The container runs as root to configure its local account and let Netopeer2 read
its own password database; it is not privileged, has no host mounts/service
account token, and only adds NET_BIND_SERVICE for port 830 plus CHOWN for initializing its
local password files (validated on deployment).

### Monitoring model and scope

`netconf/airan-o1.yang`, namespace urn:airan:params:xml:ns:yang:airan-o1:
network-element (config false) with gNB/scene IDs, tick, source updated-at,
data-status, RU identity/enabled status and UE actual throughput/RSRP/SINR/path
loss/CQI/MCS/RB data. A background reader refreshes from simulation_state every
two seconds, independently of FTP credentials. Missing state is `waiting`, DB
failure is `unavailable` with old measurements omitted. A stopped simulation's
last tick remains visible with its original updated-at. This custom model is
not a claim of full O-RAN/3GPP YANG compliance. Obtain the SMO-required standard
models before implementing their counters, configuration or RPCs.

Supported standard operations include NETCONF hello/capability exchange, get,
get-config, get-schema (ietf-netconf-monitoring), get-data and close-session.
NACM permits monitoring reads/schema queries for the management account and
rejects writes. No NETCONF Call Home is configured: SMO initiates SSH to the
published endpoint. Alarm/PM notifications, standard O-RAN model mappings and
configuration writes are outside this first monitoring implementation.

Example query payload:

```xml
<get xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <filter type="subtree">
    <network-element xmlns="urn:airan:params:xml:ns:yang:airan-o1"/>
  </filter>
</get>
```

On the emulator host, with Python paramiko installed, verify the actual endpoint
without printing credentials; the script verifies the SSH host key against the
Kubernetes Secret, then checks monitoring/schema access and write rejection:

```bash
python3 backend/o1-agent/netconf/smoke.py --gnb 610
```

Official implementation references:
https://github.com/CESNET/netopeer2/tree/v2.1.71
https://github.com/sysrepo/sysrepo/tree/v2.2.150

## 3GPP Release 17 NRM (v5-nrm)

Official source: https://forge.3gpp.org/rep/sa5/MnS, branch Rel-17, pinned commit
791248a77a5819ef51123341d149e3bd5acbbcdc. `netconf/3gpp-rel17/SOURCE.json` records
SHA-256 for every unmodified upstream dependency file. Models retain upstream
copyright/revision headers. The three primary modules are:

- _3gpp-common-managed-element (revision 2024-01-29)
- _3gpp-nr-nrm-gnbdufunction (revision 2023-09-17)
- _3gpp-nr-nrm-nrcelldu (revision 2023-09-17)

The official Release branch contains per-module revisions; they are not all the
same date. The image verifies source hashes, compiles the complete dependency
closure, and validates representative running/operational XML against those
schemas with yanglint. The separate airan-3gpp-profile module declares unavailable
configuration (priority labels, SSB, RIM, NPN, slicing and sector-carrier reference
objects) with YANG deviations. This is a declared monitoring subset, not full
NRM implementation. Do not remove deviations or claim those omitted features
are configured without implementing their behavior.

Resource mapping:

```
ManagedElement[id=gnb-610]
  GNBDUFunction[id=610]
    attributes: gNBId=610, gNBIdLength=22, gNBDUId=0
    NRCellDU[id=RU1]
      attributes: cellLocalId=1, nRPCI=611, arfcnDL/UL, channel bandwidth,
                  administrativeState, operationalState, cellState
      airan-3gpp-pm:simulation-kpi
    NRCellDU[id=RU2]
```

The DU ID defaults to 0, matching the current E2 Helm values, and can be set
using GNB_DU_ID in the Pod. gNB ID length is 22, matching the existing NCI encoder.
Each simulated RU corresponds to a cell under the single DU represented by this
emulator; this does not imply a general physical RU-to-cell one-to-one rule.

The local agent projects resource configuration into **running** (for get-config)
and reads operational state/KPIs through a Sysrepo provider (for get/get-data).
It updates the running projection only when source configuration changes. This
is a read-only management view: NACM still denies SMO edit-config; no write-back
to saved_scenes, radio control or real network elements is implemented. If DB
reads fail, operational data-status is unavailable and old KPI values are omitted;
the last known running resource configuration remains visible until refresh.
On container restart it reconstructs inventory from the latest simulation_state.

Instantaneous per-cell UE count, actual DL/UL Mbps, mean RSRP/SINR, NCI and raw
PLMN are explicitly vendor-namespaced under airan-3gpp-pm. They are not renamed
into TS 28.552/28.554 measurement identifiers because those counters require
specific aggregation periods/definitions. No PerfMetricJob, measurement control,
standard PM XML file, or PM notifications are claimed. The 3GPP measurement
control features remain disabled. Raw PLMN is provided without inventing an
S-NSSAI/SST merely to populate pLMNInfoList.

Both 3GPP and vendor models can be discovered in YANG Library and downloaded via
get-schema. Existing airan-o1 and HTTP/FTP functionality remains available.
The agent uses a private SYSREPO_SHM_PREFIX, clearing only its own old shared
memory at startup: container writable filesystem and /dev/shm have different
restart lifetimes, and stale sysrepo SHM must not point at a missing repository.

Build, restart the backend, and reprovision a saved scene:

```bash
minikube image build -t airan-o1-agent:v5-nrm -f netconf/Dockerfile backend/o1-agent
mvn -f backend/pom.xml -Dtest=O1AgentProvisioningServiceTest test package
```

For existing Deployments with valid host-key/management Secrets:

```bash
kubectl set image deployment/gnb-610-o1agent -n ranemu o1-agent=airan-o1-agent:v5-nrm
kubectl rollout status deployment/gnb-610-o1agent -n ranemu
python3 backend/o1-agent/netconf/smoke.py --gnb 610 --nrm
```

Example standard NRM query:

```xml
<get xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <filter type="subtree">
    <ManagedElement xmlns="urn:3gpp:sa5:_3gpp-common-managed-element"/>
  </filter>
</get>
```

Use the same subtree with get-config/source/running for configuration only.
KPI nodes are operational, so they do not appear in get-config. SMO must honor
the advertised module revisions, features and deviation profile; a rigid SMO
requiring different releases or unimplemented measurement-control objects still
needs further integration.

## Case-sensitive NETCONF management login (2026-11-09)

NETCONF login now accepts mixed-case account names, including `K200`. Account
names are case-sensitive. Credentials remain in the existing Kubernetes Secret
`ranemu/o1-agent-credentials` (`MGMT_USER`, `MGMT_PASSWORD`); the same credentials
also authenticate the HTTP management API. DB and FTP credentials are unaffected.
No interactive SSH shell is enabled, and existing NACM/PM Job permissions remain.

Set or rotate credentials without putting the password in command-line arguments:

```bash
python3 backend/o1-agent/configure_netconf_credentials.py --username K200
```

Enter the desired password at the prompt. This merges only the management keys
and restarts deployments labelled `app=o1-pm-agent`. The Secret persists for future
agents; the backend preserves existing management keys.

Build the complete image for new installations:

```bash
minikube image build -t airan-o1-agent:v6-pm-login -f netconf/Dockerfile backend/o1-agent
```

For installations already holding `airan-o1-agent:v6-pm`, a lightweight launcher
update can be built using `-f netconf/Dockerfile.login` instead. The deployment
template now uses `v6-pm-login`; rebuild/restart the backend when rolling out that
template. On the current development cluster the older `v6-pm` tag is also updated
for compatibility with a backend still holding the old embedded template.

Current external NETCONF endpoints (Service ports remain allocated per gNB):

| gNB | Host | NETCONF port | Username |
| --- | --- | --- | --- |
| 510 | 140.96.102.38 | 30617 | K200 |
| 610 | 140.96.102.38 | 31468 | K200 |

Example from another device (password prompted):

```bash
ssh -p 30617 -s K200@140.96.102.38 netconf
```

A successful session receives XML `<hello>` capabilities. This is a NETCONF
subsystem, not a terminal shell. Actual reachability from SMO also depends on its
network route/firewall to the host. Read-only verification from the emulator host:

```bash
python3 backend/o1-agent/netconf/smoke.py --gnb 510 --nrm
python3 backend/o1-agent/netconf/smoke.py --gnb 610
```

Authentication and data readiness are separate: a `waiting` data status allows
NETCONF login but does not yet provide operational Cell/KPI samples.


## PM delay / packet loss / RRC re-establishment (v8, 2026-11-10)

Phase two consumes the same durable `pm_tick_sample` records as phase one. FIFO
packet queues and recovery state live in `pm_simulation_run.context_json`; no new
SQL tables or management credentials are required. `AIRAN.ALL` includes the new
metrics and XML remains marked simulated/suspect.

Build from scratch:

```bash
minikube image build -t airan-o1-agent:v8-pm-phase2 -f netconf/Dockerfile backend/o1-agent
```

For the existing cluster with `v7-pm-phase1` cached, use
`-f netconf/Dockerfile.phase2` instead. Build/restart the backend and start a new
simulation to deploy the new template. This does not change NETCONF credentials,
SSH host keys, Service NodePorts, or PM Job configuration.

`AIRAN.DelayDlMs/UlMs` are packet-weighted simulated queue/transport delays, not
PDCP throughput under a different name. `DRB.PacketLossRateUl` is a simulation
proxy in integer ppm; `AIRAN.PacketLossUlPct` is percent. Re-establishment attempts
and final call drops are separate counters. See
[PM_PHASE_TWO.md](../../docs/PM_PHASE_TWO.md) for definitions, limits, and demos.

## SMO vendor ME compatibility (v9, 2026-11-11)

The same Netopeer2 endpoint now supports the original Rel-17 `ManagedElement`
projection and the supplied `_3gpp_nr_nrm:ME` vendor projection. The latter is
read-only; existing Rel-17 PM Job permissions remain. Namespace:
`urn:3gpp:tsg:sa5:nrm:ngran`. Vendor sources are curated into
`netconf/smo-vendor` (19 unmodified files with SHA256 manifest).

Build `airan-o1-agent:v9-smo-dual` using `netconf/Dockerfile` for a clean build,
or `netconf/Dockerfile.smo` when v8 is cached. Verify deployed endpoints using
`python3 backend/o1-agent/netconf/smoke.py --gnb 610 --smo`.

See [O1_SMO_COMPAT.md](../../docs/O1_SMO_COMPAT.md) for mappings, XML requests,
read-only scope, tests, deployment and rollback considerations. This does not yet
implement vendor MeasurementControl/Reader writes, Trace/FM or file-ready notifications.

## O-RAN PM compatibility (v12)

Supports `o-ran-performance-management` get/edit-config, explicit SFTP control and subscribed `measurement-result-stats` with labelled AIRAN simulation KPI extensions. Physical O-RU counters are not fabricated. Existing Rel-17 PM and Java KPI remain intact. See [O1_ORAN_PM.md](../../docs/O1_ORAN_PM.md) for configuration, schema scope and migration.
