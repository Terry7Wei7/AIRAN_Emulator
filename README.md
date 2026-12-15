# AIRAN Emulator

RAN Emulator 與 RAN Digital Twin 開發平台：建立場景、模擬 UE 移動與無線 KPI，並整合 E2、O1、RIC 策略及 MQTT 實際量測。

## 主要功能

- 2D 拓樸編輯、3D 預覽、平面圖／STCM 光達底圖與自動牆線辨識。
- Cell／UE 配置、群組與路線、人口曲線、流量服務及 PM 故障情境。
- 畫布選取／平移／縮放／UE 框選、圖層開關、背景鎖定、批次分組／流量及復原／重做。
- Java 無線與鏈路適應計算、需求導向 PRB 排程、Radio Control／IM RB 保留。
- 可選 Sionna RT 傳播模型、覆蓋熱力圖、多徑與模型比較。
- 即時總覽、UE KPI、Cell 趨勢、IM Edge UE 前後吞吐量／SINR 比較。
- 管理員登入、共用場景、專案與多場景後端模擬任務。
- 每個 gNB 的 E2／O1 Agent 部署整合；O1 NETCONF/YANG、PM Job、CU／DU PM XML 與 SFTP。
- Digital Twin MQTT 訂閱、每場景手動配對與實測／估計值比較。
- AI 情境生成與範本，可配置 OpenAI 或自架 OpenAI 相容 vLLM 端點。

本專案包含模擬近似與廠商相容介面；E2 Service Model、YANG 與 PM Counter 的支援範圍及限制請參閱各模組文件。

## 目錄

| 路徑 | 用途 |
| --- | --- |
| `Frontend-React/` | React 前端 |
| `backend/` | Java 17 / Spring Boot API 與模擬引擎 |
| `backend/o1-agent/` | Python O1、Netopeer2、YANG 與 PM 匯出 |
| `backend/migrations/`、`backend/sql/` | 資料庫遷移與維護 SQL |
| `sionna-service/` | 可選 Python Sionna RT 服務 |
| `docs/` | 功能、介面與部署文件 |

## 本機啟動

需先安裝 Java 17、Maven、Node.js/npm 與 MySQL。Python／Docker／Kubernetes／Helm 及外部 E2 Agent Helm chart 依啟用功能另行準備，GitHub 原始碼不包含已部署的 Pod、資料庫或外部 chart。

### 後端

```bash
cd backend
export DB_HOST=127.0.0.1
export DB_PORT=3306
export DB_USER=your_database_user
read -rsp 'Database password: ' DB_PASSWORD
export DB_PASSWORD
printf '\n'
mvn spring-boot:run
```

預設使用 `oran_twin_shared` 資料庫，API 為 `http://localhost:8080`。首次啟動的管理員帳號建立方式、後端持續模擬及外部 API 權限規則請見 [登入與後端模擬](docs/LOGIN_AND_SERVER_SIMULATION.md)。請勿在有既有資料的環境直接執行未審閱的 SQL。

私有設定可透過 `AIRAN_PRIVATE_CONFIG` 指向本機受保護的 properties 檔，或使用環境變數；不要將 API key、SSH／SFTP／NETCONF 密碼及 Kubernetes Secret 放入版本控制。套用自己的 MySQL／Agent Secret 後再執行部署範例。

### 前端

```bash
cd Frontend-React
npm ci
npm start
```

開啟 `http://localhost:3000`。開發代理與 WebSocket 路徑由 `src/setupProxy.js` 設定。

### 建置與驗證

```bash
cd Frontend-React
CI=false npm run build
CI=true npm test -- --watchAll=false --runInBand
```

```bash
cd backend
mvn test
mvn -DskipTests package
```

### 選用整合

- Sionna RT：[安裝及啟動](sionna-service/README.md)。
- O1／PM：[Agent 文件](backend/o1-agent/README.md)、[PM Jobs](backend/o1-agent/PM_JOBS.md)、[和碩相容模式](docs/PEGATRON_COMPATIBILITY.md)。
- Radio Control：[設定說明](backend/docs/radio-control.md)。
- AI 情境：[模型服務設定](backend/SCENARIO_AI.md)。Hugging Face 下載權杖只留在模型伺服器；不應傳給瀏覽器。

## GitHub 發佈內容

此版本收錄原始碼、測試、必要模型／計數器資源與操作文件。`node_modules`、`target`、模型權重、執行檔工具、個人帳密、現場 datastore 匯出、大量歷史 PM 檔及產生的簡報壓縮包不列入版本控制。請自行安裝 kubectl／minikube，使用受保護的設定重建環境；本機已執行的服務不會因 GitHub 更新自動重啟。
