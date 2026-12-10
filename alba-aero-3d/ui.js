// ==================== ui.js：DOM 介面（電量與健康度、HSL 選色器、控制與相機切換、精靈卡含目前區域、桌機卡、3D 除錯面板） ====================
import { constrain, random, hslToRgb } from './shim.js';
import {
  ORIGINAL_BODY_COLOR,
  FIXED_S,
  FIXED_L,
  CONFIG,
  worldClockState,
  bonds,
  getTimeMultiplier,
  setDebugTimeMultiplier,
  setAcceleratedAgingEnabled,
  getGameDay,
  isPhaseDaytime,
  skipToNextDayNightPhase,
  getHealthTierInfo,
  getChargeDrainMultiplier,
  getFairyScreenPosition,
  setDebugHealth,
  fillDebugChargeToCap,
  setDebugCharge,
  forceKillFairy,
  setForceNextMutation,
  getForceNextMutation,
  advanceDebugGameDays,
  getRelatedBondsForFairy,
  addDebugBondHours,
  addBondHoursWithNearest,
  clearAllBonds,
  isFairyWaitingForEmptyDesk,
  setDeskFaultProb10x,
  getDeskFaultProb10x,
  transitionDeskToFaulty,
  transitionDeskToDestroyed,
  transitionDeskToOk,
  resolveDeskLegacyDecision
} from './rules.js';
import {
  desks,
  getDeskById,
  getDeskScreenPosition,
  getZoneName,
  setNavGridDebugVisible
} from './world.js';
import {
  fairies,
  selectedFairy,
  isFairyHidden,
  setFairyVisibilityState,
  selectFairy
} from './fairyView.js';

let _cameraGetter = () => null;
let _cameraModeGetter = () => 'follow';
let _cameraModeToggleFn = () => {};

export function bindUICameraHooks({ getCamera, getCameraMode, toggleCameraMode }) {
  if (typeof getCamera === 'function') _cameraGetter = getCamera;
  if (typeof getCameraMode === 'function') _cameraModeGetter = getCameraMode;
  if (typeof toggleCameraMode === 'function') _cameraModeToggleFn = toggleCameraMode;
}

const uiRefs = {
  leftStack: null,
  icon: null,
  pct: null,
  fill: null,
  healthCapLine: null,
  healthLostZone: null,
  healthLegendVal: null,
  healthTierBadge: null,
  status: null,
  dayNightBtn: null,
  sunBadge: null,
  amnesiaBanner: null,
  cameraToggleBtn: null,
  inspectorBox: null,
  inspectorTitle: null,
  inspectorZone: null,
  inspectorCharge: null,
  inspectorHealth: null,
  inspectorTier: null,
  inspectorParents: null,
  inspectorMutant: null,
  inspectorDay: null,
  inspectorDayNight: null,
  inspectorFactoryWait: null,
  inspectorBonds: null,
  deskCardBox: null,
  deskCardTitle: null,
  deskCardState: null,
  deskCardOwner: null,
  deskCardPrevOwners: null,
  deskCardDecisionWrap: null,
  deskCardDecisionHint: null,
  deskCardKeepBtn: null,
  deskCardClearBtn: null,
  deskCardLogs: null,
  deskLabelEls: new Map(),
  debugSelectedId: null,
  debugSelectedZone: null,
  debugDays: null,
  debugHomeState: null,
  debugRestReadonly: null,
  debugNavGridCheckbox: null,
  debugDeskLabelsCheckbox: null,
  debugBondsList: null,
  debugDesksList: null,
  debugFullDeskLog: null,
  debugShowDeskLogCheckbox: null,
  debugFault10xCheckbox: null,
  debugForceMutantCheckbox: null,
  debugHealthVal: null,
  debugSlider: null,
  debugAccelCheckbox: null,
  debugSpeedBtns: {},
  lastKey: '',
  lastDebugKey: '',
  lastDeskCardKey: '',
  lastInspectorBondsKey: ''
};

// ==================== HSL 圓盤選色器 ====================
function updateWheelUI(r, g, b, labelText, subText) {
  const thumb = document.getElementById('fairy-wheel-thumb');
  const centerCore = document.getElementById('fairy-wheel-center');
  const hueLabel = document.getElementById('fairy-hue-label');
  const subLabel = document.getElementById('fairy-sub-label');
  const headerDot = document.getElementById('fairy-header-dot');

  const activeHue = selectedFairy ? selectedFairy.currentHue : CONFIG.originalColorHue;
  if (thumb) {
    const rad = (activeHue - 90) * (Math.PI / 180);
    const orbitR = 55;
    const tx = 76 + Math.cos(rad) * orbitR;
    const ty = 76 + Math.sin(rad) * orbitR;
    thumb.style.left = `${tx}px`;
    thumb.style.top = `${ty}px`;
    thumb.style.background = `rgb(${r}, ${g}, ${b})`;
  }
  if (centerCore) {
    centerCore.style.background = `rgba(${r}, ${g}, ${b}, 0.35)`;
    centerCore.style.borderColor = `rgb(${r}, ${g}, ${b})`;
    centerCore.style.boxShadow = `0 0 16px rgba(${r}, ${g}, ${b}, 0.55), inset 0 0 12px rgba(${r}, ${g}, ${b}, 0.35)`;
  }
  if (headerDot) {
    headerDot.style.background = `rgb(${r}, ${g}, ${b})`;
    headerDot.style.boxShadow = `0 0 8px rgba(${r}, ${g}, ${b}, 0.85)`;
  }
  if (hueLabel) hueLabel.textContent = labelText;
  if (subLabel) subLabel.textContent = subText;
}

function setFairyHue(hueDeg) {
  if (!selectedFairy) return;
  const normalizedHue = Math.round(((hueDeg % 360) + 360) % 360);
  const [r, g, b] = hslToRgb(normalizedHue, FIXED_S, FIXED_L);
  selectedFairy.applyBodyColor(normalizedHue, r, g, b);
  updateWheelUI(r, g, b, `H: ${selectedFairy.currentHue}°`, 'S:23% L:53%');
}

function restoreOriginalFairyColor() {
  if (!selectedFairy) return;
  selectedFairy.resetBodyColor();
  const col = selectedFairy.bodyColor;
  updateWheelUI(col.r, col.g, col.b, '原色', '預設銀白');
}

function randomizeFairyHue() {
  if (!selectedFairy) return;
  const nextHue = (selectedFairy.currentHue + random(50, 310)) % 360;
  setFairyHue(nextHue);
}

export function syncColorPickerUIFromSelected() {
  if (!selectedFairy) return;
  const col = selectedFairy.bodyColor;
  if (selectedFairy.isUsingOriginalColor) {
    updateWheelUI(col.r, col.g, col.b, '原色', '預設銀白');
  } else {
    updateWheelUI(col.r, col.g, col.b, `H: ${selectedFairy.currentHue}°`, 'S:23% L:53%');
  }
}

export function syncControlModeButtonsUI() {
  const mode = selectedFairy ? selectedFairy.controlMode : 'roam';
  const modes = ['roam', 'mouse', 'keyboard'];
  modes.forEach(m => {
    const btn = document.getElementById(`fairy-mode-${m}`);
    if (!btn) return;
    const active = m === mode;
    btn.style.background = active ? 'rgba(56, 189, 248, 0.28)' : 'rgba(148, 163, 184, 0.12)';
    btn.style.borderColor = active ? 'rgba(125, 211, 252, 0.75)' : 'rgba(203, 213, 225, 0.25)';
    btn.style.color = active ? '#ffffff' : '#cbd5e1';
    btn.style.boxShadow = active ? '0 0 12px rgba(56, 189, 248, 0.25)' : 'none';
  });
}

export function syncCameraModeButtonUI() {
  const btn = uiRefs.cameraToggleBtn;
  if (!btn) return;
  const isOverview = _cameraModeGetter() === 'overview';
  if (isOverview) {
    btn.textContent = '🗺️ 俯視全景中（點此或按 V 回跟隨）';
    btn.style.background = 'rgba(56, 189, 248, 0.26)';
    btn.style.borderColor = 'rgba(125, 211, 252, 0.78)';
    btn.style.color = '#ffffff';
  } else {
    btn.textContent = '🎥 斜上跟隨視角（點此或按 V 俯視全景）';
    btn.style.background = 'rgba(15, 20, 32, 0.86)';
    btn.style.borderColor = 'rgba(200, 220, 245, 0.35)';
    btn.style.color = '#f1f5f9';
  }
}

function setControlMode(mode) {
  if (selectedFairy) {
    selectedFairy.setControlMode(mode);
  }
  syncControlModeButtonsUI();
}

function setFairyHidden(hidden) {
  setFairyVisibilityState(hidden);
  const toggleBtn = document.getElementById('toggle-fairy-visibility-btn');
  if (!toggleBtn) return;
  if (isFairyHidden) {
    toggleBtn.textContent = '👁️ 顯示精靈';
    toggleBtn.style.background = 'rgba(56, 189, 248, 0.28)';
    toggleBtn.style.borderColor = 'rgba(125, 211, 252, 0.75)';
    toggleBtn.style.color = '#ffffff';
  } else {
    toggleBtn.textContent = '🙈 隱藏精靈';
    toggleBtn.style.background = 'rgba(15, 20, 32, 0.86)';
    toggleBtn.style.borderColor = 'rgba(200, 220, 245, 0.35)';
    toggleBtn.style.color = '#f1f5f9';
  }
}

export function syncSelectedFairyToAllUI() {
  syncColorPickerUIFromSelected();
  syncControlModeButtonsUI();
  updateBatteryUI(true);
  updateDebugPanelUI(true);
  updateFairyInspectorUI();
  updateDeskInspectorUI(true);
}

