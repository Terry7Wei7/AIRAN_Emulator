# RAN Emulator 功能規格與操作手冊

版本：1.0｜文件日期：2026-11-05｜語言：繁體中文

文件類型：現況功能規格、系統設計說明、操作手冊與維運指南。

專案基準：`/home/k200/terry/AIRAN_Emulator` 工作目錄內之現有前端、Java 後端、Python Sionna RT、O1 Agent 與部署程式碼。此文件描述目前實作，不將過去討論、舊畫面或尚未啟用的入口視為已交付功能。

適用讀者：系統使用者、開發與維運人員、RIC／SMO 整合人員、展示與驗收人員。

重要原則：本系統的無線 KPI 主要是模擬估計；Sionna 計算的是射線追蹤通道，Java 仍負責共同 KPI 與排程。PM XML 格式驗證通過不代表所有計數器均為真實基地台量測，也不代表完整 3GPP／O-RAN 互通認證。

## 文件目錄

1. 文件範圍與狀態定義
2. 系統定位與整體架構
3. 技術、執行環境與外部依賴
4. 功能總表與目前狀態
5. 拓樸與場景管理
6. RU、gNB 與識別資訊
7. UE、群組、路線與流量
8. 時間、人口曲線與模擬生命週期
9. 牆面、平面圖與光達圖層
10. 2D／3D 視覺化與 Coverage Heatmap
11. 無線傳播、SINR 與換手模型
12. CQI、MCS、頻譜效率與吞吐量
13. RB 排程與 Radio Control 保留
14. 即時總覽與資料指標
15. Radio Control 策略下發操作
16. Sionna 多徑、天線與干擾分析
17. AI 情境生成與範本
18. E2 Agent 部署與整合
19. O1 Agent、NETCONF 與 SMO 整合
20. PM Job、計數器與檔案傳送
21. 資料庫、資料字典與保存範圍
22. API 與 WebSocket 介面
23. 安裝、啟動與日常維運
24. 限制、錯誤處理與安全邊界
25. 標準操作情境與驗收檢查
26. 原始碼索引、參數表與變更管理

## 1. 文件範圍與狀態定義

### 1.1 範圍

涵蓋三個目前可操作的主要頁面：即時總覽、策略下發、拓樸設定；以及支援它們的模擬計算、資料持久化、AI 範本、E2／O1 Agent、NETCONF、PM Job、Sionna RT 與網路對外接口。

本次為文件整理，不變更應用程式功能，不部署新服務，不執行真實 Radio Control，也不對正式資料庫做資料修改。

### 1.2 狀態用語

| 狀態 | 定義 |
|---|---|
| 已實作 | 工作目錄中可確認有對應介面或處理流程；不等於本次已實測正式環境 |
| 需外部條件 | 程式已提供，但需要模型服務、Kubernetes、SSH、FTP 或帳號權限 |
| 預留／未完成 | 有選項或部分程式，尚不提供完整可用功能 |
| 舊版／非主要入口 | 保留的歷史頁面、API 或範例，不是目前主要使用路徑 |
| 模型近似 | 為模擬而採取的簡化或經驗估計，不是實測或完整標準算法 |

### 1.3 文件與上線版本的關係

本文件以工作目錄為準。Java 原始碼變更需重新建置並重啟目前唯一的後端；正式前端需發布新的 build；Python 或 Agent 映像變更需重啟或重新建置。若執行中的 JAR／映像較舊，畫面與 API 可能尚未具備本文件所有功能。

本文所列 IP、連接埠與檔案路徑是專案設定或既有環境範例，不是 2026-11-05 重新盤點的即時部署結果。正式連線以當下 Kubernetes Service、程序及設定為準。

## 2. 系統定位與整體架構

### 2.1 系統目標

RAN Emulator 用於建立虛擬無線場域，配置 gNB／RU／UE／牆面，模擬 UE 的位置與需求變動，計算 RSRP、SINR、CQI、MCS、RB 與實際可取得的模擬吞吐量，再將結果提供即時總覽、策略比較與外部 RIC／SMO 整合。

典型用途包括：室內覆蓋展示、移動與換手測試、需求壅塞與 RB 分配比較、Radio Control 效果分析、3GPP／Sionna 模型比較，以及虛擬網元管理與 PM 匯出。

### 2.2 邏輯架構

```text
使用者瀏覽器（React）
  ├─ 拓樸設定：場景、RU、UE、Group、路線、牆、2D／3D
  ├─ 即時總覽：場景 KPI、RU 趨勢、UE 明細、品質分佈
  └─ 策略下發：RB 編輯、JSON 預覽、Radio Control、效益比較
          │ REST／WebSocket
Java Spring Boot API
  ├─ 場景與模擬狀態服務 ── MySQL
  ├─ Java 傳播、HO、Link Adaptation、排程、吞吐量引擎
  ├─ Sionna Client ── Python FastAPI／Sionna RT
  ├─ E2／O1 部署服務 ── Kubernetes／Helm
  ├─ Radio Control ── SSH／sudo ── RIC xApp HTTP API
  └─ 情境生成 ── OpenAI Responses API

每個 gNB 的 Kubernetes 工作負載
  ├─ E2 Agent ── RIC
  └─ O1 Agent
       ├─ MySQL 讀取該 gNB／場景／RU 的 Runtime
       ├─ Netopeer2／Sysrepo／YANG ── SMO NETCONF
       ├─ HTTP 管理與 PM 下載
       └─ PM 彙整／XML／PVC ── FTP ── SMO
```

### 2.3 執行責任

| 元件 | 主要責任 | 不負責的部分 |
|---|---|---|
| React | 編輯、UE 移動、人口曲線、模擬 tick 驅動、繪圖與檢視 | 不保存 API key；不取代後端最終 RB 驗證 |
| Java | 無線 KPI、HO、排程、吞吐量、DB、策略、部署與外部接口 | 不直接執行 Sionna PathSolver |
| Python Sionna | RU→UE 多徑增益、路徑與覆蓋取樣 | 不取代 Java 的共同 HO／RB／需求排程 |
| MySQL | 場景、每場景最新 Runtime、策略紀錄與範本 | 不是逐 tick 全歷史資料庫 |
| O1 Agent | gNB 管理資料投影、PM Job、XML 與傳送 | 不提供完整可寫入無線配置 |
| RIC Radio Control xApp | 接收並執行控制內容 | 成功回應不等於硬體端完整閉迴路驗證 |

## 3. 技術、執行環境與外部依賴

### 3.1 軟體堆疊

| 項目 | 專案版本／規格 |
|---|---|
| 前端 | React package 宣告 ^19.2.5；react-scripts 5.0.1 |
| 圖表 | Recharts ^3.8.1；部分總覽圖表為 Canvas 自繪 |
| 3D | Three.js ^0.186.1，OrbitControls，WebGL |
| 狀態 | React hooks、Zustand、sessionStorage、REST 輪詢 |
| 後端 | Java 17、Spring Boot 3.2.3、Maven、JPA／Hibernate |
| SSH | JSch 2.28.4；嚴格 known_hosts 驗證 |
| 資料庫 | MySQL；部署範例為 mysql:8.0；UTF-8／utf8mb4 |
| Python | Sionna 服務要求 Python 3.10+；O1 映像使用 Python 3.12 基底 |
| 傳播模型服務 | sionna-rt 2.0.1、FastAPI 0.135.1、uvicorn[standard] 0.41.0 |
| O1 NETCONF | Netopeer2 2.1.71、Sysrepo 2.2.150、libnetconf2 2.1.37、libyang 2.1.148 |
| 部署 | Kubernetes／Minikube、Helm、Fabric8 Kubernetes Client |
| AI | OpenAI Responses API；程式預設模型 gpt-4o-mini |

前端帶 ^ 的版本為 package.json 宣告範圍；實際安裝版本應以 package-lock.json 為準。硬體最低需求、最大承載量及延遲 SLA 尚未經統一壓力測試，本文不將輸入上限當成效能保證。

### 3.2 預設接口與環境範例

| 對象 | 位址／連接埠 | 說明 |
|---|---|---|
| React 開發伺服器 | 一般為 3000 | 依 npm start 實際輸出；開發 proxy 指向後端 |
| Java API | 8080 | 同一主機僅啟動一份使用此埠的後端 |
| Sionna Python | 127.0.0.1:8091 | 預設只綁本機；Java 透過 SIONNA_URL 存取 |
| MySQL | 3306 | Java 預設 DB_HOST=localhost；O1 使用叢集 DNS |
| O1 管理 HTTP | Pod 8080 | 對外是每 gNB 各自配置的 HTTP NodePort |
| O1 NETCONF SSH | Pod 830 | 對外是各 gNB 的 netconf NodePort，不一定是 830 |
| O1 對外閘道 | 140.96.102.38 | expose.py 將實體主機連接埠轉發至 Service |
| RIC 主機 | 140.96.102.193 | Radio Control SSH 預設 22；E2 設定 RIC 32222 |
| xApp HTTP | 動態 ClusterIP:9080 | 由遠端 kubectl 查詢 ricxapp-radio-control Service |
| SMO／PM FTP | 140.96.102.9:21 | FTP 目的主機白名單；預設目錄 /pm |
| O1 MySQL DNS | central-db.shared-infra.svc.cluster.local | Kubernetes 內連線用途 |

## 4. 功能總表與目前狀態

| ID | 功能 | 現況 | 入口／條件 |
|---|---|---|---|
| TOP-01 | 場景新增、儲存、載入、刪除、中文名稱 | 已實作 | 拓樸設定→場景設定 |
| TOP-02 | RU／UE／牆的 2D 編輯與選取 | 已實作 | SVG 畫布與清單 |
| TOP-03 | RU 電源、功率、識別及天線參數 | 已實作 | RU 清單／詳細設定 |
| UE-01 | 固定、隨機、指定路線移動 | 已實作 | 模擬／UE 設定 |
| UE-02 | 多路線庫與不同 UE 同時走不同路線 | 已實作 | 共用路線庫 |
| UE-03 | UE Group、拖曳加入、共用行為與需求 | 已實作 | 右側清單→群組管理 |
| UE-04 | 出現／離場時間與人口曲線 | 已實作 | Group／UE／模擬 |
| UE-05 | 三種流量快捷情境 | 已實作 | 每個 UE 卡片與設定 |
| MAP-01 | 圖片平面圖、STCM 光達底圖 | 已實作、有格式限制 | 拓樸場景設定 |
| VIS-01 | 自建 3D 預覽、旋轉／縮放／平移 | 已實作 | 3D 預覽 |
| VIS-02 | 2D 3GPP、3D Sionna Heatmap | 已實作，3D 需 Python | 畫布工具列 |
| RF-01 | Java 3GPP 近似模型、穿牆損耗、HO | 已實作、模型近似 | 模擬引擎 |
| RF-02 | CQI→MCS→SE、需求型 RB、實得吞吐量 | 已實作、模型近似 | Java 共同 KPI 引擎 |
| RT-01 | Sionna RT、同 tick 雙模型比較 | 需外部條件 | Python 服務正常 |
| RT-02 | UE 多徑、天線方向、干擾排名／比較 | 需外部條件 | 3D、選定啟用 UE |
| OV-01 | 分場景總覽、RU 趨勢、UE KPI、品質圖 | 已實作 | 即時總覽 |
| RC-01 | 單 gNB／單 RU、多 RB 區塊編輯與下發 | 需外部條件 | RIC SSH、xApp、273 PRB |
| RC-02 | RB 保留與 Before／After／Delta | 已實作 | 控制成功及後續 tick |
| AI-01 | AI 情境生成、預覽、範本跨場景套用 | 需外部條件 | 有效 API key、可用 API 額度 |
| E2-01 | 每 gNB 一個 E2 Agent 部署 | 需外部條件 | Kubernetes、外部 Helm chart |
| O1-01 | 每 gNB 一個 O1 Agent、對外管理接口 | 需外部條件 | Kubernetes、映像、閘道 |
| O1-02 | Rel-17 NRM 監控與 PM Job 配置 | 已實作子集 | NETCONF、相容 SMO |
| PM-01 | 週期彙整、4,734 計數器 XML、FTP | 已實作，部分計數器近似／填零 | DB、PVC、FTP 帳密 |
| IM-01 | Interference Management 自動策略下發 | 未完成 | 選項保留；後端拒絕執行 |
| OLD-01 | 預測引擎、舊模擬環境、NDT 範例 | 舊版／非主要入口 | 部分 API 存在；主導覽隱藏 |
| OLD-02 | Zone-based RU 區域生成 | 已從主要流程移除 | 舊元件／工具檔可能仍存在 |

