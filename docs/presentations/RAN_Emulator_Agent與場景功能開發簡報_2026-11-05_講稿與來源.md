# RAN Emulator Agent 與場景功能開發簡報

版本：2026-11-05；21 頁、16:9；PPT 文字與圖形可編輯。


## 01. RAN Emulator




講者備註：本簡報依 2026-11-05 工作目錄及外部 E2 Helm 設定整理，著重 E2 Agent、O1 Agent、環境場景與 UE 使用情境。標準程序圖描述整合範圍，不把外部 E2 協定能力視為本專案已自行開發或已完成互通認證。


## 02. 四個開發主軸，形成可操作的驗證環境

從虛擬網元接入，到情境生成、控制下發與結果觀察。


講者備註：主軸一為 E2 外部 Agent 的動態部署及對接；二為本專案 O1 Agent 的 Netopeer2、NRM 與 PM Job；三為基本室內場景及可擴充 Planner；四為 UE 的數量、路線與服務需求。綠色表示本專案功能，藍色為外部元件整合，棕色需端到端證據，灰色後續規劃。


## 03. 整體架構：同一套場景支援 RIC 與 SMO 驗證

一個 gNB 可掛多個 RU；每 gNB 配置 E2 Agent 與 O1 Agent。


講者備註：來源：E2AgentController、GnbProvisioningEngineService、O1AgentProvisioningService。前端驅動模擬 tick，Java 計算後寫 simulation_state。外部 Helm Agent 的 API server 配置指向 /api/simulation-runtime 與 /api/simulation-state，但其內部 ASN.1 編碼與實際取值範圍需驗證。O1 Agent 直接讀取資料庫並提供 NETCONF／PM。


## 04. E2 Agent｜已完成的部署與資料對接工作

本專案負責生成與配置；E2 協定棧由既有 Agent 提供。


講者備註：可確認開發工作：依 sceneId 讀場景 RU，依 gnb_id 分組，檢查 NCI／PCI，Helm upgrade --install gnb-{id}，傳 servedCells JSON 與 RIC 位址。外部 chart 為 /home/k200/shen/e2agent_test/helm/ran-e2agent，映像 itri/e2agent:1.0.0。本簡報未執行真實 RIC 操作。


## 05. E2 Procedure｜整合流程與驗證重點

區分程序角色；實際支援版本與成功紀錄需由 Agent／RIC 封包確認。


講者備註：標準角色參考：ETSI TS104040 v4.0.0 table5-1，以及 O-RAN SC Subscription Manager User Guide。此圖為對接流程，不宣稱外部映像完整實作所有 E2AP procedure。Reset、Service Update、異常重連與多版本未取得證據，應列後續確認。


## 06. E2SM-KPM｜Indication 的資料準備與對接

模擬量測來源已具備；標準 KPM 對映、編碼與送出由 Agent 整合驗證。


講者備註：simulation_state 提供 serving UE、RSRP、SINR、CQI／MCS、DL／UL throughput、PRB 等資料。外部 Helm get_path 指向 /api/simulation-runtime。無法僅由 chart 證明完整 E2SM-KPM indication 或確定實際 Metric 名稱、report style、ASN.1 revision。需由外部 Agent 程式與 RIC 收件端補證。


## 07. E2SM-RC｜動態 RB 控制與模擬回饋

前端可選 gNB／RU／UE／RB；成功確認後保留 RB，再分配剩餘資源。


講者備註：本專案動態控制走 PageStrategy → StrategyService → SSH sudo python3 → xApp HTTP /api/v1/send_ctrl，成功後寫入 radio_control_json 並更新模擬結果。E2SM-RC 的真正 Control／ACK 由外部 xApp／Agent 路徑承擔，HTTP send_ctrl - OK 不是獨立 E2 ACK 證據。每次控制一個 RU、支持多 block，PCI 對應 cell_id；目前273 PRB。


## 08. O1 Agent｜NETCONF 連線 Procedure

Netopeer2 + Sysrepo + YANG，對每個 gNB 提供獨立管理接口。


講者備註：本專案 O1 Agent 提供真實 Netopeer2 NETCONF over SSH，容器埠830，外部NodePort各自配置。SMO需使用140.96.102.38加對應netconf port與MGMT帳密，非Pod IP或FTP帳密。hello／YANG Library／get-schema／get／get-config可檢查模型與資料，edit-config僅允許PM Job。


## 09. O1 CM｜網元資源模型與配置權限

目前提供 NRM 配置投影與監控；一般無線配置尚未開放 SMO 寫入。


講者備註：官方Rel-17 NRM以ManagedElement→GNBDUFunction→NRCellDU映射，每gNB一ME。running提供配置投影，operational提供模擬KPI。airan-3gpp-profile declarations明示未提供feature。SMO可寫PerfMetricJob，不可藉NETCONF改PCI、頻率或RU電源。


## 10. O1 PM｜PM Job、週期彙整與 XML 傳送

從 simulation_state 取樣，按 Job 週期彙整，提供檔案下載與 FTP。


講者備註：default-pm預設60秒granularity、1分鐘report。granularityPeriod是秒，fileReportingPeriod是分鐘。PM XML使用TS28.532 measDataFile、發布前XSD驗證；8個計數器近似，其他填0，suspect=true。4Jobs／Agent、1Gi PVC；FTP需SMO接收帳密。


## 11. 基本場景｜先用小型室內款驗證功能

