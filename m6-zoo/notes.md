# M6 開園 筆記

> 以下內容整理自 `aerae-dome-course-docs/`（After the Dome｜空靈 Aerae 專案文件），依本站主題歸類。


<!-- 來源：README.md -->
## After the Dome｜空靈 Aerae 的世界

十公分高的半透明機械精靈（物種名 Aerae，單數 Aera，中文「空靈」），生活在人類消失一百年後、封閉於透明穹頂下的現代城市。互動 3D 世界、規則模擬與解謎敘事，在瀏覽器裡即可遊玩。

- 線上試玩：https://yiiann833.github.io/aerae-dome/
- 原始碼：https://github.com/yiiann833/aerae-dome
- 作者（筆名）：yiiann
- 簡報：見課程提交的 After the Dome 簡報（16 頁）

### 文件索引

| 文件 | 內容 |
|---|---|
| docs/01-overview.md | 專案概述、玩法、功能清單 |
| docs/02-world-and-rules.md | 世界尺寸與模擬規則 |
| docs/03-architecture.md | 技術架構、目錄、建置與部署 |
| docs/04-story-and-mystery.md | 故事、事實圖、三道鎖與驗證情境 |
| docs/05-ai-workflow.md | 與 AI 協作的流程與原則 |
| docs/06-verification-and-performance.md | 測試、效能與上線前體檢 |
| docs/07-limitations-and-next.md | 已知限制、授權與下一步 |

### 授權

Copyright (c) 2026 yiiann. All rights reserved. 第三方：Three.js（MIT）、Draco（Apache-2.0）。

<!-- 來源：01-overview.md -->
## 01 專案概述

### 一句話
人類消失一百年後，一群十公分高的機械精靈守著一座沒人住的穹頂城市；玩家可以觀察牠們，也能附身一隻，去讀人類留下的檔案，拼出人類為何消失。

### 三種玩法
1. 看：精靈自行飛行、充電、結伴、繁衍。
2. 玩：C 鍵附身一隻精靈，Esc 離開，V 切第一人稱，WASD／Space／Shift 移動，手機有虛擬搖桿。
3. 解：自由閱讀 192 張桌機的 768 份檔案，線索板（J 鍵）自動連線，集齊關鍵事實後解鎖最終真相。

### 功能清單
- 穹頂城市：六個部門、四層樓、192 張桌機
- 規則模擬：壽命、充電、伴侶、繁衍、死亡
- 操控模式與解謎模式（桌機目錄、自動飛行 1–6 倍速、前往北門）
- 線索板、三道鎖、北門終局
- 合成音效、品質預設、存檔（IndexedDB／localStorage）
- GitHub Pages 自動部署

<!-- 來源：06-verification-and-performance.md -->
## 06 驗證與效能

### 測試
- sim:test 與 1,500 天 sim:long：修改前後差異皆為無
- stories:check（CI 內執行）與 stories:test 四情境
- nav-test、pilot-verify 等腳本

### 效能
- 200 隻精靈、高畫質：60 FPS，draw calls 約 300–370
- 故事資料：464.78 KB 原始，108.2 KB gzip

### 上線檢查（作者實測）
34 個資源皆 200；24 批／192 桌／768 檔載入成功；主控台錯誤 0、警告 0；分頁標題「After the Dome｜空靈 Aerae」。

<!-- 來源：07-limitations-and-next.md -->
## 07 已知限制與下一步

### 已知限制
- world.glb 仍含舊招牌貼圖（執行時略過），待下次 Blender 重建移除
- 謎題答案（授權碼、桌機密碼）為公開 JSON 明文，屬於刻意接受
- draco_decoder.js（512 KB）為未使用的備援
- 部分內部變數名仍沿用舊名（如 window.__ALBA_AUDIO__）
- GitHub Actions 的 Node 20 棄用提示（checkout／setup-node／configure-pages／upload-artifact）待升版

### 下一步
- 多人（小型 Node 伺服器、僅暱稱識別）
- 更多故事與結局
- 手機實測
- 北門對接環高度微調
