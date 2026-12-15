# RAN Digital Twin 即時映射模式

## 功能與模式

拓樸設定上方的 RAN Digital Twin 開關切換本場景的深色即時映射模式。
維持 2D／3D、牆面、座標、RU／UE 清單與詳細設定；+ RU／+ UE 可以直接放置節點，座標仍可編輯。
沒有定位訊息時，不會讓 UE 隨模擬路線移動，位置來源固定標示為「手動」。
RU 開關、功率、牆面、Demand 等只調整虛擬模型，不向實體設備下發命令。

切換不會啟動情境模擬或部署 E2/O1 Pod。執行中的模擬需先停止再切換。
Digital Twin 模式禁止啟動同一個編輯場景的情境模擬；後端 start API 同樣拒絕 enabled=true 的輸入。
MQTT 接收由後端持續執行，不依賴瀏覽器頁面／登出狀態。

## 訂閱設定與啟動

預設設定已寫入 backend/src/main/resources/application.yml：

| 設定／環境變數 | 預設值 |
|---|---|
| DT_MQTT_ENABLED | true |
| DT_MQTT_URI | tcp://140.96.104.130:1883 |
| DT_MQTT_TOPIC | gnb/pm/cell |
| DT_MQTT_USERNAME | 空（不設定帳號） |
| DT_MQTT_PASSWORD | 空 |
| DT_MQTT_STALE_SECONDS | 40 |

目前假設 broker 為 1883／無帳密；若實際需要驗證，請在啟動後端的環境設定，不放到前端。
可用 ssl://broker:8883 搭配 JVM 信任庫連線 TLS broker；本次未配置實際 CA 或客戶端憑證。
Paho MQTT 3.1.1 用戶端使用 QoS 1、clean session、隨機 client id，會重連並重新訂閱；失敗不阻止後端啟動。
已編譯與打包，但沒有代為啟動／重啟後端，也沒有實際連接這台 broker。

由使用者重新啟動後端後，應能看到：

```text
Digital Twin subscribed to gnb/pm/cell
```

登入後 GET /api/digital-twin/state 可檢查 enabled、connected、subscribed、topic、gnbs、staleSeconds。
這個 API 與公式計算 API 均使用現有管理員登入／CSRF 規則；不是新增免驗證 API。

## 手動配對步驟

1. 載入或建立場景，開啟 RAN Digital Twin。
2. 放置 RU／UE，設定它們已知的實際座標、牆面及無線參數。
3. 點選 RU，在畫布上方配對面板選 MQTT 的 gNB＋完整 Cell ID；PCI 僅輔助辨識。
4. 點選 UE，選 gNB＋UE ID。清單列出已收到的全部 gNB，不限制單一 gNB。
5. 各 gNB 的 Throughput 單位預設「尚未確認」。確認來源後選 kbps／Mbps／bps，才換算成 Mbps 並計算差值。
6. 按原本「儲存」，保存場景、模式、配對及單位設定。切換場景時各自載入。
7. 滑鼠移到 2D／3D UE 或 RU 查看原本樣式的小彈窗。

配對保存在 saved_scenes.scene_json 的 digital_twin 欄位：

```json
{
  "enabled": true,
  "ruBindings": {"RU1": {"gnbId": "610", "cellId": "99f966000988001"}},
  "ueBindings": {"UE1": {"gnbId": "610", "ueId": "33"}},
  "throughputUnits": {"610": "kbps"}
}
```

畫布名稱保持 RU1／UE1，來源 ID 另外顯示，不修改模擬 NCI／UE ID。
同一場景的同一類來源不允許在介面重複配對；解除或重新配對也在同一選單完成。
刪除節點會清除其配對；Digital Twin 的「清除全部 UE」只清除編輯器 UE 與 UE 配對，不呼叫模擬清除 API。
不同場景可以觀察相同來源。

## 即時資料與燈號

後端維護各 gNB 最新完整快照，並推送 /topic/digital-twin。
前端先 GET 初始狀態，再使用 WebSocket；推播中斷時每 10 秒 HTTP 補讀並嘗試重連，正常時不逐秒呼叫資料 API。
本機每秒更新資料有效期；公式 API 在有效訊息或編輯設定改變後 debounce 800ms 計算。

- 頁面綠燈：Broker 連線且訂閱成功。
- 節點綠燈：已配對，來源時間及接收時間都未超過 40 秒，且 Broker 連線／訂閱正常。
- 黃燈：來源過期、時鐘明顯異常或 Broker 斷線；保留最後數值並暫停差值比較。
- 灰燈：未配對，或已配對但目前快照沒有此對象。