// ==================== 右上角面板（顯示隱藏、視角切換、HSL 選色器、移動模式） ====================
function initRightControlStack() {
  const wrapper = document.createElement('div');
  wrapper.id = 'fairy-ui-wrapper';
  wrapper.style.cssText = [
    'position:fixed', 'top:20px', 'right:20px', 'z-index:9999',
    'display:flex', 'flex-direction:column', 'gap:10px', 'width:214px',
    'max-height:calc(100vh - 40px)', 'overflow-y:auto',
    'font-family:system-ui,-apple-system,sans-serif', 'font-size:13px',
    'user-select:none'
  ].join(';');

  const cardStyle = [
    'display:flex', 'flex-direction:column', 'align-items:stretch',
    'background:rgba(15, 20, 32, 0.86)', 'backdrop-filter:blur(12px)',
    'color:#f1f5f9', 'border:1px solid rgba(200, 220, 245, 0.35)',
    'border-radius:16px', 'padding:10px 14px',
    'box-shadow:0 8px 28px rgba(0, 0, 0, 0.6)'
  ].join(';');

  // 1. 隱藏／顯示精靈按鈕
  const toggleVisBtn = document.createElement('button');
  toggleVisBtn.id = 'toggle-fairy-visibility-btn';
  toggleVisBtn.style.cssText = [
    'width:100%', 'background:rgba(15, 20, 32, 0.86)', 'backdrop-filter:blur(12px)',
    'color:#f1f5f9', 'border:1px solid rgba(200, 220, 245, 0.35)',
    'border-radius:14px', 'padding:8px 12px', 'font-size:12.5px', 'font-weight:600',
    'cursor:pointer', 'box-shadow:0 8px 28px rgba(0, 0, 0, 0.6)',
    'transition:all 0.18s ease'
  ].join(';');
  toggleVisBtn.textContent = '🙈 隱藏精靈';
  toggleVisBtn.addEventListener('click', () => setFairyHidden(!isFairyHidden));

  // 2. 相機視角切換按鈕（跟隨斜上視角 <-> 俯視全景）
  const camToggleBtn = document.createElement('button');
  camToggleBtn.id = 'toggle-camera-mode-btn';
  camToggleBtn.style.cssText = [
    'width:100%', 'background:rgba(15, 20, 32, 0.86)', 'backdrop-filter:blur(12px)',
    'color:#f1f5f9', 'border:1px solid rgba(200, 220, 245, 0.35)',
    'border-radius:14px', 'padding:8px 12px', 'font-size:12px', 'font-weight:600',
    'cursor:pointer', 'box-shadow:0 8px 28px rgba(0, 0, 0, 0.6)',
    'transition:all 0.18s ease'
  ].join(';');
  camToggleBtn.addEventListener('click', () => {
    _cameraModeToggleFn();
    syncCameraModeButtonUI();
  });
  uiRefs.cameraToggleBtn = camToggleBtn;

  // 3. HSL 圓盤選色器
  const colorCard = document.createElement('div');
  colorCard.style.cssText = cardStyle;

  const wheelStops = [];
  for (let deg = 0; deg <= 360; deg += 30) {
    wheelStops.push(`hsl(${deg}, 23%, 53%) ${deg}deg`);
  }
  const initCol = selectedFairy ? selectedFairy.bodyColor : ORIGINAL_BODY_COLOR;

  colorCard.innerHTML = `
    <div id="fairy-picker-header" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:2px 2px;">
      <div style="display:flex;align-items:center;gap:7px;">
        <span id="fairy-header-dot" style="width:11px;height:11px;border-radius:50%;background:rgb(${initCol.r},${initCol.g},${initCol.b});border:1px solid rgba(255,255,255,0.65);display:inline-block;"></span>
        <span style="font-weight:600;color:#e2e8f0;font-size:12.5px;">精靈選色器</span>
      </div>
      <button id="fairy-collapse-btn" style="background:rgba(255,255,255,0.08);color:#cbd5e1;border:1px solid rgba(255,255,255,0.18);border-radius:6px;padding:2px 7px;font-size:11px;cursor:pointer;">收合 ▴</button>
    </div>

    <div id="fairy-picker-body" style="display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.1);">
      <div id="fairy-color-wheel" style="position:relative;width:152px;height:152px;border-radius:50%;background:conic-gradient(from 0deg, ${wheelStops.join(', ')});cursor:pointer;box-shadow:0 2px 14px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.22);">
        <div style="position:absolute;inset:18px;border-radius:50%;background:#0f1420;pointer-events:none;display:flex;align-items:center;justify-content:center;">
          <div id="fairy-wheel-center" style="width:88px;height:88px;border-radius:50%;border:2px solid rgb(${initCol.r},${initCol.g},${initCol.b});display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;transition:background 0.1s ease;">
            <strong id="fairy-hue-label" style="font-size:14px;color:#f8fafc;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">原色</strong>
            <span id="fairy-sub-label" style="font-size:10.5px;color:#94a3b8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">預設銀白</span>
          </div>
        </div>
        <div id="fairy-wheel-thumb" style="position:absolute;width:18px;height:18px;border-radius:50%;border:2.5px solid #ffffff;box-shadow:0 0 8px rgba(0,0,0,0.85);transform:translate(-50%,-50%);pointer-events:none;"></div>
      </div>

      <div style="display:flex;gap:6px;width:100%;">
        <button id="fairy-random-btn" style="flex:1;background:rgba(148, 163, 184, 0.16);color:#f1f5f9;border:1px solid rgba(203, 213, 225, 0.35);border-radius:999px;padding:6px 0;font-size:12px;font-weight:600;cursor:pointer;">
          🎲 隨機
        </button>
        <button id="fairy-orig-btn" style="flex:1;background:rgba(148, 163, 184, 0.16);color:#f1f5f9;border:1px solid rgba(203, 213, 225, 0.35);border-radius:999px;padding:6px 0;font-size:12px;font-weight:600;cursor:pointer;">
          ↺ 原色
        </button>
      </div>

      <button id="update-fairy-btn" style="width:100%;background:rgba(56, 189, 248, 0.18);color:#f8fafc;border:1px solid rgba(147, 197, 253, 0.45);border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer;transition:background 0.2s ease;">
        ✨ 更新精靈
      </button>
    </div>
  `;

  // 4. 移動與視角操作面板
  const moveCard = document.createElement('div');
  moveCard.style.cssText = cardStyle;
  const modeBtnBaseStyle = 'width:100%;border-radius:10px;padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer;text-align:left;transition:all 0.15s ease;border:1px solid rgba(203, 213, 225, 0.25);';

  moveCard.innerHTML = `
    <div id="fairy-move-header" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:2px 2px;">
      <div style="display:flex;align-items:center;gap:7px;">
        <span style="font-size:13px;">🕹️</span>
        <span style="font-weight:600;color:#e2e8f0;font-size:12.5px;">精靈移動控制</span>
      </div>
      <button id="fairy-move-collapse-btn" style="background:rgba(255,255,255,0.08);color:#cbd5e1;border:1px solid rgba(255,255,255,0.18);border-radius:6px;padding:2px 7px;font-size:11px;cursor:pointer;">收合 ▴</button>
    </div>

    <div id="fairy-move-body" style="display:flex;flex-direction:column;gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.1);">
      <button id="fairy-mode-roam" style="${modeBtnBaseStyle}">
        🦋 自由漫遊 (可點擊/WASD介入)
      </button>
      <button id="fairy-mode-mouse" style="${modeBtnBaseStyle}">
        🖱️ 點擊地面導航 (A* 尋路)
      </button>
      <button id="fairy-mode-keyboard" style="${modeBtnBaseStyle}">
        ⌨️ 鍵盤地面移動 (WASD)
      </button>
      <div style="font-size:10.5px;color:#94a3b8;line-height:1.4;padding-top:2px;">
        💡 拖曳滑鼠旋轉視角・滾輪縮放・點擊精靈／桌機開啟資訊卡
      </div>
    </div>
  `;

  wrapper.appendChild(toggleVisBtn);
  wrapper.appendChild(camToggleBtn);
  wrapper.appendChild(colorCard);
  wrapper.appendChild(moveCard);

  ['mousedown', 'mousemove', 'mouseup', 'wheel', 'touchstart', 'touchmove', 'click'].forEach(evt => {
    wrapper.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
  });

  document.body.appendChild(wrapper);
  syncColorPickerUIFromSelected();
  syncControlModeButtonsUI();
  syncCameraModeButtonUI();

  // 收合事件
  const header = document.getElementById('fairy-picker-header');
  const collapseBtn = document.getElementById('fairy-collapse-btn');
  const body = document.getElementById('fairy-picker-body');
  let isPickerCollapsed = false;
  header.addEventListener('click', () => {
    isPickerCollapsed = !isPickerCollapsed;
    body.style.display = isPickerCollapsed ? 'none' : 'flex';
    collapseBtn.textContent = isPickerCollapsed ? '展開 ▾' : '收合 ▴';
  });

  const moveHeader = document.getElementById('fairy-move-header');
  const moveCollapseBtn = document.getElementById('fairy-move-collapse-btn');
  const moveBody = document.getElementById('fairy-move-body');
  let isMoveCollapsed = false;
  moveHeader.addEventListener('click', () => {
    isMoveCollapsed = !isMoveCollapsed;
    moveBody.style.display = isMoveCollapsed ? 'none' : 'flex';
    moveCollapseBtn.textContent = isMoveCollapsed ? '展開 ▾' : '收合 ▴';
  });

  document.getElementById('fairy-mode-roam').addEventListener('click', () => setControlMode('roam'));
  document.getElementById('fairy-mode-mouse').addEventListener('click', () => setControlMode('mouse'));
  document.getElementById('fairy-mode-keyboard').addEventListener('click', () => setControlMode('keyboard'));

  const wheel = document.getElementById('fairy-color-wheel');
  const randomBtn = document.getElementById('fairy-random-btn');
  const origBtn = document.getElementById('fairy-orig-btn');
  const updateBtn = document.getElementById('update-fairy-btn');

  let isDraggingWheel = false;
  function updateHueFromPointer(clientX, clientY) {
    const rect = wheel.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const angleDeg = Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI) + 90;
    setFairyHue(angleDeg);
  }

  wheel.addEventListener('mousedown', (e) => {
    isDraggingWheel = true;
    updateHueFromPointer(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', (e) => {
    if (isDraggingWheel) updateHueFromPointer(e.clientX, e.clientY);
  });
  window.addEventListener('mouseup', () => {
    isDraggingWheel = false;
  });

  randomBtn.addEventListener('click', () => randomizeFairyHue());
  origBtn.addEventListener('click', () => restoreOriginalFairyColor());
  updateBtn.addEventListener('click', () => {
    if (isFairyHidden) setFairyHidden(false);
    if (selectedFairy) {
      selectedFairy.respawn();
      updateDebugPanelUI(true);
      updateBatteryUI(true);
    }
  });
}

