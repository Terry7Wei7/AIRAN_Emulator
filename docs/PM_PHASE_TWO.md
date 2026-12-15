# PM KPI 第二階段：延遲、丟包與 RRC 重建（2026-11-10）

## 使用方式

拓樸設定 → 模擬 → PM／故障情境 → 展開「延遲、丟包與 RRC 重建」。
設定隨場景儲存，開始新 Run 時固定；執行中不能修改。即時總覽 UE Runtime KPI 新增
連線狀態、DL／UL 估算延遲（ms）、UL 丟包率（%）。模擬側欄顯示各 RU 累計統計。
未送達任何封包時延遲顯示「—」，不把缺樣本當成 0 ms。

| 設定 | 預設 | 意義 |
| --- | --- | --- |
| DL／UL 傳輸丟包機率 | 0% | 每個已消耗傳輸資源的封包被丟棄的機率，不包含佇列丟包 |
| 封包大小 | 1500 bytes | 固定大小的應用流量封包，64～9000 |
| 每 UE 每方向佇列容量 | 1024 封包 | 滿載後新到封包丟棄，DL／UL 分開 |
| 佇列封包逾時 | 1000 ms | 等待超時的封包從 FIFO 移除，10～60000 |
| 基礎傳輸延遲 | 5 ms | 加在模擬排隊／傳送完成時間上的固定延遲 |
| 失聯 SINR 門檻 | -10 dB | 低於門檻累計失聯計時，未知值不視為壞訊號 |
| 低 SINR 持續時間 | 2 秒 | 短暫下降不觸發失聯；恢復時重設計時 |
| 額外失聯機率 | 每 UE 每分鐘 0% | 可選的故障注入，換算每秒 hazard，不是每秒套用同一百分比 |
| RRC 重建失敗率 | 0% | 每次實際重建嘗試的失敗機率 |
| Context 保留時間 | 30 秒 | 同 gNB 且期限內視為保有 Context；不同 gNB／逾期走無 Context fallback |
| 最多重建嘗試 | 3 次 | 達上限仍失敗才記錄最終 Call Drop |
| 重建等待上限 | 30 秒 | 找不到可用目標也會等待到上限，再記錄 Call Drop |

故障及封包錯誤沿用第一階段隨機種子。額外失聯機率用
`p_tick = 1 - (1 - p_minute)^(1/60)`；100% 的端點對應每次檢查都觸發，測試時可使用。
重建等待沿用「失敗重試間隔」，沒有可用／足夠 SINR 的目標不憑空增加重建嘗試數。

## 封包模型

保留 Java／Sionna 的傳播、MCS 與 RB 排程，將排程吞吐量視為傳輸能力，再以該能力
服務 UE 的 DL／UL FIFO。每個 UE 的 Demand 轉為固定大小封包，10 ms 一個內部步進。
使用同到達時刻的封包批次，避免為高流量建立數百萬個 Java 物件。

1. 由 Demand 與封包大小產生到達數，保留不足一個封包的餘數。
2. 丟棄已逾時封包；容量不足時丟棄新封包。
3. 依 RB 排程能力服務 FIFO，保留不足一個封包的序列化資源。
4. 傳輸錯誤消耗資源但不產生成功吞吐量；此版不做 HARQ／RLC 重傳。
5. 成功送達才計入實際 DL／UL Mbps，延遲為完成時間－到達時間＋基礎延遲。

到達時刻採各 10 ms 子步中點、完成時刻採子步末端，延遲具有 10 ms 模型解析度，
不宣稱能解析真實微秒級無線／F1 時延。大批次錯誤數使用有界常態二項近似；小批次
使用 Bernoulli 抽樣。未建立 DRB／RRC 重建期間傳輸能力為 0，但仍有應用流量排隊，
可能因滿載或逾時丟棄。這是開迴路持續流量，不模擬 TCP 壅塞控制或真實應用 socket。