建議驗證範本：1 gNB、2 RU、6 UE、2 種牆面，先確立可重現的案例。


講者備註：此頁為建議的基本驗證配置與示意圖，不是當下DB快照或量測結果。場域100×60m，4850MHz、PLMN99966、100MHz／30kHz為目前預設類型。UE共6人可分3人路線、2人固定、1人隨機；人口曲線先設0自動UE，避免群組／手動UE另加造成數量誤解。


## 12. 環境能力｜快速模型與 Sionna RT 並存

從基本幾何開始，再逐步提高空間傳播分析精度。


講者備註：Java採既有簡化3GPP路損，混凝土30dB／矽酸鈣9dB固定牆損。Sionna採RT、多徑與電磁近似材質，不強制等同固定牆損。比較模式主Runtime為Java。2D熱圖是Java式估算，3D為Sionna指定高度切片，強紅弱藍；圖例是強度視覺化不是實測證據。


## 13. Planner｜先定資料契約，再整合規劃功能

目前已有幾何與傳播基礎；Planner 為後續整合方向。


講者備註：目前不存在完整Planner功能、站點最佳化或自動光達牆體擷取。後續先定義公尺尺度、座標原點、牆面材質／高度與RU候選點資料契約，再將Planner結果套回場景，最終才做最佳化比較。STCM目前僅視覺底圖，不可直接視為電磁幾何。


## 14. UE 數量變化｜Population Curve 與出現時間

以分段人數、個別排程與群組成員建立尖峰／離場情境。


講者備註：示例自動UE曲線0秒3、60秒6、120秒4、200秒8，採分段保持，不線性插值。群組及手動UE保留且不被人口曲線刪減，總數需另加。startTime≤tick<endTime，等待與離場不占serving／RB／throughput。瀏覽器仍驅動tick，後端自主重播為後續能力。


## 15. UE 移動軌跡｜多路線與 Group 行為管理

固定、隨機、指定路線可共存；同組共用路線、速度與出現時間。


講者備註：已實作多條共用路線、預設路線、個別路線／Group配置、迴圈或終點停止。Group可拖曳加入，也可下拉選擇；模擬時Group編輯鎖定。不同路線可同時執行。隨機同組共用參數但不代表同一軌跡。Zone-based已移除。


## 16. UE 應用服務｜三種快捷情境與需求模型

把應用類型轉為 DL／UL demand，觀察不同通道與 RB 分配下的實得速率。


講者備註：每UE卡片已恢復三種快捷按鈕。未分組只改自己，已分組同步整組。這是需求設定，沒有啟動真實視訊、串流或封包流量。實得速率依SE、PRB、MIMO、TDD、overhead估算，再以需求封頂。


## 17. 基本款驗證｜用六個檢查點完成一次展示

先驗證功能鏈，再逐步增加模型精度、網元規模與 Planner。


講者備註：這是建議驗證腳本，非本次已執行成功的結果。測試需留scene/run/agent/version/seed/tick與外部封包證據。可按鏈路分組驗收：場景→DB→Agent部署→E2收件→RC回應→O1PM。


## 18. 驗證證據｜把「看得到」變成「可追溯」

相同場景、相同目標、相同時序，連結資料來源、控制與結果。


講者備註：目前已有前端趨勢、策略日誌與Runtime。完整後端TestRun、固定seed統一重播、request correlation與自動Pass/Fail尚屬後續。資料證據需對齊時間與單位，不把xApp HTTP成功、E2 ACK和模擬器本地覆寫視為同一事件。


## 19. 現況矩陣｜已完成、已整合與後續工作

以開發工作與驗證證據區分，不把外部元件能力當成本專案全部自研。


講者備註：矩陣按目前原始碼與Helm設定分級，不是認證結論。E2標準程序版本、KPM metric mapping、RC實際ACK需外部證據；O1一般無線寫入未開放，僅PMJob可寫。Planner目前規劃中。


## 20. 下一步｜從基本功能驗證走向可重複測試

先完成通訊證據與資料一致性，再擴大模型與應用範圍。


講者備註：此頁無承諾工期，依現場需求排優先順序。近期重點為E2版本與封包驗證、KPM對映、Control回應、O1 CM/PM子集驗證。其後建立可重播測試與報告，Planner整合則從資料契約開始。Interference Management自動控制未完成。


## 21. 附錄｜來源與簡報使用方式

內容基準：2026-11-05 工作目錄；本簡報未重新執行正式網路互通測試。


講者備註：標準來源僅說明程序角色，不證明本外部Agent支援相同版本或通過認證。官方參考：ETSI TS104040 v4.0.0 https://www.etsi.org/deliver/etsi_ts/104000_104099/104040/04.00.00_60/ts_104040v040000p.pdf；O-RAN SC Subscription Manager https://docs.o-ran-sc.org/projects/o-ran-sc-ric-plt-submgr/en/latest/user-guide.html。


## 官方角色參考

- [ETSI TS 104 040：E2SM／E2AP 程序關係](https://www.etsi.org/deliver/etsi_ts/104000_104099/104040/04.00.00_60/ts_104040v040000p.pdf)

- [O-RAN SC Subscription Manager](https://docs.o-ran-sc.org/projects/o-ran-sc-ric-plt-submgr/en/latest/user-guide.html)


參考資料用於說明程序角色；不是本外部 Agent 的標準版本或認證證明。
