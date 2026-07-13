# 5G O-RAN Digital Twin — 前後端分離完整指南

## 📁 專案結構

```
oran-twin/
├── backend/                          ← Spring Boot (Port 8080)
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/oran/twin/
│       │   ├── OranDigitalTwinApplication.java   ← 主程式入口
│       │   ├── config/
│       │   │   └── AppConfig.java                ← CORS + ObjectMapper + Async
│       │   ├── controller/
│       │   │   └── Controllers.java              ← 4 個 REST Controller
│       │   ├── dto/
│       │   │   └── Dtos.java                     ← 所有 DTO (Request/Response)
│       │   ├── entity/
│       │   │   ├── TelemetrySnapshot.java        ← 每日 JSON 快照 Entity
│       │   │   └── StrategyRecord.java           ← 策略下發紀錄 Entity
│       │   ├── repository/
│       │   │   ├── TelemetrySnapshotRepository.java
│       │   │   └── StrategyRecordRepository.java
│       │   ├── service/
│       │   │   ├── KpiParserService.java         ← JSON → KPI 解析（核心）
│       │   │   ├── TelemetryService.java         ← 上傳 / 查詢歷史
│       │   │   └── Services.java                 ← PredictionService + StrategyService
│       │   └── websocket/
│       │       └── WebSocket.java                ← STOMP 設定 + WsPublisher
│       └── resources/
│           └── application.yml
│
└── frontend/                         ← React + TypeScript (Port 3000)
    ├── package.json
    ├── vite.config.ts                ← Proxy: /api → :8080
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx                   ← 路由 + Nav + WebSocket 初始化
        ├── api/
        │   └── api.ts                ← 所有 API 呼叫 + TypeScript 型別
        ├── hooks/
        │   └── hooks.ts              ← useWebSocket + useOranStore (Zustand)
        └── pages/
            ├── PageOverview.tsx      ← 即時總覽（KPI + 圖表）
            └── Pages.tsx             ← PagePrediction + PageSimulation + PageStrategy
```

---

## 🚀 Step 1：設定資料庫

### 選項 A：H2（立即可用，不需安裝，開發推薦）
`application.yml` 預設已設定，**直接跳 Step 2**。

### 選項 B：PostgreSQL（生產推薦）

```bash
# 1. 安裝 PostgreSQL（Mac）
brew install postgresql@15
brew services start postgresql@15

# 1. 安裝 PostgreSQL（Ubuntu/Debian）
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql

# 2. 建立資料庫和使用者
psql -U postgres
CREATE DATABASE oran_twin;
CREATE USER oran WITH PASSWORD 'yourpassword';
GRANT ALL PRIVILEGES ON DATABASE oran_twin TO oran;
\q
```

然後修改 `backend/src/main/resources/application.yml`：

```yaml
spring:
  datasource:
    # 取消這三行的註解
    url: jdbc:postgresql://localhost:5432/oran_twin
    username: oran
    password: yourpassword
    driver-class-name: org.postgresql.Driver
    # 同時把 H2 那三行加上 # 註解掉

  jpa:
    properties:
      hibernate:
        # 改成 PostgreSQL dialect
        dialect: org.hibernate.dialect.PostgreSQLDialect
```

---

## 🚀 Step 2：把程式碼放到您的 Spring Boot 專案

您已有空骨架，只需把以下檔案複製進去：

```
您的專案/src/main/java/com/oran/twin/
  ├── 把 config/AppConfig.java         → 複製進去
  ├── 把 controller/Controllers.java   → 複製進去
  ├── 把 dto/Dtos.java                → 複製進去
  ├── 把 entity/ (兩個檔案)           → 複製進去
  ├── 把 repository/ (兩個檔案)       → 複製進去
  ├── 把 service/ (三個檔案)          → 複製進去
  └── 把 websocket/WebSocket.java     → 複製進去
```

確認您的 `pom.xml` 有這些 dependency（對照 `backend/pom.xml`）：

```xml
spring-boot-starter-web
spring-boot-starter-websocket
spring-boot-starter-data-jpa
spring-boot-starter-validation
postgresql  (或 h2)
jackson-databind
lombok
```

⚠️ **注意**：`Dtos.java` 裡有多個 class，Java 每個 public class 需要獨立檔案。
請手動拆分，或把裡面的 class 都改成 `package-private`（去掉 public）。

---

