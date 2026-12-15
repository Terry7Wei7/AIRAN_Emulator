# PM KPI 第一階段（2026-11-09）

> 本頁記錄 v7 第一階段。v8 已完成延遲、丟包與 RRC 重建，請另見 [第二階段說明](PM_PHASE_TWO.md)。

## 使用方式

拓樸設定 → 模擬 →「PM／故障情境（第一階段）」設定：

- RRC 建立失敗率、DRB 建立失敗率、換手失敗率：0～100%，按每次程序嘗試抽樣；預設 0%。
- 失敗重試間隔：1～300 個模擬秒，預設 3 秒。
- 隨機種子：同一種子、場景、事件與 tick 可以重現相同判定；不是每次讀 API 重抽。
- 設定保存在 `scene.pm_config`，隨場景儲存；執行中鎖定，下次開始才套用。

按開始情境模擬建立新 Run ID。左側顯示每個 RU 的 RRC／DRB／同 gNB 換手
嘗試、成功、成功率、Cell Availability，以及當前實際吞吐量與 PRB 使用率。

RRC 失敗不嘗試 DRB。RRC 成功、DRB 失敗時，只重試 DRB。尚未取得 DRB 的
UE 吞吐量與分配 RB 為 0。換手失敗保留來源 RU；來源關閉則斷開並走基本重新接入。
後者不是第二階段的 RRC Re-establishment，沒有偽造重建成功 Counter。

開始新模擬仍清除既有 Radio Control 保留；下發成功後仍優先保留指定 RB。
即使被指定 RB，未完成接入的 UE 也不產生吞吐量，保留區間仍由現有控制策略管理。

## 資料流與資料表

前端啟動 → `POST /api/simulation-state/{sceneId}/start`（body 為 PM 設定）→
回傳 `runId` → 每次 PUT 的 `data.pm_run_id` 帶上該 ID →
後端接入／換手判定 → RB 與吞吐量排程 → 同一交易保存：

| 資料 | 用途 |
| --- | --- |
| `simulation_state` | 最新狀態；增加 JSON 的 `pm_run_id`、`pm` 與 UE PM 狀態，不改現有欄位 |
| `pm_simulation_run` | 每次模擬的設定、種子、進度、狀態與累計統計 |
| `pm_procedure_event` | RRC／DRB／HO 嘗試結果，含 UE、來源／目標 RU、tick |
| `pm_tick_sample` | 每個 run/tick 的事件增量、各 RU 數值與權威 runtime JSON |

場景鎖與 `(run_id,tick)` 唯一鍵避免重複計數。同 tick 重送回傳已保存結果；
過期 Run／非連續 tick 拒絕寫入。新 Run 將前一 Run 標記 SUPERSEDED，歷史仍保留。
前端採用後端保存回傳的 UE，而非保留失敗判定前的樂觀吞吐量。
舊客戶端未傳 Run ID 時仍走原儲存流程，不產生本階段事件；新版前端要求新版後端。

`POST /api/simulation-state/{sceneId}/runs/{runId}/end` 結束 Run；正常完成／停止後由前端送出。
PM 設定、事件與樣本均保存資料庫；新增表的時間以 UTC 寫入。

## O1 PM 彙整

O1 Agent 由 `simulation_state` 辨識目前 Run，再直接查詢 MySQL `pm_tick_sample`。
以 sample ID 作 checkpoint，每次批次補讀最多 1,000 筆，不只取最新快照；
只納入自己 gNB 的 RU。SQLite 樣本插入與 checkpoint 同一交易提交，重讀不重計。
新 Run 分開報告；切換時輸出舊 Run 最後不足週期的 partial granule，避免丟棄短情境事件。
最後樣本時間向下一整秒取整作為 partial 結束時間，XML 標記實際縮短 granule duration。
初次讀取會包含 tick 0 的接入事件。原始 MySQL 歷史保留，不會因重啟或新情境刪除。
目前即時 Agent 追蹤最新 Run；若 Agent 離線期間完整跑完並切換多個 Run，舊 Run
仍保存在 MySQL，但不會自動逐一補產報告。歷史批次重放可後續擴充。

沿用既有 PM Job／XML／FTP／下載流程；新 Counter 也可透過 NETCONF PM Job 選擇。
`AIRAN.ALL` 包含原 4,734 個名稱及本階段新增名稱，未建模的第二階段 Counter 仍為 0。
XML 保留 `suspect=true`，表示模擬近似，非實體設備完整協定量測。