## 5. 拓樸與場景管理

### 5.1 編輯介面

主要配置為左側設定、中央畫布、右側清單／詳細設定。以容器寬度進行 RWD：一般採 230 px 左欄＋可伸縮畫布＋340 px 詳細欄；約 1100 px 以下將詳細欄移至下一列；700 px 以下改為單欄。

畫布以場域公尺座標為資料基準，不能因瀏覽器放大、縮小或容器尺寸改變而改寫物理位置。2D SVG 自適應寬度，3D 以 ResizeObserver 同步容器。

### 5.2 場景資料與操作

可設定名稱、場域寬／長、載波與無線參數，建立 RU、UE、牆面，再儲存至 saved_scenes。載入場景時還原場景、RU、UE、牆與儲存在 scene_json 的路線、群組和全域設定。

場景名稱支援中文；前端 JSON 使用 UTF-8，DB 欄位須為 utf8mb4 相容字元集。名稱具唯一性，重名操作應由現有 API 回應處理。Kubernetes 網元名稱主要依數字 gNB ID，不直接將中文場景名稱當成目前 E2／O1 的 Deployment 名稱。

操作順序：新增場景→設定大小→放置 RU／UE／牆→輸入場景名稱→儲存。開始模擬前必須取得已儲存的 sceneId。

### 5.3 編輯便利功能

- 點選畫布節點，或點選清單中的 RU／UE，可進入對應詳細設定。
- 可新增、刪除節點；新增 RU 編號會依現有 RU 最大編號接續，避免載入後再次產生 RU1。
- 路線與群組的穩定 ID 用來維持參照，顯示名稱可修改。
- 可匯出目前拓樸 JSON；此匯出不等於資料庫、PM 歷史或私人設定的完整備份。
- 場景儲存與「情境範本儲存」是兩個功能，兩者的資料表與用途不同。

## 6. RU、gNB 與識別資訊

### 6.1 新場域預設值

| 參數 | 預設 |
|---|---|
| 場域寬×長 | 100×60 m |
| Frequency | 4850 MHz |
| PLMN | 新 RU／相關正規化流程預設 99966 |
| 頻率範圍／SCS | FR1／30 kHz |
| Bandwidth／PRB | 100 MHz／273 PRB |
| TDD Pattern | DDDSU |
| Tx Power | 23 dBm |
| MIMO DL／UL | 4／2 |
| Modulation 設定 | 256QAM；不代表每 UE 鏈路適應已使用 256QAM 表 |
| CA Count | 1 |
| Scaling Factor | 1.0 |
| 環境標記 | InH；Java 路損實際採既有簡化公式，非完整環境模型選擇器 |

### 6.2 RU 可配置項目

包含位置 X／Y、天線高度、發射功率、天線增益、azimuth、tilt、Sionna 天線方向圖、gNB ID、PCI、PLMN、頻率、頻寬／SCS、MIMO 與相關載波參數。實際欄位依頁面目前展開內容為準。

RU 的 enabled 模擬電源可由清單切換。關閉後不參與新的服務量測、干擾與熱力圖計算，可能引發 UE 換手或斷線。這是模擬電源，不等於刪除 Pod、關閉實體基地台或執行 SMO 無線配置。

### 6.3 識別規則

| 欄位 | 定義 |
|---|---|
| RU ID | 畫布節點識別，如 RU1 |
| gnb_id | 所屬 gNB 的數字 ID；多個 RU 可共用 |
| cell_id | 本地 Cell 識別，依 RU 數字編號衍生 |
| NCI | 專案採 22-bit gNB＋14-bit 本地 Cell：gnb_id×16384＋cell_id |
| PCI | 無線實體 Cell ID；與 RU ID／cell_id 不是同一欄 |
| PLMN | MCC＋MNC 字串；保留原值，不以數值顯示取代 |

目前 RU 身分正規化要求 gNB 在 0～2^22−1、Cell 在 0～2^14−1。前端不能以 JavaScript 32-bit 位元運算處理 36-bit NCI，因此使用乘加。

Radio Control 的 JSON 雖命名 cell_id，現行動態下發流程實際對應 PCI，例如 PCI 511，不是本地 cell_id=1。

### 6.4 射頻範圍示意

2D／3D 恢復依功率變化的覆蓋圈，半徑近似為：

```text
radius_m = 20 × 10^((TxPower_dBm − 23) / 20)
```

此圓為編輯示意，不是逐點 RSRP 門檻輪廓、不包含牆面遮蔽，也不是 UE 隨機活動邊界。細部強度應看 Coverage Heatmap 或實際 UE 量測。

## 7. UE、群組、路線與流量

### 7.1 UE 移動模式

| 模式 | 行為 |
|---|---|
| 固定位置 static | 不移動；人口曲線自動 UE 可共用固定錨點 |
| 隨機移動 random | 每 tick 依速度在場域內抽取移動方向，位置限制於場域範圍 |
| 指定路線 route | 沿已選路線逐點移動，可循環或停在終點 |
| 沿用全域 inherit | 使用目前全域模式／速度／預設路線 |

不同 UE 或 Group 可以同時使用不同模式。隨機移動已不使用 Zone-based RU 密度／人數配置；舊場景的 ue_zones 不再決定目前主要模擬流程的生成數量與移動範圍。

速度以 km/h 設定，位移換算為 speed／3.6 公尺／模擬秒。速度 0 不移動；個別設定不應被背景 KPI 回應重設為預設 3 km/h。

### 7.2 手動新增 UE

模擬停止時按「＋UE」，再於畫布點選位置。手動 UE 保留，不因人口曲線下降而自動被刪除。等待出現與離場的 UE 可保留其配置，但不應占用有效 serving、RB 或吞吐量。

### 7.3 UE Group

右側清單提供 UE 群組管理，可建立群組、改名、解散、拖曳 UE 卡片加入，或用每 UE 的下拉選單選群組。群組成員共用模式、路線、速度、出現時間與 DL／UL 需求。

群組設定會複製到成員的既有 behavior／demand 欄位，讓目前模擬、API 與保存流程一致。groupId 與 scene.ue_groups 仍保留群組關係。

| 操作 | 結果 |
|---|---|
| 將 UE 加入群組 | 套用該群組共同行為與需求；成員受保護，不受人口曲線刪減 |
| 修改群組 | 同步套用至現有成員 |
| 修改群組 UE 的流量快捷設定 | 同步修改整組需求 |
| UE 移出群組／解散 | 移除群組關係；保留最後的個別行為及流量配置 |
| 模擬進行中 | 可檢視群組，群組配置及成員編輯停用 |
| 同組隨機移動 | 共用行為參數，但不是固定隊形或完全相同隨機軌跡 |
| 同組指定路線 | 共用所選路線，可同時沿同一路線前進 |

### 7.4 共用路線庫

可繪製至少兩點的路線、命名儲存、預覽、改名及刪除。全域可指定預設路線，個別 UE／Group 可選其他路線，因此多路線能同時模擬。

使用中的路線會受刪除保護。不同路線以不同顏色呈現；可查看所有路線或選定路線。開始模擬前會檢查路線模式 UE 是否已有有效路線，缺少時拒絕開始。

### 7.5 流量需求快捷設定

| 情境 | 圖示 | DL demand | UL demand |
|---|---|---:|---:|
| 文字訊息 | 💬 | 2 Mbps | 1 Mbps |
| 視訊通話 | 📹 | 25 Mbps | 5 Mbps |
| 串流影片 | ▶ | 100 Mbps | 20 Mbps |

每個 UE 卡片保留三個按鈕，按下即變更需求。未分組只改自己，已分組改整組；群組在模擬中不可編輯。可另手動輸入非負 DL／UL 值。這些情境是需求預設，不會真的啟動視訊、串流、封包產生器或實體流量連線。

## 8. 時間、人口曲線與模擬生命週期

### 8.1 時間與預設

預設模擬 300 秒、移動速度 3 km/h、A3 Offset 3 dB、TTT 160 ms。tick 以模擬秒遞增。主流程通常在步進間等待約 1 秒，另加 API／模型計算時間；採 Sionna 時可能顯著變慢，不能宣稱固定即時 1 Hz。

### 8.2 UE Population Curve

以多個時間／人數點定義自動 UE 數量，實際採分段保持：時間到某個點後使用該點 count，不是點與點間線性插值。

```text
例：t=0 → 3；t=60 → 6；t=120 → 4；t=200 → 8
實際：0～59 秒 3 人，60～119 秒 6 人，依此類推。
```

曲線只增減未分組的自動 UE。總 UE 數是曲線自動 UE 加上手動／個別／群組 UE；總「已設定 UE」與「啟用 UE」亦可能因出現時間而不同。

固定位置模式下，自動增加／減少的 UE 使用固定錨點；降為 0 後再次增加仍可保留該次模擬錨點。路線模式新增 UE 應從路線起點進入，不因 UE4 等舊速度／編號狀態而停在原點。

### 8.3 出現與離場時間

個別與 Group 行為支援 startTime、endTime。條件為 startTime ≤ tick < endTime；結束留空表示模擬結束。時間須為非負整數，endTime 若有值須大於 startTime。

等待／離場 UE：active=false，清除服務量測、RB、吞吐量與換手事件輸出。路線 UE 到出現時間時由路線起點開始。這是時間排程，不是把 UE 配置從資料結構永久刪掉。

### 8.4 開始／停止／切頁

開始前須至少一個 RU、已儲存場景、有需要的路線；若選 Sionna／比較，須先檢查 Python 服務。開始流程會呼叫 E2／O1 部署，清除該場景上一輪 Radio Control 保留，再建立 tick 0 與後續 Runtime。