MQTT 無位置：不覆蓋手動 X/Y。不將 MQTT 值寫入原本的 ues/rus 或 simulation_state。
UE 以 gNB＋UE ID 辨識；同一 gNB 下移到另一個已配對 Cell 時，Serving 連線隨回報更新，但不移動座標。
跨 gNB 換手或 UE ID 被回收時，因沒有穩定全域識別，第一版需要重新確認配對。
空 neighbors 表示「未回報鄰站」，不代表沒有干擾。
來源 interfered 標記原樣呈現，不等同本地 IM／Edge 分類。

## 公式比較

使用既有 Java 3GPP 引擎，單獨計算已放置節點及牆面，不改動當前模擬狀態、PM run、Radio Control、IM 或 Pod。
不讀取已保存的 RB 控制策略，不部署代理。此版比較模型固定為 3GPP；3D Sionna 熱力圖仍屬獨立模型預測。

- RSRP、SINR：依人工位置、牆面、頻率、功率與天線等模型參數預測，在 MQTT 所屬 Serving RU 的量測列取值。
- Throughput：依模型預測 SINR／SE、來源回報的 DL／UL RB，以及手動 Demand、頻寬、SCS、MIMO、TDD 等估計。
- 區塊內共用 RB 仍使用既有分攤算法。不再重新替來源安排 RB。
- 缺少已配對 Serving RU、有效來源資料或公式結果時，差值顯示「—」。
- Throughput 單位不明時只顯示原始值，不推測單位、不產生差值。
- 所有差值皆為 **MQTT 回報 − 公式估計**：RSRP／SINR 差用 dB；DL／UL 差用 Mbps。

MQTT 沒有回報 MCS/CQI、Path Loss 時，不拿以前的模擬值冒充實測。
未放置／未配對 UE 不納入公式的資源分攤；實際 Demand 與完整無線參數也可能未提供。
因此差值可供校準與觀察，不能直接宣稱為模型準確度或物理設備誤差。
RU 彈窗額外顯示來源 UE 數與已確認單位後的 Cell 吞吐量加總；沒有虛構 RU 級 RSRP／SINR。

## 原始資料與 AI 比較歷史

新增兩張獨立資料表：

- digital_twin_observation：收到的原始 MQTT JSON、topic、接收時間、retained 標記。
- digital_twin_comparison：場景 id、當時人工配置／配對／觀測值／回報時間／單位、公式結果及 modelVersion。

歷史儲存失敗不讓畫面冒充成功；公式 API 回傳 comparisonArchived=false，前端顯示提示。
MQTT 歷史失敗會在後端記錄 warning。重送的原始訊息可能重複存檔，未來分析需以 gNB、來源時間與內容去重。
快取會拒絕舊時間倒灌；同時間且同 Cell 內容的重送不刷新接收時間，避免假綠燈。
歷史目前沒有自動刪除，請依資料量安排歸檔及保留政策。

既有 Hibernate ddl-auto=update 會在後端啟動時建立新表；若停用自動建表，可先審閱
backend/migrations/20261127_digital_twin.sql 再自行執行。本次沒有變更正式資料庫。

## 資料協定及限制

每則 MQTT payload 是完整 JSON array；每個 gNB 項目視為該 gNB 的完整 Cell／UE 快照。
其他 gNB 不受此次訊息影響；同一 gNB 中未出現的 UE 改為等待資料，不推論已斷線或真正離場。
若來源實際採增量更新，需先調整協定再使用，避免將未更新的 UE 視為缺失。

單則訊息上限 4 MiB／256 個 gNB，每 gNB 256 Cell，每 Cell 2048 UE；快取最多 512 gNB。
同一 gNB 快照的 UE ID 必須唯一，模糊的重複配對資料會被拒絕。
公式 API 上限為單場景 64 RU、512 UE、1000 牆面。
資料單位、RSRQ=0 是否為佔位、role 意義及實體／模擬來源，仍需與發送端確認。

## 驗證與啟用範圍

新增測試涵蓋 MQTT 驗證／封存／推播、跨 gNB 隔離、重送／亂序、配對保存、手動座標、單位、過期、差值、公式不下發、H2 新表與模式切換。
已執行本機測試與前端建置；未實際啟動 Broker 連線、未使用正式 MySQL、未部署或重啟使用者後端。
