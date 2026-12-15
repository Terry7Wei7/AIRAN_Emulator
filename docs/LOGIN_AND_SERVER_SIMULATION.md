# 管理員登入與後端持續模擬

更新日期：2026-11-25。

## 已實作功能

* 白色登入畫面、帳號／密碼、顯示密碼、登出。
* 第一版全部帳號都是管理員；不提供公開註冊。
* 登入後右上方「帳號管理」可以建立管理員、啟用／停用帳號、重設密碼。
* 帳號名稱限 3–64 個英數字、點、底線、減號。密碼至少 10 字元，UTF-8 最多 72 bytes。
* MySQL 新增 admin_account，密碼用 BCrypt 雜湊。API 不回傳 passwordHash。
* Session Cookie：HttpOnly、SameSite=Lax，預設閒置逾時 8 小時。登入更換 Session ID。
* 停用／重設密碼會提升 sessionVersion，使該帳號先前的登入在下一次受保護請求時失效。
* 使用資料庫鎖保護「至少一個啟用管理員」的限制。
* 所有場景／模擬結果共用，沒有新增使用者資料隔離。

## 首次啟用

前後端需一起更新。此變更沒有重啟使用者的後端，沒有部署正式 Agent。

1. 自行停止舊後端，再以原本方式啟動新版，例如在 backend 執行 `mvn spring-boot:run`。
   預設 ddl-auto=update 會建立 admin_account。
2. 資料庫尚無任何管理員時，建立帳號 `admin`。未設定初始化密碼時，產生隨機密碼，
   寫入下列檔案，權限 0600；後端日誌只印出檔案位置，不印密碼：

   ```text
   /home/k200/terry/.airan-private/bootstrap-admin-password.txt
   ```

   上述路徑預設為 `${user.home}/terry/.airan-private/bootstrap-admin-password.txt`。
   可在自己的終端機讀取此檔案取得初始密碼。第一次登入後，可在帳號管理重設密碼。
   此檔案不會因後續密碼重設而更新。
3. 重新整理前端；若提供靜態頁面，需部署新的 Frontend-React/build。
4. 登入並由「帳號管理」建立其他管理員。

也可在既有後端私有設定檔中設定：

```properties
app.auth.bootstrap-username=admin
app.auth.bootstrap-password=<自行設定至少10字元的密碼>
```

這兩項只在資料庫沒有帳號時使用，**不會重設既有帳號**。
既有 NETCONF／FTP／SSH 帳密與網頁登入帳號互不相關。

## ngrok / 跨來源前端

建議前端使用同來源 /api 代理。登入包含 Session Cookie；外部程式不需要 Cookie。
跨來源瀏覽器請求的 CORS 改為明確允許清單，預設：

* http://localhost:3000
* http://127.0.0.1:3000
* http://140.96.102.38:3000
* http://140.96.102.38:8080

若用 ngrok，請在後端私有設定追加實際前端網址，例如：

```properties
app.auth.allowed-origins=http://localhost:3000,http://140.96.102.38:3000,https://你的網址.ngrok-free.app
```

重新啟動後端後生效。HTTPS 環境可另外設定 `server.servlet.session.cookie.secure=true`；
純 HTTP 開發環境不要設為 true，否則瀏覽器不會送出 Cookie。

## 後端模擬

專案管理加入後，開始前需選擇所屬專案，每輪各保存任務卡片；詳見 [專案管理說明](PROJECT_MANAGEMENT.md)。

原本瀏覽器每秒移動 UE、呼叫 KPI 與寫入 tick 的迴圈已移除。
現在每個場景有一個 Java 模擬任務，依序進行：

1. 驗證 RU、UE、人口曲線、時間與路線；要求先儲存 RU 設定。
2. 呼叫原本的 E2／O1 佈署服務；O1 仍沿用原服務的錯誤處理政策。
3. 建立 PM Run，清除上一輪的 Radio Control／IM 保留規則。
4. 初始化 UE，執行 tick 0。
5. 每步移動 UE／調整人口與出現時間，呼叫既有 Java／Sionna／比較模式，再經
   SimulationStateService 計算流量、套用 RB 保留規則並記錄 PM。
6. 每個步驟完成後等 1 秒再執行下一步；計算較慢時不重疊執行，也不跳過邏輯 tick。

