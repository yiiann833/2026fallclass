// ==================== rules.js：alba aero 全域 CONFIG 數值設定與核心生命／社交／繁殖／桌機記憶規則 ====================
import { constrain, lerp, random, hslToRgb, projectWorldToScreen } from './shim.js';

export const ORIGINAL_BODY_COLOR = {
  r: 192,
  g: 200,
  b: 214,
  er: 42,
  eg: 50,
  eb: 64
};
export const FIXED_S = 0.23;
export const FIXED_L = 0.53;

export const CONFIG = {
  // --- 空間尺度設定（1 單位 = 1 公分，x/z 為地面，+y 向上） ---
  fairyHeight: 10,                     // 精靈總高 10 公分
  wallHeight: 300,                     // 人類尺度牆高 300 公分
  wallThickness: 20,                   // 牆體厚度 20 公分（對齊導航格）
  doorWidth: 100,                      // 三區之間與通往露台的門洞寬 100 公分
  doorHeight: 220,                     // 門洞高度 220 公分
  indoorWidth: 1200,                   // 室內總寬 1200 公分（x: -600 ~ +600）
  indoorDepth: 800,                    // 室內總深 800 公分（z: -800 ~ 0）
  terraceWidth: 1200,                  // 南側露台寬 1200 公分（x: -600 ~ +600）
  terraceDepth: 500,                   // 南側露台深 500 公分（z: 0 ~ +500）
  hallMinX: -280,                      // 大廳西側分界（辦公室 A: -600~-280，大廳: -280~+280，辦公室 B: +280~+600）
  hallMaxX: 280,                       // 大廳東側分界
  deskTableWidth: 120,                 // 桌子寬度 120 公分
  deskTableDepth: 60,                  // 桌子深度 60 公分
  deskTableHeight: 75,                 // 桌面高度 75 公分
  deskTowerWidth: 24,                  // 桌機主機寬度 24 公分
  deskTowerDepth: 40,                  // 桌機主機深度 40 公分
  deskTowerHeight: 40,                 // 桌機主機高度 40 公分（頂部 USB 高度 = 75 + 40 = 115 公分）
  deskFrontStopOffsetCm: 30,           // GOING_HOME 走到桌機正前方 30 公分的地面點
  navCellSize: 20,                     // A* 導航格尺寸 20 公分
  obstaclePaddingCm: 8,                // 導航障礙精靈半徑安全邊距（公分）

  // --- 8 台桌機初始歸屬設定（世界座標統一由 world.js getDeskWorldPosition(deskId) 計算） ---
  desks: [
    { id: 1, zone: '大廳', slot: 'hall_nw', ownerId: 1 },
    { id: 2, zone: '大廳', slot: 'hall_ne', ownerId: 2 },
    { id: 3, zone: '大廳', slot: 'hall_sw', ownerId: null },
    { id: 4, zone: '大廳', slot: 'hall_se', ownerId: null },
    { id: 5, zone: '辦公室 A', slot: 'offA_n', ownerId: null },
    { id: 6, zone: '辦公室 A', slot: 'offA_s', ownerId: null },
    { id: 7, zone: '辦公室 B', slot: 'offB_n', ownerId: null },
    { id: 8, zone: '辦公室 B', slot: 'offB_s', ownerId: null }
  ],

  // --- 基本範圍與出生預設值 ---
  minValue: 0,
  maxValue: 100,
  initialHealth: 100,
  initialCharge: 100,

  // --- 世界時鐘、自動日夜與老化規則 ---
  gameDayRealSeconds: 600,             // 一遊戲日 = 現實 10 分鐘（600 秒）
  dayFraction: 0.6,                    // 白天佔一遊戲日的比例（60% 白天 = 360 秒，40% 夜晚 = 240 秒）
  baseAgingPerGameDay: 0.2,            // 基本老化：每遊戲日 -0.2%（壽命 500 遊戲日）
  enableAcceleratedAging: false,       // 低電量加速老化開關
  acceleratedAgingChargeThreshold: 10, // 電量低於 10% 時觸發加速老化
  acceleratedAgingPerSecond: 0.01,     // 加速老化：每秒額外 -0.01%

  // --- 充放電與地面／爬升耗電速率 ---
  sunlightChargePerSecond: 0.5,        // 白天在戶外（isOutdoor && isDaytime）充電：每秒 +0.5%
  idleDrainPerSecond: 0.05,            // 室內或夜晚戶外基礎耗電：每秒 -0.05%
  walkCostPerUnit: 0.002,              // 地面每移動 1 公分耗電 0.002%
  climbCostMultiplier: 3,              // ASCENDING 與 DESCENDING 垂直爬升耗電倍率（預設 3）

  // --- 健康度狀態分級門檻與倍率 ---
  tierNormalMin: 70,
  tierAgingMin: 40,
  tierDegradedMin: 20,
  normalSpeedMultiplier: 1.0,
  agingSpeedMultiplier: 0.85,
  degradedSpeedMultiplier: 0.70,
  failingSpeedMultiplier: 0.70,
  normalDrainMultiplier: 1.0,
  degradedDrainMultiplier: 1.3,
  lowChargeRatioThreshold: 0.30,
  lowChargeSpeedMultiplier: 0.50,

  // --- 視覺亮度（電量 ÷ 100）與飽和度（健康度係數） ---
  brightnessDivisor: 100,
  minAliveBodyBrightness: 0.24,
  minAliveLightMultiplier: 0.30,
  deadBodyBrightness: 0.15,
  deadLightMultiplier: 0.20,
  deadRobeLightMultiplier: 0.38,
  minSaturationFactor: 0.0,
  maxSaturationFactor: 1.0,

  // --- 地面移動、垂直爬升與每日循環參數 ---
  moveSpeed: 90,                       // 精靈地面基準行走速度（公分／秒）
  climbSpeed: 40,                      // ASCENDING / DESCENDING 翅膀垂直爬升速度（預設 40 公分／秒）
  usbHoverClearanceCm: 14,             // USB 孔正上方懸停高度（公分）
  waypointReachCm: 6,                  // 導航路徑節點抵達門檻（公分）
  homeFrontArriveCm: 6,                // 桌機正前方地面點抵達門檻（公分）
  homeLeadFraction: 0.08,              // 天黑前提前回家相位量（0.08 × 600 = 48 秒）
  plugInDurationSec: 0.8,              // PLUGGING_IN 插入動畫秒數
  unplugDurationSec: 0.8,              // UNPLUGGING 拔出動畫秒數
  contactFlashDurationSec: 0.3,        // 插入完成短暫接觸閃光秒數
  restingPulseSpeed: 1.6,              // 待機脈衝光流動頻率
  restWingSpeedRatio: 0.45,            // RESTING 翅膀拍動速度比例
  restWingAmplitudeRatio: 0.6,         // RESTING 翅膀拍動幅度比例
  wingTransitionSmoothing: 5.5,        // 進出 RESTING 翅膀平滑過渡係數

  // --- 第二隻精靈、自動行動（戶外充電＋室內大廳聚會）與社交規則 ---
  secondFairyHue: 340,                 // 第二隻精靈初始色相
  originalColorHue: 215,               // 原色銀白遺傳換算色相
  aiRestMin: 1.0,                      // AI 抵達目標點最短停留秒數
  aiRestMax: 3.0,                      // AI 抵達目標點最長停留秒數
  aiChargeSeekRatio: 0.82,             // 電量低於健康上限 82%（或當日尚未去露台）時前往露台充電
  aiChargeFullRatio: 0.98,             // 露台充電達健康上限 98% 後回室內大廳聚點活動
  socialDistance: 60,                  // 累積共處時數與繪製淡連線的最大距離（公分，預設 60）
  socialRequiresIndoor: true,          // 是否要求兩隻都在室內（isIndoor）才累積共處時數（設 false 恢復原規則）
  socialLineMaxOpacity: 0.42,          // 範圍內社交淡連線最大不透明度

  // --- 繁殖、HSL 圓周混色遺傳與屍體釋出桌機 ---
  reproductionHoursRequired: 100,
  reproductionCostHours: 100,
  minHealthToReproduce: 30,
  applicationSeconds: 3,
  birthAnimSeconds: 2,
  maxFairies: 6,
  mutationChance: 0.05,
  corpseLingerSeconds: 20,
  corpseFadeSeconds: 3,

  // --- 桌機記憶、故障／損毀／換硬碟與失憶 ---
  memoryLogMax: 60,
  deskFaultChancePerDay: 0.01,
  deskRepairDays: 3,
  deskDestroyChancePerDay: 0.08,
  deskReplaceDays: 5,
  deskFaultBlinkPeriodSec: 0.8,
  deskReplaceFlashSeconds: 0.45,
  bondMilestoneIntervalHours: 25,
  recordDecisionSeconds: 60,
  debugFaultChanceMultiplier: 10,

  // --- 相機與除錯面板設定 ---
  cameraDefaultDistance: 460,
  cameraMinDistance: 140,
  cameraMaxDistance: 1650,
  cameraOverviewHeight: 1680,
  debugBondAddHours: 10,
  debugNearestBondAddHours: 100,
  debugTimeMultipliers: [1, 10, 60, 240],
  debugQuickSkipDays: 50
};