切換到即時總覽或策略頁後，拓樸元件維持掛載、模擬可在背景繼續；回到拓樸仍可看到目前狀態。隱藏時暫停不必要的 3D 繪製。

此機制不代表後端自治排程。模擬 tick 仍由瀏覽器驅動；關閉分頁、重新整理、瀏覽器節流或連線中斷不保證繼續執行，也不提供跨瀏覽器還原完整運行程序。

## 9. 牆面、平面圖與光達圖層

### 9.1 牆面參數

| 材質代碼 | 顯示名稱 | Java 固定穿透損耗 |
|---|---|---:|
| concrete | 標準混凝土實心牆 | 30 dB／不同交叉點 |
| calcium_silicate | 雙面矽酸鈣輕隔間 | 9 dB／不同交叉點 |
| 未指定舊資料 | 舊版未指定材質 | 10 dB／不同交叉點 |

新牆可選材質、預設高度 3 m、厚度 0.2 m；既有牆可逐一調整。材質與尺寸隨 walls_json 儲存。

Java 採 RU－UE 的 2D 連線與牆線段交叉判斷；端點恰位於牆上、平行或沿牆不算穿越；共享交叉點去重，若材質不同取較高損耗。Java 固定 30／9 dB 不隨牆高、厚度或頻率額外改變。

Sionna 則使用垂直牆網格及電磁材質：concrete 與 plasterboard 近似，厚度用於薄板模型。雙面矽酸鈣採 plasterboard 代理材質，未經現地校準，不可假定其損耗必然等於 Java 9 dB。

### 9.2 圖片平面圖

可由平面圖欄位上傳背景影像，輔助放置 RU、UE、牆與路線。影像本身不是可反射／折射的無線模型；若要穿牆影響，須手動畫牆。

### 9.3 STCM 光達圖

支援上傳 STCM v1 未壓縮複合容器，擷取 explore 網格後在瀏覽器轉為 SVG image 底圖。不將原始 STCM 傳後端，不依影像自動辨識牆體。

| 項目 | 規格 |
|---|---|
| 檔案上限 | 50 MB |
| 網格上限 | 1,600 萬像素；每邊最多 8192 |
| 可接受格式 | 目前實作支援的 STCM v1、未壓縮 explore 網格 |
| 顯示模式 | 透明障礙輪廓／完整灰階 |
| 對位 | 透明度、實際公尺尺寸、適合場景、縮放、X／Y 位移 |
| 座標處理 | signed byte＋128；掃描 Y 軸轉為 SVG Y 方向 |
| 錯誤處理 | 拒絕不支援版本或損壞長度，保留上一張可用地圖 |
| 保存範圍 | 頁面狀態保留；目前不寫入 saved_scenes |

提供的 good-20261006.stcm 為預設素材範例，網格約 2151×557、0.05 m/px，物理尺寸約 107.55×27.85 m；這些是該素材資訊，不是所有 STCM 必須相同的規格。

### 9.4 圖層順序與保存

概念上由底至頂：Coverage Heatmap→平面圖→光達底圖→牆與路線→連線→RU／UE。底圖不接收主要編輯滑鼠事件。

平面圖／光達與對位目前主要存在瀏覽器頁面狀態，不能把「場景已儲存」理解成其二進位影像也已備份；STCM 重新整理會回到預設素材。2D 底圖目前不會完整投影到 3D。

## 10. 2D／3D 視覺化與 Coverage Heatmap

### 10.1 自建 3D

不需要光達即可建立 3D：在 2D 畫牆、放 RU／UE，切換 3D 預覽即可。左鍵旋轉、右鍵平移、滾輪縮放；提供重設視角。可點選 RU／UE 進入詳細設定。

3D 為同步預覽，主要幾何編輯仍在 2D。RU 高度、UE 高度、牆高與厚度進入模型；UE 預設高度 1.5 m。Three.js 顯示軸與 Sionna 的 Z 高度會在資料處理時換軸對應，不改變使用者公尺尺度。

### 10.2 熱力圖共用顯示規格

支援 Show／Hide、RSRP／SINR 切換與透明度。現行強弱色序為：弱藍→綠→黃→橘→強紅；圖例同步，不改變無線計算數值。

| 指標 | 色階弱端 | 色階強端 | 單位 |
|---|---:|---:|---|
| RSRP | −120 以下 | −60 以上 | dBm |
| SINR | −20 以下 | 30 以上 | dB |

色階超界值夾至端點。此顯示範圍與品質 Excellent／Good 的分類門檻不同，不應混淆。

### 10.3 2D Heatmap

使用前端 3GPP 空間估算：最強 RU 的接收功率、場域距離、牆損、同頻干擾／雜訊假設。最多約 80 欄×60 列，以場域內格點中心取樣。

不會因主模型選 Sionna 就自動變為 Sionna；不包含個別 UE 陰影衰落、HO 歷史或完整 RT 天線方向效果。適合快速編輯觀察，與特定 UE Runtime 數值可能不同。

### 10.4 3D Sionna Heatmap

在指定高度建立水平取樣切片，結果投影到地板。預設取樣高度 1.5 m，UI 可選格距 1／2／5 m。這不是三維體積場，也不是每個高度都有完整數值。

| 規格 | 行為 |
|---|---|
| 計算模型 | Sionna PathSolver 多徑；獨立於 UE 主模型選擇 |
| 格數 | 最多 1024；大場域自動降低解析度 |
| 批次 | 每批最多 256 個虛擬接收器 |
| 回傳 | row-major RSRP、SINR 陣列、格數、實際間距、高度與耗時 |
| 無有效路徑 | null，材質透明顯示 |
| 觸發 | 3D 且顯示熱力圖；RU、牆、功率、方向、高度、格距等改變 |
| 不觸發重算 | 單純 UE 位置／tick、指標切換或透明度變化 |
| 調度 | 約 700 ms debounce；前後端各快取最近 4 份 |
| 忙碌 | 429，前端最多自動重試 3 次 |
| 持久化 | 不寫入 simulation_state，屬可重新計算背景 |

## 11. 無線傳播、SINR 與換手模型

### 11.1 三種模型模式

| 模式值 | 畫面名稱 | 主 Runtime 結果 |
|---|---|---|
| 3gpp | 3GPP · Java | Java 近似模型 |
| sionna | Sionna RT | RT 增益輸入 Java 共同 KPI 引擎 |
| compare | 3GPP／Sionna 比較 | 同 tick 計算兩者；主狀態採 Java |

模型可在停止模擬後切換。比較資料包含各 UE 的兩模型結果；差異不是兩個不同時間 tick 的比較。

### 11.2 Java 路損與 RSRP

現行簡化路損主體含 35.3×log10(d3D)、22.4、21.3×log10(fcGHz)，並有既有 UE 高度修正及穿牆損耗。距離有近距離保護。這是專案既有 UMi-NLOS 類近似，不能僅因場景 env 標為 InH 就稱為完整 3GPP InH 校準模型。

```text
PathLoss ≈ 既有距離／頻率／高度公式 ＋ 牆損
每 PRB TxPower = 總 TxPower − 10 log10(PRB 數)
RSRP ≈ 每 PRB TxPower − PathLoss ＋ 天線增益 ＋ seeded shadow fading
```

RSRP 為專案每 PRB 功率近似，不是完整每 RE 的 SSB-RSRP 量測模型。Seeded 陰影衰落用於可重現的模擬擾動。

### 11.3 SINR

SINR 由服務訊號、同頻其他 RU 的接收功率與熱雜訊計算。現行同頻鄰站使用約 50% 活動率，預設 noise figure 7 dB、2 dB margin，結果範圍限制約 −20～35 dB。

不同載波不互相計入同頻干擾。牆可能同時衰減服務訊號與干擾，因此加牆不保證 SINR 固定減少某個 dB。此模型尚未依每個實際 RB 的頻域重疊建立細粒度干擾矩陣。

### 11.4 換手 HO

以 serving／neighbor RSRP、A3 Offset、hysteresis 與 TTT 狀態判定，不是每個 tick 無條件切到最強 RU。事件輸出包含 handoverTriggered、來源 RU、目標 RU 與 RSRP 差值。

即時總覽有事件時顯示類似「YES RU2 → RU1 (Δ3.2 dB)」，不是累積 HO 計數器。拓樸頁另保留最近換手事件清單。TTT 設定為毫秒，但目前模擬步長以秒為主，不能當作亞毫秒精度的真實 RRC 時序驗證工具。

### 11.5 Sionna 物理設定

- 預設 CPU LLVM variant；最大深度預設 3、可調 1～6；每來源樣本預設 10,000；seed=42。
- 啟用 LOS、鏡面反射、折射；未提供完整繞射／漫反射設定為目前產品功能。
- 通道增益 G=Σ|CIR path|²，採非相干總功率，不是某個子載波的相干 CFR。
- Gain_dB=10log10(G)，PathLoss_dB=−Gain_dB。
- 單天線 RT；未建立完整 MIMO 通道矩陣。Java 的 MIMO layers 是吞吐量模型倍率，兩者不能等同。
- 可建立地板，未自動加入完整建築物、天花板或光達網格。
- RT 不再疊加 Java 固定牆損或 shadow fading，避免重複計算。
- 沒有有效路徑則不產生該 RU 的有效量測；全部 RU 不可達則斷線／吞吐量為 0。
- Python 單 worker／單計算執行緒序列處理；輸入驗證上限約 64 RU、512 UE、1000 牆，不是即時承載保證。

## 12. CQI、MCS、頻譜效率與吞吐量

### 12.1 Link Adaptation

鏈路指標由 serving SINR 依序推導 CQI、MCS、SE。保存 simulation_state 時會重新計算，避免前端缺欄或舊值覆蓋正確結果。

| CQI | SINR 最小門檻 dB |
|---:|---:|
| 1 | −6 |
| 2 | −4 |
| 3 | −2 |
| 4 | 0 |
| 5 | 2 |
| 6 | 4 |
| 7 | 6 |
| 8 | 8 |
| 9 | 10 |
| 10 | 12 |
| 11 | 14 |
| 12 | 16 |
| 13 | 18 |
| 14 | 20 |
| 15 | 22 |

以上 SINR 門檻是專案近似，不是 3GPP 強制 SINR→CQI 表，尚未以 BLER 曲線校準。CQI table 1 對應最接近效率的 MCS table 1；SE=Qm×codeRate／1024，保留四位小數。

此 UE 鏈路適應目前最高為 64QAM、MCS 28、SE 5.5547。低於 CQI1 門檻或 SINR 缺失／非有限值時，CQI=0、MCS=null、SE=0。

### 12.2 需求與實得吞吐量

UE demand 是輸入需求；DL／UL Throughput 是經過 SINR、SE、RB、MIMO、TDD 與 overhead 計算的可取得模擬速率。

```text
每 PRB 速率 ≈ 12 × 14 × slots_per_second × SE × MIMO_layers
              × scaling_factor × CA_count × (1 − overhead) × TDD_ratio / 10^6
slots_per_second = 1000 × SCS_kHz / 15
所需 PRB = ceil(demand_Mbps / 每 PRB 速率_Mbps)
Delivered_Mbps = min(demand_Mbps, effective_PRBs × 每 PRB 速率_Mbps)
```

