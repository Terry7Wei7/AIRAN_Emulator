# 和碩 SMO 相容模式（第一版）

## 範圍

保留 Java KPI／PM journal、官方 Rel-17 模型、既有 ME 廠商相容模型、PM Job 與 SFTP 引擎。
`O1_COMPAT_PROFILE=standard` 為程式預設；部署範本改為 `pegatron`，映像為 `airan-o1-agent:v15-pm-window`。
相容模式輸出是模擬數據，不代表真實 CU／DU 或通過 3GPP／廠商認證。沒有執行遠端部署或重啟既有 Pod。

## 格式與網元識別

以 backend 的 `A20261028.2002+0000-2017+0000_141-cu.xml` 及
`A20261028.2007+0000-2022+0000_141-du1.xml` 為參考，保留原本 10／89 個計數器名稱及固定 p 編號，再擴充為 CU 121 項、DU 91 項。
新增名稱若可從 1411028arc 找到，沿用其 p；其餘使用 9000000 起的 AIRAN 擴充編號，不代表廠商確認。
保留 Radisys namespace、fileformatversion 大小寫、measuredEntity、文字 job、空 repPeriod、裝置層以 measType 表示數值等特徵。
每 Cell 的輸出參數已擴充；CU-UP Function 保留原 volume 欄位，新增未建模的 F1-U volume 亦為零值。
CU 與 DU 使用相同時間窗；granPeriod 使用真正的區間長度，不複製樣本 900 秒／901 秒不一致問題。

檔名：`AYYYYMMDD.HHMM+0000-HHMM+0000_<gNB>-cu.xml` 與同名 `-du1.xml`，UTC。
為符合樣本分鐘精度檔名，第一版每 gNB 僅支援一個 UNLOCKED PM Job。
v15 將新時間窗起點向上對齊完整分鐘，並保留跨模擬 run 的已產檔結束時間水位，避免重用同一分鐘。
模擬結束只補齊完整 report 週期；不產生未滿週期的尾段，避免尾段檔名與下一輪撞名。
重新開始模擬時，開始前不足一分鐘及結束時不足一個 report 週期的資料不納入相容模式 PM；Java journal 仍保留原始資料。
若有既有未對齊的舊 checkpoint，需先做備份重設；不會自動覆寫既有不同內容的檔案。
預設 PM Job 仍是每 60 秒彙整及產檔；本次沒有擅自改為樣本的 15 分鐘。週期仍由現有 PerfMetricJob 配置。

ME id 預設 `gnb-<gNB>`，可用 `PEGATRON_MANAGED_ELEMENT` 覆寫。
ME 相容模型的 NRCellCU／NRCellDU id 與 PM DN Cell 值統一為 9 位 NCI 十六進位文字。
例如 NCI=9994241 對應 `000988001`（以實際程式轉換為準）。不複製和碩實體網元的 PLMN／Cell ID。
PM DN：`ManagedElement=gnb-610, NRCellDU=<NCI hex>`；CU 對應 NRCellCU。
官方 Rel-17 模型維持 RU id，不改動模擬或 E2 的識別。
CU-UP 是同一 gNB 的邏輯投影，不額外建立 Pod；SMO 是否要求額外 CU-UP datastore 階層仍需現場確認。
若 SMO 強制使用 PLMN+NCI 編碼或固定 ManagedElement=Pegatron，需依其註冊規則調整，不能跨多個 gNB 一律假造同一識別。

## 計數器來源／限制

| 和碩計數器 | 來源與彙整 |
|---|---|
| RRC.ConnEstabAtt.sum | PM journal 接入嘗試增量加總 |
| RRC.ConnMean | 依 tick 秒數加權的連線 UE 平均 |
| RRC.ConnMax、OR.UESA.MaxRrcConnectedUes | 最大連線 UE 數 |
| RRU.PrbTotDl／Ul | PRB 使用率百分比，依時間加權 |
| RRU.PrbUsedDl／Ul | 已使用 PRB 數，依時間加權 |
| RRU.PrbAvailDl／Ul | 可用 PRB 數，依時間加權 |
| gnb.PEE.CellAvailPer | 各 Cell 可用秒數／取樣秒數 ×100 |
| CU_availability、DU_availability | 此次選中 Cell 可用率的算術平均（虛擬裝置近似） |
| RU_availability | 各選中 Cell 的 NCI → 可用率 JSON |
| RRC／DRB 接入、Intra／Inter 換手、RRC 重建 | journal 事件增量加總；bare／sum 別名明確映射 |
| DRB.UEThpDl/Ul.5QI9、PDCP.UEThpDl/Ul | 現有每 UE 平均 kbps，按 tick 秒數加權；目前只有預設 5QI 9 |
| DRB.AirIfDelayDl/Ul、DRB.AirIfDelayDl/UlAvg.5QI9 | FIFO 端到端佇列延遲近似，ms；delaySum / delivered，非獨立空口延遲 |
| DRB.PacketLossRateUl、DRB.PdcpPacketLossRateUl.5QI9 | 週期 dropped / (delivered + dropped)，整數 ppm；FIFO 模型近似，非真實 PDCP 層 |
| DRB.PdcpPacketDropRateDl、.5QI9 | 同上，DL queue loss 近似；含溢出、逾時、radio/release drops，非純 PDCP 丟棄 |
| 其餘 | 0，見 PM_COUNTER_UNSUPPORTED.csv |