// ==================== 全域世界時鐘、觀察視窗、共處紀錄 bonds 與繁殖申請表 ====================
export const worldClockState = {
  worldDays: 0,
  dayPhaseOffset: 0,
  enteredNewDaytime: false,
  timeMultiplier: 1,
  inspectorVisible: false,
  inspectedDeskId: null,
  forceNextMutation: false,
  deskFaultProb10x: false,
  showSelectedDeskLogInDebug: false,
  showNavGridDebug: false,
  showDeskIdLabels: true
};

export const bonds = {};
const bondMilestones = {};
export const reproductionApplications = {};

let _deskLookupFn = null;
let _indoorCheckFn = null;

export function bindWorldRuleHooks({ getDeskById, isIndoor }) {
  _deskLookupFn = getDeskById;
  _indoorCheckFn = isIndoor;
}

export function initRules() {
  worldClockState.worldDays = 0;
  worldClockState.dayPhaseOffset = 0;
  worldClockState.enteredNewDaytime = false;
  worldClockState.timeMultiplier = 1;
  worldClockState.inspectorVisible = false;
  worldClockState.inspectedDeskId = null;
  worldClockState.forceNextMutation = false;
  worldClockState.deskFaultProb10x = false;
  worldClockState.showSelectedDeskLogInDebug = false;
  clearAllBonds();
  clearReproductionApplications();
}

export function getTimeMultiplier() {
  return worldClockState.timeMultiplier;
}

export function setDebugTimeMultiplier(mult) {
  worldClockState.timeMultiplier = Math.max(1, Number(mult) || 1);
}

export function setAcceleratedAgingEnabled(enabled) {
  CONFIG.enableAcceleratedAging = Boolean(enabled);
}

// ==================== 世界時鐘與日夜相位 ====================
export function getGameDay() {
  return worldClockState.worldDays;
}

export function getDayNightPhase() {
  const raw = getGameDay() + worldClockState.dayPhaseOffset;
  return ((raw % 1) + 1) % 1;
}

export function isPhaseDaytime() {
  return getDayNightPhase() < CONFIG.dayFraction;
}

export function hasEnteredNewDaytime() {
  return worldClockState.enteredNewDaytime;
}

export function updateWorldClock(realDtSec) {
  const prevPhase = getDayNightPhase();
  const wasDaytime = prevPhase < CONFIG.dayFraction;

  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  const deltaDays = simDtSec / CONFIG.gameDayRealSeconds;
  worldClockState.worldDays += deltaDays;

  const currPhase = getDayNightPhase();
  const nowDaytime = currPhase < CONFIG.dayFraction;

  worldClockState.enteredNewDaytime =
    (!wasDaytime && nowDaytime) ||
    (nowDaytime && (currPhase < prevPhase || deltaDays >= 1.0));

  return nowDaytime;
}

