# 06 驗證與效能

## 測試
- sim:test 與 1,500 天 sim:long：修改前後差異皆為無
- stories:check（CI 內執行）與 stories:test 四情境
- nav-test、pilot-verify 等腳本

## 效能
- 200 隻精靈、高畫質：60 FPS，draw calls 約 300–370
- 故事資料：464.78 KB 原始，108.2 KB gzip

## 上線檢查（作者實測）
34 個資源皆 200；24 批／192 桌／768 檔載入成功；主控台錯誤 0、警告 0；分頁標題「After the Dome｜空靈 Aerae」。