| 參數 | DL | UL |
|---|---:|---:|
| FR1 overhead | 14% | 8% |
| FR2 overhead | 18% | 10% |
| 特殊 slot 比例 | 0.7428 | 0.2572 |

UL 沿用目前 DL SINR／SE 作為近似，搭配 UL layers／TDD／overhead，沒有獨立完整 UL 通道量測。Path Loss／RSRP 已影響 SINR，不再當作額外速率倍率重複相乘。

## 13. RB 排程與 Radio Control 保留

### 13.1 自動排程

1. 各 RU 彙整目前啟用且 serving 於該 RU 的 UE。
2. 由需求及每 PRB 速率分別計算 DL／UL 所需 PRB。
3. 先標記 Radio Control 保留區間，僅將其聯集扣除一次。
4. 若需求超過剩餘資源，以比例壓縮並使用最大餘數法處理整數。
5. 為自動 UE 安排連續頻段；碎片可能使分配少於比例目標。
6. 計算共享 occupancy 後，產生 effective PRBs 與實得吞吐量。

未超載時不會為了用滿資源而分配超出需求的 PRB。需求為 0 或鏈路速率不可用時，自動 PRB 為 0。不同 RU 的 PRB occupancy 分開計算。

目前不是 PF，也沒有長期平均速率權重、QoS 優先級排程或 Max C/I 最佳化。文件不得把「比例壓縮」稱為已實作 Proportional Fair。

### 13.2 受控 UE

Radio Control 固定指定 rbStart／rbWidth。控制訊息沒有分開 DL／UL grant，現行同一段控制 RB 套用兩方向；未受控 UE 可依兩方向需求各自排程。

同區塊多個 UE 共享實際 PRB，例如 UE1／UE2 共用 110 PRB 時，各取得 55 effective PRBs 的 occupancy 估計，而不是各自獨占 110。保留區間即使指定 UE 暫時不在該 RU 仍保留；需重新下發或重新開始模擬改變策略。

### 13.3 保存與重設

成功控制寫入 saved_scenes.radio_control_json。模擬 API 計算與 Runtime 保存都會重新套用，防止舊 tick 或一般排程覆蓋。下發某個 RU 時只替換該 RU 的規則，保留其他 RU 已成功控制。

重新按「開始情境模擬」會清除該場景所有上一輪控制保留，恢復需求型排程；之後再次確認下發才重新保留。

## 14. 即時總覽與資料指標

### 14.1 資料範圍與刷新

從 GET /api/simulation-runtime 讀取 DB 最新 Runtime，提供全部場景或單一場景篩選。KPI、圖表、RU／UE 表同步依場景篩選。

每次完成讀取後約 1 秒安排下一次，不是嚴格時鐘 1 Hz。頁面顯示最後刷新時間與錯誤；切走後總覽元件卸載會停止該頁輪詢。背景分頁不應被假設完全零流量。

### 14.2 KPI 卡片

| 位置 | 指標 |
|---|---|
| 第一排 | gNB 數、RU 數、UE 數 |
| 第二排 | DL Throughput Mbps、UL Throughput Mbps、AVG SINR dB、AVG RSRP dBm |

原 Runtime Records 卡片與 Simulation State · Database Records 大區塊已移除。指標為目前範圍的模擬彙整，不是外部真實網路每秒實測值。

### 14.3 圖表

| 圖表 | 說明 |
|---|---|
| Serving gNB／RU Distribution | 嵌套雙圈甜甜圈，整合 gNB 與 RU 服務 UE 分佈 |
| RSRP Quality Distribution | 品質圓環／圖例，四類固定顯示 |
| SINR Quality Distribution | 品質圓環／圖例，四類固定顯示 |
| RSRP／SINR Quality Comparison | 以四個品質等級並排呈現兩指標人數 |
| UE RSRP／SINR Cross Distribution | X=RSRP dBm、Y=SINR dB，每點一個 UE |
| 各 RU 時間趨勢 | 每個 RU 各有 UE Count、DL、UL、Average SINR 折線 |

RU 趨勢為從開啟總覽開始累積的最近約 5 分鐘，X 軸採資料讀取時間；不是 DB 歷史回放，也不是策略頁的模擬 tick 軸。重新整理／重新掛載總覽可能清空該頁暫存趨勢。

### 14.4 品質分類

| 品質 | RSRP | SINR |
|---|---|---|
| Excellent | ≥−80 dBm | ≥20 dB |
| Good | −90≤值<−80 dBm | 13≤值<20 dB |
| Fair | −100≤值<−90 dBm | 0≤值<13 dB |
| Poor | <−100 dBm | <0 dB |

四個圖例常駐，零人也顯示 0 (0%)；分類色固定，不因零人省略而位移。完全無 UE 時四類都顯示 0。每個品質指標只計算該指標有效的 UE，散點只呈現 RSRP 與 SINR 皆有效的 UE。

### 14.5 明細表

RU／Cell 表包含 Scene、RU、gNB、Cell、NCI、PCI、Frequency、PLMN、Tx Power、Gain、Height、MIMO DL／UL、SCS 與位置。

UE Runtime KPI 每個 UE 一列：Scene、UE、Serving RU、gNB、PCI、Frequency、PLMN、Path Loss、RSRP、SINR、CQI、MCS、SE、DL／UL、RB Start／Width、PRB DL／UL 使用率、Speed、HO、Position。

UE Cell Measurements 已整合到 UE Runtime KPI，畫面不再為每個 Neighbor RU 重複列 UE。完整每 RU 量測仍可保留在 Runtime JSON 的 cell_measurements。

## 15. Radio Control 策略下發操作

### 15.1 目前策略範圍

策略選擇保留 Radio Control 與 Interference Management。前者可操作；後者尚未完成，後端會拒絕。現行只支援立即下發，不支援 scheduledAt 排程。

第一版每請求只控制一個 gNB 下的一個 RU，可有多個 RB 區塊與 UE。固定 ran_func_id=55；進階 ue_ratio_edge／center 預設 6／2，各為 0～100 整數，不可同時為 0。interference_factor／throughput 控制欄目前固定 0，不是實際量測數值。

### 15.2 操作步驟

1. 儲存拓樸並開始模擬，確保有最新 serving UE。
2. 策略頁選場景，再選 gNB、RU；查看 PCI／PLMN 及 serving UE 數。
3. 新增 RB 區塊。新增時 Start 自動接續前面最大結束位置；改舊區塊不會自動重排其他區塊。
4. 填寫 Start、Width、干擾標記，複選 UE。
5. 觀察 0～272 的示意條與已配置／剩餘 PRB。
6. 按「驗證並預覽 JSON」，此動作不下發、不保存策略。
7. 確認後按「確認下發」；查看執行日誌與最終成功／失敗。
8. 至 Before／After 圖表及總覽觀察結果；UE 換手後可重新整理目標／UE。

### 15.3 範例

| 區塊 | UE | RB Start | RB Width | 實際區間 | interfered |
|---|---|---:|---:|---|---:|
| 1 | UE1、UE2 | 0 | 110 | 0～109 | 0 |
| 2 | UE3 | 110 | 97 | 110～206 | 1 |

聯集使用 207 PRB，剩餘 66 PRB；不是 110×2＋97。多 UE 同區塊表示共用，不表示獨立區塊。

### 15.4 請求與 xApp JSON

```json
{
  "strategyKey": "radio-control",
  "sceneId": 18,
  "radioControl": {
    "gnbId": 510,
    "ruId": "RU1",
    "ueRatioEdge": 6,
    "ueRatioCenter": 2,
    "blocks": [
      {"rbStart":0,"rbWidth":110,"interfered":0,"ueIds":["UE1","UE2"]},
      {"rbStart":110,"rbWidth":97,"interfered":1,"ueIds":["UE3"]}
    ]
  }
}
```

後端產生 ran_name=gnb_999_066_0001fe、cell_id="511"；UE1 轉成遠端 ue_id="1"。PLMN 99966 的 MCC=999、MNC=66，在 ran_name 以 066 表示；gNB510 轉為十六進位 0001fe。

### 15.5 驗證與遠端執行

後端再次驗證場景、gNB／RU 所屬、電源、PLMN／PCI、273 PRB 容量、UE active 與 serving、整數、範圍、跨區塊重疊與重複 UE。每區塊至少一個 UE，最多 273 個區塊。即使前端驗證通過，也不能省略後端檢查。

透過 SSH 到設定的 RIC 主機，以 sudo python3 執行固定程式；JSON 轉為 base64 資料參數，不將編輯內容拼成可執行 shell。遠端 kubectl 尋找唯一 ricxapp-radio-control Service，向其 ClusterIP:9080/api/v1/send_ctrl POST。

現在主要流程不再讀取或執行 send_ctrl_510.sh，也不需修改或安裝新的遠端腳本。原腳本保留。遠端須已有 python3、kubectl、sudo 權限與相容 Kubernetes context。

成功判定為 SSH exit 0、HTTP 成功與回應含 send_ctrl - OK。Service IP 動態取得，不固定為舊的 10.100.95.110。

### 15.6 結果追蹤

策略頁約每秒讀取，並接收每個成功保存 tick 的資料；X 軸使用模擬 tick。重新開始模擬會重設趨勢，切頁以 sessionStorage 保留同一瀏覽期間紀錄。

同一張折線圖以不同顏色區分下發前／後，可選受控 UE 與 DL／UL。下發前可看目前觀測到的 UE；下發成功後聚焦回傳 affectedUes。

Summary 卡顯示前平均、後平均、差值與提升百分比：(AfterAvg−BeforeAvg)／BeforeAvg×100%。若 Before=0 且 After>0，不提供誤導的有限百分比；有效資料不足時不捏造數值。

此比較為前後觀測平均，不是固定無線條件下的因果實驗。UE 位置、需求、換手與通道變動也可能造成差異。

## 16. Sionna 多徑、天線與干擾分析

### 16.1 多徑顯示

在 3D 選取啟用 UE 時呼叫 inspect。可顯示 Serving RU、個別 RU 或所有 RU 路徑：直達藍、反射紫、穿透橘、混合粉。每 RU 最強約 8 條供視覺化；分析的總功率／干擾仍使用完整可用路徑。

表格包含接收功率 dBm／PRB、延遲 ns、互動次數及類型。路徑頂點／延遲來自 Sionna，不是前端隨機畫線。

### 16.2 天線

可選全向或 TR38.901 方向圖。azimuth 0° 朝+X、90° 朝+Y；正 tilt 朝地面，範圍−90～90°。3D 黃色箭頭顯示方向。

Sionna 方向圖峰值先正規化，再由 KPI 層加入設定天線增益一次，避免重複。方向設定作用於 Sionna UE KPI、熱力圖及 inspect；Java 3GPP 模式不因此成為完整方向性射線模型。

### 16.3 干擾排名與同位置 Before／After

可查看各 RU 接收功率、50% 活動率下干擾功率與同頻占比，異頻另標示、不占同頻干擾比例。

「記錄 Before」保存選定 UE 位置／高度、RU 設定與分析；調整 RU 功率／方向／開關後回到同 UE，按「計算 After（同位置）」。After 使用目前 RU／牆面配置，但凍結 Before UE 位置，降低移動混入。

