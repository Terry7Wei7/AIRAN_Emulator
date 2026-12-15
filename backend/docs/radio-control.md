# Radio Control

The strategy page exposes `radio-control` and `interference-management`.
Only Radio Control is implemented. POST `/api/strategy/deploy` executes the
fixed command on the configured SSH host and returns `DEPLOYED` or `FAILED`:

```sh
cd "$HOME/ran_emulator_test" && sudo -S -p '' -- ./send_ctrl_510.sh
```

The command uses SSH stdin for the sudo password. It never accepts commands
from the browser. Success requires exit code 0 and both `10.100.95.110:9080`
and `send_ctrl - OK` in the output. Results are saved in `strategy_record`
and sent through the existing WebSocket deploy topic. The HTTP response also
reports the final result, so a disconnected WebSocket cannot hide completion.
Unmeasured PRB/interference improvements are not reported.

## Backend setup

On the machine running the backend, first connect with your actual SSH username:

```bash
ssh k200@140.96.102.193
```

Verify the host fingerprint against the remote server, accept it into known_hosts,
then exit. Run this as the same OS user that starts the backend; for Docker, mount
that known_hosts file read-only and set `RADIO_CONTROL_KNOWN_HOSTS` to its container path.

Supply credentials to the backend process (not to React):

```bash
export RADIO_CONTROL_USERNAME=k200
read -r -s -p 'SSH password: ' RADIO_CONTROL_PASSWORD
printf '\n'
export RADIO_CONTROL_USERNAME RADIO_CONTROL_PASSWORD
# If sudo uses a different password:
# read -r -s -p 'sudo password: ' RADIO_CONTROL_SUDO_PASSWORD
# export RADIO_CONTROL_SUDO_PASSWORD
java -jar target/digital-twin-1.0.0.jar
```

Defaults: host `140.96.102.193`, port 22, command timeout 30 seconds,
known-hosts `${user.home}/.ssh/known_hosts`. Empty sudo password falls back to
the SSH password. Override with `RADIO_CONTROL_HOST`, `RADIO_CONTROL_PORT`,
`RADIO_CONTROL_TIMEOUT_SECONDS`, `RADIO_CONTROL_KNOWN_HOSTS` as needed.
Existing database and Kubernetes environment settings must still be supplied.

The application does not auto-retry remote commands. A timeout/disconnection
may occur after the remote script has started; check remote state before retrying.
The in-process lock prevents concurrent executions within one backend instance.

Validation uses mocked SSH execution and never changes live radio equipment.
Actual host/login/sudo/script execution must be tested after credentials and
known-hosts are configured.

## Persisted RB control

Select the target saved scene before deployment. The backend reads the remote script
with SSH `cat`, extracts its single-quoted curl `-d` JSON, and validates its target
before executing it. `ran_name` determines gNB/PLMN; `ctrl_msg.cell_id` matches PCI
by default (confirmed for this deployment). `ue_id: "1"` maps to simulator `UE1`.
Only one matching RU is accepted. If parsing or matching fails, no control is sent.

On success, rules are stored in `saved_scenes.radio_control_json`, and the current
`simulation_state` and saved UE list are updated. Future simulation responses and
runtime saves reserve these rules before demand-based scheduling and allocate
only the remaining free PRBs to uncontrolled UEs. Both control
activation and runtime writes lock the saved scene row, preventing a stale in-flight
tick from overwriting new RB allocations. Rules survive backend restarts and apply
only while the UE is served by the matched RU. Other scenes/RUs/UEs are unaffected.

The sample script assigns UE1 and UE2 the same shared block 0/110, and UE3 110/97;
these are group allocations and are not split into individual equal shares.
The current model bounds these blocks to 273 PRBs. Changing bandwidth to a smaller
capacity is rejected by the simulation response if the controlled block no longer fits.

Hibernate `ddl-auto: update` adds `radio_control_json` on startup. If schema changes
are managed separately, use `sql/radio-control-policy.sql` only when the column is absent.
Existing scenes have no rules until a successful Radio Control deployment. A later
successful deployment replaces that scene's rules. There is currently no reset button;
clear `radio_control_json` to NULL for that scene to return to simulator allocation.
This affects model RB fields, not real hardware readback. Delivered throughput is
recomputed after RB control and every subsequent tick by UeThroughputService.
The success response is the radio-control endpoint response.

## 策略頁吞吐量前後比較

拓樸頁開始新一輪模擬、RB 重設成功後，清空此場景的前後比較與摘要卡。每次 Runtime 儲存成功，使用伺服器回傳的實際 UE 吞吐量及 tick 存入本瀏覽分頁的 sessionStorage。即使策略頁未開啟，也會收集本輪資料。策略頁每秒讀取 Runtime，補充目前資料；同一 tick 不重複新增，較舊 tick 忽略，不會清除既有資料。X 軸使用模擬 tick，從 0 開始。這是前端本輪歷史，並非資料庫永久歷史記錄。

成功的 `/api/strategy/deploy` 回應提供 `affectedUes: [{ruId, ueId}]`，依實際控制規則決定受控清單。模擬一開始即可查看所有已出現的 RU／UE 組合的 Before 曲線；下發中保持圖表掛載及目前選擇，成功下發後再限制為受控 UE 清單。僅比較選取 UE 在目標 RU 的 DL 或 UL 實際吞吐量，不使用 Demand；離開目標 RU 或缺少數值的 tick 留空。

按確認下發前最後收集的 tick 作為 Before 結束邊界。SSH 下發期間暫停收集，成功後的新 tick 才列為 After，虛線標示下發邊界。每個 tick 一個值，避免同一 tick 在控制寫入及輪詢時反覆新增點，造成垂直折線。重新下發成功後比較新一次下發；重新開始情境模擬時清除上一輪。

Summary 卡顯示有效 Before / After tick 的算術平均吞吐量、有效樣本數、絕對差與 `(After平均 − Before平均) / Before平均 × 100%`。下降顯示負數；Before 為 0 且 After 大於 0 時，百分比無法定義，顯示說明；缺少任一側資料時不計算 Delta。這是模擬吞吐量的觀測對比，不直接讀取遠端基地台實測結果。

## 每次情境模擬的 RB 規則生命週期

拓樸設定按「開始情境模擬」並完成基本驗證及 E2 Agent 部署後，前端呼叫 `POST /api/simulation-state/{sceneId}/start`。後端鎖定此場景、清除 `radioControlJson`、清除 Runtime 中的控制標記及保留區間，再依一般 Demand / SINR 排程重新計算 RB 與吞吐量並同步場景 UE 資料。重設失敗時不開始模擬。

本次模擬若 Radio Control 確認下發成功，既有下發流程重新儲存控制規則；後續 KPI 計算與 Runtime 寫入都保留指定 RB，再分配剩餘資源。直到下一次「開始情境模擬」才清除。停止模擬或切換頁面不清除，其他場景不受影響。重設僅作用於模擬排程，不會撤銷遠端 xApp。

策略頁使用本地請求鎖保護確認下發按鈕與場景選擇，直到 HTTP 回應處理完成才解除；即使 WebSocket 較早通知完成，也不能重複下發。