export function skipToNextDayNightPhase() {
  const phase = getDayNightPhase();
  const eps = 1e-7;
  if (phase < CONFIG.dayFraction) {
    worldClockState.dayPhaseOffset = (worldClockState.dayPhaseOffset + (CONFIG.dayFraction - phase) + eps) % 1;
    worldClockState.enteredNewDaytime = false;
  } else {
    worldClockState.dayPhaseOffset = (worldClockState.dayPhaseOffset + (1.0 - phase) + eps) % 1;
    worldClockState.enteredNewDaytime = true;
  }
  return isPhaseDaytime();
}

// ==================== Fairy 規則欄位初始化與桌機紀錄 logDeskEvent ====================
export function initFairyRuleFields(fairy) {
  if (!fairy) return;
  fairy.health = CONFIG.initialHealth;
  fairy.charge = Math.min(CONFIG.initialCharge, CONFIG.initialHealth);
  fairy.gameDays = 0;
  fairy.isDead = false;
  fairy.isResting = false;
  fairy.isAmnesic = false;
  fairy.diedOnGameDay = null;
  fairy.corpseTimer = 0;
}

export function resetRulesForNewFairy(fairy) {
  initFairyRuleFields(fairy);
}

export function setRestingState(fairy, resting) {
  if (!fairy) return;
  fairy.isResting = Boolean(resting);
}

export function formatLogDayLabel(dayVal = getGameDay()) {
  return Math.floor(Math.max(0, Number(dayVal) || 0)) + 1;
}

export function logDeskEvent(deskId, type, text) {
  if (!_deskLookupFn) return null;
  const desk = _deskLookupFn(deskId);
  if (!desk || desk.id !== deskId) return null;
  if (desk.deskState === 'DESTROYED') return null;

  const entry = {
    day: Number(getGameDay().toFixed(2)),
    type,
    text,
    isLegacy: false
  };
  desk.memoryLog.push(entry);
  while (desk.memoryLog.length > CONFIG.memoryLogMax) {
    desk.memoryLog.shift();
  }
  return entry;
}

export function markFairyDead(fairy, explicitReason = null) {
  if (!fairy) return;
  if (!fairy.isDead) {
    fairy.isDead = true;
    fairy.diedOnGameDay = getGameDay();
    fairy.corpseTimer = 0;
    const dayN = formatLogDayLabel(fairy.diedOnGameDay);
    const reasonText = explicitReason
      ? explicitReason
      : (fairy.health <= CONFIG.minValue ? '電池老化' : '電量耗盡');
    logDeskEvent(fairy.homeDeskId, 'DEATH', `第 ${dayN} 日，${reasonText}`);
  } else if (fairy.diedOnGameDay === null || fairy.diedOnGameDay === undefined) {
    fairy.diedOnGameDay = getGameDay();
  }
  fairy.charge = 0;
}

// ==================== 狀態分級、速度／耗電倍率、亮度與飽和度 ====================
export function getHealthTierInfo(fairy) {
  if (!fairy || fairy.isDead || fairy.health <= CONFIG.minValue) {
    return { key: 'dead', label: '已死亡', color: '#f87171' };
  }
  if (fairy.health < CONFIG.tierDegradedMin) {
    return { key: 'failing', label: '衰竭', color: '#ef4444' };
  }
  if (fairy.health < CONFIG.tierAgingMin) {
    return { key: 'degraded', label: '衰退', color: '#fb923c' };
  }
  if (fairy.health < CONFIG.tierNormalMin) {
    return { key: 'aging', label: '輕度老化', color: '#facc15' };
  }
  return { key: 'normal', label: '正常', color: '#34d399' };
}

export function isFairyStopped(fairy) {
  if (!fairy) return true;
  return fairy.isDead || fairy.charge <= CONFIG.minValue;
}

export function getHealthBaseSpeedMultiplier(fairy) {
  if (!fairy || fairy.health <= CONFIG.minValue) return 0;
  if (fairy.health < CONFIG.tierDegradedMin) return CONFIG.failingSpeedMultiplier;
  if (fairy.health < CONFIG.tierAgingMin) return CONFIG.degradedSpeedMultiplier;
  if (fairy.health < CONFIG.tierNormalMin) return CONFIG.agingSpeedMultiplier;
  return CONFIG.normalSpeedMultiplier;
}

export function getEffectiveMoveSpeedMultiplier(fairy) {
  if (!fairy || isFairyStopped(fairy)) return 0;
  let mult = getHealthBaseSpeedMultiplier(fairy);
  const lowThreshold = fairy.health * CONFIG.lowChargeRatioThreshold;
  if (fairy.charge > 0 && fairy.charge < lowThreshold) {
    mult *= CONFIG.lowChargeSpeedMultiplier;
  }
  return mult;
}

export function getChargeDrainMultiplier(fairy) {
  if (!fairy) return CONFIG.normalDrainMultiplier;
  return fairy.health < CONFIG.tierAgingMin
    ? CONFIG.degradedDrainMultiplier
    : CONFIG.normalDrainMultiplier;
}

export function getBrightnessRatio(fairy) {
  if (!fairy || fairy.isDead) return 0;
  return constrain(fairy.charge / CONFIG.brightnessDivisor, 0, 1);
}

export function getHealthSaturationFactor(fairy) {
  if (!fairy) return 0;
  const norm = constrain(fairy.health / CONFIG.maxValue, 0, 1);
  return lerp(CONFIG.minSaturationFactor, CONFIG.maxSaturationFactor, norm);
}

