# IM xApp RB 控制（2026-11-24）

## API 與部署

IM 維持 `PUT /api/simulation-state/18`，Content-Type: application/json。
可送原本的 `{ "tick":167, "data": { "ues":[...] } }` 或直接送 runtime object。
`pm_run_id`、tick、位置、量測值、吞吐量、PM 統計與場景設定均不採用。
目標使用伺服器目前的 UE ID 與 serving RU；若傳入的 servingRuId 已過期，回 409，請重新讀取快照。

```json
{"ues":[
 {"id":"UE1","servingRuId":"RU1","rbStart":0,"rbWidth":77},
 {"id":"UE2","servingRuId":"RU1","rbStart":0,"rbWidth":77},
 {"id":"UE3","servingRuId":"RU2","rbStart":175,"rbWidth":98}
]}
```

RB Start / Width 是整數，允許 width=0，且區間不得超過 RU 的 bandwidth/SCS 容量。
UL 可用 rbStartUl / rbWidthUl 獨立指定；省略則跟隨 DL。
若整包舊快照帶有 UL 欄位，會使用送來的 UL 值，並不強制改成 DL。
有提供控制欄位的 UE 必須存在。無 RB 欄位的列不建立控制規則。
整筆驗證通過後才以交易套用；錯誤不留下部分控制。

回應沿用 SimulationState：sceneId、tick、simulationJson（JSON 字串）、updatedAt。
由 GET /api/simulation-runtime/18 可查目前快照。
需同時更新前後端並自行重啟：前端模擬寫入已改到 PUT /api/simulation-state/18/ticks。
**其他自行撰寫的模擬 tick 客戶端也必須改用 /ticks。**
/external 仍僅作快照修改，不等同持久 RB 控制。

## 規則與資源分配

* Radio Control 與 IM 共用 saved_scenes.radio_control_json。
* 每個受控 RU 以最後一次成功控制替換整個 RU 的舊規則；未出現在本次控制的其他 RU 保留。
  同 RU 未列入的新策略 UE 會恢復自動排程。
* 整包快照內所有提供 RB 的 UE 都被視為本次控制對象，不能從舊快照推斷「使用者只改了哪一個值」。
  建議 IM 只送欲控制 RU 的 UE 清單，避免將無關 RU 也列為受控。
* 每條規則記錄 source（IM / Radio Control）與 controlledAt（UTC）。
  最新快照的 radio_control_reservations 也帶這些資訊。
* 同 RU 多 UE 可共用或部分重疊 RB。容量按每個 PRB 上的 UE 數量分攤；保留區間按聯集計算。
  自動排程只分配剩餘資源，DL／UL 分別計算。
* 後續 tick 會重新套用保留規則。重新按開始情境模擬時清除。
* 控制請求不推進 PM 時間、不寫歷史樣本或偽造封包傳輸量。
  已有 pmTraffic 時，下發回應先更新排程容量；實際 delivered throughput、PM 週期統計於下一個 tick 更新。

## 干擾估算範圍

存在 RB 控制時，排程後依 UE serving RSRP、其他同頻 RU 的 RSRP 與 DL PRB
佔用聯集的重疊比例重算 serving SINR、CQI、MCS、SE，再算吞吐量。
採既有 0.5 干擾活動係數、7 dB NF、2 dB margin、單 RB 雜訊，SINR 範圍 -20 至 35 dB。
不重複累加 SINR 改善；每次從目前 RSRP 重算。沒有 cell_measurements 時保留現有 SINR。
異頻視為無同頻干擾；不同 SCS 保守保留完整干擾。
這是 RB 佔用比例的平均近似，不是逐時槽 PHY／UL UE-to-gNB 干擾模擬。
UL 容量仍沿用目前系統的鏈路品質近似，尚無獨立 UL SINR。
RSRP、牆損與傳播路徑不因 RB 切割改變；不覆寫 Sionna 路徑或熱力圖。