仍可達時優先保留原 Serving RU，不取代 Java A3／HO 狀態；若不可達則顯示服務站改變。快照只在目前拓樸頁記憶體，切頁可保留，重新整理清除，不寫 DB，也不自動執行 Interference Management。

## 17. AI 情境生成與範本

### 17.1 可生成範圍

輸入自然語言描述模擬時間、UE 人數變化、移動模式、速度、DL／UL demand、A3／TTT 與路線。OpenAI 以 strict JSON Schema 回傳，Java 再做獨立參數驗證。

目前生成的是全域自動 UE 情境；不自動部署 RU／牆／xApp，不會完整生成 Group 成員表，也不取代既有手動 UE／Group 設定。跨場景路線使用 0～1 正規化座標，套用時按目標場域縮放。

### 17.2 參數限制

| 項目 | 範圍 |
|---|---|
| duration | 1～86400 秒 |
| speed | 0～500 km/h |
| mode | random／static／route |
| A3 offset | 0～30 dB |
| TTT | 0～10000 ms |
| DL／UL demand | 各 0～10000 Mbps |
| timeline | 1～100 點；從 t=0 開始、嚴格遞增、不超過 duration |
| 自動 UE count | 每時間點 0～512 |
| routes | 最多 20 條；路線模式至少一條 |
| 每條路線 | 名稱至多 80 字元；2～200 點；X／Y 各 0～1 |
| 描述 prompt | 至多 4000 字元 |
| 情境名稱 | 至多 100 字元 |

這些是 AI 情境 DTO 限制，不代表所有手動欄位都有同一限制，也不是 512 UE 的效能保證。

### 17.3 使用流程與保存

拓樸→模擬→Scenario Management→AI 情境生成／情境範本。輸入描述→生成預覽→自行套用→儲存為情境 A／B；也可不使用 AI，直接儲存目前設定為範本。

範本存 scenario_templates，跨場景可使用；套用更新編輯器，不代表已保存場景，最後仍需儲存場景。選場景不會自動套用任意範本。

### 17.4 模型與金鑰

後端預設 https://api.openai.com/v1/responses、gpt-4o-mini、store=false、約 90 秒逾時；只送出使用者情境描述與生成規則，不傳整個 DB、地圖或密碼。

讀取 OPENAI_API_KEY 或私人 properties 的 scenario.ai.api-key；可另用 SCENARIO_AI_MODEL 設模型。私人設定預設為使用者家目錄下 terry/.airan-private/openai.properties，亦可用 AIRAN_PRIVATE_CONFIG 指定。

configured=true 只表示設定不為空，不代表已驗證帳號餘額或每次 API 都可用。HTTP429 應區分速率、額度與支出限制。沒有金鑰／額度時仍可使用人工保存與既有範本。

文件不記錄任何真實金鑰、SSH 密碼、DB 密碼或 FTP 密碼。

## 18. E2 Agent 部署與整合

### 18.1 部署機制

開始模擬會呼叫 POST /api/e2-agent/deploy/{sceneId}；依 gnb_id 將 RU 分組，對每個 gNB 執行 Helm upgrade／install。每 gNB 以一個 Helm release／E2 Agent 工作負載服務其多個 RU／Cell，不是每 RU 一個目前主要 E2 Pod。

| 項目 | 現有設定 |
|---|---|
| Namespace | ranemu |
| Release | gnb-{gnbId} |
| Helm chart | /home/k200/shen/e2agent_test/helm/ran-e2agent |
| RIC | 140.96.102.193:32222 |
| Served cells | 從場景 RU 的 NCI、PCI 組成 JSON |

外部 chart 不在此專案主目錄內；部署前要確認 chart、映像、helm、kubectl context 與 RIC 可達。單看本專案不等於已具備外部 E2 Agent 的完整協定實作與驗證。

### 18.2 與 O1 的關係

同一 E2 部署 API 也呼叫 O1AgentProvisioningService.deployFromScene。後端日誌分別列 E2 與 O1，回應表示已處理部署流程，不等於所有 Pod 已 Ready 或 RIC／SMO 業務互通成功。

同 gNB ID 是部署身分；不同場景重用同 gNB 時會更新相同 release／O1 Deployment，最後部署的場景可能成為來源。跨場景同時展示若需隔離，應使用不同 gNB ID。

### 18.3 舊部署路徑

GnbProvisioningEngineService 尚有舊式 vgnb namespace、ConfigMap 或測試部署方法；不能將其存在推論為每次主要模擬都建立一整套舊 vgnb。主要流程以 E2AgentController 的呼叫鏈為準。

backend/00-vgnb-template.yaml 現已是 O1 Agent 部署模板，檔名保留歷史命名，並非目前用來啟動完整實體 gNB 的描述。

## 19. O1 Agent、NETCONF 與 SMO 整合

### 19.1 每 gNB 資源

| 資源 | 名稱／規格 |
|---|---|
| Deployment | gnb-{id}-o1agent，1 replica，Recreate 更新策略 |
| 映像 | airan-o1-agent:v6-pm |
| Service | 同名 NodePort；http、netconf 各自配置一個 NodePort |
| PM PVC | 同名加 -pm-data；1 Gi，掛載 /var/lib/o1 |
| SSH host key Secret | 同名加 -ssh-hostkey；更新時保留 |
| 共用憑證 Secret | ranemu/o1-agent-credentials |
| CPU | request 100m、limit 500m |
| 記憶體 | request 128 Mi、limit 384 Mi |
| DB 來源 | central-db.shared-infra.svc.cluster.local:3306／oran_twin_shared |

這些是模板配置，並非實測最適容量。O1 Pod 內不需拿 Kubernetes ServiceAccount token 進行部署；主要由 Java 控制 Kubernetes。

### 19.2 外部連線

Pod IP 例如 10.244.x.x 為叢集內地址，不保證 SMO 可直接路由。NodePort 綁定 Minikube node，也不保證等同實體主機 IP。

現行 expose.py 在 140.96.102.38 自動發現 O1 Services，以相同外部 port 轉發到各服務；HTTP 與 NETCONF 分開。每個 gNB 的 port 請查當下 Service，不用 gNB ID 自行加總推算。

```bash
kubectl get svc -n ranemu -l app=o1-pm-agent
python3 backend/o1-agent/expose.py --address 140.96.102.38
```

若已有 airan-o1-gateway user service，不要再啟動第二份。程式約每 5 秒更新服務發現，Pod 替換後重建 port-forward；需可用 kubectl context、主機網卡 IP 與防火牆規則。

SMO 註冊 NETCONF 網元時填實體主機 IP、該 gNB 的 netconf NodePort、MGMT_USER／MGMT_PASSWORD，不是 FTP 帳密、Linux SSH 帳密或 HTTP NodePort。

### 19.3 YANG／NRM

採官方 3GPP MnS Rel-17 分支及鎖定來源清單，主要模型：

| 模型 | 上游 revision |
|---|---|
| _3gpp-common-managed-element | 2024-01-29 |
| _3gpp-nr-nrm-gnbdufunction | 2023-09-17 |
| _3gpp-nr-nrm-nrcelldu | 2023-09-17 |

Release 分支內的模組 revision 不必是同一天。使用 Netopeer2／Sysrepo 真正提供 NETCONF over SSH、YANG Library、get-schema、get、get-config。

資源映射：ManagedElement[id=gnb-610] → GNBDUFunction[id=610] → NRCellDU[id=RU1／RU2]。配置投影到 running、KPI 透過 operational provider；AIRAN augment 補足模擬 KPI。

本實作為明示的監控子集，使用 airan-3gpp-profile deviations 宣告未提供的 slicing、SSB、NPN、RIM、sector-carrier reference 等部分，不能宣稱完整 NRM 或完全相容所有 SMO。

### 19.4 權限

無線配置仍唯讀，SMO 不可藉 NETCONF 改 PCI、頻率、功率或 RU 電源。只有 ManagedElement／PerfMetricJob 子樹開放建立、更新、刪除及啟停。背景 NRM 同步採 merge，避免覆蓋 SMO 建立的 Job。

## 20. PM Job、計數器與檔案傳送

### 20.1 PM 來源與模式

O1 Agent 約每秒讀取 simulation_state 的該場景最新快照，篩選該 gNB 的 RU 與目前 serving UE；相同快照只記錄一次，再存 SQLite 並依 Job 彙整。

這不是 Java DB 的逐 tick 歷史回放，未觀測到的中間 tick 不會自動重建。量測／報告邊界使用 UTC 真實時間，不是加速模擬 tick。tick 回退／新場景會重設未完成量測狀態。

### 20.2 Job 規格

| 項目 | 規格 |
|---|---|
| 標準物件 | ManagedElement／PerfMetricJob |
| 預設 Job | default-pm；AIRAN.ALL；UNLOCKED |
| granularityPeriod | 秒；支援 5、10、15、30、60、300、900、1800、3600 |
| fileReportingPeriod | 分鐘；1～1440；須為完整 granule 倍數 |
| 預設週期 | 量測 60 秒、報告 1 分鐘 |
| Job 數 | 每 Agent 最多 4 |
| 報告大小限制 | 最多 12 granules、100,000 量測結果值／檔 |
| performanceMetrics | 原 CSV 名稱；AIRAN.ALL 為專案全選擴充 |
| 範圍 | 本 gNB 存在的 NRCellDU；或其 ME／DU／Cell root scope |
| 啟停 | LOCKED／UNLOCKED |
| 其他變更 | 原報告窗口完成後套用新設定 |
| LOCKED | 丟棄該未完成窗口；解鎖從新窗口開始 |
| 刪除 | 移除 Job 與未完成狀態；全部刪除後不重建 default Job |
| 保存 | Job checkpoint、樣本、游標及檔案在 PVC |

目前支援檔案輪詢與 FTP，不支援 streaming target 或 notification subscription；不支援的配置會拒絕，不假裝已生效。

### 20.3 計數器對映

pmcounter.csv 提供 4,734 個唯一計數器。8 個使用模擬資料近似，其餘 4,726 個依需求填 0。

| 計數器 | 現行來源／彙整 |
|---|---|
| RRC.ConnMean | serving 啟用 UE 人數的樣本平均 |
| RRC.ConnMax | serving 啟用 UE 人數的樣本最大值 |
| DRB.UEThpDl／Ul | 實得吞吐量轉 kbit/s，再取每 UE／樣本近似平均 |
| PDCP.UEThpDl／Ul | 同上，使用模擬近似，不是真實 PDCP PDU 計數 |
| RRU.PrbUsedDl／Ul | 分配 PRB Width 的樣本平均近似 |

以上不具完整 TS 28.552 計數語義；沒有資料也填 0，不把 UE demand 當實測 throughput。所有 measValue 標示 suspect=true，說明模擬／近似與填零。

20 個 CSV 原名以數字開頭，為符合 XSD Name 型別，在 XML 前加 pm_；完整原名與別名對映由 /api/pm/counters 查詢。Job 選計數器仍使用原 CSV 名稱。

### 20.4 XML 與取得方式