排程時會加入既有 backlog 需求；使用者降低 Demand 至 0 後，仍可排空待傳封包，
不會永久卡住。排程後恢復原 Demand。換手時佇列跟著 UE 移動，記錄 TransferredIn／Out
以維持每個 RU 的封包帳；失聯等待時維持上一個佇列歸屬。UE 離開／刪除或最終斷線時，
待傳封包記為 release drops。一般停止模擬不假造丟包，保留 pending 與佇列在該 Run。

整體守恆：`先前 pending + 本期 offered = delivered + dropped + 期末 pending`。
按 RU 檢查時另外加上轉入／轉出。仍 pending 的封包不先算成丟包。

tick 0 只有建立連線／事件，沒有時間流逝，因此流量與成功吞吐量為 0；tick 1 開始送封包。
Radio Control 立即修改容量與保留 RB；已送達吞吐量不在下發時被理想值覆蓋，下一個
PM tick 才反映新容量下的成功傳輸量。策略前後比較因此使用送達結果。

## RRC 重建狀態

`CONNECTED → RADIO_LOSS → REESTABLISHING → 有／無 Context 成功 → DRB 建立`

- RU 關閉立即觸發失聯；持續低 SINR 或額外故障注入也可觸發。
- 失聯後先等待重試間隔，期間沒有成功吞吐量，不立即偷偷換成新 RRC 接入。
- 同 gNB 且 Context 未逾期：`SUCCESS_WITH_CONTEXT`。
- 跨 gNB／逾期：模擬 RRC Setup fallback 完成，`SUCCESS_WITHOUT_CONTEXT`。
- 重建成功後仍需 DRB 建立；DRB 失敗使用第一階段重試。
- 重建嘗試上限或等待期限到達：一次 `CALL_DROP`，清掉待傳資料，等待後可新接入。
- 找不到目標時不增加 `RRC.ReEstabAtt`；但等待上限到達仍可產生 Call Drop。

使用者原表的 `(Att - SuccWith - SuccWithout)/Att` 是「重建嘗試未成功比例」，不是
最終斷線率。一次失敗後第二次成功會有 50% 嘗試失敗率，但最終斷線率仍是 0%。
本版兩者分開提供，避免把成功恢復的 UE 誤算成掉線。

## PM 欄位與單位

| 欄位 | 計算／聚合 |
| --- | --- |
| AIRAN.DelayDlMs／DelayUlMs | SUM(DelaySumMs) / SUM(DeliveredPackets)，只對成功送達封包計平均 |
| AIRAN.PacketLossDlPct／PacketLossUlPct | 100 × SUM(DroppedPackets) / SUM(DeliveredPackets + DroppedPackets) |
| DRB.PacketLossRateUl、.9 | 上述 UL 比例 × 1,000,000，整數 ppm；5QI 9 模擬代理 |
| AIRAN.OfferedPacketsDl／Ul | 生成封包數，週期加總 |
| AIRAN.DeliveredPacketsDl／Ul | 成功封包數，週期加總 |
| AIRAN.DroppedPacketsDl／Ul | 溢位＋逾時＋傳輸錯誤＋釋放丟棄，加總 |
| AIRAN.OverflowDrops／TimeoutDrops／RadioDrops／ReleaseDrops + Dl／Ul | 分原因加總 |
| AIRAN.PendingPacketsDl／Ul | 期末待傳數，取最後樣本，不做時間平均 |
| AIRAN.TransferredInPackets／TransferredOutPackets + Dl／Ul | 換手時移轉的待傳數，加總 |
| AIRAN.DelaySumMsDl／Ul | 成功封包延遲總和，毫秒，加總 |
| RRC.ReEstabAtt | 實際重建嘗試數，加總 |
| RRC.ReEstabSuccWithUeContext | 保有 Context 的重建成功數，加總 |
| RRC.ReEstabSuccWithoutUeContext（及 .sum） | 無 Context fallback 成功數，加總；.sum 是相同數值的相容別名，不再與本體相加 |
| AIRAN.ReestabFailureCount | 失敗嘗試數，加總 |
| AIRAN.RadioLinkFailureCount | 失聯事件數，加總 |
| AIRAN.RecoveredCount／CallDropCount | 已恢復／最終失敗的失聯事件數，加總 |
| AIRAN.ReestabFailurePct | 100 × 失敗嘗試 / 重建嘗試；零嘗試為 0 |
| AIRAN.CallDropRatePct | 100 × CallDrop / (Recovered + CallDrop)；等待中的事件不列入分母 |
| AIRAN.RetainabilityPct | 100 - CallDropRatePct；沒有已結束事件時為 100 |

