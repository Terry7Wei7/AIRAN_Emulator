# Radio Control editor (single gNB / RU per request)

In 策略下發 select a saved scene, gNB, and RU. The editor lists active UEs that
currently have servingRuId equal to the selected RU. Start the simulation first.
Use 重新整理目標／UE to refresh the snapshot after movement or handover.
This first version supports the existing 273 PRB model (FR1, 100 MHz, 30 kHz).

Add RB blocks. New blocks start at the greatest previous end; editing one block
does not shift others automatically. Start is zero-based; Width is the count:
start 0 / width 110 means PRBs 0–109; start 110 / width 97 means 110–206.
Select at least one UE per block. UEs in ONE block share its same interval;
the existing throughput engine accounts for shared occupancy. Distinct blocks
must not overlap and a UE cannot appear twice. Unassigned PRBs remain available
to the existing demand/SINR scheduler. The bar shows the union of configured
PRBs, not Width multiplied by UE count.

Example matching the previous script:

| Block | UEs | Start | Width | interfered |
|---|---|---:|---:|---:|
| 1 | UE1, UE2 | 0 | 110 | 0 |
| 2 | UE3 | 110 | 97 | 1 |

Advanced UE ratios default to edge=6 / center=2. ran_func_id remains 55;
interference_factor and throughput in the control message remain 0. These
control metadata fields are not the actual throughput measurements.

Click 驗證並預覽 JSON to validate against current database state and show the
exact request shape. It does NOT send to xApp or save a policy. Click 確認下發
for execution. Invalid, inactive or handed-over UE selections are rejected again
at execution, even if an earlier preview was valid.

## Data flow

1. GET /api/strategy/radio-control/targets/{sceneId}: saved_scenes RU inventory
   plus simulation_state current serving UE snapshot / tick.
2. Frontend builds radioControl: gnbId, ruId, ueRatioEdge, ueRatioCenter,
   blocks[{rbStart,rbWidth,interfered,ueIds:["UE1",...]}].
3. POST /api/strategy/radio-control/preview validates and returns xApp JSON.
4. POST /api/strategy/deploy submits strategyKey=radio-control, sceneId and
   radioControl. Backend holds the scene lock, checks target identity, power,
   PLMN, PCI, supported PRB capacity, active/serving UEs, bounds and overlaps.
5. Backend derives ran_name from PLMN + hexadecimal gNB id. Example 99966 / 510
   becomes gnb_999_066_0001fe. RU PCI maps to control cell_id; RU's internal
   cell_id is not used. UE1 becomes remote ue_id "1".
6. SSH to configured Radio Control host; execute sudo python3 using a fixed
   program and base64 JSON as a data argument. The program discovers exactly
   one ricxapp-radio-control Service using kubectl, then POSTs JSON to its
   ClusterIP:9080/api/v1/send_ctrl. JSON cannot become shell code. Password
   travels only over SSH stdin. No script is installed or overwritten remotely.
7. Require successful SSH exit, HTTP success and response containing
   send_ctrl - OK. The ClusterIP is discovered, not hard-coded to 10.100.95.110.
8. On success update saved_scenes.radio_control_json, then simulation_state RB
   allocations and calculated throughput. Later ticks reapply these rules before
   allocating remaining PRBs. Replacing this RU's allocation retains controls
   on other RUs. Returned affectedUes refers only to this request for the existing
   Before/After chart. Logs saved in strategy_records include the control JSON.
9. Restarting scenario simulation clears all scene Radio Control reservations,
   as before. Failed validation/SSH execution does not activate new local rules.

A remote control may succeed even if the connection is subsequently lost;
a timeout is reported as unconfirmed and does not claim rollback on the real
xApp. Check the real xApp state before retrying such an uncertain request.

## Runtime setup

Existing RADIO_CONTROL_HOST/PORT/USERNAME/PASSWORD/SUDO_PASSWORD/KNOWN_HOSTS/
TIMEOUT_SECONDS settings remain. Passwords are not set by this editor.
The remote host must provide python3, kubectl and its existing sudo Kubernetes
access; the deployment no longer reads or runs send_ctrl_510.sh.
Legacy script-reading helper methods remain only for compatibility/tests.
Dynamic requests always map PCI irrespective of legacy CELL_ID_FIELD settings.

Build backend and restart its existing foreground Maven process with Ctrl+C,
then mvn spring-boot:run from backend. Do not start a second server on 8080.
For JAR deployment use the newly built backend/target/digital-twin-1.0.0.jar.
Refresh frontend; production hosting must serve the new Frontend-React/build.
No live xApp control is sent by automated tests.
