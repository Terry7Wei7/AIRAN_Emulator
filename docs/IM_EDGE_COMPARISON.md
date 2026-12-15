# IM Edge UE 吞吐量／SINR 前後比較

更新日期：2026-11-25。

## 操作

1. 先在拓樸設定啟動要觀察的場景。
2. 策略下發選擇 Interference Management，指定「觀察場景」。
3. 下方切換成 IM · UE Throughput Before / After，開啟前即可預覽 Edge UE 曲線。
4. 按「開啟 IM」：後端先凍結該場景的 Edge UE 名單，再執行既有 sudo SSH 腳本。
5. 腳本成功後，開始比較後續 tick。可以選單一 UE 或全部固定 Edge UE 平均，切換 DL／UL。
6. 吞吐量、SINR 兩張圖使用同一組 tick 範圍與同步提示，藍色 Before、綠色 After。
7. 關閉 IM 後停止 After 收集；再次開啟會建立新的比較。新一輪 PM Run 自動清空目前畫面的舊比較。

觀察場景只決定比較對象，不改變遠端腳本的作用範圍。
開啟需要指定正在模擬的場景；關閉仍可在未選場景時執行。

## Edge 判定

從每個已啟用、已連線 UE 的 cell_measurements 與目前 rus 讀取資料。
Neighbor 取其他「啟用中、與 Serving 同頻」RU 中 RSRP 最強者，MHz／GHz 會換算比較。

```text
SIR = 10 × log10(Serving 訊號功率 / 所有同頻啟用鄰站干擾功率總和)
Edge UE：(SIR <= 12 dB 或 abs(Serving RSRP − 最強鄰站 RSRP) < 12 dB
          或 Serving RSRP <= -80 dBm) 且 INR >= 0 dB
INR = 10log10(I/N)
SNR = 10log10(S/N)
估計 SINR = 10log10(S/(I+N))
干擾損失 ΔSINR = SNR − 估計 SINR = 10log10(1+I/N)
```

SIR 剛好 12 dB、INR 剛好 0 dB 都含邊界；RSRP 差距仍為嚴格小於 12 dB。
雜訊 N 使用 -174 dBm/Hz + 10log10(12 × SCS(kHz) × 1000) + Noise Figure；scene.noise_figure_db 預設 7 dB、SCS 預設 30 kHz。
此觀察值加總全功率同頻鄰站，不套用模擬引擎的 0.5 活動率、RB 重疊、2 dB margin 或 SINR 截斷，避免混用不同定義。
INR >= 0 dB 等同干擾損失 >= 約 3.01 dB，故不另設 ΔSINR 門檻。
名單新增 sirDb、inrDb、snrDb、interferenceSinrDb、deltaSinrDb；它們與實際模擬 SINR／下發前後改善值分開顯示。
舊固定名單缺少新欄位時顯示「—」；重新開啟 IM 後才會按新條件固定名單。
沒有合格干擾鄰站時不列為 Edge；上一版 SIR-only 條件保留在 ImEdgeClassifier.java 註解。
未啟用／已離場、沒有有效 Serving RU、Serving RU 關閉或沒有 Serving RSRP 的 UE 不納入。

這個判定只供監看與比較，不改動 xApp 的判定邏輯、RB、需求或傳播模型。

## 比較規則

* 開啟前預覽使用目前 Edge 名單；命令開始時固定名單與當時 Serving／Neighbor RSRP、RU、差距及原因。
* 固定名單依 UE ID 追蹤，換手到其他 RU 仍保留，不因後來改善為非 Edge 就移除。
* 表格另顯示現在的 Serving RU 與 Edge／非 Edge／無連線／離場狀態。
* Before：命令開始前最近 30 個有效指標樣本。
* After：腳本成功回傳後最先 30 個有效指標樣本。
* 命令開始到成功之間的 tick 不納入 After。
* 吞吐量與 SINR 各自取有效值，因此有效樣本數、實際取樣 tick 可能不同；兩圖仍使用相同時間軸範圍。
* 群組平均要求固定名單內所有 UE 都有該指標；缺值時整個 tick 不計，不用其餘 UE 替代。
* 吞吐量 0 是有效值；SINR 需要有效連線與數值。缺少／離場 UE 不會偷偷從群組分母移除。
* 統計卡片顯示各自有效樣本數，資料不足時顯示累積結果，不補造 30 筆。

