# 自建 3D 拓樸

在 2D 編輯畫布新增牆面、RU、UE，再按「3D 預覽」。不需要光達檔案。
左鍵旋轉、滾輪縮放、右鍵平移；點選 RU/UE 開啟詳細設定。「重設視角」回到場景全景。

牆面材質設定下可設定新牆高度、厚度，展開已繪牆面也可逐一修改。
預設高度 3 m、厚度 0.2 m。RU 使用原有天線高度，UE 詳細設定新增高度，預設 1.5 m。
按儲存會隨 wallsJson / uesJson 保存，不需要資料庫欄位遷移。

2D 為編輯入口，3D 為同步預覽，模擬中也會更新 UE。切換頁籤停止 3D 繪製，切回繼續；模擬照既有流程進行。
Three.js 以 lazy import 載入，使用 ResizeObserver 配合容器寬度調整；WebGL 初始化失敗顯示提示，可切回 2D。

Java 3GPP 模式：UE 高度納入 3D 距離與 UMi-NLOS 高度修正；牆損沿用材質的 2D 穿牆模型。
Sionna RT 模式：牆高、厚度與材質用於真實射線追蹤，詳見 `../../sionna-service/README.md`（從專案根目錄進入）。
3D 已支援 Sionna Coverage Heatmap：開啟 Show/Hide Heatmap，可切換RSRP/SINR、透明度、取樣高度與格距。指定高度切片會投影到地板，預設1.5m。平面圖及STCM仍在2D顯示。
已新增「無線傳播模型」選擇與同 tick 雙模型比較；比較模式以 Java 結果作為 Runtime 主狀態。
