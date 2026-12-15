# PM Jobs (v6-pm)

One O1 Agent per gNB. Radio configuration stays read-only; NETCONF edit-config
is authorized only for ManagedElement/PerfMetricJob. Official Release 17
MeasurementsUnderManagedElement and FilesUnderPerfMetricJob features are enabled.

## Data and report behavior

The agent reads its scene from MySQL simulation_state once per second, selects
its configured RU_IDS, and records each new snapshot once in SQLite. It does
not reconstruct historical simulation ticks that were not observed. Collection
and report boundaries use UTC wall time, not accelerated simulation time.
A simulation tick reset clears incomplete measurement windows. Each RU produces
one NRCellDU measurement object per granule in the report.

The supplied pmcounter.csv has 4,734 counters. Eight use approximate simulation
values: RRC.ConnMean/ConnMax (serving UE count), DRB.UEThpDl/Ul and
PDCP.UEThpDl/Ul (sample mean of actual per-UE throughput in kbit/s), and
RRU.PrbUsedDl/Ul (sample mean of allocated PRBs). All other counters and missing
samples produce zero. These are emulator approximations, not complete TS 28.552
measurement semantics. All result sets have suspect=true. No UE demand value
is substituted for actual throughput.

Report XML is validated before publishing against the included official
Release 17 TS 28.532 measData.xsd, with root measDataFile. Twenty CSV names
begin with a digit and cannot satisfy the schema's XML Name type; their XML
names are prefixed with pm_. /api/pm/counters lists every original name,
XML alias, and approximation/zero-fill mapping. Configure performanceMetrics
using ORIGINAL CSV names. AIRAN.ALL is an emulator extension selecting all.

backend/pmcounter.csv is the user template; the image bundles its identical copy
at backend/o1-agent/pmcounter.csv. Copy updates to that bundled file and rebuild.

## SMO NETCONF configuration

Connect to 140.96.102.38 using the gNB Service's netconf NodePort and the
MGMT_USER/MGMT_PASSWORD in o1-agent-credentials. These are NOT FTP credentials.
Discover schemas via get-schema/YANG Library. An edit-config RPC payload for
creating/updating a job on gNB610 is:

```xml
<edit-config xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <target><running/></target>
  <config>
    <ManagedElement xmlns="urn:3gpp:sa5:_3gpp-common-managed-element">
      <id>gnb-610</id>
      <PerfMetricJob>
        <id>example-pm</id>
        <attributes>
          <jobId>example-pm</jobId>
          <administrativeState>UNLOCKED</administrativeState>
          <performanceMetrics>RRC.ConnMean</performanceMetrics>
          <performanceMetrics>DRB.UEThpDl</performanceMetrics>
          <granularityPeriod>30</granularityPeriod>
          <fileReportingPeriod>1</fileReportingPeriod>
          <fileLocation>ftp://140.96.102.9/pm</fileLocation>
        </attributes>
      </PerfMetricJob>
    </ManagedElement>
  </config>
</edit-config>
```

Wrap in your client's NETCONF rpc envelope. Granularity is SECONDS; reporting
period is MINUTES. Change administrativeState to LOCKED to pause (discarding
an incomplete window), UNLOCKED to start a fresh window. Delete by applying
nc:operation="delete" to PerfMetricJob with its id. Other changes take effect
after the current reporting window completes. Successful configuration is
checkpointed to the PVC and restored after Pod replacement. Background NRM
updates merge inventory without replacing PM Jobs.

The default job default-pm selects AIRAN.ALL, granularity 60 seconds, report
period 1 minute. Modify/delete it before adding a job if duplicate reporting
is undesired. Deleting all jobs is persisted and does not recreate the default.

Limits: at most 4 jobs; granularity 5/10/15/30/60/300/900/1800/3600 seconds;
reporting 1–1440 minutes, divisible into whole granules, at most 12 granules
and 100,000 measurement values per file. Scope can select existing NRCellDU
DNs via objectInstances, or this ManagedElement/GNBDUFunction/NRCellDU via
rootObjectInstances. Empty scope selects all this agent's RUs. Stream targets
and notification recipients are rejected; this version supports file polling
and FTP delivery, not streaming or notification subscriptions.

## Files and FTP

NETCONF get exposes PerfMetricJob/Files and its latest File, including base64
XML content. Authenticated HTTP endpoints:

- GET /api/pm/files: XML file listing.
- GET /api/pm/files/<filename>.xml: download an individual report.
- GET /api/pm/counters: counter mapping and provenance.

Use the existing HTTP NodePort and HTTP Basic MGMT credentials. FTP delivery
is passive FTP to 140.96.102.9:21 only; SMO may change the destination directory.
Provision FTP_USER and FTP_PASSWORD in o1-agent-credentials, then restart the
O1 Deployments. The receiver must provide an existing writable directory and
allow passive data connections. The uploader writes .part then renames.
Without FTP credentials or with an unreachable server, reports remain pending
on the PVC and can still be downloaded. Successful delivery is logged explicitly.
No remote FTP success is inferred from local report generation.

Each gNB has a 1Gi PVC mounted at /var/lib/o1 for job checkpoints, samples,
and reports. Sent reports retain the most recent 100; pending reports are not
silently deleted. Monitor storage if FTP remains unavailable: a full volume
prevents new reports. PVC deletion removes this history and configuration.

## Build and verification

From repository root:

```bash
minikube image build -t airan-o1-agent:v6-pm -f netconf/Dockerfile backend/o1-agent
mvn -f backend/pom.xml -DskipTests package
python3 -m unittest discover -s backend/o1-agent -p 'test_*.py'
python3 backend/o1-agent/netconf/smoke.py --gnb 610 --nrm --pm
```

The JAR contains the deployment template; restart the backend with the rebuilt
JAR for future automatic provisioning. The provisioner creates the per-gNB PVC
before applying the O1 deployment. Existing NodePorts and SSH host keys remain
stable when updating the Deployment without deleting its Service/Secrets.