// ==================== 左上角電量條與健康度上限 ====================
export function updateBatteryUI(force = false) {
  if (!uiRefs.pct || !selectedFairy) return;

  const f = selectedFairy;
  const isDaytime = isPhaseDaytime();
  const healthVal = constrain(f.health, 0, 100);
  const chargeVal = constrain(f.charge, 0, healthVal);
  const dispCharge = chargeVal <= 0 ? '0.0' : chargeVal.toFixed(1);
  const dispHealth = healthVal <= 0 ? '0.0' : healthVal.toFixed(1);
  const isDead = f.isDead;
  const isResting = !isDead && f.isResting;
  const isDepleted = chargeVal <= 0;
  const tierInfo = getHealthTierInfo(f);
  const lowThreshold = healthVal * CONFIG.lowChargeRatioThreshold;
  const isLow = !isDead && !isResting && chargeVal > 0 && chargeVal < lowThreshold;
  const isCharging = !isDead && !isResting && isDaytime && f.isInOutdoorZone;
  const isAmnesic = !isDead && Boolean(f.isAmnesic);
  const drainMult = getChargeDrainMultiplier(f);
  const zoneLabel = getZoneName(f.pos);

  if (uiRefs.amnesiaBanner) {
    uiRefs.amnesiaBanner.style.display = (!isFairyHidden && isAmnesic) ? 'flex' : 'none';
  }

  const stateKey = `${f.id}|${zoneLabel}|${dispCharge}|${dispHealth}|${tierInfo.key}|${isDaytime ? 1 : 0}|${isResting ? 1 : 0}|${isCharging ? 1 : 0}|${isLow ? 1 : 0}|${isDepleted ? 1 : 0}|${isAmnesic ? 1 : 0}|${getTimeMultiplier()}`;
  if (!force && uiRefs.lastKey === stateKey) return;
  uiRefs.lastKey = stateKey;

  uiRefs.pct.textContent = `${dispCharge}%`;
  uiRefs.fill.style.width = `${chargeVal}%`;

  if (uiRefs.healthCapLine) {
    uiRefs.healthCapLine.style.left = healthVal >= 99.5
      ? 'calc(100% - 2.5px)'
      : `calc(${healthVal}% - 1.25px)`;
  }
  if (uiRefs.healthLostZone) {
    uiRefs.healthLostZone.style.left = `${healthVal}%`;
    uiRefs.healthLostZone.style.width = `${Math.max(0, 100 - healthVal)}%`;
  }
  if (uiRefs.healthLegendVal) {
    uiRefs.healthLegendVal.textContent = `${dispHealth}%`;
  }
  if (uiRefs.healthTierBadge) {
    uiRefs.healthTierBadge.textContent = isResting ? `${tierInfo.label}・待機中` : `${tierInfo.label}・${zoneLabel}`;
    uiRefs.healthTierBadge.style.color = isResting ? '#a5f3fc' : tierInfo.color;
    uiRefs.healthTierBadge.style.borderColor = isResting ? 'rgba(165, 243, 252, 0.45)' : `${tierInfo.color}66`;
  }

  const idleDrainRate = (CONFIG.idleDrainPerSecond * drainMult).toFixed(3).replace(/\.?0+$/, '');

  if (isDead) {
    uiRefs.icon.textContent = '💀';
    uiRefs.pct.style.color = '#f87171';
    uiRefs.fill.style.background = '#475569';
    uiRefs.fill.style.boxShadow = 'none';
    uiRefs.status.textContent = '💀 已死亡：變暗並停止動作（不可再復活）';
    uiRefs.status.style.color = '#fca5a5';
  } else if (isResting) {
    uiRefs.icon.textContent = '🔌';
    uiRefs.pct.style.color = '#a5f3fc';
    uiRefs.fill.style.background = 'linear-gradient(90deg, #38bdf8, #818cf8)';
    uiRefs.fill.style.boxShadow = '0 0 8px rgba(129, 140, 248, 0.45)';
    uiRefs.status.textContent = '🔌 待機中（電量不增不減・健康度照常老化）';
    uiRefs.status.style.color = '#bae6fd';
  } else if (isDepleted) {
    uiRefs.icon.textContent = '🪫';
    uiRefs.pct.style.color = '#f87171';
    uiRefs.fill.style.background = '#64748b';
    uiRefs.fill.style.boxShadow = 'none';
    uiRefs.status.textContent = '🛑 電量歸零：精靈已停止動作';
    uiRefs.status.style.color = '#fca5a5';
  } else if (isCharging) {
    uiRefs.icon.textContent = '⚡';
    uiRefs.pct.style.color = '#fde047';
    uiRefs.fill.style.background = isLow
      ? 'linear-gradient(90deg, #f59e0b, #facc15)'
      : 'linear-gradient(90deg, #34d399, #facc15)';
    uiRefs.fill.style.boxShadow = '0 0 10px rgba(250, 204, 21, 0.55)';
    uiRefs.status.textContent = chargeVal >= healthVal - 0.05
      ? `☀️ 戶外露台充電（已達健康上限 ${dispHealth}%）`
      : `☀️ 戶外露台陽光充電中（+${CONFIG.sunlightChargePerSecond}% / 秒）`;
    uiRefs.status.style.color = '#fde68a';
  } else if (tierInfo.key === 'failing') {
    uiRefs.icon.textContent = '🪫';
    uiRefs.pct.style.color = '#f87171';
    uiRefs.fill.style.background = 'linear-gradient(90deg, #dc2626, #f97316)';
    uiRefs.status.textContent = `🚨 衰竭・${zoneLabel}（基礎 −${idleDrainRate}%/s｜歸零即死）`;
    uiRefs.status.style.color = '#fca5a5';
  } else if (isLow) {
    uiRefs.icon.textContent = '🪫';
    uiRefs.pct.style.color = '#fb923c';
    uiRefs.fill.style.background = 'linear-gradient(90deg, #ef4444, #f59e0b)';
    uiRefs.status.textContent = `⚠️ 低電量減速・${zoneLabel}（基礎 −${idleDrainRate}%/s）`;
    uiRefs.status.style.color = '#fdba74';
  } else {
    uiRefs.icon.textContent = '🔋';
    uiRefs.pct.style.color = '#f8fafc';
    uiRefs.fill.style.background = 'linear-gradient(90deg, #38bdf8, #34d399)';
    uiRefs.fill.style.boxShadow = '0 0 8px rgba(56, 189, 248, 0.35)';
    uiRefs.status.textContent = isDaytime
      ? `🏢 室內${zoneLabel}（無陽光・基礎 −${idleDrainRate}% / 秒）`
      : `🌙 夜晚・${zoneLabel}（基礎 −${idleDrainRate}% / 秒）`;
    uiRefs.status.style.color = '#cbd5e1';
  }

  if (isDaytime) {
    uiRefs.dayNightBtn.textContent = '☀️ 目前：白天（點擊跳至夜晚開頭）';
    uiRefs.dayNightBtn.style.background = 'rgba(250, 204, 21, 0.16)';
    uiRefs.dayNightBtn.style.borderColor = 'rgba(253, 224, 71, 0.48)';
    uiRefs.dayNightBtn.style.color = '#fef08a';
  } else {
    uiRefs.dayNightBtn.textContent = '🌙 目前：夜晚（點擊跳至白天開頭）';
    uiRefs.dayNightBtn.style.background = 'rgba(99, 102, 241, 0.18)';
    uiRefs.dayNightBtn.style.borderColor = 'rgba(165, 180, 252, 0.42)';
    uiRefs.dayNightBtn.style.color = '#e0e7ff';
  }

  if (uiRefs.sunBadge) {
    uiRefs.sunBadge.style.display = isDaytime ? 'flex' : 'none';
    if (isCharging) {
      uiRefs.sunBadge.textContent = `☀️ 南側戶外露台｜⚡ 充電中 +${CONFIG.sunlightChargePerSecond}%/秒`;
      uiRefs.sunBadge.style.borderColor = 'rgba(253, 224, 71, 0.78)';
      uiRefs.sunBadge.style.color = '#fef9c3';
    } else {
      uiRefs.sunBadge.textContent = `☀️ 白天：走至南側戶外露台可充電（+${CONFIG.sunlightChargePerSecond}%/s）｜室內大廳累積共處`;
      uiRefs.sunBadge.style.borderColor = 'rgba(253, 224, 71, 0.36)';
      uiRefs.sunBadge.style.color = '#fde68a';
    }
  }
}

