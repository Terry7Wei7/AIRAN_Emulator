# AIRAN Sionna RT 第二套傳播模型

保留 Java SimulatorService 的 HO、SINR、CQI→MCS→SE、需求型 RB 排程、Radio Control RB 保留與吞吐量計算。
Python 僅負責 Sionna RT Ray Tracing 與各 RU→UE 的通道增益；Java 由該增益計算 Path Loss、RSRP，並使用同一套 SINR/KPI 引擎。

## 本機啟動

目前工作區的 `.venv` 已安裝並驗證。啟動：

```bash
cd /home/k200/terry/AIRAN_Emulator/sionna-service
bash start.sh
```

新環境需 Python 3.10+ 與 LLVM（Debian/Ubuntu 可安裝 python3-venv、libllvm15；以發行版套件版本為準）：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
bash start.sh
```

另一個終端用新版 `backend/target/digital-twin-1.0.0.jar` 重啟原後端（沿用原資料庫等啟動參數），重新發布前端 build。
預設 Java 連線 `http://127.0.0.1:8091`，可設 `SIONNA_URL` 或 `--sionna.url=http://...:8091`。
逾時預設 90 秒，可設 `--sionna.timeout-seconds=120`。CPU 初次 JIT 有暖機時間，計算慢時 tick 也會變慢；不保證每秒完成一個 tick。

## Docker 啟動（可替代本機 Python）

```bash
cd /home/k200/terry/AIRAN_Emulator/sionna-service
docker compose up -d --build
```

此 compose 只新增 Python 服務。若 Java 也在容器內，請將兩者接到同一個 Docker network，並設定 Java 的 `SIONNA_URL=http://sionna:8091`；容器內的 localhost 不代表宿主機。
Dockerfile 提供 CPU LLVM 環境；CUDA 部署需要另備相容 GPU/driver/container runtime，不能僅切環境變數就視為已完成 GPU 部署。

## 操作

拓樸設定中央「無線傳播模型」：
- `3GPP · Java`：預設原演算法，不需 Python。
- `Sionna RT`：每 tick 將相同牆面/RU/UE 座標送 Python；RT 結果作為畫布與即時總覽主結果。
- `3GPP／Sionna 比較`：同一份 tick 輸入各自計算，回傳 UE 明細及差值；**以 3GPP 作為主狀態**。

開始前可按「檢查 Sionna 服務」。模擬期間鎖定模型選擇，停止後再切換。
Python 失聯、忙碌、逾時或計算失敗：停止當次模擬，顯示錯誤，不以舊 KPI 儲存失敗 tick，也不偷偷改用 3GPP。
Radio Control 已指定的 RB 在兩套模型均保留；重新開始模擬清除舊策略的既有規則照舊。

## API / 儲存

`POST /api/topology/simulate` 新增 `propagation_model: "3gpp" | "sionna" | "compare"`，省略為 3GPP。
`GET /api/topology/propagation/health` 透過 Java 檢查 Python。NDT 計算入口亦共用模型選擇服務，避免輸入標示 Sionna 卻以 Java 計算。
Python：`GET /health`、`POST /propagate`，預設 localhost:8091。

回傳：
- `propagation_model`、`propagation_details`（版本、耗時、RT 設定）。
- `cell_measurements[].channel_gain_db`、`path_count`（3GPP path_count 為 null）。
- 比較模式 `propagation_comparison: {primary_model:"3gpp", ues:[{ue_id,"3gpp":UE,"sionna":UE}]}`。

前端將以上模型與比較資料隨 tick 寫進 `simulation_state.simulation_json`；場景模型選項保存在 `saved_scenes.scene_json`。
不需修改 SQL schema。只有成功計算後的主 UE KPI 同步到既有場景 UE 資料。

## 物理定義與限制

依官方 API 使用 PathSolver、SceneObject、ITURadioMaterial、Paths.cir：
https://nvlabs.github.io/sionna/rt/api/rt.html

- 座標使用公尺；Sionna 為 Z 高度（前端 Three.js 的垂直軸雖為 Y，但資料傳輸使用相同公尺高度）。
- 牆由 2D 端點與 height_m 建立單張垂直網格；thickness_m 是電磁薄板厚度，避免雙面幾何把穿透損耗算兩次。預設 3m、0.2m。
- 混凝土採 ITU concrete；雙面矽酸鈣輕隔間先採 ITU plasterboard **近似材質，尚未以實測校準**。未指定的舊牆也採此近似。
- Java 模式仍使用原有固定材質衰減 30/9 dB（舊牆10dB）；Sionna 不額外疊加固定牆損或 Java shadow fading。
- 若有 meta.area，自動建立混凝土地板，沒有自動加天花板；STCM/背景圖片不會自動轉成無線幾何。
- 開啟 LOS、鏡面反射、折射；預設最大深度3、每來源10000條探測樣本、seed42。未啟用繞射、漫反射；SIONNA_MAX_DEPTH / SIONNA_SAMPLES 可調整，結果會受取樣精度影響。
- 通道功率增益 `G=sum(abs(CIR paths)^2)`（非相干多徑總功率）；Gain_dB=10log10(G)，PathLoss_dB=-Gain_dB。不是取某一子載波的相干 CFR 功率。
- 使用單一天線；RU 可選全向或 TR38.901 方向圖（下節），接收端為等向性天線。尚未建模 MIMO 通道矩陣與實際 RB 重疊干擾。
- RSRP 延續專案現有「總發射功率÷PRB」近似，不是嚴格每 RE 的 3GPP SSB-RSRP。
- SINR 延續 Java 同頻鄰站50%活動率、7dB noise figure（可依meta覆寫）、2dB margin及[-20,35]dB範圍。此次亦排除不同載波的互相干擾。
- 找不到有效路徑時不建立該 RU 的量測，所有 RU 皆無路徑則 UE 斷線、吞吐量0。RU disabled、UE inactive 不加入追蹤。
- SVG 2D Coverage Heatmap 仍為 3GPP 空間估算；3D 熱力圖改為 Sionna 格點多徑結果，詳見下方。
- 單一 Python worker 序列計算；UE計算會等待，coverage忙碌回429。可支援64 RU/512 UE/1000牆的輸入上限，實際容量仍取決於記憶體/運算量。