產生 TS 28.532 measDataFile XML，包含 fileHeader、measEntity、每 granule 的 measInfo、jobId、granPeriod、repPeriod、measType、每 NRCellDU 的 measValue 與 footer。

發布前用隨映像附帶的官方 XSD 及 xmllint 驗證；先寫暫存檔，通過才正式提供。NETCONF PerfMetricJob／Files 提供最新 File 與 base64 fileContent；HTTP 可取最新 Job 檔案清單、已知檔名下載及計數器對映。

### 20.5 FTP 與保存

目的地固定允許 ftp://140.96.102.9:21，可配置目錄；禁止 URI 內嵌帳密、路徑穿越等。被動 FTP 先上傳 .part，再 rename；約每 15 秒處理待傳檔，依 FTP_USER／FTP_PASSWORD Secret。

未設定帳密或 FTP 無法連線，檔案留在 PVC 等待傳送，不能把「有 XML」當作「SMO 已收件」。保留最新 100 個已送檔；未送檔不靜默刪除，長期失敗可能填滿 1 Gi PVC，需監控。

FTP receiver 須提供帳密、既存可寫目錄與被動資料埠可達性。此設定不是在 O1 Pod 內自動架設接收端 FTP server。

## 21. 資料庫、資料字典與保存範圍

### 21.1 主要資料表

| 資料表 | 用途 | 主要資料 |
|---|---|---|
| saved_scenes | 儲存場景與控制規則 | name、scene_json、rus_json、ues_json、walls_json、radio_control_json |
| simulation_state | 每場景最新模擬狀態 | scene_id 唯一、tick、simulation_json、updated_at |
| scenario_templates | 情境 A／B 範本 | name、description、config_json、created_at |
| strategy_record | 策略下發紀錄 | 策略名稱、狀態、日誌、時間、snapshot 關聯等 |
| telemetry_snapshot | 既有上傳／解析 KPI | 原始 JSON、彙整結果及時間 |
| pm_ftp_config | 既有 PM FTP 接收配置接口 | 接收配置；不等於新 O1 Secret 的自動完整替代 |

MySQL 資料庫設定為 oran_twin_shared。後端連線與 O1 Pod 可能使用不同路由；有 central-db.yaml 不代表可以只由檔案確認目前 DB 的實際主機或資料持久性。

simulation_state 不是每秒追加一列的無限歷史表；每場景目前為更新同一筆最新狀態。RU 趨勢與策略趨勢另由前端暫存；PM Agent 另存觀測樣本。

### 21.2 主要 JSON 結構

| 容器 | 欄位／用途 |
|---|---|
| scene | 場域、載波、模型、ue_defaults、ue_routes、default_ue_route_id、ue_groups |
| rus[] | id、位置、高度、功率、gain、enabled、gnb_id、cell_id、nci、pci、frequency、plmn |
| ues[] | id、位置、高度、speed、demand、behavior、groupId、active、servingRuId、KPI／RB |
| walls[] | x1／y1／x2／y2、material、height、thickness |
| propagation_model | 3gpp／sionna／compare |
| propagation_comparison | 同 tick 的兩模型 UE 結果；比較模式用 |
| propagation_details | 模型版本、取樣設定、耗時等 |
| radio_control_reservations | 每 RU 的保留 RB 區間 |

### 21.3 UE Runtime 關鍵欄位

| 分類 | 欄位 | 單位／語義 |
|---|---|---|
| 識別 | id、groupId、populationSource | UE／Group 與生成來源 |
| 位置 | x、y、height、speed | m、m、m、km/h |
| 排程 | behavior.startTime／endTime | 模擬秒；啟用含、結束不含 |
| 需求 | dl_demand、ul_demand | Mbps 輸入 |
| 服務 | servingRuId、active、activityStatus | 目前服務站與生命週期 |
| 通道 | calculatedRsrp、calculatedSinr | dBm、dB |
| 適應 | cqi、mcsIndex、spectralEfficiency | 索引；SE 為 bit/s/Hz／layer |
| 實得速率 | dlThroughput、ulThroughput | Mbps 模擬可取得速率 |
| 分配 | rbStart、rbWidth、rbStartUl、rbWidthUl | 起點／數量，0-based |
| 使用率 | rbUtilDl、rbUtilUl | %；考慮共享 effective PRB |
| 排程狀態 | requiredPrbsDl／Ul、rbCongested、rbControlled | 需求、壅塞、受控旗標 |
| HO | handoverTriggered、handoverFromRuId、handoverTargetRuId、handoverRsrpDiffDb | 當次事件與差值 |
| 逐 Cell | cell_measurements | RU、PCI、frequency、PLMN、Path Loss、RSRP、SINR、牆損、path_count 等 |

模擬 API 多用 snake_case（ue_id、mcs_index 等），前端 Runtime 多用 camelCase。nrCalculator 正規化兩者；不可只改某一端名稱而不更新轉接。

### 21.4 保存邊界

| 資料 | 保存位置 | 重新整理後 |
|---|---|---|
| 已儲存場景、群組、路線 | MySQL | 可重新載入 |
| 最新 Runtime | MySQL | 可由總覽讀取，非恢復整段運行程序 |
| 策略與控制規則 | MySQL | 規則保留至重設／重新下發；新模擬清除 |
| AI 範本 | MySQL | 可跨場景取用 |
| 總覽 RU 趨勢 | 該頁記憶體 | 不提供 DB 歷史重建 |
| Radio Control 趨勢 | sessionStorage | 同瀏覽期間可保留；新 run 重設 |
| 光達／平面圖對位 | 拓樸頁狀態 | 不保證保留；STCM 回預設 |
| inspect Before／After | 拓樸頁記憶體 | 清除 |
| O1 PM Job／檔案／游標 | 每 gNB PVC | Pod 替換可恢復；刪 PVC 則失去 |
| 模擬中的計時／移動執行 | 瀏覽器程序 | 不是持久後端任務 |

## 22. API 與 WebSocket 介面

### 22.1 主系統 REST

Java 預設基底 http://localhost:8080；下表為相對路徑。實際請求 JSON 應依 DTO／Controller，不能把示例 sceneId、UE ID 當成固定值。

| 方法 | 路徑 | 用途／副作用 |
|---|---|---|
| GET | /api/scenes | 場景清單 |
| GET | /api/scenes/{id} | 取得場景 |
| GET | /api/scenes/name/{name} | 依名稱查詢，中文需正確 URL encode |
| POST | /api/scenes/save | 新增／儲存場景 |
| PUT | /api/scenes/{id} | 更新場景 |
| DELETE | /api/scenes/{id} | 刪除場景，不應假定連帶清除所有外部 Pod／PVC |
| POST | /api/e2-agent/deploy/{sceneId} | 觸發 E2 與 O1 部署，有叢集副作用 |
| POST | /api/topology/simulate | 計算單次拓樸與 KPI |
| POST | /api/topology/deploy | 保留的拓樸部署路徑，與主要 E2 部署須分辨 |
| GET | /api/topology/propagation/health | Java 檢查 Python |
| POST | /api/topology/propagation/coverage | Sionna 格點覆蓋 |
| POST | /api/topology/propagation/inspect | 選定 UE 多徑與干擾 |
| POST | /api/simulation-state/{sceneId}/start | 清除舊 Radio Control，開始新 run 所需重設 |
| PUT | /api/simulation-state/{sceneId} | 寫最新 tick、重算派生 KPI、同步已儲存 UE |
| GET | /api/simulation-runtime | 所有場景最新狀態 |
| GET | /api/simulation-runtime/{sceneId} | 指定場景 Runtime |
| GET | /api/simulation-runtime/{sceneId}/ues | 該場景 UE 陣列 |
| GET | /api/strategy/options | 策略選項 |
| GET | /api/strategy/radio-control/targets/{sceneId} | RU inventory、目前 UE、tick 與 PRB 容量 |
| POST | /api/strategy/radio-control/preview | 驗證並產生 JSON，無 xApp 下發 |
| POST | /api/strategy/deploy | 實際 Radio Control，含 SSH 副作用 |
| GET | /api/strategy/records?limit=20 | 下發歷史 |
| GET | /api/scenario-templates/status | AI 是否有設定，不含金鑰 |
| GET | /api/scenario-templates | 範本清單 |
| POST | /api/scenario-templates | 儲存範本 |
| POST | /api/scenario-templates/generate | 呼叫 AI，可能產生 API 費用 |
| DELETE | /api/scenario-templates/{id} | 刪範本 |
| POST | /update | 外部 RU 參數更新及通知，需依 RuUpdateRequest |
| GET | /{ruId} | 舊式 RU 查詢入口，實際映射在 RuController |

### 22.2 Python 與 O1 介面

| 服務 | 方法／路徑 | 說明 |
|---|---|---|
| Python | GET /health | RT 引擎 readiness；失敗 503 |
| Python | POST /propagate | RU→UE 傳播通道 |
| Python | POST /coverage | 格點覆蓋，忙碌可能 429 |
| Python | POST /inspect | UE 多徑與干擾，忙碌可能 429 |
| O1 HTTP | GET /health | 公開程序健康；不代表 DB／FTP／SMO 全部正常 |
| O1 HTTP | GET /api/status | gNB／scene／RU 與 FTP 設定狀態 |
| O1 HTTP | GET /api/pm/latest | 最新 JSON 快照 |
| O1 HTTP | GET /api/pm/files | Job 狀態及每 Job 最新 XML 檔案資訊 |
| O1 HTTP | GET /api/pm/files/{filename}.xml | 下載已知報告檔 |
| O1 HTTP | GET /api/pm/counters | 計數器、別名、近似／填零來源 |
| O1 NETCONF | SSH subsystem netconf | get、get-config、get-schema、PM Job edit-config |

除 /health 外，O1 HTTP 使用 Basic MGMT 認證。NETCONF 是 SSH，不應用 HTTP curl 對其 NodePort 請求。

### 22.3 WebSocket

Spring STOMP／SockJS 入口 /ws，simple broker /topic。事件包括 /topic/kpi、/topic/alert、/topic/deploy、/topic/ru-update，承載 KPI_UPDATE、ALERT、DEPLOY_LOG／DONE、RU_UPDATE 等。

即時總覽與策略時序主要仍使用 REST／瀏覽器資料記錄；WebSocket 成功不代表所有輪詢都可移除，也不應拿 DEPLOY_DONE 的到達順序取代 HTTP 下發防重入狀態。

### 22.4 保留的非主要 API

包括 /api/telemetry/upload、latest、history、/{id}；/api/prediction/run；/api/simulation/run；/api/ndt/run、run-from-sim、health；/api/o1/pm/config；/irm/updatePmFtpInfoByComp；/api/test/deploy。

這些提供既有 JSON 上傳、預測／NDT、PM 接收配置或測試流程，但目前主導覽未完整開放對應頁面。NDT 範例有自己的示範 PLMN／ARFCN／function ID，不能將其當成新拓樸 4850 MHz／99966 或真實 E2／O1 標準連線的保證。其模型輸出與當前 UE Runtime 引擎不是同一份權威來源。

## 23. 安裝、啟動與日常維運

### 23.1 前置檢查

