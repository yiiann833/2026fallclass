# M5 棲地 筆記

> 以下內容整理自 `aerae-dome-course-docs2/`（After the Dome｜空靈 Aerae 專案文件），依本站主題歸類。


<!-- 來源：03-architecture.md -->
## 03 技術架構

### 技術棧
Vite 8.4.2、Three.js 0.187.0、lil-gui 0.21.0（版本固定）。GLTFLoader＋本機 DRACOLoader；EffectComposer＋UnrealBloomPass；InstancedMesh；Web Audio 合成音效。

### 資料流
Blender（build_world.py）→ world.glb（Draco）＋ world_markers.json、nav.json → Three.js 載入 → Vite 建置 → GitHub Actions → GitHub Pages。

### 目錄
- src/：main、world、fairy、fairyManager、fairyMotion、desks、sky、quality、perf、sound、investigation、clueBoard、northGate、storyReader、storage …
- src/sim/：純 JS 模擬（種子亂數、可在 Node 測試），rules.js 不動
- src/nav/：導航核心與玩家物理
- scripts/：nav-build、nav-test、sim-test、sim-long、stories-check、stories-unit-test、pilot-verify …
- public/：world.glb、draco/、stories/（24 批＋facts.json＋自動產生的 index）
- .github/workflows/deploy.yml：stories:check → build → deploy

### 附身介面
controlledBy 介面（setController／releaseController／getController）預留給日後多人。