// ==================== 精靈數值卡（新增「目前區域：大廳 / 辦公室 A / 辦公室 B / 露台」） ====================
function initFairyInspectorUI() {
  const box = document.createElement('div');
  box.id = 'fairy-click-inspector';
  box.style.cssText = [
    'position:fixed', 'left:0px', 'top:0px', 'z-index:9997',
    'display:none', 'flex-direction:column', 'gap:5px', 'min-width:210px',
    'background:rgba(15, 20, 32, 0.91)', 'backdrop-filter:blur(10px)',
    'color:#f8fafc', 'border:1px solid rgba(244, 114, 182, 0.55)',
    'border-radius:12px', 'padding:8px 12px',
    'box-shadow:0 8px 24px rgba(0, 0, 0, 0.65), 0 0 14px rgba(244, 114, 182, 0.22)',
    'font-family:system-ui,-apple-system,sans-serif', 'font-size:12px',
    'transform:translate(-50%, -100%)', 'pointer-events:none', 'user-select:none'
  ].join(';');

  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid rgba(255,255,255,0.12);padding-bottom:4px;">
      <span id="fairy-insp-title" style="font-weight:600;color:#e2e8f0;font-size:11.5px;">✨ 精靈 #1 狀態</span>
      <span id="fairy-insp-tier" style="font-size:11px;font-weight:700;color:#34d399;">正常</span>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <span style="color:#94a3b8;">📍 目前區域</span>
      <strong id="fairy-insp-zone" style="color:#fde68a;font-size:12px;">大廳</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <span style="color:#94a3b8;">⚡ 電量</span>
      <strong id="fairy-insp-charge" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#38bdf8;font-size:13px;">100.0%</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <span style="color:#94a3b8;">❤️ 健康度</span>
      <strong id="fairy-insp-health" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#f472b6;font-size:13px;">100.0%</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid rgba(255,255,255,0.08);padding-top:4px;">
      <span style="color:#94a3b8;">🧬 父母編號</span>
      <strong id="fairy-insp-parents" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#cbd5e1;font-size:11.5px;">初代（無）</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <span style="color:#94a3b8;">🧪 是否突變</span>
      <strong id="fairy-insp-mutant" style="font-size:11.5px;color:#94a3b8;">否</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid rgba(255,255,255,0.08);padding-top:4px;">
      <span style="color:#94a3b8;">🗓️ 遊戲日</span>
      <strong id="fairy-insp-day" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#e2e8f0;font-size:12px;">第 0.00 日</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <span style="color:#94a3b8;">🌗 日夜</span>
      <strong id="fairy-insp-daynight" style="font-size:12px;color:#fef08a;">☀️ 白天</strong>
    </div>
    <div id="fairy-insp-factory-wait" style="display:none;align-items:center;justify-content:center;padding:3px 6px;border-radius:6px;background:rgba(250,204,21,0.16);border:1px solid rgba(250,204,21,0.45);color:#fde047;font-size:11.5px;font-weight:700;">
      🏭 工廠等待空桌機
    </div>
    <div id="fairy-insp-bonds" style="display:flex;flex-direction:column;gap:3px;border-top:1px solid rgba(255,255,255,0.08);padding-top:4px;"></div>
  `;

  document.body.appendChild(box);
  uiRefs.inspectorBox = box;
  uiRefs.inspectorTitle = document.getElementById('fairy-insp-title');
  uiRefs.inspectorZone = document.getElementById('fairy-insp-zone');
  uiRefs.inspectorCharge = document.getElementById('fairy-insp-charge');
  uiRefs.inspectorHealth = document.getElementById('fairy-insp-health');
  uiRefs.inspectorTier = document.getElementById('fairy-insp-tier');
  uiRefs.inspectorParents = document.getElementById('fairy-insp-parents');
  uiRefs.inspectorMutant = document.getElementById('fairy-insp-mutant');
  uiRefs.inspectorDay = document.getElementById('fairy-insp-day');
  uiRefs.inspectorDayNight = document.getElementById('fairy-insp-daynight');
  uiRefs.inspectorFactoryWait = document.getElementById('fairy-insp-factory-wait');
  uiRefs.inspectorBonds = document.getElementById('fairy-insp-bonds');
}

export function updateFairyInspectorUI() {
  const box = uiRefs.inspectorBox;
  if (!box) return;

  if (!worldClockState.inspectorVisible || isFairyHidden || !selectedFairy) {
    if (box.style.display !== 'none') box.style.display = 'none';
    return;
  }

  const cam = _cameraGetter();
  const f = selectedFairy;
  const sp = getFairyScreenPosition(f, cam, window.innerWidth, window.innerHeight);
  if (!sp.visible) {
    box.style.display = 'none';
    return;
  }

  if (box.style.display !== 'flex') box.style.display = 'flex';
  const clampedX = constrain(sp.x, 120, window.innerWidth - 120);
  const clampedY = constrain(sp.y - 26, 210, window.innerHeight - 24);
  box.style.left = `${clampedX}px`;
  box.style.top = `${clampedY}px`;

  const hVal = constrain(f.health, 0, 100);
  const cVal = constrain(f.charge, 0, hVal);
  const tier = getHealthTierInfo(f);
  const isResting = !f.isDead && f.isResting;
  const isDaytime = isPhaseDaytime();
  const zoneName = getZoneName(f.pos);

  uiRefs.inspectorTitle.textContent = `✨ 精靈 #${f.id}（桌機 #${f.homeDeskId}）`;
  uiRefs.inspectorZone.textContent = zoneName;
  uiRefs.inspectorZone.style.color = zoneName === '露台' ? '#fde047' : '#bae6fd';
  uiRefs.inspectorCharge.textContent = `${cVal <= 0 ? '0.0' : cVal.toFixed(1)}%`;
  uiRefs.inspectorHealth.textContent = `${hVal <= 0 ? '0.0' : hVal.toFixed(1)}%`;

  if (!f.isDead && f.isAmnesic) {
    uiRefs.inspectorTier.textContent = isResting ? '失憶・待機中' : '失憶';
    uiRefs.inspectorTier.style.color = '#fca5a5';
  } else {
    uiRefs.inspectorTier.textContent = isResting ? `${tier.label}・待機中` : tier.label;
    uiRefs.inspectorTier.style.color = isResting ? '#a5f3fc' : tier.color;
  }

  uiRefs.inspectorParents.textContent =
    (Array.isArray(f.parentIds) && f.parentIds.length > 0)
      ? f.parentIds.map(id => `#${id}`).join(' × ')
      : '初代（無）';
  uiRefs.inspectorMutant.textContent = f.isMutant ? '✨ 突變' : '否';
  uiRefs.inspectorMutant.style.color = f.isMutant ? '#f472b6' : '#94a3b8';

  uiRefs.inspectorDay.textContent = `第 ${getGameDay().toFixed(2)} 日`;
  uiRefs.inspectorDayNight.textContent = isDaytime ? '☀️ 白天' : '🌙 夜晚';
  uiRefs.inspectorDayNight.style.color = isDaytime ? '#fef08a' : '#c7d2fe';

  uiRefs.inspectorFactoryWait.style.display = isFairyWaitingForEmptyDesk(f) ? 'flex' : 'none';

  const related = getRelatedBondsForFairy(f, fairies);
  const req = CONFIG.reproductionHoursRequired;
  const bondsKey = `${f.id}|` + related.map(r => `${r.partnerId}:${r.hours.toFixed(1)}`).join(',');
  if (uiRefs.lastInspectorBondsKey !== bondsKey) {
    uiRefs.lastInspectorBondsKey = bondsKey;
    uiRefs.inspectorBonds.innerHTML = related
      .map(r => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span style="color:#94a3b8;">🤝 共處</span><strong style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#f9a8d4;font-size:11.5px;">與 #${r.partnerId} 共處 ${r.hours.toFixed(1)} / ${req} 小時</strong></div>`)
      .join('');
  }
}

// ==================== 桌機卡（點擊桌機顯示，與精靈卡互斥） ====================
function initDeskInspectorUI() {
  const box = document.createElement('div');
  box.id = 'desk-click-inspector';
  box.style.cssText = [
    'position:fixed', 'left:0px', 'top:0px', 'z-index:9997',
    'display:none', 'flex-direction:column', 'gap:6px', 'width:274px',
    'background:rgba(15, 20, 32, 0.94)', 'backdrop-filter:blur(12px)',
    'color:#f8fafc', 'border:1px solid rgba(125, 211, 252, 0.52)',
    'border-radius:14px', 'padding:10px 13px',
    'box-shadow:0 10px 28px rgba(0, 0, 0, 0.72), 0 0 16px rgba(56, 189, 248, 0.20)',
    'font-family:system-ui,-apple-system,sans-serif', 'font-size:12px',
    'transform:translate(-50%, -100%)', 'pointer-events:auto', 'user-select:none'
  ].join(';');

  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid rgba(255,255,255,0.12);padding-bottom:4px;">
      <span id="desk-insp-title" style="font-weight:700;color:#e0f2fe;font-size:12.5px;">🖥️ 桌機 #1</span>
      <span id="desk-insp-state" style="font-size:11px;font-weight:700;color:#34d399;">🟢 OK（正常）</span>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;">
      <span style="color:#94a3b8;">🧚 目前擁有者</span>
      <strong id="desk-insp-owner" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#38bdf8;">#1</strong>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;">
      <span style="color:#94a3b8;">📜 前任擁有者</span>
      <span id="desk-insp-prev" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#cbd5e1;font-size:11px;">無</span>
    </div>

    <div id="desk-insp-decision-wrap" style="display:none;flex-direction:column;gap:5px;padding:6px 8px;border-radius:8px;background:rgba(250,204,21,0.12);border:1px solid rgba(250,204,21,0.42);">
      <span id="desk-insp-decision-hint" style="font-size:11px;color:#fde68a;font-weight:600;">⚠️ 前任遺物紀錄待決定</span>
      <div style="display:flex;gap:6px;width:100%;">
        <button id="desk-insp-keep-btn" style="flex:1;border-radius:7px;padding:4px 0;font-size:11px;font-weight:700;cursor:pointer;border:1px solid rgba(52,211,153,0.55);background:rgba(52,211,153,0.20);color:#d1fae5;">
          保留
        </button>
        <button id="desk-insp-clear-btn" style="flex:1;border-radius:7px;padding:4px 0;font-size:11px;font-weight:700;cursor:pointer;border:1px solid rgba(248,113,113,0.55);background:rgba(248,113,113,0.20);color:#fecaca;">
          清除
        </button>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:3px;border-top:1px solid rgba(255,255,255,0.10);padding-top:5px;">
      <span style="font-size:11px;color:#94a3b8;font-weight:600;">🗂️ 記憶紀錄（最近 10 筆，淡色為前任舊紀錄）</span>
      <div id="desk-insp-logs" style="display:flex;flex-direction:column;gap:2.5px;max-height:152px;overflow-y:auto;font-size:11px;line-height:1.35;"></div>
    </div>
  `;

  ['mousedown', 'mousemove', 'mouseup', 'wheel', 'touchstart', 'touchmove', 'click'].forEach(evt => {
    box.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
  });

  document.body.appendChild(box);
  uiRefs.deskCardBox = box;
  uiRefs.deskCardTitle = document.getElementById('desk-insp-title');
  uiRefs.deskCardState = document.getElementById('desk-insp-state');
  uiRefs.deskCardOwner = document.getElementById('desk-insp-owner');
  uiRefs.deskCardPrevOwners = document.getElementById('desk-insp-prev');
  uiRefs.deskCardDecisionWrap = document.getElementById('desk-insp-decision-wrap');
  uiRefs.deskCardDecisionHint = document.getElementById('desk-insp-decision-hint');
  uiRefs.deskCardKeepBtn = document.getElementById('desk-insp-keep-btn');
  uiRefs.deskCardClearBtn = document.getElementById('desk-insp-clear-btn');
  uiRefs.deskCardLogs = document.getElementById('desk-insp-logs');

  uiRefs.deskCardKeepBtn.addEventListener('click', () => {
    if (worldClockState.inspectedDeskId !== null) {
      resolveDeskLegacyDecision(worldClockState.inspectedDeskId, 'keep');
      updateDeskInspectorUI(true);
      updateDebugPanelUI(true);
    }
  });
  uiRefs.deskCardClearBtn.addEventListener('click', () => {
    if (worldClockState.inspectedDeskId !== null) {
      resolveDeskLegacyDecision(worldClockState.inspectedDeskId, 'clear');
      updateDeskInspectorUI(true);
      updateDebugPanelUI(true);
    }
  });
}

function formatDeskStateBadge(state) {
  if (state === 'FAULTY') return { label: '🔴 FAULTY（故障）', color: '#f87171' };
  if (state === 'DESTROYED') return { label: '⚫ DESTROYED（損毀）', color: '#94a3b8' };
  return { label: '🟢 OK（正常）', color: '#34d399' };
}

export function updateDeskInspectorUI(force = false) {
  const box = uiRefs.deskCardBox;
  if (!box) return;

  const deskId = worldClockState.inspectedDeskId;
  if (deskId === null) {
    if (box.style.display !== 'none') box.style.display = 'none';
    return;
  }

  const desk = getDeskById(deskId);
  const cam = _cameraGetter();
  if (!desk || desk.id !== deskId) {
    box.style.display = 'none';
    return;
  }

  const dsp = getDeskScreenPosition(desk.id, cam, window.innerWidth, window.innerHeight);
  if (!dsp.visible) {
    box.style.display = 'none';
    return;
  }

  if (box.style.display !== 'flex') box.style.display = 'flex';
  const clampedX = constrain(dsp.x, 148, window.innerWidth - 148);
  const clampedY = constrain(dsp.y - 24, 228, window.innerHeight - 28);
  box.style.left = `${clampedX}px`;
  box.style.top = `${clampedY}px`;

  const remSec = Math.max(0, Math.ceil(CONFIG.recordDecisionSeconds - (desk.decisionTimerSec || 0)));
  const recentLogs = desk.memoryLog.slice(-10);
  const logsSig = recentLogs.map(l => `${l.day}:${l.isLegacy ? 1 : 0}:${l.text}`).join('||');
  const cardKey = `${desk.id}|${desk.deskState}|${desk.ownerId}|${desk.previousOwners.length}|${desk.pendingDecision ? remSec : -1}|${logsSig}`;
  if (!force && uiRefs.lastDeskCardKey === cardKey) return;
  uiRefs.lastDeskCardKey = cardKey;

  const badge = formatDeskStateBadge(desk.deskState);
  uiRefs.deskCardTitle.textContent = `🖥️ 桌機 #${desk.id}（${desk.zone}）`;
  uiRefs.deskCardState.textContent = badge.label;
  uiRefs.deskCardState.style.color = badge.color;
  uiRefs.deskCardOwner.textContent = desk.ownerId === null ? '空桌機 (null)' : `#${desk.ownerId}`;
  uiRefs.deskCardOwner.style.color = desk.ownerId === null ? '#fde047' : '#38bdf8';

  uiRefs.deskCardPrevOwners.textContent = desk.previousOwners.length === 0
    ? '無'
    : desk.previousOwners.map(po => `#${po.fairyId} (第${po.diedOnGameDay}日歿)`).join('、');

  if (desk.pendingDecision) {
    uiRefs.deskCardDecisionWrap.style.display = 'flex';
    uiRefs.deskCardDecisionHint.textContent = `⚠️ 前任遺物紀錄待決定（${remSec}s 後自動保留）`;
  } else {
    uiRefs.deskCardDecisionWrap.style.display = 'none';
  }

  if (recentLogs.length === 0) {
    uiRefs.deskCardLogs.innerHTML = '<span style="color:#64748b;">（目前無紀錄）</span>';
  } else {
    uiRefs.deskCardLogs.innerHTML = recentLogs
      .map(entry => {
        const col = entry.isLegacy ? 'rgba(148, 163, 184, 0.56)' : '#e2e8f0';
        const tag = entry.isLegacy ? '[前任] ' : '';
        return `<div style="color:${col};">${tag}${entry.text}</div>`;
      })
      .join('');
  }
}

// ==================== 8 台桌機螢幕投影編號標籤（可由除錯面板開關） ====================
export function updateDeskIdLabelsOverlay() {
  const layer = document.getElementById('desk-labels-layer');
  if (!layer) return;

  if (!worldClockState.showDeskIdLabels) {
    layer.style.display = 'none';
    return;
  }
  layer.style.display = 'block';

  const cam = _cameraGetter();
  for (const desk of desks) {
    let el = uiRefs.deskLabelEls.get(desk.id);
    if (!el) {
      el = document.createElement('div');
      el.style.cssText = [
        'position:absolute', 'transform:translate(-50%, -100%)',
        'background:rgba(15, 23, 42, 0.78)', 'border:1px solid rgba(148, 163, 184, 0.42)',
        'border-radius:6px', 'padding:2px 6px', 'font-size:11px', 'font-weight:700',
        'font-family:ui-monospace,SFMono-Regular,Menlo,monospace', 'color:#e2e8f0',
        'white-space:nowrap', 'pointer-events:none'
      ].join(';');
      layer.appendChild(el);
      uiRefs.deskLabelEls.set(desk.id, el);
    }

    const sp = getDeskScreenPosition(desk.id, cam, window.innerWidth, window.innerHeight);
    if (!sp.visible) {
      el.style.display = 'none';
      continue;
    }
    el.style.display = 'block';
    el.style.left = `${sp.x}px`;
    el.style.top = `${sp.y - 6}px`;
    const ownerTag = desk.ownerId !== null ? `・🧚#${desk.ownerId}` : '・空';
    el.textContent = `#${desk.id} ${desk.zone}${ownerTag}`;
    el.style.borderColor = desk.deskState === 'OK'
      ? 'rgba(148, 163, 184, 0.42)'
      : (desk.deskState === 'FAULTY' ? 'rgba(248, 113, 113, 0.85)' : 'rgba(100, 116, 139, 0.6)');
  }
}

// ==================== 除錯面板（含區域傳送、導航格顯示、桌機標籤開關） ====================
export function updateDebugPanelUI(force = false) {
  if (!uiRefs.debugDays || !selectedFairy) return;

  const f = selectedFairy;
  const hVal = constrain(f.health, 0, 100);
  const dispH = hVal <= 0 ? '0.0' : hVal.toFixed(1);
  const dispDays = getGameDay().toFixed(2);
  const mult = getTimeMultiplier();
  const curHomeState = f.homeState || 'ACTIVE';
  const curZone = getZoneName(f.pos);
  const restOn = f.isResting ? 1 : 0;
  const accelOn = CONFIG.enableAcceleratedAging ? 1 : 0;
  const navDbgOn = worldClockState.showNavGridDebug ? 1 : 0;
  const lblDbgOn = worldClockState.showDeskIdLabels ? 1 : 0;

  const bondKeys = Object.keys(bonds).sort();
  const bondsSig = bondKeys.map(k => `${k}:${(bonds[k] || 0).toFixed(1)}`).join(',');
  const forceMutOn = getForceNextMutation() ? 1 : 0;
  const fault10xOn = getDeskFaultProb10x() ? 1 : 0;
  const showLogOn = worldClockState.showSelectedDeskLogInDebug ? 1 : 0;
  const selDesk = getDeskById(f.homeDeskId);
  const selDeskLogLen = selDesk ? selDesk.memoryLog.length : 0;
  const desksSig = desks
    .map(d => `${d.id}:${d.deskState}:${d.ownerId === null ? 'null' : d.ownerId}:${d.previousOwners.length}:${d.memoryLog.length}`)
    .join('|');

  const debugKey = `${f.id}|${curZone}|${dispH}|${dispDays}|${mult}|${curHomeState}|${restOn}|${accelOn}|${navDbgOn}|${lblDbgOn}|${forceMutOn}|${fault10xOn}|${showLogOn}|${selDeskLogLen}|${bondsSig}|${desksSig}`;
  if (!force && uiRefs.lastDebugKey === debugKey) return;
  uiRefs.lastDebugKey = debugKey;

  if (uiRefs.debugSelectedId) {
    const amnTag = f.isAmnesic ? '｜失憶' : '';
    uiRefs.debugSelectedId.textContent = `#${f.id}（桌機 #${f.homeDeskId}${amnTag}｜${fairies.length}/${CONFIG.maxFairies}）`;
  }
  if (uiRefs.debugSelectedZone) {
    uiRefs.debugSelectedZone.textContent = curZone;
  }
  uiRefs.debugDays.textContent = `第 ${dispDays} 遊戲日`;
  uiRefs.debugHealthVal.textContent = `${dispH}%`;
  uiRefs.debugHomeState.textContent = curHomeState;
  uiRefs.debugRestReadonly.textContent = f.isResting ? '待機中 (ON)' : '非待機 (OFF)';
  uiRefs.debugRestReadonly.style.color = f.isResting ? '#a5f3fc' : '#94a3b8';

  if (uiRefs.debugNavGridCheckbox && uiRefs.debugNavGridCheckbox.checked !== worldClockState.showNavGridDebug) {
    uiRefs.debugNavGridCheckbox.checked = worldClockState.showNavGridDebug;
  }
  if (uiRefs.debugDeskLabelsCheckbox && uiRefs.debugDeskLabelsCheckbox.checked !== worldClockState.showDeskIdLabels) {
    uiRefs.debugDeskLabelsCheckbox.checked = worldClockState.showDeskIdLabels;
  }

  if (uiRefs.debugBondsList) {
    const req = CONFIG.reproductionHoursRequired;
    if (bondKeys.length === 0) {
      uiRefs.debugBondsList.textContent = '（尚無共處紀錄）';
      uiRefs.debugBondsList.style.color = '#94a3b8';
    } else {
      uiRefs.debugBondsList.textContent = bondKeys
        .map(k => `${k}：${(bonds[k] || 0).toFixed(1)} / ${req} 小時`)
        .join(' ｜ ');
      uiRefs.debugBondsList.style.color = '#f9a8d4';
    }
  }

  if (uiRefs.debugDesksList) {
    uiRefs.debugDesksList.innerHTML = desks
      .map(d => {
        const ownerTxt = d.ownerId === null ? '<span style="color:#fde047;">null</span>' : `<span style="color:#38bdf8;">#${d.ownerId}</span>`;
        const stCol = d.deskState === 'OK' ? '#34d399' : (d.deskState === 'FAULTY' ? '#f87171' : '#94a3b8');
        const prevTxt = d.previousOwners.length === 0
          ? '[]'
          : `[${d.previousOwners.map(po => `#${po.fairyId}@D${po.diedOnGameDay}`).join(',')}]`;
        return `<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;"><span>#${d.id} ${d.zone}(<strong style="color:${stCol};">${d.deskState}</strong>) ${ownerTxt}</span><span style="color:#94a3b8;">前=${prevTxt}</span></div>`;
      })
      .join('');
  }

  if (uiRefs.debugShowDeskLogCheckbox && uiRefs.debugShowDeskLogCheckbox.checked !== worldClockState.showSelectedDeskLogInDebug) {
    uiRefs.debugShowDeskLogCheckbox.checked = worldClockState.showSelectedDeskLogInDebug;
  }
  if (uiRefs.debugFault10xCheckbox && uiRefs.debugFault10xCheckbox.checked !== getDeskFaultProb10x()) {
    uiRefs.debugFault10xCheckbox.checked = getDeskFaultProb10x();
  }
  if (uiRefs.debugFullDeskLog) {
    if (!worldClockState.showSelectedDeskLogInDebug || !selDesk) {
      uiRefs.debugFullDeskLog.style.display = 'none';
    } else {
      uiRefs.debugFullDeskLog.style.display = 'flex';
      if (selDesk.memoryLog.length === 0) {
        uiRefs.debugFullDeskLog.innerHTML = '<span style="color:#64748b;">（此桌機目前無任何紀錄）</span>';
      } else {
        uiRefs.debugFullDeskLog.innerHTML = selDesk.memoryLog
          .map((entry, idx) => {
            const col = entry.isLegacy ? 'rgba(148,163,184,0.58)' : '#e2e8f0';
            const prefix = entry.isLegacy ? '[舊] ' : '';
            return `<div style="color:${col};">${idx + 1}. ${prefix}${entry.text}</div>`;
          })
          .join('');
      }
    }
  }

  if (uiRefs.debugForceMutantCheckbox && uiRefs.debugForceMutantCheckbox.checked !== getForceNextMutation()) {
    uiRefs.debugForceMutantCheckbox.checked = getForceNextMutation();
  }
  if (document.activeElement !== uiRefs.debugSlider) {
    uiRefs.debugSlider.value = hVal;
  }
  if (uiRefs.debugAccelCheckbox.checked !== CONFIG.enableAcceleratedAging) {
    uiRefs.debugAccelCheckbox.checked = CONFIG.enableAcceleratedAging;
  }

  CONFIG.debugTimeMultipliers.forEach(m => {
    const btn = uiRefs.debugSpeedBtns[m];
    if (!btn) return;
    const active = m === mult;
    btn.style.background = active ? 'rgba(244, 114, 182, 0.30)' : 'rgba(148, 163, 184, 0.14)';
    btn.style.borderColor = active ? 'rgba(244, 114, 182, 0.80)' : 'rgba(203, 213, 225, 0.25)';
    btn.style.color = active ? '#ffffff' : '#cbd5e1';
  });
}

function initDebugPanelUI() {
  if (!uiRefs.leftStack) return;

  const debugCard = document.createElement('div');
  debugCard.id = 'fairy-debug-card';
  debugCard.style.cssText = [
    'display:flex', 'flex-direction:column', 'gap:8px', 'width:100%', 'box-sizing:border-box',
    'background:rgba(15, 20, 32, 0.86)', 'backdrop-filter:blur(12px)',
    'color:#f1f5f9', 'border:1px solid rgba(244, 114, 182, 0.38)',
    'border-radius:16px', 'padding:10px 14px',
    'box-shadow:0 8px 28px rgba(0, 0, 0, 0.6)',
    'font-family:system-ui,-apple-system,sans-serif', 'font-size:12px',
    'user-select:none'
  ].join(';');

  const speedBtnsHtml = CONFIG.debugTimeMultipliers.map(m => `
    <button id="fairy-dbg-speed-${m}" style="flex:1;border-radius:8px;padding:5px 0;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid rgba(203,213,225,0.25);background:rgba(148,163,184,0.14);color:#cbd5e1;transition:all 0.15s ease;">
      ${m}x
    </button>
  `).join('');

  const presetHealths = [100, 65, 35, 15, 0];
  const presetBtnsHtml = presetHealths.map(v => `
    <button data-health="${v}" class="fairy-dbg-hpreset" style="flex:1;border-radius:7px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(203,213,225,0.24);background:rgba(148,163,184,0.12);color:#e2e8f0;">
      ${v}%
    </button>
  `).join('');

  const teleportZones = ['大廳', '辦公室 A', '辦公室 B', '露台'];
  const teleportBtnsHtml = teleportZones.map(z => `
    <button data-zone="${z}" class="fairy-dbg-tp-zone" style="flex:1;border-radius:7px;padding:4px 2px;font-size:10.5px;font-weight:600;cursor:pointer;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.15);color:#e0f2fe;">
      ${z}
    </button>
  `).join('');

  debugCard.innerHTML = `
    <div id="fairy-debug-header" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:1px 0;">
      <div style="display:flex;align-items:center;gap:6px;">
        <span>🛠️</span>
        <span style="font-weight:600;color:#fbcfe8;font-size:12.5px;">規則與 3D 空間除錯面板</span>
      </div>
      <button id="fairy-debug-collapse-btn" style="background:rgba(255,255,255,0.08);color:#cbd5e1;border:1px solid rgba(255,255,255,0.18);border-radius:6px;padding:2px 7px;font-size:11px;cursor:pointer;">收合 ▴</button>
    </div>

    <div id="fairy-debug-body" style="display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.10);">
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:#cbd5e1;">
        <span>🎯 目前選取</span>
        <strong id="fairy-dbg-selected-id" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#f9a8d4;">#1</strong>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:#cbd5e1;">
        <span>📍 目前區域</span>
        <strong id="fairy-dbg-selected-zone" style="color:#fde68a;">大廳</strong>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:#cbd5e1;">
        <span>⏱️ 世界時鐘</span>
        <strong id="fairy-dbg-days" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#f8fafc;">第 0.00 遊戲日</strong>
      </div>

      <!-- 3D 空間除錯：傳送、導航格顯示、桌機標籤開關 -->
      <div style="display:flex;flex-direction:column;gap:5px;padding:6px 8px;border-radius:10px;background:rgba(15,23,42,0.65);border:1px solid rgba(56,189,248,0.28);">
        <span style="font-size:11.5px;color:#7dd3fc;font-weight:600;">🧭 3D 區域傳送與場景輔助</span>
        <div style="display:flex;gap:4px;width:100%;">
          ${teleportBtnsHtml}
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#e0f2fe;cursor:pointer;">
          <input id="fairy-dbg-navgrid-chk" type="checkbox" style="accent-color:#34d399;cursor:pointer;" />
          <span>🟩 顯示 20cm A* 導航格（綠可走／紅障礙）</span>
        </label>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#e0f2fe;cursor:pointer;">
          <input id="fairy-dbg-desklabels-chk" type="checkbox" checked style="accent-color:#38bdf8;cursor:pointer;" />
          <span>🏷️ 顯示 8 台桌機編號標籤</span>
        </label>
      </div>

      <!-- 7 階段狀態機 -->
      <div style="display:flex;flex-direction:column;gap:5px;padding:6px 8px;border-radius:10px;background:rgba(15,23,42,0.65);border:1px solid rgba(203,213,225,0.16);">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;">
          <span style="color:#cbd5e1;">🏠 homeState</span>
          <strong id="fairy-dbg-homestate" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#38bdf8;font-size:12px;">ACTIVE</strong>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;">
          <span style="color:#94a3b8;">🔌 待機中（唯讀）</span>
          <span id="fairy-dbg-rest-readonly" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:600;color:#94a3b8;">非待機 (OFF)</span>
        </div>
        <div style="display:flex;gap:5px;width:100%;margin-top:2px;">
          <button id="fairy-dbg-gohome-btn" style="flex:1;border-radius:7px;padding:5px 0;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.16);color:#e0f2fe;">
            🏠 立即回家
          </button>
          <button id="fairy-dbg-exithome-btn" style="flex:1;border-radius:7px;padding:5px 0;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid rgba(52,211,153,0.45);background:rgba(52,211,153,0.16);color:#d1fae5;">
            🚪 立即出門
          </button>
        </div>
      </div>

      <!-- 社交與繁殖 -->
      <div style="display:flex;flex-direction:column;gap:5px;padding:6px 8px;border-radius:10px;background:rgba(15,23,42,0.65);border:1px solid rgba(244,114,182,0.24);">
        <span style="font-size:11.5px;color:#fbcfe8;font-weight:600;">🤝 室內共處時數與繁殖除錯</span>
        <div id="fairy-dbg-bonds-list" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#94a3b8;line-height:1.4;word-break:break-all;">
          （尚無共處紀錄）
        </div>
        <div style="display:flex;gap:5px;width:100%;margin-top:2px;">
          <button id="fairy-dbg-bond-add-btn" style="flex:1;border-radius:7px;padding:5px 0;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(244,114,182,0.48);background:rgba(244,114,182,0.18);color:#fce7f3;">
            ➕ 共處 +${CONFIG.debugBondAddHours}h
          </button>
          <button id="fairy-dbg-bond-clear-btn" style="flex:1;border-radius:7px;padding:5px 0;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(148,163,184,0.38);background:rgba(148,163,184,0.14);color:#e2e8f0;">
            🗑️ 清空 bonds
          </button>
        </div>
        <button id="fairy-dbg-bond-nearest100-btn" style="width:100%;border-radius:7px;padding:5px 6px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(244,114,182,0.55);background:rgba(244,114,182,0.22);color:#fdf2f8;">
          💞 選中精靈與最近一隻共處 +${CONFIG.debugNearestBondAddHours} 小時
        </button>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#fbcfe8;cursor:pointer;padding-top:1px;">
          <input id="fairy-dbg-force-mutant-chk" type="checkbox" style="accent-color:#f472b6;cursor:pointer;" />
          <span>🧪 強制突變下一次生成</span>
        </label>
      </div>

      <!-- 桌機狀態與記憶 -->
      <div style="display:flex;flex-direction:column;gap:5px;padding:6px 8px;border-radius:10px;background:rgba(15,23,42,0.65);border:1px solid rgba(125,211,252,0.22);">
        <span style="font-size:11.5px;color:#bae6fd;font-weight:600;">🖥️ 8 台桌機狀態、故障與記憶</span>
        <div id="fairy-dbg-desks-list" style="display:flex;flex-direction:column;gap:2.5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;color:#cbd5e1;line-height:1.35;"></div>
        <div style="display:flex;gap:4px;width:100%;margin-top:2px;">
          <button id="fairy-dbg-desk-fault-btn" style="flex:1;border-radius:7px;padding:4px 0;font-size:10.5px;font-weight:600;cursor:pointer;border:1px solid rgba(251,146,60,0.55);background:rgba(249,115,22,0.18);color:#ffedd5;">
            ⚠️ 選中桌機故障
          </button>
          <button id="fairy-dbg-desk-destroy-btn" style="flex:1;border-radius:7px;padding:4px 0;font-size:10.5px;font-weight:600;cursor:pointer;border:1px solid rgba(239,68,68,0.55);background:rgba(220,38,38,0.22);color:#fecaca;">
            💥 桌機損毀
          </button>
          <button id="fairy-dbg-desk-recover-btn" style="flex:1;border-radius:7px;padding:4px 0;font-size:10.5px;font-weight:600;cursor:pointer;border:1px solid rgba(52,211,153,0.55);background:rgba(16,185,129,0.18);color:#d1fae5;">
            🔧 桌機恢復
          </button>
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#bae6fd;cursor:pointer;">
          <input id="fairy-dbg-fault-10x-chk" type="checkbox" style="accent-color:#38bdf8;cursor:pointer;" />
          <span>🎲 桌機故障機率 ×10</span>
        </label>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#bae6fd;cursor:pointer;">
          <input id="fairy-dbg-show-desk-log-chk" type="checkbox" style="accent-color:#38bdf8;cursor:pointer;" />
          <span>📋 顯示選中精靈桌機完整 memoryLog</span>
        </label>
        <div id="fairy-dbg-full-desk-log" style="display:none;flex-direction:column;gap:2px;max-height:130px;overflow-y:auto;padding:5px 6px;border-radius:6px;background:rgba(2,6,23,0.65);border:1px solid rgba(148,163,184,0.22);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;line-height:1.35;"></div>
      </div>

      <!-- 健康度與電量 -->
      <div style="display:flex;flex-direction:column;gap:4px;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:11.5px;color:#cbd5e1;">❤️ 手動設定健康度</span>
          <strong id="fairy-dbg-health-val" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#f472b6;font-size:12.5px;">100.0%</strong>
        </div>
        <input id="fairy-dbg-health-slider" type="range" min="0" max="100" step="0.5" value="100" style="width:100%;accent-color:#f472b6;cursor:pointer;margin:2px 0;" />
        <div style="display:flex;gap:4px;width:100%;">
          ${presetBtnsHtml}
        </div>
        <div style="display:flex;gap:5px;width:100%;margin-top:2px;">
          <button id="fairy-dbg-fill-cap-btn" style="flex:1;border-radius:8px;padding:5px 6px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.16);color:#e0f2fe;">
            ⚡ 補滿至上限
          </button>
          <button id="fairy-dbg-zero-charge-btn" style="flex:1;border-radius:8px;padding:5px 6px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(248,113,113,0.45);background:rgba(248,113,113,0.16);color:#fecaca;">
            🪫 電量設為 0%
          </button>
        </div>
        <button id="fairy-dbg-kill-selected-btn" style="width:100%;margin-top:2px;border-radius:8px;padding:5px 8px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid rgba(239,68,68,0.55);background:rgba(220,38,38,0.22);color:#fecaca;">
          💀 強制死亡選中精靈
        </button>
      </div>

      <!-- 時間加速 -->
      <div style="display:flex;flex-direction:column;gap:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);">
        <span style="font-size:11.5px;color:#cbd5e1;">⏩ 一鍵加速時間（遊戲流速）</span>
        <div style="display:flex;gap:5px;width:100%;">
          ${speedBtnsHtml}
        </div>
        <button id="fairy-dbg-skip-days-btn" style="width:100%;border-radius:8px;padding:5px 8px;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid rgba(244,114,182,0.45);background:rgba(244,114,182,0.16);color:#fce7f3;">
          ⏭️ 快轉 +${CONFIG.debugQuickSkipDays} 遊戲日（−${(CONFIG.debugQuickSkipDays * CONFIG.baseAgingPerGameDay).toFixed(1)}% 健康度）
        </button>
      </div>

      <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#cbd5e1;cursor:pointer;padding-top:2px;">
        <input id="fairy-dbg-accel-chk" type="checkbox" style="accent-color:#f472b6;cursor:pointer;" />
        <span>低電量（&lt;${CONFIG.acceleratedAgingChargeThreshold}%）加速老化</span>
      </label>
    </div>
  `;

  uiRefs.leftStack.appendChild(debugCard);

  uiRefs.debugSelectedId = document.getElementById('fairy-dbg-selected-id');
  uiRefs.debugSelectedZone = document.getElementById('fairy-dbg-selected-zone');
  uiRefs.debugDays = document.getElementById('fairy-dbg-days');
  uiRefs.debugHomeState = document.getElementById('fairy-dbg-homestate');
  uiRefs.debugRestReadonly = document.getElementById('fairy-dbg-rest-readonly');
  uiRefs.debugNavGridCheckbox = document.getElementById('fairy-dbg-navgrid-chk');
  uiRefs.debugDeskLabelsCheckbox = document.getElementById('fairy-dbg-desklabels-chk');
  uiRefs.debugBondsList = document.getElementById('fairy-dbg-bonds-list');
  uiRefs.debugDesksList = document.getElementById('fairy-dbg-desks-list');
  uiRefs.debugFullDeskLog = document.getElementById('fairy-dbg-full-desk-log');
  uiRefs.debugShowDeskLogCheckbox = document.getElementById('fairy-dbg-show-desk-log-chk');
  uiRefs.debugFault10xCheckbox = document.getElementById('fairy-dbg-fault-10x-chk');
  uiRefs.debugForceMutantCheckbox = document.getElementById('fairy-dbg-force-mutant-chk');
  uiRefs.debugHealthVal = document.getElementById('fairy-dbg-health-val');
  uiRefs.debugSlider = document.getElementById('fairy-dbg-health-slider');
  uiRefs.debugAccelCheckbox = document.getElementById('fairy-dbg-accel-chk');

  // 區域傳送按鈕
  debugCard.querySelectorAll('.fairy-dbg-tp-zone').forEach(btn => {
    btn.addEventListener('click', () => {
      const z = btn.getAttribute('data-zone');
      if (selectedFairy) selectedFairy.teleportToZone(z);
      updateDebugPanelUI(true);
      updateBatteryUI(true);
      updateFairyInspectorUI();
    });
  });

  // 導航格與桌機編號標籤開關
  uiRefs.debugNavGridCheckbox.addEventListener('change', (e) => {
    worldClockState.showNavGridDebug = Boolean(e.target.checked);
    setNavGridDebugVisible(worldClockState.showNavGridDebug);
    updateDebugPanelUI(true);
  });

  uiRefs.debugDeskLabelsCheckbox.addEventListener('change', (e) => {
    worldClockState.showDeskIdLabels = Boolean(e.target.checked);
    updateDeskIdLabelsOverlay();
    updateDebugPanelUI(true);
  });

  CONFIG.debugTimeMultipliers.forEach(m => {
    const btn = document.getElementById(`fairy-dbg-speed-${m}`);
    uiRefs.debugSpeedBtns[m] = btn;
    btn.addEventListener('click', () => {
      setDebugTimeMultiplier(m);
      updateDebugPanelUI(true);
      updateBatteryUI(true);
    });
  });

  document.getElementById('fairy-dbg-gohome-btn').addEventListener('click', () => {
    if (selectedFairy) selectedFairy.forceGoHome();
    updateDebugPanelUI(true);
    updateBatteryUI(true);
  });
  document.getElementById('fairy-dbg-exithome-btn').addEventListener('click', () => {
    if (selectedFairy) selectedFairy.forceExitHome();
    updateDebugPanelUI(true);
    updateBatteryUI(true);
  });

  document.getElementById('fairy-dbg-bond-add-btn').addEventListener('click', () => {
    addDebugBondHours(fairies, CONFIG.debugBondAddHours);
    updateDebugPanelUI(true);
    updateFairyInspectorUI();
  });
  document.getElementById('fairy-dbg-bond-clear-btn').addEventListener('click', () => {
    clearAllBonds();
    updateDebugPanelUI(true);
    updateFairyInspectorUI();
  });
  document.getElementById('fairy-dbg-bond-nearest100-btn').addEventListener('click', () => {
    if (selectedFairy) addBondHoursWithNearest(selectedFairy, fairies, CONFIG.debugNearestBondAddHours);
    updateDebugPanelUI(true);
    updateFairyInspectorUI();
  });

  uiRefs.debugForceMutantCheckbox.addEventListener('change', (e) => {
    setForceNextMutation(e.target.checked);
    updateDebugPanelUI(true);
  });

  document.getElementById('fairy-dbg-desk-fault-btn').addEventListener('click', () => {
    if (selectedFairy) {
      const d = getDeskById(selectedFairy.homeDeskId);
      if (d) transitionDeskToFaulty(d, fairies);
    }
    syncSelectedFairyToAllUI();
  });
  document.getElementById('fairy-dbg-desk-destroy-btn').addEventListener('click', () => {
    if (selectedFairy) {
      const d = getDeskById(selectedFairy.homeDeskId);
      if (d) transitionDeskToDestroyed(d, fairies);
    }
    syncSelectedFairyToAllUI();
  });
  document.getElementById('fairy-dbg-desk-recover-btn').addEventListener('click', () => {
    if (selectedFairy) {
      const d = getDeskById(selectedFairy.homeDeskId);
      if (d) transitionDeskToOk(d, fairies, d.deskState === 'DESTROYED');
    }
    syncSelectedFairyToAllUI();
  });

  uiRefs.debugFault10xCheckbox.addEventListener('change', (e) => {
    setDeskFaultProb10x(e.target.checked);
    updateDebugPanelUI(true);
  });
  uiRefs.debugShowDeskLogCheckbox.addEventListener('change', (e) => {
    worldClockState.showSelectedDeskLogInDebug = Boolean(e.target.checked);
    updateDebugPanelUI(true);
  });

  const dbgHeader = document.getElementById('fairy-debug-header');
  const dbgCollapseBtn = document.getElementById('fairy-debug-collapse-btn');
  const dbgBody = document.getElementById('fairy-debug-body');
  let isDbgCollapsed = false;
  dbgHeader.addEventListener('click', () => {
    isDbgCollapsed = !isDbgCollapsed;
    dbgBody.style.display = isDbgCollapsed ? 'none' : 'flex';
    dbgCollapseBtn.textContent = isDbgCollapsed ? '展開 ▾' : '收合 ▴';
  });

  uiRefs.debugSlider.addEventListener('input', (e) => {
    if (selectedFairy) setDebugHealth(selectedFairy, parseFloat(e.target.value));
    updateDebugPanelUI(true);
    updateBatteryUI(true);
  });
  debugCard.querySelectorAll('.fairy-dbg-hpreset').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetH = parseFloat(btn.getAttribute('data-health'));
      if (selectedFairy) setDebugHealth(selectedFairy, targetH);
      updateDebugPanelUI(true);
      updateBatteryUI(true);
    });
  });
  document.getElementById('fairy-dbg-fill-cap-btn').addEventListener('click', () => {
    if (selectedFairy) fillDebugChargeToCap(selectedFairy);
    updateDebugPanelUI(true);
    updateBatteryUI(true);
  });
  document.getElementById('fairy-dbg-zero-charge-btn').addEventListener('click', () => {
    if (selectedFairy) setDebugCharge(selectedFairy, 0);
    updateDebugPanelUI(true);
    updateBatteryUI(true);
  });
  document.getElementById('fairy-dbg-kill-selected-btn').addEventListener('click', () => {
    if (selectedFairy) forceKillFairy(selectedFairy);
    syncSelectedFairyToAllUI();
  });

  document.getElementById('fairy-dbg-skip-days-btn').addEventListener('click', () => {
    advanceDebugGameDays(fairies, desks, CONFIG.debugQuickSkipDays, isFairyHidden);
    syncSelectedFairyToAllUI();
  });

  uiRefs.debugAccelCheckbox.addEventListener('change', (e) => {
    setAcceleratedAgingEnabled(e.target.checked);
    updateDebugPanelUI(true);
  });

  updateDebugPanelUI(true);
}