export function getEffectiveFairyRenderState(fairy) {
  const baseBodyColor = fairy.bodyColor;
  const hueDeg = fairy.currentHue;
  const isOriginalColor = fairy.isUsingOriginalColor;
  const satFactor = fairy.isDead ? 0 : getHealthSaturationFactor(fairy);

  let sr, sg, sb;
  if (!isOriginalColor) {
    [sr, sg, sb] = hslToRgb(hueDeg, FIXED_S * satFactor, FIXED_L);
  } else {
    const mid = (Math.max(baseBodyColor.r, baseBodyColor.g, baseBodyColor.b) +
                 Math.min(baseBodyColor.r, baseBodyColor.g, baseBodyColor.b)) * 0.5;
    sr = mid + (baseBodyColor.r - mid) * satFactor;
    sg = mid + (baseBodyColor.g - mid) * satFactor;
    sb = mid + (baseBodyColor.b - mid) * satFactor;
  }

  if (fairy.isDead) {
    return {
      r: Math.round(sr * CONFIG.deadBodyBrightness),
      g: Math.round(sg * CONFIG.deadBodyBrightness),
      b: Math.round(sb * CONFIG.deadBodyBrightness),
      er: 0,
      eg: 0,
      eb: 0,
      lightMult: CONFIG.deadLightMultiplier,
      robeLightMult: CONFIG.deadRobeLightMultiplier
    };
  }

  const bRatio = getBrightnessRatio(fairy);
  const bodyMult = lerp(CONFIG.minAliveBodyBrightness, 1.0, bRatio);
  const emitMult = Math.pow(bRatio, 1.3);
  const lightMult = lerp(CONFIG.minAliveLightMultiplier, 1.0, bRatio);

  return {
    r: Math.round(sr * bodyMult),
    g: Math.round(sg * bodyMult),
    b: Math.round(sb * bodyMult),
    er: Math.round(sr * 0.35 * emitMult),
    eg: Math.round(sg * 0.35 * emitMult),
    eb: Math.round(sb * 0.35 * emitMult),
    lightMult,
    robeLightMult: 1.0
  };
}

// ==================== 每幀更新健康度老化、戶外白天充電與走路／爬升耗電 ====================
export function updateBatteryHealthRules(fairy, realDtSec, daytimeActive, isFairyOutdoor, fairyHidden) {
  if (!fairy) return { health: 0, charge: 0, isDead: true };
  if (fairyHidden) {
    return { health: fairy.health, charge: fairy.charge, isDead: fairy.isDead };
  }
  if (fairy.isDead) {
    fairy.charge = 0;
    return { health: fairy.health, charge: 0, isDead: true };
  }

  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  const deltaDays = simDtSec / CONFIG.gameDayRealSeconds;
  fairy.gameDays += deltaDays;

  let healthDrop = deltaDays * CONFIG.baseAgingPerGameDay;
  if (CONFIG.enableAcceleratedAging && fairy.charge < CONFIG.acceleratedAgingChargeThreshold) {
    healthDrop += simDtSec * CONFIG.acceleratedAgingPerSecond;
  }

  fairy.health = Math.max(CONFIG.minValue, fairy.health - healthDrop);
  if (fairy.health < 1e-4) fairy.health = 0;
  fairy.charge = Math.min(fairy.charge, fairy.health);

  // 充電規則：精靈在戶外（isOutdoor）且為白天（isDaytime）才充電，與光線位置無關；RESTING 時不增不減
  if (!fairy.isResting) {
    const drainMult = getChargeDrainMultiplier(fairy);
    const netRatePerSec = (daytimeActive && isFairyOutdoor)
      ? CONFIG.sunlightChargePerSecond
      : (fairy.charge > 0 ? -(CONFIG.idleDrainPerSecond * drainMult) : 0);

    fairy.charge = constrain(
      fairy.charge + netRatePerSec * simDtSec,
      CONFIG.minValue,
      fairy.health
    );
    if (fairy.charge < 1e-4) fairy.charge = 0;
  }

  if (
    fairy.health <= CONFIG.minValue ||
    (fairy.health < CONFIG.tierDegradedMin && fairy.charge <= CONFIG.minValue)
  ) {
    markFairyDead(fairy);
  }

  return { health: fairy.health, charge: fairy.charge, isDead: fairy.isDead };
}

export function applyWalkCost(fairy, distanceCm, fairyHidden = false) {
  if (
    !fairy ||
    fairyHidden ||
    fairy.isDead ||
    fairy.isResting ||
    fairy.charge <= CONFIG.minValue
  ) {
    return;
  }
  const d = Math.max(0, Number(distanceCm) || 0);
  if (d <= 0) return;

  const drainMult = getChargeDrainMultiplier(fairy);
  const cost = d * CONFIG.walkCostPerUnit * drainMult;
  fairy.charge = Math.max(CONFIG.minValue, fairy.charge - cost);
  if (fairy.charge < 1e-4) fairy.charge = 0;

  if (fairy.health < CONFIG.tierDegradedMin && fairy.charge <= CONFIG.minValue) {
    markFairyDead(fairy);
  }
}

// ==================== Three.js 螢幕座標投影（取代原 p5 畫面投影） ====================
export function getFairyScreenPosition(fairy, camera, viewportWidth, viewportHeight) {
  if (!fairy || !fairy.pos) {
    return { x: viewportWidth * 0.5, y: viewportHeight * 0.5, visible: false, scale: 1 };
  }
  return projectWorldToScreen(
    { x: fairy.pos.x, y: fairy.pos.y + CONFIG.fairyHeight * 1.3, z: fairy.pos.z },
    camera,
    viewportWidth,
    viewportHeight
  );
}

// ==================== 除錯面板專用個體操作 ====================
export function setDebugHealth(fairy, targetHealth) {
  if (!fairy) return;
  const clamped = constrain(Number(targetHealth) || 0, CONFIG.minValue, CONFIG.maxValue);
  fairy.health = clamped;
  fairy.charge = Math.min(fairy.charge, clamped);

  if (clamped <= CONFIG.minValue) {
    markFairyDead(fairy);
  } else if (clamped >= CONFIG.tierDegradedMin && fairy.isDead) {
    fairy.isDead = false;
    fairy.diedOnGameDay = null;
    fairy.corpseTimer = 0;
  } else if (clamped < CONFIG.tierDegradedMin && fairy.charge <= CONFIG.minValue) {
    markFairyDead(fairy);
  }
}

export function fillDebugChargeToCap(fairy) {
  if (!fairy) return;
  if (fairy.health > CONFIG.minValue) {
    fairy.isDead = false;
    fairy.diedOnGameDay = null;
    fairy.corpseTimer = 0;
    fairy.charge = fairy.health;
  }
}

export function setDebugCharge(fairy, targetCharge) {
  if (!fairy) return;
  const maxCap = constrain(fairy.health, CONFIG.minValue, CONFIG.maxValue);
  const clamped = constrain(Number(targetCharge) || 0, CONFIG.minValue, maxCap);
  fairy.charge = clamped;
  if (fairy.health <= CONFIG.minValue || (fairy.health < CONFIG.tierDegradedMin && clamped <= CONFIG.minValue)) {
    markFairyDead(fairy);
  }
}

