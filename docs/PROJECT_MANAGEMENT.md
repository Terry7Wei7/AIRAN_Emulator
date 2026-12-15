# 專案管理與多場景監看

日期：2026-11-25。

## 使用流程

1. 自行重啟新版後端並更新／重新整理前端。
2. 在「專案管理」輸入名稱並建立專案，或在拓樸設定的「所屬專案」旁新增。
3. 拓樸設定載入並儲存場景，選擇所屬專案，按「開始情境模擬」。
4. 返回專案管理，點入專案，即可查看此專案每輪模擬的任務卡片。
5. 要同時執行更多場景，載入其他場景、選專案後開始；同一場景 ID 仍不可重複並行。

專案是所有管理員共用的分類。一個專案可有多個場景，也可保留同一場景不同輪次的任務。
同一場景先後可在不同專案執行；每張卡片歸屬開始時選定的專案，不隨後續選單變更移動。
新版本之前的歷史模擬不自動回填成專案任務。

## 兩層頁面

專案列表顯示名稱、總任務數、啟動中／執行中／已完成／已停止／失敗數量。
點入專案才載入場景任務與快照。可搜尋場景名稱及篩選任務狀態。

任務卡片包括：

* 場景名稱、ID、開始時間、狀態與 tick／總時間。
* 即時 SVG：RU、UE、牆面與 Serving 連線，點 UE 可看簡要數值。
* RU 數、啟用 UE 數、DL／UL 實際吞吐量總和、連線 UE 平均 SINR。
* 放大查看：同一份資料的較大 SVG，持續更新；Escape 或關閉按鈕離開。
* 前往設定：切至拓樸設定並載入目前的原始場景，不將歷史快照寫回場景。
* 停止模擬：只停止這張卡片對應的任務；用 task ID 防止誤停同場景的新一輪任務。
* 右上角 ×：執行中停用，停止／完成／失敗後可以移除。

SVG 是唯讀監看，會保持場景比例；桌面兩欄、小螢幕一欄。
第一版不包含 3D、熱力圖、多徑與瀏覽器本機上傳圖層。
尚未成功產生 tick 0 的任務不顯示上一輪 KPI。

## 任務與快照保存

新增資料表：

* simulation_project：專案名稱、建立時間。
* project_simulation_task：獨立 UUID、專案 ID、場景 ID／名稱、PM Run ID、狀態、tick、
  模擬長度、開始／結束時間、錯誤與 LONGTEXT 拓樸快照。

每次開始都新增一筆任務。成功寫入每個模擬 tick 後，更新監看快照；
停止、完成或失敗後凍結最後一次成功保存的畫面。
快照只保存監看需要的場景／RU／UE／牆面欄位，不複製整份 PM 累計與封包佇列。

任務快照與 simulation_state 分開：重新開始同場景、清除 UE、改場景，都不會覆蓋上一輪卡片。
重新登入、重新整理頁面及後端重啟後仍可讀取紀錄。
後端重啟時，未結束任務改標「已停止」，保留快照，不自動續跑。

按 × 會刪除該專案任務紀錄及其卡片快照；不刪除 saved_scenes、PM Run、PM 樣本或 Agent。
專案本身第一版提供建立／查看，沒有新增刪除整個專案的操作。

## 更新與 Agent 限制

專案列表每秒一個摘要請求；進入某專案後，每秒一個 monitor 請求，批次讀回該專案卡片。
不讓每張卡片各呼叫 API，不額外執行 Java／Sionna 計算。離開頁面即取消畫面輪詢，模擬繼續。
第一版 monitor 回傳專案全部保留卡片的精簡快照；任務很多時可手動移除不再需要的卡片。

專案分類不會隔離 Agent。同時執行的不同場景若共用 gNB ID，E2／O1 部署仍可能互相更新。
頁面會提示目前專案涉及的重複 gNB ID，並檢查其他專案的執行中任務。
建議並行情境使用不同 gNB ID。

## API

以下均需管理員 Session；寫入沿用 CSRF Header。IM 原本的免驗證 PUT 不變。

| API | 用途 |
|---|---|
| GET /api/projects | 專案與任務數量摘要 |
| POST /api/projects | 建立，body：{"name":"專案名稱"} |
| GET /api/projects/{id}/monitor | 批次讀取該專案的任務、SVG 資料與重複 gNB 提示 |
| POST /api/projects/{id}/tasks/{taskId}/stop | 停止指定輪次 |
| DELETE /api/projects/{id}/tasks/{taskId} | 移除已結束的卡片 |

原本的後端模擬開始接口現在**必須提供 projectId**：

```json
{
  "projectId": 1,
  "scene": {},
  "rus": [],
  "ues": [],
  "walls": []
}
```

上述僅示範欄位位置，scene/rus 仍須提供有效場景與至少一個 RU。
POST /api/simulation-jobs/{sceneId}/start 回傳另包含 projectId 與 taskId。
所有自行撰寫的模擬啟動客戶端也要帶 projectId；IM RB 下發客戶端不用更改。

## 修改位置

* entity/SimulationProject.java、ProjectSimulationTask.java；兩個對應 Repository。
* ProjectTaskService.java：專案、快照、統計、移除與重啟恢復。
* SimulationJobService.java：建立輪次、每 tick 保存、結束與指定任務停止。
* ProjectController.java：專案 API；SimulationJobController.java：錯誤訊息。
* App.js：專案管理導覽及跨頁載入場景。
* PageProjects.jsx／PageProjects.css：階層卡片、批次輪詢與操作。
* TaskTopologySvg.jsx：唯讀多場景 SVG。
* ProjectPicker.jsx：選擇／新增專案。
* TopologyBuilder.jsx：開始時帶 projectId，支援從任務卡片載入場景。

未在開發過程重啟正式後端、建立正式專案或操作正式 Agent。