目前未建模：PDU Session／S-NSSAI、F1-U、HO preparation/resource allocation、重建原因分類、獨立 5QI 1、硬體耗電／溫度、TB／HARQ 等。上述輸出保留為 0，不能解讀為設備量測正常或零故障。RRC `.0..15` 與 DRB `.1..9` 全數輸出，但現有事件只累積 RRC 原因 0 與 DRB 5QI 9，其他分類為 0。不把 DRB 建立當作 PDU Session 建立，也不把 cell volume 冒充 F1-U volume。

完整映射見 [PM_COUNTER_MAPPING.csv](PM_COUNTER_MAPPING.csv)，未支援清單見 [PM_COUNTER_UNSUPPORTED.csv](PM_COUNTER_UNSUPPORTED.csv)。每次啟動也產生 `/var/lib/o1/pegatron-counter-mapping.json`，含來源、單位、simulated / simulation-proxy / unsupported、p 編號來源。SMO 需確認新增名稱與擴充 p 的解析支援，FIFO proxy 與真實廠商空口／PDCP KPI 不可視為完全等價。

PM Job 可選輸出別名或來源名稱；未選取欄位仍填 0。AIRAN.ALL 輸出全部映射。若既有 Job 是明確列舉舊 metrics，須更新清單或使用 AIRAN.ALL，否則新增欄位不會自動啟用。吞吐量不將 5QI 9 複製到 5QI 1，避免相加重複計算。延遲、丟包使用封包加權，不能將每 tick 百分比直接平均；SUCC/ATT 必須在 SMO 使用同一物件、同一週期相除並處理零分母。

本次未新增 MeasurementControl 寫入橋接；PMControl 的 SFTP 寫入仍使用既有 airan-smo-pm namespace，
PerfMetricJob 使用原本 Rel-17 介面。與樣本完全相同的無前綴 MeasurementControl／PMControl RPC 不能視為已支援；需確認 SMO 實際 RPC。
提供的 CU／DU datastore 檔內容相同且只有 CU 結構，因此未憑空複製完整廠商 datastore、硬體參數或私鑰。

## 產檔、傳送與查詢

PM Agent 從 simulation_state 取得 RU/NCI 身份，從 pm_tick_sample 取得週期統計。
若當前 gNB 的 Cell inventory 不完整、NCI 重複，拒絕產出錯誤識別的 PM。
每個回報窗先驗證兩份 vendor XML，再登記 SQLite outbox，沿用既有 SFTP、重試及成功收據。
Files 查詢同時顯示 CU／DU 兩份最新檔案；個別 SFTP 成功／失敗仍獨立追蹤。
舊格式繼續使用原 XSD；廠商格式使用專用結構／固定 p／有限數值驗證，並不宣稱符合原本 XSD。

## 啟用步驟（由使用者執行）

在專案根目錄：

```bash
cd backend/o1-agent
minikube image build -t airan-o1-agent:v15-pm-window -f netconf/Dockerfile .
```

此 Dockerfile 從原始碼編譯 Netopeer2 等元件，需要可下載套件；不會修改現有執行中 Pod。
v15 已建置並更新 gNB 510、610 的 O1 Pod；未重啟 Java 後端或打包 JAR。後端使用 JAR 時，之後須重新打包以包含新版部署範本。
之後重新部署 O1 Agent（開始情境模擬會走既有部署流程），確認新映像與 profile。
既有 PVC 的 PM Job 仍保留；如有多個啟用 Job，先停用到只剩一個。

```bash
kubectl get deployment gnb-610-o1agent -n ranemu -o jsonpath='{.spec.template.spec.containers[0].image}'
kubectl exec -n ranemu deployment/gnb-610-o1agent -c o1-agent -- printenv O1_COMPAT_PROFILE
kubectl logs -n ranemu deployment/gnb-610-o1agent -c o1-agent --tail=100
```

成功產檔應看到 `PM XML ready A...-cu.xml profile=pegatron` 及 `...-du1.xml`，傳送成功仍是 `PM SFTP uploaded`。
若只需要回復輸出格式，可將 Deployment 的 O1_COMPAT_PROFILE 改回 standard；要持久保持，部署範本也需一起調整。

## 驗收