export function forceKillFairy(fairy) {
  if (!fairy) return;
  fairy.health = 0;
  markFairyDead(fairy);
}

export function setForceNextMutation(enabled) {
  worldClockState.forceNextMutation = Boolean(enabled);
}

export function getForceNextMutation() {
  return Boolean(worldClockState.forceNextMutation);
}

export function advanceDebugGameDays(fairyOrList, deskList, days = CONFIG.debugQuickSkipDays, fairyHidden = false) {
  const d = Math.max(0, Number(days) || 0);
  if (d <= 0) return;

  const list = Array.isArray(fairyOrList) ? fairyOrList : (fairyOrList ? [fairyOrList] : []);
  const wholeDays = Math.floor(d);
  const remDays = d - wholeDays;

  for (let step = 0; step < wholeDays; step++) {
    worldClockState.worldDays += 1.0;
    if (Array.isArray(deskList)) advanceDesksByGameDays(deskList, list, 1.0);
  }
  if (remDays > 0) {
    worldClockState.worldDays += remDays;
    if (Array.isArray(deskList)) advanceDesksByGameDays(deskList, list, remDays);
  }

  if (fairyHidden) return;
  const drop = d * CONFIG.baseAgingPerGameDay;
  for (const fairy of list) {
    if (!fairy || fairy.isDead) continue;
    fairy.gameDays += d;
    fairy.health = Math.max(CONFIG.minValue, fairy.health - drop);
    if (fairy.health < 1e-4) fairy.health = 0;
    fairy.charge = Math.min(fairy.charge, fairy.health);
    if (fairy.health <= CONFIG.minValue || (fairy.health < CONFIG.tierDegradedMin && fairy.charge <= CONFIG.minValue)) {
      markFairyDead(fairy);
    }
  }
}

// ==================== 社交共處時數（bonds：支援 socialRequiresIndoor 室內條件與公分距離） ====================
export function getBondKey(idA, idB) {
  const minId = Math.min(Number(idA), Number(idB));
  const maxId = Math.max(Number(idA), Number(idB));
  return `${minId}-${maxId}`;
}

export function getBondHours(idA, idB) {
  return Number(bonds[getBondKey(idA, idB)]) || 0;
}

function recordBondMilestonesIfCrossed(fairyA, fairyB, newHours) {
  if (!fairyA || !fairyB) return;
  const interval = CONFIG.bondMilestoneIntervalHours || 25;
  const key = getBondKey(fairyA.id, fairyB.id);
  const prevMilestone = bondMilestones[key] || 0;
  const targetMilestone = Math.floor(newHours / interval) * interval;

  if (targetMilestone > prevMilestone) {
    const dayN = formatLogDayLabel();
    for (let m = prevMilestone + interval; m <= targetMilestone; m += interval) {
      logDeskEvent(fairyA.homeDeskId, 'BOND_MILESTONE', `第 ${dayN} 日，與 #${fairyB.id} 共處滿 ${m} 小時`);
      logDeskEvent(fairyB.homeDeskId, 'BOND_MILESTONE', `第 ${dayN} 日，與 #${fairyA.id} 共處滿 ${m} 小時`);
    }
    bondMilestones[key] = targetMilestone;
  }
}

export function clearBondsForOwner(ownerId) {
  if (ownerId === null || ownerId === undefined) return;
  const targetId = Number(ownerId);
  for (const key of Object.keys(bonds)) {
    const parts = key.split('-').map(Number);
    if (parts[0] === targetId || parts[1] === targetId) {
      delete bonds[key];
      delete bondMilestones[key];
    }
  }
}

export function areFairiesInSocialRange(fairyA, fairyB, fairyHidden = false) {
  if (fairyHidden || !fairyA || !fairyB || fairyA === fairyB) return false;
  if (fairyA.isDead || fairyB.isDead) return false;
  if (fairyA.isAmnesic || fairyB.isAmnesic) return false;
  // 只在 ACTIVE 狀態才累積共處時數（回家、爬升、待機皆不累積）
  if (fairyA.homeState !== 'ACTIVE' || fairyB.homeState !== 'ACTIVE') return false;

  // CONFIG.socialRequiresIndoor 為 true 時，要求兩隻都在室內（isIndoor）
  if (CONFIG.socialRequiresIndoor && _indoorCheckFn) {
    if (!_indoorCheckFn(fairyA.pos) || !_indoorCheckFn(fairyB.pos)) {
      return false;
    }
  }

  // 水平地面（x, z）距離 < CONFIG.socialDistance (60 公分)
  const dx = fairyA.pos.x - fairyB.pos.x;
  const dz = fairyA.pos.z - fairyB.pos.z;
  return Math.hypot(dx, dz) < CONFIG.socialDistance;
}

export function updateSocialBonds(fairyList, realDtSec, fairyHidden = false) {
  if (fairyHidden || !Array.isArray(fairyList) || fairyList.length < 2) return;

  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  const realSecPerGameHour = CONFIG.gameDayRealSeconds / 24;
  const deltaHours = realSecPerGameHour > 0 ? simDtSec / realSecPerGameHour : 0;
  if (deltaHours <= 0) return;

  for (let i = 0; i < fairyList.length; i++) {
    for (let j = i + 1; j < fairyList.length; j++) {
      const a = fairyList[i];
      const b = fairyList[j];
      if (areFairiesInSocialRange(a, b, fairyHidden)) {
        const key = getBondKey(a.id, b.id);
        bonds[key] = (bonds[key] || 0) + deltaHours;
        recordBondMilestonesIfCrossed(a, b, bonds[key]);
      }
    }
  }
}

export function getRelatedBondsForFairy(fairy, fairyList) {
  if (!fairy) return [];
  const partnerIdSet = new Set();
  if (Array.isArray(fairyList)) {
    for (const other of fairyList) {
      if (other && other.id !== fairy.id) partnerIdSet.add(other.id);
    }
  }
  for (const key of Object.keys(bonds)) {
    const parts = key.split('-').map(Number);
    if (parts.length === 2) {
      if (parts[0] === fairy.id) partnerIdSet.add(parts[1]);
      else if (parts[1] === fairy.id) partnerIdSet.add(parts[0]);
    }
  }
  return Array.from(partnerIdSet)
    .sort((a, b) => a - b)
    .map(partnerId => ({
      partnerId,
      key: getBondKey(fairy.id, partnerId),
      hours: getBondHours(fairy.id, partnerId)
    }));
}