需要 Node.js／npm、Java17／Maven、MySQL 可達；使用進階功能還需 Python／LLVM、Kubernetes／Minikube／Helm、RIC SSH 及 xApp、SMO NETCONF／FTP。GPU 為選配，現有 CPU 映像不等於已完成 CUDA 部署。

不要把工作目錄存在的 .venv、JAR、node_modules 或映像當成可攜安裝包；新機應依套件鎖定檔重建。

### 23.2 啟動前端

```bash
cd /home/k200/terry/AIRAN_Emulator/Frontend-React
npm ci
npm start
```

正式發布使用 npm run build，將 build 交給既有靜態網站主機。開發 proxy 與 REACT_APP_API_URL 應指向正確後端；公開隧道如 ngrok 的 HTTP 用量會受輪詢影響，開發同網路可優先使用本機／內網。

### 23.3 啟動 Java

先確認沒有另一份後端占用 8080；若要重啟自己目前執行的程序，在其終端機 Ctrl+C，再執行：

```bash
cd /home/k200/terry/AIRAN_Emulator/backend
mvn spring-boot:run
```

或建置後以 JAR 啟動，但不要與 Maven 同時啟動同埠服務：

```bash
cd /home/k200/terry/AIRAN_Emulator
mvn -f backend/pom.xml -DskipTests package
java -jar backend/target/digital-twin-1.0.0.jar
```

Private properties 不放前端／Git；資料夾權限 0700、檔案0600。維持既有 DB、Sionna、O1 與 Radio Control 環境設定。

### 23.4 啟動 Sionna

```bash
cd /home/k200/terry/AIRAN_Emulator/sionna-service
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
bash start.sh
```

已有 .venv 時通常只需 bash start.sh。Docker 替代：在同目錄執行 docker compose up -d --build。Java 在容器內時，SIONNA_URL 應使用可達主機名，不能假設 localhost 是宿主機。

### 23.5 建置 O1 映像

```bash
cd /home/k200/terry/AIRAN_Emulator
minikube image build -t airan-o1-agent:v6-pm -f netconf/Dockerfile backend/o1-agent
```

模板由 Java 替換參數後部署，不直接 kubectl apply 未展開的 00-vgnb-template.yaml。映像、模板修改後需更新／重啟對應 Deployment；同 tag 配 imagePullPolicy=IfNotPresent 時，單改本機程式碼不會自動更新正在跑的 Pod。

### 23.6 設定名稱索引

| 功能 | 設定 |
|---|---|
| DB 路由 | DB_HOST、DB_PORT；DB 名稱與憑證依 application.yml／既有部署 |
| Sionna | SIONNA_URL；sionna.timeout-seconds 預設90；SIONNA_PORT |
| RT 精度 | SIONNA_VARIANT、SIONNA_MAX_DEPTH、SIONNA_SAMPLES |
| Radio Control | RADIO_CONTROL_HOST／PORT／USERNAME／PASSWORD／SUDO_PASSWORD／KNOWN_HOSTS／TIMEOUT_SECONDS |
| O1 啟用 | O1_AGENT_ENABLED；O1_AGENT_FTP_DIRECTORY |
| AI | OPENAI_API_KEY、SCENARIO_AI_MODEL、AIRAN_PRIVATE_CONFIG |
| O1 Secret keys | DB_USER、DB_PASSWORD、MGMT_USER、MGMT_PASSWORD、FTP_USER、FTP_PASSWORD |

名稱不是敏感值，本文不列出現有憑證。Secret 更新後，採 env 注入的 Pod 必須重啟才讀新值。

### 23.7 常用健康與檢查指令

```bash
sudo lsof -nP -iTCP:8080 -sTCP:LISTEN
curl http://localhost:8080/api/scenario-templates/status
curl http://127.0.0.1:8091/health
kubectl get pods -n ranemu -o wide
kubectl get svc -n ranemu -l app=o1-pm-agent
kubectl get pvc -n ranemu
kubectl logs -n ranemu -l app=o1-pm-agent --tail=50
systemctl --user status airan-o1-gateway
```

若要停止程序，先確認 PID 對應自己的 AIRAN 後端，再 kill 實際數字；不要直接輸入帶尖括號的 PID 範本，也不要盲目 kill 所有 Java。

## 24. 限制、錯誤處理與安全邊界

### 24.1 常見錯誤

| 現象 | 可能原因 | 處理 |
|---|---|---|
| Port 8080 already in use | 已有另一個後端 | 查 lsof，保留一份；不要連續另起服務 |
| configured=false | AI 設定未載入 | 確認啟動程序可讀私人檔或環境變數，重啟後端 |
| AI HTTP429 | 額度／速率／支出限制 | 查 OpenAI 實際錯誤碼；補額度不等於調輪詢頻率 |
| Heatmap 503 | Python 尚未就緒、RT 失敗或 Java／Python 版本不一致 | 檢查 /health、日誌、路由及逾時 |
| Sionna 429 | 單 worker 忙碌 | 等重試；降低解析度或減少同時分析 |
| 沒有 serving UE 可選 | 未開始模擬、斷線、離場或已換手 | 回拓樸確認狀態，再更新目標／UE |
| RB 驗證失敗 | 重疊、超界、非整數、重複 UE、非273容量 | 修正區塊與配置，再預覽 |
| SSH 下發失敗 | 主機／帳密／known_hosts／sudo／kubectl／python3 | 查後端與遠端日誌；不關閉 host key 驗證當作解法 |
| Pod Running 但 SMO 不通 | 用到 Pod IP、錯 port、閘道／防火牆 | 查 http／netconf NodePort，確認 expose.py |
| 有 XML 但 SMO 沒檔 | FTP 帳密、目錄、被動連線或 receiver 問題 | 查上傳成功日誌與 pending 狀態 |
| 中文在 CLI 亂碼 | 連線字元集非 utf8mb4 | 先確認 SET NAMES utf8mb4、HEX 與欄位 collation |

### 24.2 失敗一致性

Sionna 計算失敗會停止該次模擬並回報，不偷偷切回 Java，也不保存舊 KPI 假裝新 tick 成功。舊場景請求／舊回應應被隔離，避免覆蓋目前選擇。

Radio Control 驗證或 SSH 未確認成功時，不啟用新的本地保留規則；但遠端若已執行、回應後連線遺失，系統無法保證遠端未改變，也不會自動回滾真實 xApp。逾時後重試前應查實際狀態。

DB 保存與遠端 xApp 執行不是跨系統分散式交易。規格不保證對網路中斷、DB 故障提供硬體控制 exactly-once 語義。

### 24.3 安全與權限現況

O1 NETCONF 經 SSH，使用保留 host key、MGMT 帳密與 NACM 子樹權限。Radio Control SSH 使用 known_hosts 與加密 stdin 傳 sudo 密碼；新控制 JSON 不直接成為 shell 程式。

O1 HTTP Basic 為開發管理接口，本身不是 HTTPS。主要 Java REST 目前沒有完整應用層帳號／角色／租戶隔離設計；CORS 與網路可達不能取代認證。若正式對外部署，需要另行規劃反向代理、TLS、存取控制與憑證管理，不能將目前開發配置描述為已具備正式安全驗收。

### 24.4 明確不含項目

- 完整實體 5G PHY／MAC／RLC／PDCP 封包模擬或真實端到端視訊流量。
- BLER 校準的 link-level throughput、完整 MIMO RT、HARQ、完整 QoS／PF 排程。
- 自動由 STCM 生成電磁牆體、任意格式 3D 建模／BIM 匯入。
- Interference Management 自動策略下發與最佳化閉迴路。
- SMO 寫入一般無線配置、完整 3GPP NRM feature 支援。
- 所有 4,734 PM counters 的真實測量語義或完整通知／串流 PM。
- 所有 tick 無限保存、DB 歷史回放、瀏覽器關閉後自主持續模擬。
- 已認證的商用效能 SLA、HA／災難復原、全自動跨場景資源清理。

## 25. 標準操作情境與驗收檢查

### 25.1 情境 A：兩 RU、混凝土牆與移動 UE

1. 新場景 100×60 m、4850 MHz、100 MHz、30 kHz。
2. 放 RU1／RU2，使用同 gNB、不同 PCI，確認 NCI／PLMN。
3. 放一段混凝土牆，建立穿越牆前後的路線。
4. 新增 Group「視訊組」，加入數個手動 UE，選路線與視訊需求。
5. 將另一些 UE 設固定，並設出現／離場時間；用人口曲線增加額外自動 UE。
6. 儲存、開始模擬，切總覽觀察 serving、RSRP、SINR、HO 與吞吐量。
7. 切回拓樸確認位置仍更新；切 3D 看幾何與熱力圖。

驗收重點：中文場景可載入；新 RU 編號不重複；群組行為一致；牆穿越有正確量測欄；沒有把 demand 原值當成實得吞吐量。

### 25.2 情境 B：Radio Control

1. 確認目前為支援的 273 PRB 模型。
2. 策略頁選同場景／gNB／RU，更新 serving UE。
3. 設 0／110 給兩 UE、110／97 給另一 UE。
4. 預覽 JSON，核對 ran_name、PCI→cell_id、UE ID。
5. 主動嘗試重疊、空 UE、超界；應在送出前／後端被拒絕。
6. 真正下發須由有權操作者明確確認。
7. 成功後比較 UE RB 與圖表；後續 tick 不得覆蓋。
8. 重啟情境模擬，確認恢復一般排程。

### 25.3 情境 C：Sionna 模型比較與方向性

1. 啟動 Python，檢查 ready。
2. 在同場景選 compare，確認主 Runtime 仍標示 Java 主結果。
3. 3D 選 UE，檢視多徑、路徑延遲與干擾排名。
4. 記錄 Before；調整鄰 RU tilt／azimuth／功率，再同位置計算 After。
5. 比對受控位置、同頻干擾與 SINR，確認不是移動造成假改善。
6. 模擬 Python 失聯時應顯示錯誤，不以舊結果保存新 tick。

### 25.4 情境 D：SMO 與 PM Job

1. 開始已儲存場景，查每 gNB E2／O1 Pod、Service、PVC。
2. 以主機 IP＋NETCONF NodePort 登記 SMO。
3. 驗證 hello、YANG Library、get-schema、get／get-config。
4. 建立測試 Job：RRC.ConnMean、30 秒量測、1 分鐘報告。
5. 等待報告、以 XSD 驗證／下載，核對 Cell DN、jobId、時間與 suspect。
6. LOCKED／UNLOCKED／修改／刪除均應符合週期行為。
7. Pod 重啟後確認 Job 與已產生檔案仍保留。
8. 設定 FTP 後，以真實 receiver 收件紀錄確認成功，不只看 Pod Running。

### 25.5 文件與程式驗證指令

以下為可重跑的開發驗證範例，部分測試需要本機 socket／JVM 允許，真實 Sionna 整合另需服務：

```bash
cd /home/k200/terry/AIRAN_Emulator/backend
mvn test -Dtest=RadioControlControllerTest,RadioControlConfigServiceTest,RadioControlSshServiceTest,RadioRbPolicyServiceTest,StrategyServiceTest,UeThroughputServiceTest
```

```bash
cd /home/k200/terry/AIRAN_Emulator/Frontend-React
CI=true npm test -- --watchAll=false --runInBand
npm run build
```