1. SMO 讀取 ME 的 Cell id，與產檔的 NRCellCU／NRCellDU DN 對應。
2. CU／DU 同一窗口皆成功上傳，確認 SMO Parser 不只接受 XML，也能歸檔到正確 gNB。
3. 先比對可確認的 RRC 人數、PRB 與 Cell Availability。
4. 取得廠商單位／5QI／分佈定義後，再逐項替換 zero-filled 計數器。

離線測試涵蓋樣本 catalog、CU／DU 結構、同時間窗、加總／可用率、模型識別、scope、缺失身份、雙檔 outbox 與標準模式回歸。
尚未執行 SMO 連線／Parser 現場驗收，也未重建或部署 Kubernetes image。

## PM 重新開始與備份（2026-12-07）

`backend/o1-agent/tools/reset_pm_state.py` 必須在 Pod 內以 `--apply` 明確執行。
腳本先暫停唯一的 `/app/pm.py`，使用 SQLite backup 備份到持久化的
`/var/lib/o1/maintenance-backups/<UTC>/pm.sqlite`，並將 outbox XML／part 移到同目錄的 files。
再清空 samples、產檔佇列與 SFTP 收據，重設各 PM Job 起點至新的完整分鐘。
保留 run ID／journal cursor 避免舊資料回放；保留 NETCONF、PM Job、SFTP 憑證與目的地。
它不刪 MySQL、SMO 遠端檔案，也不刪備份。reset 前尚未傳送的檔案留在備份，不自動補傳。
若要還原，必須先停止 PM writer，並連同 XML／SQLite 備份一致還原；不要在 writer 執行中直接覆蓋資料庫。

執行範例（維護中會暫停 PM 收集／傳送）：

```bash
kubectl exec -i -n ranemu deployment/gnb-610-o1agent -c o1-agent -- python3 - --apply < backend/o1-agent/tools/reset_pm_state.py
```

本次已建置 `airan-o1-agent:v15-pm-window` 並套用至 gNB 510、610；233、910 未更新。
後端未重啟；JAR 若內含舊範本，之後須重新打包以帶入 v15 範本，避免再次部署時退回舊版。

## SMO FM 告警訂閱相容（v16，2026-12-07）

原本 `_3gpp_common_fm.yang` 已包含於 smo-vendor 套件且被 NRM 引用，但僅被動匯入不能提供其頂層通知。
launcher 現在明確安裝 `_3gpp_common_fm`，並在管理員 NACM read 清單中加入該模組，保留其他寫入限制。
模組、namespace、revision 沿用 SMO 提供的原始檔，不替換官方 Rel-17 模型。
新增離線雙模型驗證與 `tools/check_fm_subscription.py`，在 Pod 內使用現有憑證、固定已知 host key，
以 get-schema 與真實 subtree／XPath create-subscription 驗證 notifyNewAlarm、notifyChangedAlarm、notifyClearedAlarm。
不輸出密碼、不修改設定、不發送假告警。此修正僅提供告警訂閱介面，未新增故障事件到 FM 通知的產生引擎，亦未實作 getAlarmCount RPC。

已建置 `airan-o1-agent:v16-fm-subscription` 並更新 gNB 510、610；兩組訂閱驗證通過。
部署範本改為 v16；PM 時間窗修正及既有 SFTP 保留。未重啟 Java 後端，233／910 未更新。

## UTC 時間戳契約（v17，2026-12-07）

PM `recordedAt`／run `startedAt` 改為 Instant + Hibernate TIMESTAMP_UTC，避免 JVM 時區參與 LocalDateTime 的 JDBC 轉換。
每筆新 runtime_json 的 `pm.recordedAtEpochMs` 由同一個 Instant 產生。O1 使用 JSON_EXTRACT 讀取 canonical epoch，優先於舊 recorded_at；PyMySQL session 固定 UTC。
Store 接收 aware datetime 時保留其 instant，不能使用 replace(tzinfo=UTC) 覆蓋既有 offset。

本機現有舊列已實測比 UTC 少 8 小時，因此部署範本明確設定 `PM_LEGACY_TIMESTAMP_OFFSET_SECONDS=28800`。
此設定只作用於缺少 epoch 的 naive 舊列；有 epoch 或 aware timestamp 不再補時差。其他新環境預設應使用 0，不能依台灣顯示時區一律加 8 小時。
未直接 UPDATE MySQL 歷史時間欄位；舊資料透過相容讀取處理，原始資料保留。

首次更新後使用 `tools/reset_pm_state.py --apply --reload-journal`：先備份 SQLite／outbox，清除本機錯誤時間樣本與待傳報表，cursor 重設為 0，重讀當前 run，再從新的完整分鐘產報表。
先前已送出的全零 XML 不自動覆寫，封存檔也不補傳。NETCONF／PM Job／SFTP 設定保留。

v17 O1 映像已建置；Java 後端 JAR 已打包，仍需由使用者重啟其自行啟動的後端，才能讓之後的新樣本具備 canonical epoch。
在後端重啟前，已確認偏移的舊 writer 樣本仍可透過 legacy 設定正確對齊。
