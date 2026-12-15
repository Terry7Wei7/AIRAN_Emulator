# 牆壁衰減

SimulatorService 原先只接收 topology.walls，但沒有用於無線傳播計算。現在針對每一組 RU / UE，計算二維直線與牆段的交叉數，再加入路徑損耗。

- `wall_count`：RU 到 UE 穿越的不同牆交叉點數。
- `wall_loss_db`：各交叉點牆面材質損耗的加總（混凝土 30 dB、雙面矽酸鈣 9 dB）。
- `path_loss_db`：既有簡化 UMi-NLOS 路徑損耗 + wall_loss_db。
- `RSRP`：RU 每 PRB 發射功率 − path_loss_db + 天線增益 + 固定 seed 陰影衰落。
- SINR 由每個 RU 衰減後的接收功率，重新計算服務訊號、同頻干擾與雜訊，並套用既有上下限；CQI / MCS / SE / RB / 吞吐量沿用後續流程。

新增材質選項：`concrete` 為標準混凝土實心牆（30 dB），`calcium_silicate` 為雙面矽酸鈣輕隔間（9 dB）。數值依使用者指定作為模型常數，未再依厚度、牆高或頻率變動。舊版無材質標記的牆保留 10 dB，可於前端已繪牆面清單改選新材質。只是靠近牆、沒有穿越連線時不會增加衰減。RU / UE 恰在牆上不計該端點；平行或沿牆不計；相連／重疊牆段共用同一交叉點只計一次；若材質不同取較高衰減，避免重複計算且不受順序影響。牆亦可能降低鄰站干擾，所以 SINR 不一定隨牆數固定減少 10 dB。

前端正常傳入 walls 後，下次模擬 tick 即重新計算。UE 詳細設定與畫布提示顯示 Serving RU 的 Path Loss、穿牆數與額外衰減；cell_measurements 保留每個 RU 的牆損資料，並隨現有 Runtime 儲存流程寫入 simulation_state.simulation_json。更新前後端並使用新版 JAR 重啟後端後生效。

前端「新增牆面材質」決定後續畫牆的材質；已繪牆面清單可逐一修改。畫布依材質顏色與粗細區分，滑鼠提示顯示名稱及 dB。材質隨 wallsJson 儲存與載入，模擬 API 傳送 topology.walls[].material，Coverage Heatmap 使用相同材質規則。運行中修改牆面，後續 tick 會使用最新牆面資料。
