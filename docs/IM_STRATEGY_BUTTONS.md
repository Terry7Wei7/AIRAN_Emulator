# 策略頁面 IM 開關

策略下發 → 選擇 Interference Management → 按「開啟 IM」或「關閉 IM」。
開啟 IM 現在需選擇正在模擬的觀察場景，以凍結 Edge UE 比較名單；關閉可不選場景。
腳本控制的目標範圍仍由 RIC 端決定，觀察場景不限制腳本。
比較圖表細節見 [IM Edge 比較](IM_EDGE_COMPARISON.md)。

前端呼叫 POST /api/strategy/deploy：

```json
{"strategyKey":"interference-management","action":"enable","sceneId":18}
```

關閉傳 action=disable。後端只接受這兩種 action，與 Radio Control 共用執行鎖，
避免命令同時下發。前端亦會鎖住按鈕直到 HTTP 請求結束。

沿用 radio-control.host/port/username/password/known-hosts/timeout-seconds，
預設 RIC 主機 140.96.102.193。透過 SSH 執行固定命令：

```bash
cd "$HOME/ran_emulator_test" && sudo -S -p '' -- ./imctrl_enhance_ue_rule.sh
cd "$HOME/ran_emulator_test" && sudo -S -p '' -- ./imctrl_stop.sh
```

兩個腳本均使用 sudo，密碼沿用 radio-control.sudo-password（未設定則沿用 SSH 密碼），
透過加密 SSH 標準輸入傳入，不放進命令參數或日誌。不修改或上傳遠端腳本。腳本須已存在且可執行，並能在非互動 SSH shell 執行。
腳本退出碼為 0 才回報執行成功；不要求 Radio Control 的 send_ctrl - OK 字樣。
stdout/stderr 經既有敏感資訊遮蔽後顯示於日誌並保存策略紀錄；非零退出或逾時回報失敗。
採既有命令逾時設定（預設 30 秒）。啟動腳本應啟動背景服務後返回；
若它是長時間前景迴圈，目前會逾時，不能視為已確認啟動。

畫面顯示的是最近一次腳本執行結果，不是持續查詢的 IM 存活狀態。
關閉只執行 imctrl_stop.sh，不清除 RAN Emulator 已接受的 RB 保留規則；
規則持續至同 RU 的下一次控制或重新開始情境模擬。
IM 產生的 RB 控制仍經 PUT /api/simulation-state/{sceneId} 寫入。

更新後請自行重啟 Java 後端、更新／重新整理前端。未在開發過程實際啟停遠端 IM。