export function addDebugBondHours(fairyList, hours = CONFIG.debugBondAddHours) {
  const add = Number(hours) || 0;
  if (add <= 0) return;
  if (Array.isArray(fairyList) && fairyList.length >= 2) {
    for (let i = 0; i < fairyList.length; i++) {
      for (let j = i + 1; j < fairyList.length; j++) {
        const a = fairyList[i], b = fairyList[j];
        if (!a || !b || a.isDead || b.isDead) continue;
        const key = getBondKey(a.id, b.id);
        bonds[key] = (bonds[key] || 0) + add;
        recordBondMilestonesIfCrossed(a, b, bonds[key]);
      }
    }
  }
}

export function addBondHoursWithNearest(targetFairy, fairyList, hours = CONFIG.debugNearestBondAddHours) {
  if (!targetFairy || targetFairy.isDead || !Array.isArray(fairyList)) return null;
  const add = Number(hours) || 0;
  if (add <= 0) return null;

  let nearest = null;
  let bestDist = Infinity;
  for (const other of fairyList) {
    if (!other || other === targetFairy || other.isDead) continue;
    const d = Math.hypot(other.pos.x - targetFairy.pos.x, other.pos.z - targetFairy.pos.z);
    if (d < bestDist) {
      bestDist = d;
      nearest = other;
    }
  }
  if (!nearest) return null;

  const key = getBondKey(targetFairy.id, nearest.id);
  bonds[key] = (bonds[key] || 0) + add;
  recordBondMilestonesIfCrossed(targetFairy, nearest, bonds[key]);
  return { partnerId: nearest.id, key, hours: bonds[key] };
}

export function clearAllBonds() {
  for (const key of Object.keys(bonds)) delete bonds[key];
  for (const key of Object.keys(bondMilestones)) delete bondMilestones[key];
}

// ==================== 繁殖申請、工廠生成、HSL 圓周平均遺傳與屍體釋出 ====================
export function clearReproductionApplications() {
  for (const key of Object.keys(reproductionApplications)) {
    delete reproductionApplications[key];
  }
}

export function computeCircularMeanHue(hueA, hueB) {
  const radA = (Number(hueA) * Math.PI) / 180;
  const radB = (Number(hueB) * Math.PI) / 180;
  const avgSin = (Math.sin(radA) + Math.sin(radB)) * 0.5;
  const avgCos = (Math.cos(radA) + Math.cos(radB)) * 0.5;
  if (Math.hypot(avgSin, avgCos) < 1e-7) {
    const mid = (((Number(hueA) + Number(hueB)) * 0.5) % 360 + 360) % 360;
    return Math.round(mid) % 360;
  }
  const deg = Math.atan2(avgSin, avgCos) * (180 / Math.PI);
  return Math.round(((deg % 360) + 360) % 360) % 360;
}

export function computeOffspringGenetics(parentA, parentB) {
  const hueA = parentA.isUsingOriginalColor ? CONFIG.originalColorHue : parentA.currentHue;
  const hueB = parentB.isUsingOriginalColor ? CONFIG.originalColorHue : parentB.currentHue;

  let isMutant = false;
  let finalHue = computeCircularMeanHue(hueA, hueB);

  if (worldClockState.forceNextMutation) {
    isMutant = true;
    worldClockState.forceNextMutation = false;
    finalHue = Math.round(((random(0, 360) % 360) + 360) % 360) % 360;
  } else if (random(0, 1) < CONFIG.mutationChance) {
    isMutant = true;
    finalHue = Math.round(((random(0, 360) % 360) + 360) % 360) % 360;
  }

  return {
    hue: finalHue,
    isMutant,
    parentIds: [Math.min(parentA.id, parentB.id), Math.max(parentA.id, parentB.id)]
  };
}

export function checkPairReproductionConditions(fairyA, fairyB, deskList) {
  if (!fairyA || !fairyB || fairyA === fairyB) return false;
  if (getBondHours(fairyA.id, fairyB.id) < CONFIG.reproductionHoursRequired) return false;
  if (fairyA.isDead || fairyB.isDead) return false;
  if (fairyA.isAmnesic || fairyB.isAmnesic) return false;
  if (fairyA.homeState !== 'RESTING' || fairyB.homeState !== 'RESTING') return false;
  if (Array.isArray(deskList)) {
    const deskA = deskList.find(d => d.id === fairyA.homeDeskId);
    const deskB = deskList.find(d => d.id === fairyB.homeDeskId);
    if (!deskA || !deskB || deskA.id === deskB.id) return false;
    if (deskA.ownerId !== fairyA.id || deskB.ownerId !== fairyB.id) return false;
    if (deskA.deskState !== 'OK' || deskB.deskState !== 'OK') return false;
  }
  if (fairyA.health < CONFIG.minHealthToReproduce || fairyB.health < CONFIG.minHealthToReproduce) {
    return false;
  }
  return true;
}

export function isFairyWaitingForEmptyDesk(fairy) {
  if (!fairy) return false;
  for (const key of Object.keys(reproductionApplications)) {
    const app = reproductionApplications[key];
    if (app && app.status === 'WAITING_DESK' && (app.parentAId === fairy.id || app.parentBId === fairy.id)) {
      return true;
    }
  }
  return false;
}

export function getApplyingPulseProgressForFairy(fairy) {
  if (!fairy) return -1;
  for (const key of Object.keys(reproductionApplications)) {
    const app = reproductionApplications[key];
    if (app && app.status === 'APPLYING' && (app.parentAId === fairy.id || app.parentBId === fairy.id)) {
      return constrain(app.elapsedSec / Math.max(0.001, CONFIG.applicationSeconds), 0, 1);
    }
  }
  return -1;
}

