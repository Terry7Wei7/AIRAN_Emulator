# RAN Emulator 現況規格書

文件版本 1.0，基準日期 2026-11-05。

- Word（.docx）：可編輯正文、標題與表格。
- PDF：41 頁 A4，適合閱讀、列印與分享。
- HTML：離線可開啟，含章節導覽及響應式版面。
- Markdown：內容維護的主要來源。
- source_manifest.json：263 個來源檔案的 SHA-256，以及 Markdown 指紋；不含來源內容、私人金鑰或執行中環境資訊。

本文件描述工作目錄實作，並區分已實作、外部依賴、舊版入口與未完成項目；不是部署狀態盤點、RF 校準或 RIC／SMO 相容認證。

內容更新後，從專案根目錄執行：

```bash
python3 docs/specifications/build_specification.py
libreoffice --headless --convert-to pdf --outdir docs/specifications docs/specifications/RAN_Emulator_功能規格與操作手冊_v1.0_2026-11-05.docx
```

產出工具只使用 Python 標準函式庫；PDF 轉檔使用本機 LibreOffice。中文排版建議安裝 Noto Sans CJK TC。修改日期或版本時，也應調整工具的 NAME 與文件 metadata。
