# O-RAN PM 相容介面

更新日期：2026-11-13。映像：`airan-o1-agent:v12-oran-pm`。

目前PM上傳目的地：`140.96.102.9:22`，目錄 `/home/k200/emu`，帳號 `k200`。
密碼保存在Kubernetes Secret及受限的O-RAN配置中，不寫入原始碼。
此IP為SFTP接收端；NETCONF對外IP仍是 `140.96.102.38`。

本版保留 Java KPI、程序事件、週期 PM 統計、Rel-17 PerfMetricJob、3GPP PM XML
及 SFTP 引擎；在其上增加文件所述的 O-RAN PM 查詢、設定、啟停及通知介面。
它是模擬器的相容層，不是完整 O-RU 硬體 PM／前傳協定實作。

## 模型與相容範圍

* 原始模型：`o-ran-performance-management` revision `2020-04-17`，版本3.0.0。
* namespace：`urn:o-ran:performance-management:1.0`。
* 複製來源：`backend/yangfiles_trace_c22`，共13份相依模型，原始內容不變。
  `netconf/oran-pm/SOURCE.json` 記錄來源與SHA-256。
* 新增擴充：`airan-oran-pm`，namespace `urn:airan:oran-pm:1.0`。
* 原始模型的 `measurement-capabilitites` 拼字依原檔保留；和簡報截圖文字可能不同。
* 原始 processing-element 的 leafref 依賴 UDP/IP interface augment，啟動時需啟用
  `o-ran-interfaces:UDPIP-BASED-CU-PLANE` 作為schema相依條件。
  這不代表模擬器實作 UDP/IP CU-plane；相關介面配置仍沒有開放寫入。

## 標準流程

1. SMO 用 `get-schema`／YANG Library 發現模型。
2. `get-config` 查詢 `/performance-measurement-objects` 的配置。
3. `get` 同時取得能力及目前模擬統計視窗。
4. `edit-config`（running）更新 SFTP開關、目的地、週期與通知週期。
5. SMO `create-subscription` 訂閱 `measurement-result-stats`，並保持該連線。
6. Agent 使用現有 PM outbox 主動上傳；另外發送 NETCONF量測通知。

此流程不要求每次傳檔都保持 NETCONF連線。O-RAN已啟用的配置會持久化，Pod
重啟後自動恢復；普通get不會視為新的配置下發。candidate需commit後才生效。

## 配置

完整可用的config子樹：`backend/o1-agent/netconf/examples/oran-pm-config.xml`。
範例密碼是佔位字串，實際送出前需替換；不要將真實密碼提交至版本庫。

| 欄位 | 意義 |
| --- | --- |
| enable-SFTP-upload | false立即停止安排新一輪上傳；已開始的傳輸可能完成 |
| remote-SFTP-uploads | 最多4個目的地，`sftp://user@host[:port]/absolute/path` |
| password/password | 登入密碼，可寫入但NETCONF查詢不可讀出 |
| file-upload-interval | 上傳檢查間隔，秒；啟用時必須大於0 |
| notification-interval | 量測通知間隔，秒；0關閉 |
| enable-random-file-upload | 目前只支援false；true回傳rpc-error |
| AIRAN simulation-measurement-active | 模擬KPI結果／通知開關；不會停止Java模擬或Rel-17統計 |
| AIRAN simulation-measurement-interval | get查詢的滑動統計視窗（秒）；1～3600，預設10 |

`file-upload-interval` 控制傳送節奏，不覆蓋Rel-17的granularity/reporting period；
產檔週期仍由既有PerfMetricJob決定。通知涵蓋前一次至本次通知的資料區間。
SFTP關閉與notification關閉是獨立設定；只停SFTP不會自動停止通知。

每輪最多處理4個待送檔案。多目的地分別記錄成功回執，全部成功才標記檔案已送；
失敗重試不重傳已成功的目的地。配置變更只作用於待送及未來檔案，不自動重送
已完成的歷史檔案。保留現有已送檔案100份的本地清理策略。

密碼驗證使用現有known_hosts Secret；新的目的主機公鑰需先驗證並加入
`o1-sftp-hostkeys`。只支援密碼認證，不支援certificate或由NETCONF覆寫server keys。
遠端目錄及帳號需由接收端建立。模型可辨識簡報的舊寫法user@host:/path，但建議用SFTP URI。

## 量測資料及通知

標準通知事件：`o-ran-performance-management:measurement-result-stats`。
內容使用AIRAN擴充的 `simulation-measurement-result`，包含：

* start-time、end-time、sample-count、source。
* 每個RU的metric name／value／unit。
* 有來源資料時提供UE數、DL/UL kbps、PRB利用率percent、Cell Availability percent、
  DL/UL延遲ms、DL/UL丟包percent、交付封包數packets。