export function updateReproductionSystem(fairyList, deskList, realDtSec, fairyHidden, spawnBabyCallback) {
  if (fairyHidden || !Array.isArray(fairyList) || !Array.isArray(deskList)) return;

  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  const reservedDeskIds = new Set();
  let processedOneCompletionThisFrame = false;

  const activeKeys = Object.keys(reproductionApplications).sort();
  for (const key of activeKeys) {
    const app = reproductionApplications[key];
    const parentA = fairyList.find(f => f.id === app.parentAId);
    const parentB = fairyList.find(f => f.id === app.parentBId);

    if (!checkPairReproductionConditions(parentA, parentB, deskList)) {
      delete reproductionApplications[key];
      continue;
    }

    app.elapsedSec += simDtSec;
    if (app.elapsedSec < CONFIG.applicationSeconds) {
      app.status = 'APPLYING';
      continue;
    }

    if (processedOneCompletionThisFrame) {
      app.status = 'WAITING_DESK';
      continue;
    }
    processedOneCompletionThisFrame = true;

    const canSpawnMore = fairyList.length < CONFIG.maxFairies;
    const emptyDesk = canSpawnMore
      ? deskList.find(d => d.ownerId === null && !reservedDeskIds.has(d.id))
      : null;

    if (emptyDesk) {
      reservedDeskIds.add(emptyDesk.id);
      bonds[key] = Math.max(0, (bonds[key] || 0) - CONFIG.reproductionCostHours);
      const interval = CONFIG.bondMilestoneIntervalHours || 25;
      bondMilestones[key] = Math.floor(bonds[key] / interval) * interval;
      delete reproductionApplications[key];

      const genetics = computeOffspringGenetics(parentA, parentB);
      const baby = typeof spawnBabyCallback === 'function'
        ? spawnBabyCallback(emptyDesk, genetics)
        : null;
      if (baby) {
        const dayN = formatLogDayLabel();
        logDeskEvent(parentA.homeDeskId, 'REPRODUCE', `第 ${dayN} 日，與 #${parentB.id} 生下 #${baby.id}`);
        logDeskEvent(parentB.homeDeskId, 'REPRODUCE', `第 ${dayN} 日，與 #${parentA.id} 生下 #${baby.id}`);
      }
    } else {
      app.status = 'WAITING_DESK';
    }
  }

  if (fairyList.length >= CONFIG.maxFairies) return;

  for (let i = 0; i < fairyList.length; i++) {
    for (let j = i + 1; j < fairyList.length; j++) {
      const a = fairyList[i], b = fairyList[j];
      const key = getBondKey(a.id, b.id);
      if (reproductionApplications[key]) continue;
      if (checkPairReproductionConditions(a, b, deskList)) {
        reproductionApplications[key] = {
          key,
          parentAId: Math.min(a.id, b.id),
          parentBId: Math.max(a.id, b.id),
          status: 'APPLYING',
          elapsedSec: 0
        };
      }
    }
  }
}

export function getCorpseFadeOpacity(fairy) {
  if (!fairy || !fairy.isDead) return 1.0;
  const fadeStart = Math.max(0, CONFIG.corpseLingerSeconds - CONFIG.corpseFadeSeconds);
  const t = fairy.corpseTimer || 0;
  if (t <= fadeStart) return 1.0;
  return constrain((CONFIG.corpseLingerSeconds - t) / Math.max(0.001, CONFIG.corpseFadeSeconds), 0, 1);
}

export function updateDeadFairiesAndReleaseDesks(fairyList, deskList, realDtSec, fairyHidden, onFairyRemovedCallback) {
  if (fairyHidden || !Array.isArray(fairyList) || !Array.isArray(deskList)) return;

  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  for (let i = fairyList.length - 1; i >= 0; i--) {
    const fairy = fairyList[i];
    if (!fairy || !fairy.isDead) continue;

    if (fairy.diedOnGameDay === null || fairy.diedOnGameDay === undefined) {
      fairy.diedOnGameDay = getGameDay();
    }

    const hasOtherLiving = fairyList.some(other => other !== fairy && !other.isDead);
    if (!hasOtherLiving) {
      const maxBeforeFade = Math.max(0, CONFIG.corpseLingerSeconds - CONFIG.corpseFadeSeconds);
      fairy.corpseTimer = Math.min(fairy.corpseTimer || 0, maxBeforeFade);
      continue;
    }

    fairy.corpseTimer = (fairy.corpseTimer || 0) + simDtSec;
    if (fairy.corpseTimer >= CONFIG.corpseLingerSeconds) {
      const desk = deskList.find(d => d.id === fairy.homeDeskId);
      if (desk) {
        if (desk.ownerId === fairy.id) desk.ownerId = null;
        desk.previousOwners.push({
          fairyId: fairy.id,
          diedOnGameDay: Number(fairy.diedOnGameDay.toFixed(2))
        });
      }
      const [removed] = fairyList.splice(i, 1);
      if (typeof onFairyRemovedCallback === 'function') {
        onFairyRemovedCallback(removed);
      }
    }
  }
}

// ==================== 桌機故障／損毀／更換硬碟、精靈失憶與遺物決定 ====================
export function setDeskFaultProb10x(enabled) {
  worldClockState.deskFaultProb10x = Boolean(enabled);
}

export function getDeskFaultProb10x() {
  return Boolean(worldClockState.deskFaultProb10x);
}

export function syncFairyAmnesiaFromDesk(desk, fairyList) {
  if (!desk || !Array.isArray(fairyList) || desk.ownerId === null) return;
  const owner = fairyList.find(f => f.id === desk.ownerId);
  if (!owner || owner.isDead) return;

  const shouldBeAmnesic = (desk.deskState === 'FAULTY' || desk.deskState === 'DESTROYED');
  const dayN = formatLogDayLabel();

  if (shouldBeAmnesic && !owner.isAmnesic) {
    owner.isAmnesic = true;
    if (typeof owner.activateAiImmediately === 'function') owner.activateAiImmediately();
    if (desk.deskState !== 'DESTROYED') {
      logDeskEvent(desk.id, 'AMNESIA_START', `第 ${dayN} 日，#${owner.id} 失憶開始`);
    }
  } else if (!shouldBeAmnesic && owner.isAmnesic) {
    owner.isAmnesic = false;
    if (typeof owner.onAmnesiaRecovered === 'function') owner.onAmnesiaRecovered();
    logDeskEvent(desk.id, 'AMNESIA_END', `第 ${dayN} 日，#${owner.id} 失憶結束`);
  }
}