吞吐量 Delta = After 平均 − Before 平均，單位 Mbps。
提升百分比 = Delta / Before 平均 × 100%；Before 為 0 時顯示百分比「—」，改看絕對增量。
SINR Delta = After 平均 − Before 平均，以 dB 顯示，不計百分比。

開啟／關閉分界是最新已提交的模擬 tick，不是瀏覽器收到回應的牆鐘時間。
成功關閉 IM 時，以停止命令開始前的 tick 結束 After，排除關閉命令進行中的資料。
遠端停止腳本是全域操作，因此所有已建立且仍收集中的 IM 比較一併結束。

關閉只停止 IM 程式，不撤銷既有 RB 保留規則。
Before 是本次命令前的狀態，不保證當時 IM 一定未運作。
移動、人數、換手、其他控制也會影響結果，卡片表示前後變化，不宣稱全是 IM 的因果效益。

## 資料來源與保存

來源是既有 pm_tick_sample.runtime_json，使用實際 dlThroughput／ulThroughput 及 calculatedSinr，
不以 UE demand 當作實際吞吐量，不對同一 tick 重複計數。
即使切頁或關閉瀏覽器，後端仍保存模擬樣本，回來可讀取完整的比較視窗。

新增 im_comparison 資料表，保存場景／PM Run ID、凍結名單、Before／After／停止 tick、
啟停時間及策略紀錄 ID。失敗的開啟不建立 After，不替換先前成功比較。
如果 SSH 執行期間已換成新一輪模擬，該次比較不會套用到新 Run。
畫面顯示目前 Run 最近一次成功的 IM 比較；歷次事件仍保留於資料庫。

歷史查詢分頁取樣，每個指標最多保存 30 個有效值於有限容量快取。
After 只增量讀取新 tick，滿 30 筆後不反覆掃描整段 PM 歷史。
不額外執行 Java／Sionna 計算，不修改 PM 歷史。

## API／部署

```text
GET /api/im-comparison/{sceneId}?target=all&direction=dl
GET /api/im-comparison/{sceneId}?target=UE1&direction=ul
```

需管理員登入。回傳目前 Run、固定／預覽名單、目前 UE 狀態、指標曲線與啟停分界。
IM 開啟沿用 POST /api/strategy/deploy，現在需包含 sceneId：

```json
{"strategyKey":"interference-management","action":"enable","sceneId":18}
```

關閉 action=disable，sceneId 可省略。Radio Control 原介面與 IM RB PUT 不變。

自行重啟新版後端後，ddl-auto=update 會建立 im_comparison；更新／重新整理前端。
開發過程沒有重啟正式後端或實際執行 RIC 腳本。

## 修改位置

* ImEdgeClassifier.java：Edge 判定。
* ImComparisonService.java：凍結名單、命令分界、30 筆有效視窗、增量歷史讀取。
* ImComparisonRecord.java／ImComparisonRepository.java：比較事件保存。
* PmTickSampleRepository.java：前後區間分頁查詢。
* StrategyService.java：命令前捕捉、成功／失敗與關閉事件。
* ImComparisonController.java：唯讀比較 API。
* PageStrategy.jsx：策略標題／圖表切換與觀察場景。
* useImComparison.js：每秒讀取、命令期間暫停畫面取樣、防止延遲回應覆蓋。
* ImComparisonChart.jsx／CSS、imComparison.js：雙圖、量化卡片與 Edge 明細。