## 🚀 Step 3：啟動後端

```bash
cd backend
./mvnw spring-boot:run

# 看到這行表示成功：
# Started OranDigitalTwinApplication in X.XXX seconds
```

驗證 API：
```bash
# 應該回傳 500 或 200（沒有資料時 500 是正常的）
curl http://localhost:8080/api/telemetry/latest

# 上傳測試
curl -X POST http://localhost:8080/api/telemetry/upload \
  -F "file=@20260320_103139.json"
```

H2 Console（開發用）：http://localhost:8080/h2-console
- JDBC URL: `jdbc:h2:mem:orandb`
- User: `sa` / Password: 空白

---

## 🚀 Step 4：啟動前端

```bash
cd frontend

# 安裝依賴
npm install

# 啟動開發伺服器
npm run dev

# 瀏覽器開啟：
# http://localhost:3000
```

---

## 🔌 API 端點總覽

| Method | 路徑 | 功能 |
|--------|------|------|
| `POST` | `/api/telemetry/upload` | 上傳每日 JSON |
| `GET`  | `/api/telemetry/latest` | 取得最新 KPI |
| `GET`  | `/api/telemetry/{id}` | 取得指定快照 |
| `GET`  | `/api/telemetry/history?limit=30` | 歷史列表（趨勢圖用）|
| `POST` | `/api/prediction/run` | 執行 24h 預測 |
| `POST` | `/api/simulation/run` | 執行模擬計算 |
| `GET`  | `/api/strategy/options` | 可用策略清單 |
| `POST` | `/api/strategy/deploy` | 下發策略 |
| `GET`  | `/api/strategy/records` | 下發歷史紀錄 |

**WebSocket 頻道（STOMP）：**

| 訂閱路徑 | 推播時機 |
|----------|---------|
| `/topic/kpi` | 上傳新 JSON 後 |
| `/topic/alert` | 偵測到告警後 |
| `/topic/deploy` | 策略下發進度每一步 |

---

## 📊 資料流圖

```
[每日 JSON 檔案]
      │
      ▼
POST /api/telemetry/upload
      │
      ├─► KpiParserService.parse()      ← 解析 e2 / pm / bbu_status
      │         │
      │         ├─► TelemetrySnapshot 存入 DB
      │         └─► WsPublisher.broadcast("KPI_UPDATE")  → 前端即時更新
      │
      ▼
React App (useOranStore)
      │
      ├─ PageOverview   ← GET /api/telemetry/latest
      ├─ PagePrediction ← POST /api/prediction/run
      ├─ PageSimulation ← POST /api/simulation/run
      └─ PageStrategy   ← POST /api/strategy/deploy
                              │
                              ├─► StrategyService.executeDeployAsync()  (非同步)
                              │         │
                              │         └─► WsPublisher 逐步推播 DEPLOY_LOG
                              │
                              └─► 前端 useWebSocket 接收 → deployLogs 更新
```

---

## ⚠️ 常見問題

**Q: CORS 錯誤**
A: 確認 `application.yml` 的 `app.cors.allowed-origins: http://localhost:3000`

**Q: WebSocket 連不上**
A: Vite proxy 設定中 `/ws` 要加 `ws: true`，已在 `vite.config.ts` 設好

**Q: `Dtos.java` 編譯錯誤（multiple public classes）**
A: 把每個 `@Data @Builder public class Xxx` 拆成獨立的 `Xxx.java` 檔案，
   或把所有 class 的 `public` 關鍵字移除（改為 package-private）

**Q: H2 資料每次重啟消失**
A: 這是 in-memory 正常行為。要持久化改用 `jdbc:h2:file:./data/orandb`

**Q: 上傳後前端沒有自動更新**
A: 確認 WebSocket 連線正常（瀏覽器 DevTools → Network → WS tab）

---

## 🔜 下一步建議

1. **TimescaleDB**：把 PostgreSQL 的 `telemetry_snapshot` table 轉為時序表，查詢 7 天趨勢快很多
2. **Python 預測微服務**：用 Prophet/LSTM 訓練時序預測模型，Spring Boot 透過 HTTP 呼叫
3. **O1 介面真實串接**：在 `StrategyService.executeDeployAsync()` 裡替換模擬 sleep 為真實 API 呼叫
4. **JWT 認證**：加入 `spring-boot-starter-security` 保護 deploy 端點