登出、關閉分頁、切頁或前端斷線，只取消畫面的輪詢，不停止任務，不關閉 E2／O1 或 IM。
管理員再次登入並打開拓樸設定時，會載入一個進行中的場景；若多個場景同時執行，
可從既有場景清單切換查看。前端每秒讀取狀態，不再送出模擬 tick。

支援固定／隨機／多路線、每 UE／群組行為、流量與出現／離場時間、人口曲線。
執行期間，UE 行為／需求／速度及 RU 開關／功率／天線方向可透過 settings 更新。
修改頻率、頻寬、RU 位置或牆面等拓樸，請先停止並儲存，再重新開始。

同場景重複開始回 409，不建立兩個排程。停止後不再產生新 tick。
「清除全部 UE」會先停止任務、清空目前 UE、重設人口曲線為 0，保留 RU／牆面／路線。
歷史 PM 樣本不因清除畫布而刪除。

**第一版不支援 Java 後端重啟後自動續跑。** 重啟後先前 RUNNING 的 PM Run 標成 STOPPED，
保留最新快照與歷史紀錄，需登入後重新開始。單一後端程序管理排程，不是跨副本分散式排程。

## API 與權限

| Method / Path | 用途 | 需要登入 |
|---|---|---|
| GET /api/auth/session | 取得目前使用者與 CSRF token | 否 |
| POST /api/auth/login | 帳密登入，需 Session CSRF token | 否 |
| POST /api/auth/logout | 登出，需 CSRF token | Session |
| GET /api/auth/admins | 管理員清單 | 是 |
| POST /api/auth/admins | 建立帳號 | 是 |
| PATCH /api/auth/admins/{id} | 啟停／重設密碼 | 是 |
| GET /api/simulation-jobs | 此程序的任務清單 | 是 |
| GET /api/simulation-jobs/{id} | 狀態、tick 與最新 runtime | 是 |
| POST /api/simulation-jobs/{id}/start | 開始；body 為 projectId/scene/rus/ues/walls | 是 |
| POST /api/simulation-jobs/{id}/stop | 停止 | 是 |
| DELETE /api/simulation-jobs/{id}/ues | 停止並清空 UE | 是 |
| PATCH /api/simulation-jobs/{id}/settings | 更新執行中設定 | 是 |

以下是刻意保留免驗證、免 CSRF 的外部介接清單，既有外部程式不用加 Token：

* PUT /api/simulation-state/{數字場景ID}：IM RB 控制。
* GET /api/simulation-runtime，/{數字場景ID}，/{數字場景ID}/ues：狀態讀取。
* GET /api/scenes，/api/scenes/{數字ID}：共用場景讀取。
* POST /update、GET /RU{數字ID}：原有 xApp RU 介接。
* POST /irm/updatePmFtpInfoByComp、POST /api/o1/pm/config：原有 SMO 設定介接。
* POST /api/telemetry/upload，GET /api/telemetry/latest、/history、/{數字ID}：外部遙測。

不是整個 /api 放行。場景寫入／刪除、策略執行、/external 快照修改與舊 /ticks 等仍需登入。
舊 PM start／end／ticks 在後端任務執行期間會回 409，以免另一個寫入者破壞同一場景的 tick。

瀏覽器請先 GET /api/auth/session，再將 csrfToken 放入 X-CSRF-TOKEN Header 發送受保護的寫入。
登入之後再讀取一次 session。前端已統一處理 Session Cookie／CSRF；不把 Token 放在 localStorage。

## 實作位置

* backend/.../auth/：Spring Security、管理員資料表、初始化、登入與帳號 API、外部 API 清單。
* backend/.../service/SimulationJobService.java：後端任務與啟停／設定／重連狀態。
* UeMotionEngine.java：UE 移動、路線、人口曲線與排程。
* RuntimeTopologyAdapter.java：沿用既有 Java／Sionna 模型的資料轉換。
* PmJournalService.java：重啟後結束中斷的 Run。
* SimulationJobController.java、SimulationStateController.java：任務 API 與防止重複寫入。
* Frontend-React/src/auth/、App.js、index.js：登入、帳號管理與統一 Cookie／CSRF 請求。
* TopologyBuilder.jsx、hooks/serverSimulation.js、hooks/useSimulation.js：改為操作與顯示後端模擬。

Spring Security 設計參考：[Session 保存](https://docs.spring.io/spring-security/reference/servlet/authentication/persistence.html)、
[CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html)。