| PM Counter | 單位與彙整 |
| --- | --- |
| RRC.ConnEstabAtt.sum / Succ.sum | 程序事件數，加總；目前歸入模擬 cause 0 子項 |
| DRB.EstabAtt.sum / Succ.sum | 程序事件數，加總；目前使用預設 5QI 9 子項，未模擬完整 QoS Flow |
| MM.HoExeIntraReq / Succ / Fail | 同 gNB 換手，來源 RU 計數，加總 |
| MM.HoExeInterReq / Succ / Fail | 跨 gNB 換手，來源 RU 計數，加總 |
| RRC.ConnMean / ConnMax | 已完成 RRC 的活躍連線 UE，時間加權平均／最大值 |
| DRB.UEThpDl/Ul、PDCP.UEThpDl/Ul | kbps，模擬每個 RRC 連線 UE 的平均吞吐量代理；並非 ms 延遲 |
| AIRAN.CellThpDlKbps/UlKbps | RU 總實際吞吐量，kbps，時間加權平均 |
| AIRAN.CellThpDlKbpsMax/UlKbpsMax | RU 總實際吞吐量峰值，kbps |
| RRU.PrbUsedDl/Ul | 不重複 RB 數，時間加權平均；共享區塊不重計 |
| RRU.PrbTotDl/Ul | 0～100%，本模擬資源模型的頻域占用比例，時間加權平均 |
| AIRAN.PrbUtilDlPctMax/UlPctMax | 上述 PRB 占用比例的峰值 |
| RRU.PrbAvailDl/Ul | 模擬頻寬／SCS 下的可用 PRB 數，RU 關閉為 0 |
| Sys.CellAvail | 可服務模擬秒數 ÷ 已量測模擬秒數 × 100%；依 RU 開關，非 DRB 成功率 |
| AIRAN.CellAvailableSeconds / MeasurementSeconds | 可服務／量測模擬秒數，加總 |
| AIRAN.VolumeDlBytes/UlBytes | 實際吞吐量 × tick 時間換算 bytes，加總 |
| AIRAN.AccessibilityPct / DrbSetupSuccessPct | 先加總成功及嘗試，再除；無嘗試為 100% |
| AIRAN.HoIntraSuccessPct / HoInterSuccessPct | 先加總成功及嘗試，再除；無嘗試為 100% |

無有效樣本與「有樣本但沒有嘗試」不同：無樣本值為 0 並保留 suspect；
有樣本但零嘗試時成功率為 100%，前端另外標示「無嘗試」。
吞吐量/PRB/可用率根據模擬 tick 時間計算，PM 檔案依既有壁鐘 Job 週期輸出。
每 tick 秒數採該 tick 結果代表前一個 tick 間隔；tick 0 只計事件，不累加時間或流量。
PRB 是現有簡化排程模型的占用率，不宣稱為 slot 級真實 3GPP PRB-time 量測。

## GREIGNS 對接確認

本次不修改外部 GREIGNS 程式。請採用以下映射，不能把不同單位塞入舊名稱：

- Accessibility：`AIRAN.AccessibilityPct` 或 RRC 成功／嘗試的週期加總比。
- Availability：`Sys.CellAvail`；DRB 建立成功率另用 `AIRAN.DrbSetupSuccessPct`。
- Downlink／Uplink Throughput：`AIRAN.CellThpDlKbps/UlKbps`；需要 MAX 使用 Max 項。
- PRB Utilization：`RRU.PrbTotDl/Ul`（百分比）。
- Mobility：`AIRAN.HoIntraSuccessPct`；需要跨 gNB 請另用 Inter 項。
- Delay：第二階段提供；不要使用 `PDCP.UEThp*` 假裝延遲。
- 次數跨 PM 檔案用 SUM，成功率由總分子／總分母計算，不做整數 AVG。
- Retainability、UL Packet Loss、真正的延遲與重建模型尚未實作。

## 啟用新版

本次修改程式與建置產物；不直接重啟提供 API 的後端，也不改動目前運作中的 O1 Pod。

1. 先建置 O1 映像（專案根目錄）：

   ```bash
   minikube image build -t airan-o1-agent:v7-pm-phase1 -f netconf/Dockerfile backend/o1-agent
   ```

   已有 `v6-pm-login` 時，可使用 `-f netconf/Dockerfile.phase1` 快速增量建置。

2. 建置後端 `cd backend && mvn package`，以新 JAR 重啟目前提供 API 的後端。
   開發設定 `ddl-auto=update` 自動建立三張表；使用 `validate` 時先執行
   `backend/migrations/20261109_pm_phase_one.sql`。不要刪除既有資料。
3. 更新前端。開發伺服器會載入原始碼；正式環境需部署新版 `Frontend-React/build`。
4. 在拓樸設定開始新的模擬，後端按既有部署流程使用 `v7-pm-phase1` 建立／更新 Agent。
   既有 NETCONF 帳密 Secret、Host Key 與對外 Port 保持既有配置。
5. O1 DB 帳號需具備新表 `pm_tick_sample` 的 SELECT 權限；若本來就有資料庫整體讀取權限則不需另外設定。

資料檢查（MySQL）：

```sql
SELECT id, scene_id, status, last_tick FROM pm_simulation_run ORDER BY started_at DESC;
SELECT run_id, procedure_name, outcome, COUNT(*) FROM pm_procedure_event
GROUP BY run_id, procedure_name, outcome;
SELECT id, run_id, tick, duration_seconds FROM pm_tick_sample ORDER BY id DESC LIMIT 10;
```