PM 仍使用 phase-one 資料庫事件及 tick journal，已提交的佇列／Context 狀態保存在
`pm_simulation_run.context_json`，重送 tick 使用已保存結果，不再次抽樣或傳包。
`pm_tick_sample`、`simulation_state` 同時保存每 UE 的 `pmTraffic`、`dlDelayMs`、
`ulDelayMs`、`dlPacketLossPct`、`ulPacketLossPct`、`pmConnectionState`。
沒有新增 SQL 表，沿用第一階段 migration 即可。

O1 由原始分子／分母跨樣本彙整，不平均百分比或各 tick 的平均延遲；`AIRAN.ALL`
及 NETCONF PM Job 可選新欄位。沿用 XML／FTP／下載、durable cursor 及去重。
`PDCP.UEThpDl/Ul` 仍是吞吐量，不能再作 DownlinkDelay／UplinkDelay 的來源。
外部 GREIGNS 本次未修改，應改讀 `AIRAN.DelayDlMs/UlMs`；UL 丟包百分比應讀
`AIRAN.PacketLossUlPct`，直接使用 `DRB.PacketLossRateUl` 則需換算 ppm。

## 模型邊界與參考

此版計算的是封包佇列與連線程序模擬，不產生真實 RRC／PDCP 協定封包，也沒有完整
CU／DU／F1-U 網路。`DRB.PacketLossRateUl` 是套用標準縮放單位的模擬代理，分子包含
本模型的佇列及傳輸損失，並非實測 PDCP sequence-number 缺號；NRM 仍沿用現有
Cell 投影。XML 保留 suspect=true，不宣稱完整 3GPP 一致性。

參考 [ETSI TS 28.552 Release 17](https://www.etsi.org/deliver/etsi_ts/128500_128599/128552/17.14.00_60/ts_128552v171400p.pdf)：
5.1.3.1.1 的 UL Packet Loss Rate 使用 1E6 縮放；5.1.1.17 區分重建成功的有／無 UE Context。

## 驗證情境

1. 正常：保持預設，開始模擬；tick 1 後有送達封包、DL／UL 延遲為非零，低負載下丟包率接近 0。
2. UL 傳輸錯誤：設 UL 丟包機率 100%，重新開始；UL 成功吞吐量為 0、UL loss 100%、PM 為 1,000,000 ppm，DL 不受此參數直接影響。
3. 過載：提高 Demand、限制 RB 或增加 UE，縮小佇列；觀察 pending、延遲及 overflow／timeout drops。
4. 重建成功：至少兩個同 gNB RU，模擬中關閉 serving RU；觀察 REESTABLISHING，之後重建／DRB 成功恢復。
5. 無 Context：Context 保留時間設 0；同樣關閉 serving RU，重建計入 WithoutUeContext。
6. 最終斷線：重建失敗率設 100%、最多 2 次；觀察兩次失敗、一次 Call Drop，之後等待新接入。

## 建置與啟用

```bash
# 專案根目錄；乾淨完整建置
minikube image build -t airan-o1-agent:v8-pm-phase2 -f netconf/Dockerfile backend/o1-agent
# 已有 v7-pm-phase1 時可改用 -f netconf/Dockerfile.phase2
mvn -f backend/pom.xml package
npm --prefix Frontend-React run build
```

使用新 JAR 重啟目前提供 API 的後端、更新前端，再開始一個新的模擬，讓後端依新版
Deployment template 建立／更新 O1 Agent。建置不等於已啟用；不自動中斷現有 API、
Pod 或模擬。NETCONF 登入 Secret、Host Key、對外 Port 與 PM Job 設定保持原流程。
舊 Run 的缺少設定會以新預設值補齊；建議新開 Run，讓模型與統計從一致的起點開始。