```bash
cd /home/k200/terry/AIRAN_Emulator/sionna-service
.venv/bin/python -m unittest discover -s tests -v
```

```bash
cd /home/k200/terry/AIRAN_Emulator
python3 -m unittest discover -s backend/o1-agent -p 'test_*.py'
python3 backend/o1-agent/netconf/smoke.py --gnb 610 --nrm --pm
```

最後一個 smoke 會在指定網元建立／修改／刪除測試 PM Job，不是純被動檢查。應在有權操作的測試環境執行。本次文件產出未重跑所有功能測試，也未重新對正式 RIC／SMO 下發或驗證。

## 26. 原始碼索引、參數表與變更管理

### 26.1 功能與原始碼對照

以下路徑均相對於專案根目錄，可用於後續維護與追溯。

| 模組 | 主要路徑 |
|---|---|
| 導覽與常駐拓樸 | Frontend-React/src/App.js |
| 拓樸主頁 | Frontend-React/src/pages/TopologyBuilder.jsx |
| RWD | Frontend-React/src/pages/TopologyBuilder.css |
| 場景儲存 | Frontend-React/src/pages/hooks/useSceneManager.js；backend/.../controller/SceneController.java |
| UE 模擬 | Frontend-React/src/pages/hooks/useSimulation.js；utils/ueBehavior.js；utils/ueSchedule.js |
| Group | components/UeGroupControls.jsx；utils/ueGroups.js |
| 路線 | components/UeRouteLibrary.jsx；utils/ueRoutes.js |
| 流量快捷 | components/UeDemandButtons.jsx |
| 2D／3D | components/TopoCanvas.jsx；components/Topology3D.jsx |
| 光達 | hooks/useLidarLayer.js；components/LidarLayerControls.jsx；utils/stcm.js |
| 牆面 | components/WallMaterialControls.jsx；utils/wallMaterials.js；backend/.../service/WallPropagation.java |
| Heatmap | utils/coverageHeatmap.js；utils/sionnaCoverage.js；hooks/useSionnaCoverage.js |
| 共同 KPI 引擎 | backend/src/main/java/com/oran/twin/service/SimulatorService.java |
| 鏈路與吞吐量 | backend/.../service/LinkAdaptation.java；UeThroughputService.java |
| 模型切換 | backend/.../service/PropagationSimulationService.java；SionnaClient.java |
| Sionna RT | sionna-service/app.py；engine.py；coverage.py；inspection.py |
| 總覽 | Frontend-React/src/pages/PageOverview.jsx；utils/ruHistory.js；utils/qualityDistribution.js |
| 策略 UI | Frontend-React/src/pages/PageStrategy.jsx；components/RadioControlEditor.jsx |
| 控制驗證／SSH／保留 | backend/.../service/RadioControlConfigService.java；RadioControlSshService.java；RadioRbPolicyService.java |
| 策略紀錄 | backend/.../service/StrategyService.java |
| Runtime DB | backend/.../service/SimulationStateService.java；SimulationRuntimeService.java |
| AI | components/ScenarioLibrary.jsx；backend/.../service/ScenarioGenerationService.java；dto/ScenarioConfig.java |
| E2 部署 | backend/.../controller/E2AgentController.java；service/GnbProvisioningEngineService.java |
| O1 部署 | backend/.../service/O1AgentProvisioningService.java；backend/00-vgnb-template.yaml |
| O1 服務 | backend/o1-agent/agent.py；netconf/launcher.py；netconf/oper_provider.c；netconf/nrm.py |
| PM | backend/o1-agent/pm.py；pm_jobs.py；validate_jobs.py；pmcounter.csv；netconf/measData.xsd |
| 外部閘道 | backend/o1-agent/expose.py；airan-o1-gateway.service |

表格中縮寫 backend/... 代表 backend/src/main/java/com/oran/twin；前端 components／utils／hooks 縮寫以 Frontend-React/src/pages 為基底。完整來源清單與 SHA-256 另附 source_manifest.json，避免以此縮寫作為工具直接讀檔路徑。

### 26.2 支援的頻寬／PRB 配置

此表依前端 constants.js，表示設定選項；實際引擎也須使用相容配置。Radio Control 編輯器第一版只接受其中 FR1_30／100 MHz／273，不代表以下所有組合都已支援動態控制。

| FR／SCS | MHz → PRB |
|---|---|
| FR1／15 kHz | 5→25；10→52；15→79；20→106；25→133；30→160；35→188；40→216；45→242；50→270 |
| FR1／30 kHz | 5→11；10→24；15→38；20→51；25→65；30→78；35→92；40→106；45→119；50→133；60→162；70→189；80→217；90→245；100→273 |
| FR1／60 kHz | 10→11；15→18；20→24；25→31；30→38；40→51；45→58；50→65；60→79；70→93；80→107；90→121；100→135 |
| FR2／60 kHz | 50→66；100→132；200→264 |
| FR2／120 kHz | 50→32；100→66；200→132；400→264 |

### 26.3 名詞

| 縮寫 | 意義 |
|---|---|
| RAN／gNB／RU／UE | 無線接取網路／基地台邏輯節點／無線單元／用戶設備 |
| RSRP／SINR | 接收參考功率／訊號干擾雜訊比 |
| CQI／MCS／SE | 通道品質指標／調變編碼索引／頻譜效率 |
| PRB／RB | 實體資源區塊／本系統控制與分配使用的區間單位 |
| Demand／Throughput | 需求輸入／可取得的模擬速率 |
| HO／A3／TTT | 換手／鄰站優於服務站的事件條件／持續觸發時間 |
| NCI／PCI／PLMN | NR Cell 身分／實體 Cell 身分／公共陸地行動網識別 |
| RIC／xApp／SMO | RAN 智慧控制器／其應用／服務管理與協調平台 |
| NETCONF／YANG／NRM | 管理協定／資料模型語言／網元資源模型 |
| PM／PVC | 性能管理量測／Kubernetes 持久磁碟宣告 |

### 26.4 規格維護

重大行為變更應同步更新此文件：UI 導覽／移除功能、資料欄位、模型公式、RB 保留語義、計數器對映、PM 單位／限制、YANG revision、Kubernetes 身分與外部接口。

每次發布記錄：來源基準、前後端／Python／映像版本、已執行的測試、未驗證的外部整合及資料遷移事項。尤其不要沿用舊 README 的「每 RU 一 O1」「只 JSON PM」「所有 NETCONF 唯讀」作為 v6-pm 的現況描述。

本文件沒有進行標準認證、重新量測吞吐量準確度或核對所有正式環境帳號；上述項目應由後續整合測試與驗收紀錄補足。

## 附錄 A：PM Job NETCONF 配置範例

以 gNB610 為例，透過已建立的 NETCONF session 發送下列 edit-config 內容；外層 rpc／message-id／訊息分隔由 NETCONF client 處理。ManagedElement key 必須與所連線網元一致。

```xml
<edit-config xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <target><running/></target>
  <config>
    <ManagedElement xmlns="urn:3gpp:sa5:_3gpp-common-managed-element">
      <id>gnb-610</id>
      <PerfMetricJob>
        <id>demo-pm</id>
        <attributes>
          <jobId>demo-pm</jobId>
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

此範例每 30 秒一個 granule、每 1 分鐘一個報告，因此報告含兩段量測。不要把 fileReportingPeriod=1 誤解為每秒上傳。

修改同一 Job 的 administrativeState 為 LOCKED 可暫停，UNLOCKED 恢復。刪除時在 PerfMetricJob 加 nc:operation="delete" 並保留 id。先確認是否仍有 default-pm 運行，避免不必要的重複報告。

可用 get-config／running 查配置，用 get 查 operationalState、Files／File 與模擬 KPI。不要對非 PM 子樹送無線 edit-config；NACM 會拒絕。

## 附錄 B：Runtime 與 UE 範例

下列只示範資料形狀，數值不是當下資料庫實測。由 GET /api/simulation-runtime 取到的列表，每列包含 sceneId、tick、updatedAt 與 data；指定場景 API 可直接取得 root。

```json
{
  "sceneId": 18,
  "tick": 10,
  "data": {
    "propagation_model": "3gpp",
    "ues": [{
      "id": "UE1",
      "groupId": "group-demo",
      "populationSource": "manual",
      "behavior": {"mode":"route","routeId":"route-a","speed":3.6,"startTime":0,"endTime":120},
      "x": 20,
      "y": 10,
      "height": 1.5,
      "speed": 3.6,
      "active": true,
      "servingRuId": "RU1",
      "dl_demand": 25,
      "ul_demand": 5,
      "calculatedSinr": 10,
      "cqi": 9,
      "mcsIndex": 15,
      "spectralEfficiency": 2.4063,
      "rbStart": 0,
      "rbWidth": 110,
      "rbControlled": true
    }]
  }
}
```

真實 Runtime 亦包含 RU、場域、cell_measurements、實得速率與其他欄位。不能由此單一範例推論固定的吞吐量，因其還受 MIMO、TDD、共享 occupancy 與需求影響。

## 附錄 C：AI 範本使用範例

建議描述：「模擬 300 秒，開始有 3 個自動 UE，第 60 秒變成 6 個、第 120 秒變成 4 個；沿走廊路線移動，速度 3 km/h，每個 UE DL 25 Mbps、UL 5 Mbps。」

生成後核對 timeline、模式、路線與 demand，再套用。若要不同群組做不同事情，先用 AI 建立全域基礎情境，之後在群組管理指定不同路線／需求；目前 AI schema 不直接描述多群組成員。

情境範本可保存全域 duration／speed／mode、A3／TTT、需求、timeline 與正規化路線。完整群組、RU、牆與目前 UE 則透過「儲存場景」保存。兩種保存應依目的分開使用。

## 附錄 D：近期文件來源與驗證範圍

本文件直接參照工作目錄程式及下列現有說明；若舊說明與本文件所述最新主要流程不同，以現行程式為準。

| 文件 | 主要內容 |
|---|---|
| backend/RADIO_CONTROL.md | 動態單 RU Radio Control、JSON、SSH、RB 保留 |
| backend/SCENARIO_AI.md | OpenAI 接口、情境欄位與設定 |
| backend/docs/link-adaptation.md | SINR→CQI→MCS→SE 近似及保存 |
| backend/docs/ue-throughput.md | 需求型 PRB、共享資源與吞吐量 |
| backend/docs/wall-propagation.md | 材質損耗與幾何交叉 |
| sionna-service/README.md | RT、比較、3D Heatmap、多徑與干擾 |
| backend/o1-agent/PM_JOBS.md | 可寫 PM Job、XML、零填值、FTP／PVC |
| backend/o1-agent/README.md | O1 版本沿革、外部閘道與 NRM 子集 |
| Frontend-React/docs/lidar-layer.md | STCM 底圖格式與保存限制 |
| Frontend-React/docs/topology-3d.md | 自建 3D 與操作 |

文件產出檢查包括來源路徑、章節完整性、輸出檔案結構與轉檔可讀性；它不取代軟體功能回歸、正式 DB 備份還原演練、RIC／SMO 相容性或 RF 校準測試。