export function transitionDeskToFaulty(desk, fairyList) {
  if (!desk || desk.deskState === 'FAULTY') return;
  desk.deskState = 'FAULTY';
  desk.stateDaysElapsed = 0;
  logDeskEvent(desk.id, 'FAULT', `第 ${formatLogDayLabel()} 日，桌機發生故障`);
  syncFairyAmnesiaFromDesk(desk, fairyList);
}

export function transitionDeskToDestroyed(desk, fairyList) {
  if (!desk || desk.deskState === 'DESTROYED') return;
  desk.deskState = 'DESTROYED';
  desk.stateDaysElapsed = 0;
  desk.memoryLog = [];
  desk.pendingDecision = false;
  desk.decisionTimerSec = 0;
  if (desk.ownerId !== null) clearBondsForOwner(desk.ownerId);
  syncFairyAmnesiaFromDesk(desk, fairyList);
}

export function transitionDeskToOk(desk, fairyList, fromReplacement = false) {
  if (!desk) return;
  const wasState = desk.deskState;
  if (wasState === 'OK') return;

  const isDiskReplaced = fromReplacement || wasState === 'DESTROYED';
  desk.deskState = 'OK';
  desk.stateDaysElapsed = 0;
  const dayN = formatLogDayLabel();

  if (isDiskReplaced) {
    desk.memoryLog = [];
    desk.pendingDecision = false;
    desk.decisionTimerSec = 0;
    desk.replaceFlashTimer = CONFIG.deskReplaceFlashSeconds;
    logDeskEvent(desk.id, 'DISK_REPLACED', `第 ${dayN} 日，硬碟已更換`);
  } else {
    logDeskEvent(desk.id, 'REPAIRED', `第 ${dayN} 日，桌機修復恢復正常`);
  }
  syncFairyAmnesiaFromDesk(desk, fairyList);
}

export function prepareDeskMemoryForNewOwner(desk, babyFairy, fairyList) {
  if (!desk || !babyFairy) return;
  if (desk.memoryLog.length > 0) {
    for (const entry of desk.memoryLog) entry.isLegacy = true;
    desk.pendingDecision = true;
    desk.decisionTimerSec = 0;
  } else {
    desk.pendingDecision = false;
    desk.decisionTimerSec = 0;
  }

  const dayN = formatLogDayLabel();
  const parentsTxt = Array.isArray(babyFairy.parentIds) && babyFairy.parentIds.length >= 2
    ? `父母 #${babyFairy.parentIds[0]}、#${babyFairy.parentIds[1]}`
    : '初代誕生';
  const mutantNote = babyFairy.isMutant ? '（突變）' : '';
  logDeskEvent(desk.id, 'BIRTH', `第 ${dayN} 日，在此誕生，${parentsTxt}，色相 ${babyFairy.currentHue}°${mutantNote}`);
  syncFairyAmnesiaFromDesk(desk, fairyList || [babyFairy]);
}

export function resolveDeskLegacyDecision(deskId, action = 'keep') {
  if (!_deskLookupFn) return;
  const desk = _deskLookupFn(deskId);
  if (!desk || desk.id !== deskId) return;
  if (action === 'clear') {
    desk.memoryLog = desk.memoryLog.filter(entry => !entry.isLegacy);
  }
  desk.pendingDecision = false;
  desk.decisionTimerSec = 0;
}

export function advanceDesksByGameDays(deskList, fairyList, deltaDays) {
  if (!Array.isArray(deskList) || deltaDays <= 0) return;

  const currentFloorDay = Math.floor(worldClockState.worldDays);
  const faultMult = worldClockState.deskFaultProb10x ? CONFIG.debugFaultChanceMultiplier : 1;
  const faultProb = Math.min(1, CONFIG.deskFaultChancePerDay * faultMult);
  const destroyProb = Math.min(1, CONFIG.deskDestroyChancePerDay);

  for (const desk of deskList) {
    if (!desk) continue;
    if (desk.lastRollDay === undefined) desk.lastRollDay = 0;

    if (desk.deskState === 'FAULTY') {
      desk.stateDaysElapsed = (desk.stateDaysElapsed || 0) + deltaDays;
      if (desk.stateDaysElapsed >= CONFIG.deskRepairDays) {
        transitionDeskToOk(desk, fairyList, false);
      }
    } else if (desk.deskState === 'DESTROYED') {
      desk.stateDaysElapsed = (desk.stateDaysElapsed || 0) + deltaDays;
      if (desk.stateDaysElapsed >= CONFIG.deskReplaceDays) {
        transitionDeskToOk(desk, fairyList, true);
      }
    }

    while (desk.lastRollDay < currentFloorDay) {
      desk.lastRollDay += 1;
      if (desk.deskState === 'OK') {
        if (random(0, 1) < faultProb) transitionDeskToFaulty(desk, fairyList);
      } else if (desk.deskState === 'FAULTY') {
        if (random(0, 1) < destroyProb) transitionDeskToDestroyed(desk, fairyList);
      }
    }

    syncFairyAmnesiaFromDesk(desk, fairyList);
  }
}

export function updateDeskMemoryAndFaultSystem(deskList, fairyList, realDtSec) {
  if (!Array.isArray(deskList)) return;
  const simDtSec = realDtSec * worldClockState.timeMultiplier;
  const deltaDays = simDtSec / CONFIG.gameDayRealSeconds;
  advanceDesksByGameDays(deskList, fairyList, deltaDays);

  for (const desk of deskList) {
    if (!desk) continue;
    if (desk.replaceFlashTimer > 0) {
      desk.replaceFlashTimer = Math.max(0, desk.replaceFlashTimer - realDtSec);
    }
    if (desk.pendingDecision) {
      desk.decisionTimerSec = (desk.decisionTimerSec || 0) + simDtSec;
      if (desk.decisionTimerSec >= CONFIG.recordDecisionSeconds) {
        resolveDeskLegacyDecision(desk.id, 'keep');
      }
    }
  }
}