export function initAllUI() {
  initRightControlStack();

  const leftStack = document.createElement('div');
  leftStack.id = 'fairy-left-ui-stack';
  leftStack.style.cssText = [
    'position:fixed', 'top:20px', 'left:20px', 'z-index:9999',
    'display:flex', 'flex-direction:column', 'gap:10px', 'width:264px',
    'max-height:calc(100vh - 40px)', 'overflow-y:auto'
  ].join(';');

  const batCard = document.createElement('div');
  batCard.id = 'fairy-battery-wrapper';
  batCard.style.cssText = [
    'display:flex', 'flex-direction:column', 'gap:7px', 'width:100%', 'box-sizing:border-box',
    'background:rgba(15, 20, 32, 0.86)', 'backdrop-filter:blur(12px)',
    'color:#f1f5f9', 'border:1px solid rgba(200, 220, 245, 0.35)',
    'border-radius:16px', 'padding:11px 14px',
    'box-shadow:0 8px 28px rgba(0, 0, 0, 0.6)',
    'font-family:system-ui,-apple-system,sans-serif', 'font-size:12.5px',
    'user-select:none'
  ].join(';');

  batCard.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;">
      <div style="display:flex;align-items:center;gap:6px;">
        <span id="fairy-battery-icon" style="font-size:14px;">🔋</span>
        <span style="font-weight:600;color:#e2e8f0;font-size:12.5px;">精靈電量</span>
      </div>
      <strong id="fairy-battery-pct" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13.5px;color:#f8fafc;">100.0%</strong>
    </div>

    <div style="position:relative;width:100%;height:14px;border-radius:999px;background:rgba(15, 23, 42, 0.92);border:1px solid rgba(203, 213, 225, 0.28);overflow:hidden;">
      <div id="fairy-battery-fill" style="width:100%;height:100%;border-radius:999px;background:linear-gradient(90deg, #38bdf8, #34d399);transition:background 0.2s ease;"></div>
      <div id="fairy-health-lost-zone" title="老化流失容量" style="position:absolute;left:100%;top:0;bottom:0;width:0%;background:repeating-linear-gradient(-45deg, rgba(244,114,182,0.16), rgba(244,114,182,0.16) 4px, rgba(15,23,42,0.55) 4px, rgba(15,23,42,0.55) 8px);pointer-events:none;"></div>
      <div id="fairy-health-cap-line" title="目前健康度（電量上限線）" style="position:absolute;left:calc(100% - 2.5px);top:0;bottom:0;width:2.5px;background:#f472b6;box-shadow:0 0 8px #f472b6;pointer-events:none;"></div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#cbd5e1;">
      <div style="display:flex;align-items:center;gap:5px;">
        <span style="display:inline-block;width:8px;height:3px;border-radius:2px;background:#f472b6;box-shadow:0 0 5px #f472b6;"></span>
        <span>健康度上限：<strong id="fairy-health-legend-val" style="color:#f9a8d4;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">100.0%</strong></span>
      </div>
      <span id="fairy-health-tier-badge" style="font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:999px;border:1px solid rgba(52,211,153,0.4);color:#34d399;">正常</span>
    </div>

    <div id="fairy-battery-status" style="font-size:11.5px;color:#cbd5e1;line-height:1.35;">
      🏢 室內大廳（基礎 −0.05% / 秒）
    </div>

    <button id="fairy-daynight-btn" style="width:100%;border-radius:10px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.15s ease;border:1px solid rgba(253, 224, 71, 0.48);background:rgba(250, 204, 21, 0.16);color:#fef08a;">
      ☀️ 目前：白天（點擊跳至夜晚開頭）
    </button>
  `;

  leftStack.appendChild(batCard);
  ['mousedown', 'mousemove', 'mouseup', 'wheel', 'touchstart', 'touchmove', 'click'].forEach(evt => {
    leftStack.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
  });
  document.body.appendChild(leftStack);

  const sunBadge = document.createElement('div');
  sunBadge.id = 'fairy-sunzone-badge';
  sunBadge.style.cssText = [
    'position:fixed', 'top:14px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:9998', 'pointer-events:none', 'user-select:none',
    'display:flex', 'align-items:center', 'gap:6px',
    'background:rgba(28, 24, 14, 0.76)', 'backdrop-filter:blur(8px)',
    'border:1px solid rgba(253, 224, 71, 0.36)', 'border-radius:999px',
    'padding:5px 14px', 'font-family:system-ui,-apple-system,sans-serif',
    'font-size:12px', 'font-weight:600', 'color:#fde68a'
  ].join(';');
  document.body.appendChild(sunBadge);

  const amnesiaBanner = document.createElement('div');
  amnesiaBanner.id = 'fairy-amnesia-banner';
  amnesiaBanner.style.cssText = [
    'position:fixed', 'top:48px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:9998', 'pointer-events:none', 'user-select:none',
    'display:none', 'align-items:center', 'gap:6px',
    'background:rgba(48, 16, 24, 0.86)', 'backdrop-filter:blur(8px)',
    'border:1px solid rgba(248, 113, 113, 0.65)', 'border-radius:999px',
    'padding:5px 15px', 'font-family:system-ui,-apple-system,sans-serif',
    'font-size:12px', 'font-weight:700', 'color:#fecaca',
    'box-shadow:0 4px 16px rgba(239, 68, 68, 0.30)'
  ].join(';');
  amnesiaBanner.textContent = '⚠️ 失憶中，只靠本能行動';
  document.body.appendChild(amnesiaBanner);

  uiRefs.leftStack = leftStack;
  uiRefs.icon = document.getElementById('fairy-battery-icon');
  uiRefs.pct = document.getElementById('fairy-battery-pct');
  uiRefs.fill = document.getElementById('fairy-battery-fill');
  uiRefs.healthCapLine = document.getElementById('fairy-health-cap-line');
  uiRefs.healthLostZone = document.getElementById('fairy-health-lost-zone');
  uiRefs.healthLegendVal = document.getElementById('fairy-health-legend-val');
  uiRefs.healthTierBadge = document.getElementById('fairy-health-tier-badge');
  uiRefs.status = document.getElementById('fairy-battery-status');
  uiRefs.dayNightBtn = document.getElementById('fairy-daynight-btn');
  uiRefs.sunBadge = sunBadge;
  uiRefs.amnesiaBanner = amnesiaBanner;

  uiRefs.dayNightBtn.addEventListener('click', () => {
    skipToNextDayNightPhase();
    updateFairyInspectorUI();
    updateBatteryUI(true);
    updateDebugPanelUI(true);
  });

  initFairyInspectorUI();
  initDeskInspectorUI();
  initDebugPanelUI();
  updateBatteryUI(true);
}

export function handleRaypickedInteraction({ hitFairy, hitDeskId, hitGroundPoint }) {
  // 1. 點擊精靈：切換 selectedFairy 並顯示精靈數值卡（與桌機卡互斥）
  if (hitFairy) {
    worldClockState.inspectedDeskId = null;
    if (selectedFairy !== hitFairy) {
      selectFairy(hitFairy);
      worldClockState.inspectorVisible = true;
      syncSelectedFairyToAllUI();
    } else {
      worldClockState.inspectorVisible = !worldClockState.inspectorVisible;
      updateFairyInspectorUI();
      updateDeskInspectorUI(true);
    }
    return;
  }

  // 2. 點擊桌機：顯示桌機卡（與精靈數值卡互斥）
  if (hitDeskId !== null && hitDeskId !== undefined) {
    worldClockState.inspectorVisible = false;
    worldClockState.inspectedDeskId =
      worldClockState.inspectedDeskId === hitDeskId ? null : hitDeskId;
    updateFairyInspectorUI();
    updateDeskInspectorUI(true);
    return;
  }

  // 3. 若目前有開啟精靈卡或桌機卡，點擊空白處先關閉卡片
  if (worldClockState.inspectorVisible || worldClockState.inspectedDeskId !== null) {
    worldClockState.inspectorVisible = false;
    worldClockState.inspectedDeskId = null;
    updateFairyInspectorUI();
    updateDeskInspectorUI(true);
    return;
  }

  // 4. 點擊地面：讓目前受玩家控制的 selectedFairy 以 A* 導航至該點
  if (hitGroundPoint && selectedFairy && !selectedFairy.isAmnesic && selectedFairy.controlMode !== 'keyboard') {
    selectedFairy.setClickNavigationTarget(hitGroundPoint);
  }
}