來源是現有PM SQLite journal，由Java simulation_state／PM樣本同步而來。
採用既有加權平均、最大值或計數器加總規則；缺少的指標不偽造為0。
舊版只有即時snapshot的場景僅提供能推導的UE數及吞吐量。
沒有視窗內樣本時回傳sample-count=0且不附虛構cell量測；需執行情境模擬取得新樣本。

光模組RX_POWER/TX_POWER、雷射溫度、eCPRI收發／時序及EPE硬體量測沒有來源，
不宣告支援；設為active=true會拒絕整筆配置，保留舊設定。
因此不會把UE RSRP當成光模組RX_POWER或把PDCP封包當成eCPRI計數器。

重要限制：標準root/RPC/通知事件可對接，但模擬KPI放在AIRAN擴充欄位，SMO需能
識別該擴充才能顯示。這不是宣稱既有SMO的所有硬體PM畫面會直接顯示這些指標。
SFTP檔案格式保持原本3GPP XML，沒有改成O-RU專用格式；仍需確認SMO檔案解析器。
NETCONF量測通知不是notifyFileReady通知，兩者不同。

## 原模型與啟動策略

Rel-17 PM Job和廠商ME仍保留；廠商網元配置維持唯讀，原PMControl也可查詢／寫入。
O-RAN介面啟用後，SFTP目的地與開關以O-RAN配置為優先，舊PMControl不再控制傳送。
這避免兩個介面互相覆蓋。Java KPI及前端沒有修改。

新Agent預設SFTP=false、notification=0。既有510/610升級時使用migration helper，
保留之前目的地與上傳狀態（目前true、15秒）；notification保持0，等待SMO啟用。

## 訂閱範例

在NETCONF hello交換後，送出：

```xml
<rpc xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="subscribe-pm">
  <create-subscription xmlns="urn:ietf:params:xml:ns:netconf:notification:1.0">
    <filter type="subtree">
      <measurement-result-stats xmlns="urn:o-ran:performance-management:1.0"/>
    </filter>
  </create-subscription>
</rpc>
```

回覆ok後保持連線。通知需要notification-interval>0且simulation-measurement-active=true。
日誌`emitted`只代表事件已發佈，不單獨證明SMO已接收或入庫。

## 實機驗證及操作

原NETCONF端點：510=`140.96.102.38:30617`，610=`140.96.102.38:31468`。

```bash
python3 backend/o1-agent/netconf/smoke.py --gnb 610 --smo --oran-pm
kubectl logs -n ranemu deployment/gnb-610-o1agent -c o1-agent --since=10m -f
```

可觀察：

```text
NETCONF O-RAN PM committed (credentials hidden)
O-RAN PM applied: upload=True interval=60 notification=10 simulation-active=True (credentials hidden)
PM SFTP uploaded ... source=O-RAN-PM
O-RAN PM measurement-result-stats emitted
```

既有Agent升級（在repo根目錄）：

```bash
cd backend/o1-agent
minikube image build -t airan-o1-agent:v12-oran-pm -f netconf/Dockerfile.oran-pm .
python3 tools/enable_oran_pm.py
```

helper只遷移尚無O-RAN checkpoint的Agent，不覆蓋既有O-RAN配置；保留Service/帳密/PVC。
新的backend JAR已打包，未重啟實際後端。下次由後端部署前，需啟用新版JAR。

## 驗證結果

* 39項Python回歸測試通過（原PM、模型、SFTP及新增O-RAN配置／統計／重試）。
* 4項後端O1部署測試通過，JAR打包完成。
* 隔離NETCONF整合：原雙模型／PM Job、O-RAN get/get-config、配置持久化、密碼遮蔽、
  unsupported metric回滾、真正create-subscription及含journal KPI的通知接收皆通過。
* 兩個實機Agent的模型查詢、O-RAN能力查詢與密碼遮蔽通過。
* 實際SMO是否正確讀取AIRAN擴充及解析PM檔案，需由SMO端聯測確認。

## 修改上傳目的地

從repo根目錄執行以下工具，提供已確認的PM Server SSH known_hosts檔案：

```bash
python3 backend/o1-agent/tools/set_pm_destination.py --host 140.96.102.9 --directory /home/k200/emu --known-hosts /path/to/known_hosts
```

工具提示輸入帳密，先測試登入／目錄／上下載／改名／刪除測試檔；通過後更新
Secret、兩個Agent生效中的O-RAN配置與部署預設值，不改映像或NETCONF ports。
此工具將所有既有SFTP目的地替換為指定的單一目的地；保留啟用狀態與週期。
已標記成功的舊檔不自動重送；變更作用於待送與之後產生的檔案。