## 驗證

```bash
.venv/bin/python -m unittest discover -s tests -v
```

另開 Python API 後從 backend 執行真實 HTTP 整合測試：

```bash
mvn -o test -Dsionna.integration.url=http://127.0.0.1:8091
```

整合測試使用 repository mock，不連正式資料庫，也不執行 SSH / E2 部署。

## 3D Sionna Coverage Heatmap

切到「3D 預覽」並開啟 Show/Hide Heatmap，3D 地板即顯示 Sionna 計算結果，不受 UE 模型選單影響。
RSRP／SINR 共用一次計算；可調整透明度、取樣高度（預設1.5m）及格點間距（1/2/5m）。
顏色呈現指定高度的水平切片，投影到地板以保留觀察 RU／UE 的視線；不是三維體積場。

`POST /api/topology/propagation/coverage`，body：

```json
{"topology": {"meta": {}, "ru_list": [], "topology": {"walls": []}}, "cell_size_m": 2, "sample_height_m": 1.5}
```

實際 topology 結構同 simulate API。Java 用現有配置換算 n_prb、SCS、NF、Tx Power，再呼叫 Python `POST /coverage`。
Python 在每個格點中心放置虛擬 UE，以同一套 PathSolver/CIR 算多徑，取最強 RU 的每 PRB RSRP，以及同頻鄰站干擾下 SINR。
傳回 row-major（y由小到大、每列x由小到大）的 `rsrp_dbm`、`sinr_db` 陣列、格數、實際間距、高度與耗時。
沒有有效路徑或全部 RU 關閉的格點為 null，3D 以透明顯示。

最多1024格，大範圍自動降低解析度；每批最多256個虛擬接收器。
前端在顯示3D熱力圖時才送請求，700ms debounce；場景／RU／牆／功率／高度／間距改變時重算。
UE位置、tick、RSRP/SINR切換或透明度不觸發重算。前後端各保留最近4份資料快取；更新按鈕可重取目前參數的結果。
舊請求回應不會覆蓋新場景；失敗顯示錯誤，不改用3GPP估算。
Python序列執行計算；UE propagate 會等待目前計算完成，coverage 若遇忙碌則回429，前端最多自動重試3次。
熱力圖是可重新計算的背景資料，不寫入 simulation_state，也不改動 UE／RB。

Docker 重建時已包含 coverage.py；本機部署需重啟 Python 與新版 Java／前端。


## UE 多徑、天線方向與干擾 Before／After

1. 在 RU 詳細設定選擇「天線方向圖（Sionna）」：預設 3GPP 方向性，也可選全向。
   方位角0°朝+X、90°朝+Y；正下傾角朝地面，範圍-90°到90°。
   同一方向圖套用到 UE KPI、逐格覆蓋熱力圖與選定UE分析。Java 3GPP 模式仍保留原本的傳播算法。
   TR38901 內建8dBi峰值在Python中正規化為0dB，再由Java/coverage/inspection加上RU設定增益一次，避免重複計算。
   混合全向/方向性RU會依（頻率、方向圖）分組計算，干擾分析仍合併同頻RU。
2. 在3D畫布或UE清單選擇UE，會自動呼叫Sionna取得路徑。
   直達藍色、反射紫色、穿透橘色、混合粉色；每個RU顯示最強8條（總功率/干擾仍使用全部路徑）。
   可篩選Serving RU、個別RU或全部RU；畫布下方列出每條路徑的接收功率(dBm/PRB)、延遲(ns)、互動次數。
   路徑頂點、互動類型、延遲皆取自 Sionna Paths，座標XYZ轉成Three的XZY顯示。
3. 「干擾RU排名」列出鄰站接收功率、50%活動率下干擾功率與同頻干擾占比。
   同頻RU才計入SINR；異頻RU另標示，不占干擾比例。沒有路徑/關閉RU不會列入。
   優先保留輸入的Serving RU（仍可達時），否則選最強可達RU；不取代Java的A3/HO狀態。
4. 「記錄Before」保存當前選定UE的位置/高度、RU設定與分析數據。
   可選RU調整方向/功率/開關，再選回同一UE，按「計算After（同位置）」。
   After使用目前RU/牆面/無線設定，但凍結Before的UE位置/高度，避免移動混入設定效果。
   Serving RU若仍可達則維持；不可達才重新選擇，表格會明示變更。
   Before/After為本頁記憶體快照，切換頁籤保留，重新整理清除；不寫正式DB、不自動下發Interference Management。
   顯示兩次SINR、總干擾、逐RU干擾/占比；After不是自動追蹤的當前值，調整後需再按一次。

Java `POST /api/topology/propagation/inspect` 與 Python `POST /inspect`：
body使用 `{"topology": <拓樸>, "ue_id":"UE1"}`，Java補上radio設定。
Python回傳 `paths`、各RU `links`、`position`、`analysis` 與耗時。
僅3D頁面有選定且啟用UE時自動查詢；參數改變會取消/隔離舊回應。忙碌回429，自動最多重試3次。
場景/UE切換不會混用比較快照。黃色箭頭顯示RU實際設定的發射方向。
