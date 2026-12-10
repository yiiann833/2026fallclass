// ==================== main.js：Three.js 渲染迴圈、跟隨／俯視相機控制、Raycaster 拾取與 WASD 輸入 ====================
import * as THREE from 'three';
import { constrain, lerp } from './shim.js';
import {
  CONFIG,
  bindWorldRuleHooks,
  initRules,
  updateWorldClock,
  updateSocialBonds,
  updateReproductionSystem,
  updateDeadFairiesAndReleaseDesks,
  updateDeskMemoryAndFaultSystem,
  getApplyingPulseProgressForFairy
} from './rules.js';
import {
  desks,
  initDesks,
  getDeskById,
  isIndoor,
  buildWorldScene,
  getGroundPickMeshes,
  getDeskPickMeshes,
  updateWorldVisuals,
  computeSpatialTimingReport
} from './world.js';
import {
  fairies,
  selectedFairy,
  isFairyHidden,
  attachFairySystemToScene,
  initFairies,
  spawnOffspringFairy,
  handleFairyRemoved,
  getFairyPickMeshes,
  updateSocialBondLinesAndMarkers
} from './fairyView.js';
import {
  bindUICameraHooks,
  initAllUI,
  syncCameraModeButtonUI,
  syncSelectedFairyToAllUI,
  updateBatteryUI,
  updateDebugPanelUI,
  updateFairyInspectorUI,
  updateDeskInspectorUI,
  updateDeskIdLabelsOverlay,
  handleRaypickedInteraction
} from './ui.js';

// ==================== 初始化規則鉤子、Three.js 渲染器與場景 ====================
bindWorldRuleHooks({ getDeskById, isIndoor });
initRules();
initDesks();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  48,
  window.innerWidth / Math.max(1, window.innerHeight),
  2,
  5000
);

buildWorldScene(scene);
attachFairySystemToScene(scene);
initFairies();

// ==================== 相機系統（預設斜上方跟隨視角 + 滑鼠旋轉縮放，支援一鍵切換俯視全景） ====================
let cameraMode = 'follow'; // 'follow' | 'overview'
let camAzimuth = 0;        // 0 = 從南側(+z)往北(-z)看
let camElevation = 0.78;   // 仰角約 45 度
let camDistance = CONFIG.cameraDefaultDistance;

const camLookTarget = new THREE.Vector3(
  selectedFairy ? selectedFairy.pos.x : 0,
  10,
  selectedFairy ? selectedFairy.pos.z : -400
);
const camDesiredPos = new THREE.Vector3();
const camDesiredTarget = new THREE.Vector3();

function toggleCameraMode() {
  cameraMode = cameraMode === 'follow' ? 'overview' : 'follow';
  syncCameraModeButtonUI();
}

bindUICameraHooks({
  getCamera: () => camera,
  getCameraMode: () => cameraMode,
  toggleCameraMode
});

initAllUI();
syncSelectedFairyToAllUI();

// 在主控台輸出空間距離與時間量測表方便檢驗
const spatialReport = computeSpatialTimingReport();
console.info('[alba aero 3D] 8 台桌機步行距離與時間表：');
console.table(spatialReport.deskRows);
console.info('[alba aero 3D] 露台最遠角落返回最遠桌機（含垂直爬升與插入）：', spatialReport.worstCase);

function updateCamera(realDtSec) {
  const smooth = Math.min(1, realDtSec * 8.5);

  if (cameraMode === 'overview') {
    // 俯視全景：涵蓋整棟 1200×800 建築與 1200×500 南側露台（z: -800 ~ +500，中心 z = -150）
    camDesiredTarget.set(0, 0, -150);
    // 視窗較窄時自動拉高俯視高度確保左右完整入鏡
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const adaptiveHeight = aspect < 1.15
      ? CONFIG.cameraOverviewHeight / Math.max(0.55, aspect * 0.92)
      : CONFIG.cameraOverviewHeight;
    camDesiredPos.set(0, adaptiveHeight, -146);
  } else {
    const f = selectedFairy || fairies[0];
    if (f) {
      camDesiredTarget.set(f.pos.x, f.pos.y + 8, f.pos.z);
    }
    const horizDist = Math.cos(camElevation) * camDistance;
    const vertDist = Math.sin(camElevation) * camDistance;
    camDesiredPos.set(
      camDesiredTarget.x + Math.sin(camAzimuth) * horizDist,
      camDesiredTarget.y + vertDist,
      camDesiredTarget.z + Math.cos(camAzimuth) * horizDist
    );
  }

  camLookTarget.lerp(camDesiredTarget, smooth);
  camera.position.lerp(camDesiredPos, smooth);
  camera.lookAt(camLookTarget);
  camera.updateMatrixWorld();
}

// 初次對齊相機避免開局飛入跳動
camLookTarget.set(
  selectedFairy ? selectedFairy.pos.x : 0,
  8,
  selectedFairy ? selectedFairy.pos.z : -520
);
camera.position.set(
  camLookTarget.x,
  camLookTarget.y + Math.sin(camElevation) * camDistance,
  camLookTarget.z + Math.cos(camElevation) * camDistance
);
camera.lookAt(camLookTarget);
camera.updateMatrixWorld();

// ==================== 鍵盤 WASD / 方向鍵 / V 切換視角與滑鼠旋轉／縮放／Raycaster 點擊 ====================
const pressedKeys = new Set();

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'KeyV') {
    toggleCameraMode();
    return;
  }
  pressedKeys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.code);
});

window.addEventListener('blur', () => {
  pressedKeys.clear();
});

const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function computeCameraRelativeInput() {
  let forwardInput = 0;
  let rightInput = 0;
  if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) forwardInput += 1;
  if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) forwardInput -= 1;
  if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) rightInput += 1;
  if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) rightInput -= 1;

  if (forwardInput === 0 && rightInput === 0) {
    return { moveX: 0, moveZ: 0 };
  }

  camera.getWorldDirection(_camForward);
  _camForward.y = 0;
  if (_camForward.lengthSq() < 1e-5) {
    _camForward.set(0, 0, -1);
  } else {
    _camForward.normalize();
  }
  _camRight.crossVectors(_camForward, _upAxis).normalize();

  return {
    moveX: _camForward.x * forwardInput + _camRight.x * rightInput,
    moveZ: _camForward.z * forwardInput + _camRight.z * rightInput
  };
}

// 滑鼠拖曳旋轉與點擊拾取
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

let pointerDown = false;
let pointerDownButton = 0;
let pointerStartX = 0;
let pointerStartY = 0;
let pointerLastX = 0;
let pointerLastY = 0;
let maxDragDist = 0;

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

renderer.domElement.addEventListener('mousedown', (e) => {
  pointerDown = true;
  pointerDownButton = e.button;
  pointerStartX = e.clientX;
  pointerStartY = e.clientY;
  pointerLastX = e.clientX;
  pointerLastY = e.clientY;
  maxDragDist = 0;
});

window.addEventListener('mousemove', (e) => {
  if (!pointerDown) return;
  const dx = e.clientX - pointerLastX;
  const dy = e.clientY - pointerLastY;
  pointerLastX = e.clientX;
  pointerLastY = e.clientY;

  const totalDist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
  if (totalDist > maxDragDist) maxDragDist = totalDist;

  if (maxDragDist > 4 && cameraMode === 'follow') {
    camAzimuth -= dx * 0.0065;
    camElevation = constrain(camElevation + dy * 0.0055, 0.22, 1.44);
  }
});

window.addEventListener('mouseup', (e) => {
  if (!pointerDown) return;
  pointerDown = false;

  // 左鍵短點擊（未拖曳旋轉視角）觸發 Raycaster 拾取
  if (pointerDownButton === 0 && maxDragDist <= 5 && e.target === renderer.domElement) {
    performRaycastClick(e.clientX, e.clientY);
  }
});

renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (cameraMode === 'follow') {
    camDistance = constrain(
      camDistance + e.deltaY * 0.42,
      CONFIG.cameraMinDistance,
      CONFIG.cameraMaxDistance
    );
  }
}, { passive: false });

function performRaycastClick(clientX, clientY) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);

  // 1. 檢查是否點到精靈
  if (!isFairyHidden) {
    const fairyHits = raycaster.intersectObjects(getFairyPickMeshes(), false);
    if (fairyHits.length > 0) {
      const hitFairy = fairyHits[0].object.userData.fairyRef || null;
      if (hitFairy) {
        handleRaypickedInteraction({ hitFairy, hitDeskId: null, hitGroundPoint: null });
        return;
      }
    }
  }

  // 2. 檢查是否點到桌機
  const deskHits = raycaster.intersectObjects(getDeskPickMeshes(), false);
  if (deskHits.length > 0) {
    const hitDeskId = deskHits[0].object.userData.deskId;
    if (hitDeskId !== undefined) {
      handleRaypickedInteraction({ hitFairy: null, hitDeskId, hitGroundPoint: null });
      return;
    }
  }

  // 3. 檢查是否點到地面分區
  const groundHits = raycaster.intersectObjects(getGroundPickMeshes(), false);
  if (groundHits.length > 0) {
    const pt = groundHits[0].point;
    handleRaypickedInteraction({
      hitFairy: null,
      hitDeskId: null,
      hitGroundPoint: { x: pt.x, y: 0, z: pt.z }
    });
    return;
  }

  handleRaypickedInteraction({ hitFairy: null, hitDeskId: null, hitGroundPoint: null });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== 主更新與渲染迴圈 ====================
let lastFrameTimeMs = performance.now();
let realElapsedSec = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);

  const rawDtSec = Math.max(0, (nowMs - lastFrameTimeMs) / 1000);
  lastFrameTimeMs = nowMs;
  const realDtSec = Math.min(rawDtSec, 0.1);
  realElapsedSec += realDtSec;

  // 1. 推進世界時鐘與桌機隨機故障／修復／遺物計時
  updateWorldClock(realDtSec);
  updateDeskMemoryAndFaultSystem(desks, fairies, realDtSec);

  // 2. 更新每隻精靈電池健康度與 7 階段狀態機移動
  for (const f of fairies) {
    f.updateBattery(realDtSec);
  }

  const prevSelected = selectedFairy;
  const inputState = computeCameraRelativeInput();
  for (const f of fairies) {
    f.updateAndDraw(realDtSec, inputState);
  }

  // 3. 室內共處時數 bonds、屍體淡出釋出桌機、繁殖申請與工廠生成
  updateSocialBonds(fairies, realDtSec, isFairyHidden);
  updateDeadFairiesAndReleaseDesks(fairies, desks, realDtSec, isFairyHidden, handleFairyRemoved);
  updateReproductionSystem(fairies, desks, realDtSec, isFairyHidden, spawnOffspringFairy);

  // 4. 更新社交淡連線、日夜太陽與路燈、桌機 LED 與相機
  updateSocialBondLinesAndMarkers(realDtSec);
  updateWorldVisuals(realElapsedSec, fairies, getApplyingPulseProgressForFairy);
  updateCamera(realDtSec);

  // 5. 同步 UI 顯示與螢幕投影座標
  if (selectedFairy !== prevSelected) {
    syncSelectedFairyToAllUI();
  } else {
    updateBatteryUI(false);
    updateDebugPanelUI(false);
    updateFairyInspectorUI();
    updateDeskInspectorUI(false);
  }
  updateDeskIdLabelsOverlay();

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
