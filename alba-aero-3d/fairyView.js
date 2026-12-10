// ==================== fairyView.js：10cm 精靈佔位模型、7 狀態機、地面 A* 與垂直爬升、社交連線 ====================
import * as THREE from 'three';
import { constrain, lerp, random, hslToRgb } from './shim.js';
import {
  ORIGINAL_BODY_COLOR,
  FIXED_S,
  FIXED_L,
  CONFIG,
  getTimeMultiplier,
  getDayNightPhase,
  isPhaseDaytime,
  hasEnteredNewDaytime,
  initFairyRuleFields,
  resetRulesForNewFairy,
  setRestingState,
  logDeskEvent,
  formatLogDayLabel,
  isFairyStopped,
  getEffectiveMoveSpeedMultiplier,
  getEffectiveFairyRenderState,
  updateBatteryHealthRules,
  applyWalkCost,
  areFairiesInSocialRange,
  getCorpseFadeOpacity,
  prepareDeskMemoryForNewOwner
} from './rules.js';
import {
  desks,
  getDeskById,
  getUsbPosition,
  getDeskFrontGroundPosition,
  isOutdoor,
  isIndoor,
  navGrid
} from './world.js';

export const fairies = [];
export let selectedFairy = null;
export let nextFairyId = 1;
export let isFairyHidden = false;

let _fairySceneRef = null;
let _socialLinesMesh = null;
let _clickTargetRing = null;
let _clickTargetFade = 0;

export function setFairyVisibilityState(hidden) {
  isFairyHidden = Boolean(hidden);
  for (const f of fairies) {
    if (f.rootGroup) f.rootGroup.visible = !isFairyHidden;
  }
  if (_socialLinesMesh) _socialLinesMesh.visible = !isFairyHidden;
}

export function selectFairy(fairyOrId) {
  let target = null;
  if (typeof fairyOrId === 'number') {
    target = fairies.find(f => f.id === fairyOrId) || null;
  } else if (fairyOrId && fairies.includes(fairyOrId)) {
    target = fairyOrId;
  }
  if (!target && fairies.length > 0) {
    target = fairies[0];
  }
  selectedFairy = target;
  return selectedFairy;
}

// ==================== Fairy 類別（高 10 公分佔位模型 + 7 階段每日循環狀態機） ====================
export class Fairy {
  constructor({ id, homeDeskId, initialHue = null, parentIds = [], isMutant = false, playBirthAnim = false }) {
    this.id = id;
    this.homeDeskId = homeDeskId;
    this.parentIds = Array.isArray(parentIds) ? [...parentIds] : [];
    this.isMutant = Boolean(isMutant);
    this.birthAnimTimer = playBirthAnim ? CONFIG.birthAnimSeconds : 0;

    // 世界座標：地面行走時 y = 0（模型局部原點位於腳底 USB 插頭尖端，總高 0 ~ 10 公分）
    const startGround = getDeskFrontGroundPosition(homeDeskId);
    this.pos = { x: startGround.x, y: 0, z: startGround.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.facingYaw = 0;

    // 色彩設定
    this.currentHue = initialHue !== null ? initialHue : CONFIG.originalColorHue;
    this.bodyColor = { ...ORIGINAL_BODY_COLOR };
    this.isUsingOriginalColor = initialHue === null;
    if (initialHue !== null) {
      const [r, g, b] = hslToRgb(initialHue, FIXED_S, FIXED_L);
      this.applyBodyColor(initialHue, r, g, b);
    }

    // 規則欄位（health, charge, gameDays, isDead, isResting, isAmnesic 等）
    initFairyRuleFields(this);

    // 7 狀態機：ACTIVE / GOING_HOME / ASCENDING / PLUGGING_IN / RESTING / UNPLUGGING / DESCENDING
    this.homeState = 'ACTIVE';
    this.stateProgress = 0;
    this.manualNightOut = false;
    this.contactFlashTimer = 0;
    this.restingPulseClock = 0;

    // 爬升與下降插值端點
    this.climbStartPos = { x: this.pos.x, y: 0, z: this.pos.z };
    this.climbEndPos = { x: this.pos.x, y: 0, z: this.pos.z };
    this.climbTotalDist = 1;
    this.climbProgress = 0;

    // 獨立翅膀時鐘與平滑過渡比例
    this.wingClock = random(0, Math.PI * 2);
    this.wingSpeedScale = 1.0;
    this.wingAmpScale = 1.0;

    // 控制模式：'roam'（預設自主生活，支援隨時點擊地面或 WASD 接手）、'mouse'（純點擊導航）、'keyboard'（純 WASD）
    this.controlMode = 'roam';
    this.playerHoldTimer = 0; // 玩家手動介入後的暫停 AI 緩衝秒數

    // A* 導航路徑與 AI 日常排程狀態
    this.navPath = [];
    this.aiWaitTimer = 0;
    this.visitedTerraceToday = false;
    this.terraceStaySimSec = 0;
    this.aiActivityMode = 'CHARGE_TERRACE'; // 'CHARGE_TERRACE' | 'SOCIAL_INDOOR'
    this.isInOutdoorZone = isOutdoor(this.pos);

    // Three.js 模型參照
    this.rootGroup = null;
    this.visualPivot = null;
    this.bodyMat = null;
    this.headMat = null;
    this.robeMat = null;
    this.plugMat = null;
    this.wingMat = null;
    this.leftWingPivot = null;
    this.rightWingPivot = null;
    this.selectionRing = null;
    this.birthPillarMesh = null;
    this.birthPillarMat = null;
    this.contactFlashMesh = null;
    this.contactFlashMat = null;
    this.restPulseRing = null;
    this.restPulseMat = null;
    this.hitMesh = null;

    this.buildPlaceholderModel();
  }

  buildPlaceholderModel() {
    const root = new THREE.Group();
    root.position.set(this.pos.x, this.pos.y, this.pos.z);
    root.visible = !isFairyHidden;

    // 視覺樞紐（處理旋轉朝向與微傾，局部 y = 0 為腳底插頭底部，頂端 y = 10 公分）
    const pivot = new THREE.Group();
    root.add(pivot);
    this.visualPivot = pivot;

    // 1. 腳底小型 USB-A 金屬插頭（y: 0.0 ~ 1.1 cm）
    const plugGeo = new THREE.BoxGeometry(1.3, 1.1, 0.7);
    const plugMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.25,
      transparent: true,
      opacity: 1.0
    });
    const plugMesh = new THREE.Mesh(plugGeo, plugMat);
    plugMesh.position.set(0, 0.55, 0);
    pivot.add(plugMesh);
    this.plugMat = plugMat;

    // 插頭正面兩個小金屬接點
    const pinGeo = new THREE.BoxGeometry(0.24, 0.45, 0.76);
    const pinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.9,
      roughness: 0.2
    });
    const pinL = new THREE.Mesh(pinGeo, pinMat);
    pinL.position.set(-0.28, 0.38, 0);
    const pinR = new THREE.Mesh(pinGeo, pinMat);
    pinR.position.set(0.28, 0.38, 0);
    pivot.add(pinL, pinR);

    // 2. 金屬感圓錐長袍（y: 1.1 ~ 6.4 cm，ConeGeometry 高 5.3、底半徑 2.1）
    const robeGeo = new THREE.ConeGeometry(2.1, 5.3, 16);
    const robeMat = new THREE.MeshStandardMaterial({
      color: 0xd8dee9,
      metalness: 0.74,
      roughness: 0.30,
      transparent: true,
      opacity: 1.0
    });
    const robeMesh = new THREE.Mesh(robeGeo, robeMat);
    robeMesh.position.set(0, 1.1 + 2.65, 0);
    robeMesh.castShadow = true;
    pivot.add(robeMesh);
    this.robeMat = robeMat;

    // 3. 半透明膠囊身體與頭部（總高對齊 CONFIG.fairyHeight = 10.0 cm）
    const bodyGeo = new THREE.CapsuleGeometry(1.15, 2.5, 8, 14);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xc0c8d6,
      emissive: 0x2a3240,
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.12,
      transparent: true,
      opacity: 0.84
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.set(0, 5.8, 0);
    bodyMesh.castShadow = true;
    pivot.add(bodyMesh);
    this.bodyMat = bodyMat;

    const headGeo = new THREE.SphereGeometry(1.22, 14, 14);
    const headMat = bodyMat.clone();
    headMat.opacity = 0.90;
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.position.set(0, 8.78, 0); // 8.78 + 1.22 = 10.00 cm
    headMesh.castShadow = true;
    pivot.add(headMesh);
    this.headMat = headMat;

    // 4. 兩片扁平半透明翅膀（樞紐設於背部 y = 6.2, z = -0.7）
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide
    });
    this.wingMat = wingMat;

    const wingGeo = new THREE.BoxGeometry(3.8, 2.3, 0.12);
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.35, 6.2, -0.65);
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(-1.9, 0.35, -0.2);
    leftWing.rotation.z = 0.18;
    leftPivot.add(leftWing);
    pivot.add(leftPivot);
    this.leftWingPivot = leftPivot;

    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.35, 6.2, -0.65);
    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(1.9, 0.35, -0.2);
    rightWing.rotation.z = -0.18;
    rightPivot.add(rightWing);
    pivot.add(rightPivot);
    this.rightWingPivot = rightPivot;

    // 5. 目前被選取精靈的地面指示光環
    const selGeo = new THREE.RingGeometry(4.2, 5.8, 24);
    selGeo.rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const selRing = new THREE.Mesh(selGeo, selMat);
    selRing.position.set(0, 0.35, 0);
    root.add(selRing);
    this.selectionRing = selRing;

    // 6. 新生精靈誕生垂直光柱（持續 birthAnimSeconds = 2 秒）
    const pillarGeo = new THREE.CylinderGeometry(4.5, 6.5, 95, 18, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    pillarMesh.position.set(0, 47.5, 0);
    pillarMesh.visible = false;
    root.add(pillarMesh);
    this.birthPillarMesh = pillarMesh;
    this.birthPillarMat = pillarMat;

    // 7. 插入完成接觸閃光與 RESTING 待機脈衝環
    const flashGeo = new THREE.SphereGeometry(3.2, 12, 12);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const flashMesh = new THREE.Mesh(flashGeo, flashMat);
    flashMesh.position.set(0, 0.8, 0);
    flashMesh.visible = false;
    root.add(flashMesh);
    this.contactFlashMesh = flashMesh;
    this.contactFlashMat = flashMat;

    const restRingGeo = new THREE.RingGeometry(1.6, 2.7, 20);
    restRingGeo.rotateX(-Math.PI / 2);
    const restRingMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const restRing = new THREE.Mesh(restRingGeo, restRingMat);
    restRing.visible = false;
    root.add(restRing);
    this.restPulseRing = restRing;
    this.restPulseMat = restRingMat;

    // 8. 射線點擊拾取包圍體（精靈僅 10cm 高，提供舒適點擊判定體積）
    const hitGeo = new THREE.CylinderGeometry(9.5, 9.5, 22, 10);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, 9, 0);
    hitMesh.userData.fairyRef = this;
    root.add(hitMesh);
    this.hitMesh = hitMesh;

    this.rootGroup = root;
    if (_fairySceneRef) {
      _fairySceneRef.add(root);
    }
  }

  disposeMesh() {
    if (this.rootGroup && this.rootGroup.parent) {
      this.rootGroup.parent.remove(this.rootGroup);
    }
  }

  applyBodyColor(hueDeg, r, g, b) {
    this.currentHue = Math.round(((hueDeg % 360) + 360) % 360);
    this.bodyColor = {
      r,
      g,
      b,
      er: Math.round(r * 0.25),
      eg: Math.round(g * 0.25),
      eb: Math.round(b * 0.25)
    };
    this.isUsingOriginalColor = false;
  }

  resetBodyColor() {
    this.currentHue = CONFIG.originalColorHue;
    this.bodyColor = { ...ORIGINAL_BODY_COLOR };
    this.isUsingOriginalColor = true;
  }

  setControlMode(mode) {
    this.controlMode = mode;
    if (mode === 'keyboard') {
      this.navPath = [];
    }
  }

  setClickNavigationTarget(worldTarget) {
    if (this.isDead || this.isAmnesic || this.homeState !== 'ACTIVE') return false;
    this.navPath = navGrid.findPath(this.pos, worldTarget);
    this.playerHoldTimer = 6.0;
    showGroundClickMarker(this.navPath.length > 0 ? this.navPath[this.navPath.length - 1] : worldTarget);
    return true;
  }

  activateAiImmediately() {
    this.navPath = [];
    this.aiWaitTimer = 0;
  }

  onAmnesiaRecovered() {
    this.navPath = [];
    this.aiWaitTimer = 0;
  }

  resetBatteryAndHealth() {
    resetRulesForNewFairy(this);
    setRestingState(this, false);
    const desk = getDeskById(this.homeDeskId);
    if (desk && (desk.deskState === 'FAULTY' || desk.deskState === 'DESTROYED')) {
      this.isAmnesic = true;
    }
  }

  respawn() {
    const startPt = getDeskFrontGroundPosition(this.homeDeskId);
    this.pos.x = startPt.x;
    this.pos.y = 0;
    this.pos.z = startPt.z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.navPath = [];
    this.homeState = 'ACTIVE';
    this.manualNightOut = isPhaseDaytime() ? false : true;
    setRestingState(this, false);
    this.resetBatteryAndHealth();
  }

  teleportToZone(zoneName) {
    if (this.isDead) return;
    const pt = navGrid.getRandomWalkablePointInZone(zoneName);
    this.pos.x = pt.x;
    this.pos.y = 0;
    this.pos.z = pt.z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.navPath = [];
    this.homeState = 'ACTIVE';
    this.manualNightOut = !isPhaseDaytime();
    this.playerHoldTimer = 6.0;
    setRestingState(this, false);
    this.isInOutdoorZone = isOutdoor(this.pos);
  }

  forceGoHome() {
    if (isFairyStopped(this)) return;
    if (this.homeState === 'RESTING' || this.homeState === 'PLUGGING_IN' || this.homeState === 'ASCENDING') return;
    this.manualNightOut = false;
    setRestingState(this, false);
    this.pos.y = 0;
    this.homeState = 'GOING_HOME';
    const front = getDeskFrontGroundPosition(this.homeDeskId);
    this.navPath = navGrid.findPath(this.pos, front);
  }

  forceExitHome() {
    if (isFairyStopped(this)) return;
    this.manualNightOut = !isPhaseDaytime();
    if (this.homeState === 'RESTING') {
      setRestingState(this, false);
      this.homeState = 'UNPLUGGING';
      this.stateProgress = 0;
    } else if (this.homeState === 'PLUGGING_IN') {
      setRestingState(this, false);
      this.homeState = 'UNPLUGGING';
      this.stateProgress = 1 - this.stateProgress;
    } else if (this.homeState === 'GOING_HOME') {
      this.homeState = 'ACTIVE';
      this.navPath = [];
    } else if (this.homeState === 'ASCENDING') {
      this.setupDescendingTrajectory();
      this.homeState = 'DESCENDING';
    }
  }

  setupAscendingTrajectory() {
    const usb = getUsbPosition(this.homeDeskId);
    this.climbStartPos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.climbEndPos = {
      x: usb.x,
      y: usb.y + CONFIG.usbHoverClearanceCm,
      z: usb.z
    };
    this.climbTotalDist = Math.max(
      1,
      Math.hypot(
        this.climbEndPos.x - this.climbStartPos.x,
        this.climbEndPos.y - this.climbStartPos.y,
        this.climbEndPos.z - this.climbStartPos.z
      )
    );
    this.climbProgress = 0;
  }

  setupDescendingTrajectory() {
    const front = getDeskFrontGroundPosition(this.homeDeskId);
    this.climbStartPos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.climbEndPos = { x: front.x, y: 0, z: front.z };
    this.climbTotalDist = Math.max(
      1,
      Math.hypot(
        this.climbEndPos.x - this.climbStartPos.x,
        this.climbEndPos.y - this.climbStartPos.y,
        this.climbEndPos.z - this.climbStartPos.z
      )
    );
    this.climbProgress = 0;
  }

  /**
   * 每幀先更新電池老化與戶外陽光充電（充電條件：isOutdoor(pos) && isDaytime）
   */
  updateBattery(realDtSec) {
    this.isInOutdoorZone = isOutdoor(this.pos);
    updateBatteryHealthRules(
      this,
      realDtSec,
      isPhaseDaytime(),
      this.isInOutdoorZone,
      isFairyHidden
    );
  }

  /**
   * 沿目前 A* 路徑節點在地面（y = 0）前進，回傳本幀實際移動公分數
   */
  stepAlongNavPath(maxStepCm) {
    let remaining = maxStepCm;
    let movedTotal = 0;
    let lastDx = 0;
    let lastDz = 0;

    while (remaining > 1e-4 && this.navPath.length > 0) {
      const target = this.navPath[0];
      const dx = target.x - this.pos.x;
      const dz = target.z - this.pos.z;
      const dist = Math.hypot(dx, dz);

      const reachThreshold = this.navPath.length === 1 ? 2.5 : CONFIG.waypointReachCm;
      if (dist <= reachThreshold) {
        if (this.navPath.length === 1 && dist > 1e-4) {
          const step = Math.min(remaining, dist);
          this.pos.x += (dx / dist) * step;
          this.pos.z += (dz / dist) * step;
          movedTotal += step;
          remaining -= step;
          lastDx = dx;
          lastDz = dz;
          if (dist - step <= 0.5) {
            this.navPath.shift();
          } else {
            break;
          }
        } else {
          this.navPath.shift();
        }
        continue;
      }

      const step = Math.min(remaining, dist);
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      this.pos.y = 0;
      movedTotal += step;
      remaining -= step;
      lastDx = dx;
      lastDz = dz;

      if (step < dist - 1e-4) {
        break;
      } else {
        this.navPath.shift();
      }
    }

    if (Math.hypot(lastDx, lastDz) > 1e-4) {
      this.facingYaw = Math.atan2(lastDx, lastDz);
    }
    return movedTotal;
  }

  /**
   * AI 日常行為（白天先赴戶外露台充電，充飽回大廳中央社交聚點累積共處時數）
   */
  updateAutonomousActiveBehavior(simDtSec, maxStepCm) {
    const daytime = isPhaseDaytime();

    if (daytime) {
      if (!this.visitedTerraceToday || this.charge < this.health * CONFIG.aiChargeSeekRatio) {
        this.aiActivityMode = 'CHARGE_TERRACE';
      }

      if (this.aiActivityMode === 'CHARGE_TERRACE') {
        if (isOutdoor(this.pos)) {
          this.terraceStaySimSec += simDtSec;
          if (this.terraceStaySimSec >= 12 && this.charge >= this.health * CONFIG.aiChargeFullRatio - 0.25) {
            this.visitedTerraceToday = true;
            this.aiActivityMode = 'SOCIAL_INDOOR';
            this.navPath = [];
            this.aiWaitTimer = 0;
          }
        }
      }
    } else {
      this.aiActivityMode = 'SOCIAL_INDOOR';
    }

    if (this.navPath.length > 0) {
      return this.stepAlongNavPath(maxStepCm);
    }

    if (this.aiWaitTimer > 0) {
      this.aiWaitTimer = Math.max(0, this.aiWaitTimer - simDtSec);
      return 0;
    }

    // 選擇下一個導航目標點
    let nextTarget = null;
    if (daytime && this.aiActivityMode === 'CHARGE_TERRACE') {
      nextTarget = navGrid.getRandomWalkablePointInZone('露台');
      this.aiWaitTimer = random(CONFIG.aiRestMin, CONFIG.aiRestMax);
    } else {
      // 室內社交時段：85% 前往大廳中央社交聚點（半徑 < 60cm 確保相遇累積 bonds），15% 大廳散步
      const zonePick = random(0, 1) < 0.85 ? '大廳社交區' : '大廳';
      nextTarget = navGrid.getRandomWalkablePointInZone(zonePick);
      this.aiWaitTimer = random(CONFIG.aiRestMin * 1.4, CONFIG.aiRestMax * 1.8);
    }

    this.navPath = navGrid.findPath(this.pos, nextTarget);
    return this.stepAlongNavPath(maxStepCm);
  }

  /**
   * 每幀推進 7 狀態機、地面移動／垂直爬升耗電與 Three.js 模型姿態動畫
   */
  updateAndDraw(realDtSec, inputState) {
    if (isFairyHidden) return;

    const simDtSec = realDtSec * getTimeMultiplier();
    const stopped = isFairyStopped(this);
    const daytime = isPhaseDaytime();
    const phase = getDayNightPhase();

    if (daytime && phase < CONFIG.dayFraction - CONFIG.homeLeadFraction) {
      this.manualNightOut = false;
    }

    if (this.birthAnimTimer > 0) {
      this.birthAnimTimer = Math.max(0, this.birthAnimTimer - simDtSec);
    }
    if (this.contactFlashTimer > 0) {
      this.contactFlashTimer = Math.max(0, this.contactFlashTimer - realDtSec);
    }
    if (this.playerHoldTimer > 0) {
      this.playerHoldTimer = Math.max(0, this.playerHoldTimer - realDtSec);
    }

    let movedGroundCm = 0;

    // 死亡或電量歸零時，所有狀態機與動作凍結於原地
    if (!stopped) {
      const speedMult = getEffectiveMoveSpeedMultiplier(this);
      const effWalkSpeed = CONFIG.moveSpeed * speedMult;
      const effClimbSpeed = CONFIG.climbSpeed * speedMult;

      switch (this.homeState) {
        case 'ACTIVE': {
          this.pos.y = 0;
          const shouldGoHome = !this.manualNightOut && (
            !daytime || phase >= CONFIG.dayFraction - CONFIG.homeLeadFraction
          );
          if (shouldGoHome) {
            this.homeState = 'GOING_HOME';
            this.navPath = navGrid.findPath(this.pos, getDeskFrontGroundPosition(this.homeDeskId));
            break;
          }

          const isPlayerTarget = (this === selectedFairy) && !this.isAmnesic;
          const hasWasd = isPlayerTarget && inputState && (Math.abs(inputState.moveX) > 1e-3 || Math.abs(inputState.moveZ) > 1e-3);

          if (hasWasd) {
            this.navPath = [];
            this.playerHoldTimer = 5.0;
            const len = Math.hypot(inputState.moveX, inputState.moveZ);
            const nx = inputState.moveX / len;
            const nz = inputState.moveZ / len;
            const step = effWalkSpeed * simDtSec;
            const resolved = navGrid.resolveWalkableMove(
              this.pos,
              this.pos.x + nx * step,
              this.pos.z + nz * step
            );
            movedGroundCm = Math.hypot(resolved.x - this.pos.x, resolved.z - this.pos.z);
            this.pos.x = resolved.x;
            this.pos.z = resolved.z;
            if (movedGroundCm > 1e-4) {
              this.facingYaw = Math.atan2(nx, nz);
            }
          } else if (isPlayerTarget && this.controlMode === 'keyboard') {
            movedGroundCm = 0;
          } else if (isPlayerTarget && this.controlMode === 'mouse') {
            movedGroundCm = this.stepAlongNavPath(effWalkSpeed * simDtSec);
          } else if (isPlayerTarget && this.navPath.length > 0 && this.playerHoldTimer > 0) {
            movedGroundCm = this.stepAlongNavPath(effWalkSpeed * simDtSec);
          } else if (isPlayerTarget && this.playerHoldTimer > 0) {
            movedGroundCm = 0;
          } else {
            movedGroundCm = this.updateAutonomousActiveBehavior(simDtSec, effWalkSpeed * simDtSec);
          }

          if (movedGroundCm > 0) {
            applyWalkCost(this, movedGroundCm, isFairyHidden);
          }
          break;
        }

        case 'GOING_HOME': {
          this.pos.y = 0;
          const front = getDeskFrontGroundPosition(this.homeDeskId);
          const distToFront = Math.hypot(front.x - this.pos.x, front.z - this.pos.z);
          if (distToFront <= CONFIG.homeFrontArriveCm) {
            this.pos.x = front.x;
            this.pos.z = front.z;
            this.navPath = [];
            this.setupAscendingTrajectory();
            this.homeState = 'ASCENDING';
            break;
          }
          if (this.navPath.length === 0) {
            this.navPath = navGrid.findPath(this.pos, front);
          }
          movedGroundCm = this.stepAlongNavPath(effWalkSpeed * simDtSec);
          if (movedGroundCm > 0) {
            applyWalkCost(this, movedGroundCm, isFairyHidden);
          }
          if (Math.hypot(front.x - this.pos.x, front.z - this.pos.z) <= CONFIG.homeFrontArriveCm) {
            this.pos.x = front.x;
            this.pos.z = front.z;
            this.navPath = [];
            this.setupAscendingTrajectory();
            this.homeState = 'ASCENDING';
          }
          break;
        }

        case 'ASCENDING': {
          const prevX = this.pos.x;
          const prevY = this.pos.y;
          const prevZ = this.pos.z;

          const deltaP = (effClimbSpeed * simDtSec) / this.climbTotalDist;
          this.climbProgress = Math.min(1, this.climbProgress + deltaP);
          const p = this.climbProgress;

          // 先快速拉高 y 再水平移入桌面正上方，確保完全越過 75cm 桌面不穿模
          const py = Math.pow(p, 0.72);
          const pxz = Math.pow(p, 1.45);
          this.pos.x = lerp(this.climbStartPos.x, this.climbEndPos.x, pxz);
          this.pos.y = lerp(this.climbStartPos.y, this.climbEndPos.y, py);
          this.pos.z = lerp(this.climbStartPos.z, this.climbEndPos.z, pxz);
          this.facingYaw = Math.PI; // 面向主機

          const climbDistMoved = Math.hypot(this.pos.x - prevX, this.pos.y - prevY, this.pos.z - prevZ);
          if (climbDistMoved > 0) {
            applyWalkCost(this, climbDistMoved * CONFIG.climbCostMultiplier, isFairyHidden);
          }

          if (this.climbProgress >= 1 - 1e-5) {
            this.pos.x = this.climbEndPos.x;
            this.pos.y = this.climbEndPos.y;
            this.pos.z = this.climbEndPos.z;
            this.homeState = 'PLUGGING_IN';
            this.stateProgress = 0;
          }
          break;
        }

        case 'PLUGGING_IN': {
          const usb = getUsbPosition(this.homeDeskId);
          const startY = usb.y + CONFIG.usbHoverClearanceCm;
          const pluggedY = usb.y - 0.7;
          this.stateProgress = Math.min(
            1,
            this.stateProgress + simDtSec / Math.max(0.05, CONFIG.plugInDurationSec)
          );
          const ease = 1 - Math.pow(1 - this.stateProgress, 2);
          this.pos.x = usb.x;
          this.pos.z = usb.z;
          this.pos.y = lerp(startY, pluggedY, ease);
          this.facingYaw = 0;

          if (this.stateProgress >= 1 - 1e-5) {
            this.pos.y = pluggedY;
            this.homeState = 'RESTING';
            setRestingState(this, true);
            this.contactFlashTimer = CONFIG.contactFlashDurationSec;
          }
          break;
        }

        case 'RESTING': {
          const usb = getUsbPosition(this.homeDeskId);
          this.pos.x = usb.x;
          this.pos.y = usb.y - 0.7;
          this.pos.z = usb.z;
          this.facingYaw = 0;
          this.restingPulseClock += realDtSec * CONFIG.restingPulseSpeed;

          const wakeUpForMorning =
            hasEnteredNewDaytime() ||
            (daytime && phase < CONFIG.dayFraction - CONFIG.homeLeadFraction);

          if (wakeUpForMorning) {
            setRestingState(this, false);
            this.homeState = 'UNPLUGGING';
            this.stateProgress = 0;
          }
          break;
        }

        case 'UNPLUGGING': {
          const usb = getUsbPosition(this.homeDeskId);
          const pluggedY = usb.y - 0.7;
          const hoverY = usb.y + CONFIG.usbHoverClearanceCm;
          this.stateProgress = Math.min(
            1,
            this.stateProgress + simDtSec / Math.max(0.05, CONFIG.unplugDurationSec)
          );
          const ease = this.stateProgress * this.stateProgress * (3 - 2 * this.stateProgress);
          this.pos.x = usb.x;
          this.pos.z = usb.z;
          this.pos.y = lerp(pluggedY, hoverY, ease);
          this.facingYaw = 0;

          if (this.stateProgress >= 1 - 1e-5) {
            this.pos.y = hoverY;
            this.setupDescendingTrajectory();
            this.homeState = 'DESCENDING';
          }
          break;
        }

        case 'DESCENDING': {
          const prevX = this.pos.x;
          const prevY = this.pos.y;
          const prevZ = this.pos.z;

          const deltaP = (effClimbSpeed * simDtSec) / this.climbTotalDist;
          this.climbProgress = Math.min(1, this.climbProgress + deltaP);
          const p = this.climbProgress;

          // 先水平離開桌面正上方再下降至 y = 0，避免穿過桌面
          const pxz = Math.pow(p, 0.68);
          const py = Math.pow(p, 1.42);
          this.pos.x = lerp(this.climbStartPos.x, this.climbEndPos.x, pxz);
          this.pos.y = lerp(this.climbStartPos.y, this.climbEndPos.y, py);
          this.pos.z = lerp(this.climbStartPos.z, this.climbEndPos.z, pxz);
          this.facingYaw = 0;

          const climbDistMoved = Math.hypot(this.pos.x - prevX, this.pos.y - prevY, this.pos.z - prevZ);
          if (climbDistMoved > 0) {
            applyWalkCost(this, climbDistMoved * CONFIG.climbCostMultiplier, isFairyHidden);
          }

          if (this.climbProgress >= 1 - 1e-5) {
            this.pos.x = this.climbEndPos.x;
            this.pos.y = 0;
            this.pos.z = this.climbEndPos.z;
            this.homeState = 'ACTIVE';
            this.visitedTerraceToday = false;
            this.terraceStaySimSec = 0;
            this.aiActivityMode = 'CHARGE_TERRACE';
            this.navPath = [];
          }
          break;
        }
      }
    }

    this.isInOutdoorZone = isOutdoor(this.pos);
    this.syncThreeMeshVisuals(realDtSec, movedGroundCm, stopped);
  }

  syncThreeMeshVisuals(realDtSec, movedGroundCm, stopped) {
    if (!this.rootGroup) return;

    this.rootGroup.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.visualPivot.rotation.y = this.facingYaw;

    // 身體傾斜：RESTING / PLUGGING_IN / UNPLUGGING 直立，地面移動時微前傾
    const uprightState =
      this.homeState === 'RESTING' ||
      this.homeState === 'PLUGGING_IN' ||
      this.homeState === 'UNPLUGGING';
    const targetPitch = (!stopped && !uprightState && movedGroundCm > 0.05) ? 0.14 : 0;
    this.visualPivot.rotation.x = lerp(this.visualPivot.rotation.x, targetPitch, Math.min(1, realDtSec * 10));

    // 獨立翅膀時鐘與進出 RESTING 平滑過渡（死亡或電量歸零時凍結）
    if (!stopped) {
      const isRest = this.homeState === 'RESTING';
      const isClimbing = this.homeState === 'ASCENDING' || this.homeState === 'DESCENDING';
      const targetSpeedRatio = isRest ? CONFIG.restWingSpeedRatio : (isClimbing ? 1.55 : 1.0);
      const targetAmpRatio = isRest ? CONFIG.restWingAmplitudeRatio : (isClimbing ? 1.25 : 1.0);
      const smooth = Math.min(1, realDtSec * CONFIG.wingTransitionSmoothing);

      this.wingSpeedScale = lerp(this.wingSpeedScale, targetSpeedRatio, smooth);
      this.wingAmpScale = lerp(this.wingAmpScale, targetAmpRatio, smooth);
      this.wingClock += realDtSec * 14.0 * this.wingSpeedScale;

      const flapAngle = Math.sin(this.wingClock) * 0.62 * this.wingAmpScale;
      if (this.leftWingPivot && this.rightWingPivot) {
        this.leftWingPivot.rotation.y = 0.36 + flapAngle;
        this.rightWingPivot.rotation.y = -0.36 - flapAngle;
      }
    }

    // 色彩、電量亮度、健康度飽和度與屍體淡出不透明度
    const rs = getEffectiveFairyRenderState(this);
    const fadeAlpha = getCorpseFadeOpacity(this);

    if (this.bodyMat && this.headMat) {
      this.bodyMat.color.setRGB(rs.r / 255, rs.g / 255, rs.b / 255);
      this.bodyMat.emissive.setRGB(rs.er / 255, rs.eg / 255, rs.eb / 255);
      this.bodyMat.opacity = 0.84 * fadeAlpha;

      this.headMat.color.setRGB(rs.r / 255, rs.g / 255, rs.b / 255);
      this.headMat.emissive.setRGB(rs.er / 255, rs.eg / 255, rs.eb / 255);
      this.headMat.opacity = 0.92 * fadeAlpha;
    }

    if (this.robeMat) {
      const rl = rs.robeLightMult;
      this.robeMat.color.setRGB(0.84 * rl, 0.87 * rl, 0.92 * rl);
      this.robeMat.opacity = fadeAlpha;
    }

    if (this.plugMat) {
      this.plugMat.opacity = fadeAlpha;
    }

    if (this.wingMat) {
      this.wingMat.color.setRGB(
        lerp(0.55, rs.r / 255, 0.45),
        lerp(0.60, rs.g / 255, 0.45),
        lerp(0.68, rs.b / 255, 0.45)
      );
      this.wingMat.opacity = 0.66 * fadeAlpha;
    }

    // 選中光環
    if (this.selectionRing) {
      this.selectionRing.visible = (this === selectedFairy) && !this.isDead;
    }

    // 誕生垂直光柱動畫
    if (this.birthPillarMesh && this.birthPillarMat) {
      if (this.birthAnimTimer > 0) {
        const u = this.birthAnimTimer / Math.max(0.01, CONFIG.birthAnimSeconds);
        this.birthPillarMesh.visible = true;
        this.birthPillarMat.color.setRGB(
          this.bodyColor.r / 255,
          this.bodyColor.g / 255,
          this.bodyColor.b / 255
        );
        this.birthPillarMat.opacity = Math.sin(u * Math.PI) * 0.55;
      } else {
        this.birthPillarMesh.visible = false;
      }
    }

    // 插入接觸閃光
    if (this.contactFlashMesh && this.contactFlashMat) {
      if (this.contactFlashTimer > 0) {
        const u = this.contactFlashTimer / Math.max(0.01, CONFIG.contactFlashDurationSec);
        this.contactFlashMesh.visible = true;
        this.contactFlashMat.opacity = u * 0.85;
        const s = 1 + (1 - u) * 1.8;
        this.contactFlashMesh.scale.set(s, s, s);
      } else {
        this.contactFlashMesh.visible = false;
      }
    }

    // 待機充電孔溫和脈衝環
    if (this.restPulseRing && this.restPulseMat) {
      if (this.homeState === 'RESTING' && !this.isDead) {
        this.restPulseRing.visible = true;
        const p = (this.restingPulseClock % 1 + 1) % 1;
        this.restPulseRing.position.set(0, 0.4 + p * 4.5, 0);
        const s = 1 + p * 0.9;
        this.restPulseRing.scale.set(s, 1, s);
        this.restPulseMat.opacity = Math.sin(p * Math.PI) * 0.45;
      } else {
        this.restPulseRing.visible = false;
      }
    }
  }
}

// ==================== 場景掛載、初始化兩隻精靈、繁殖生成、社交連線與點擊標記 ====================
export function attachFairySystemToScene(scene) {
  _fairySceneRef = scene;

  // 社交共處範圍淡連線（最多 C(6,2) = 15 條）
  const maxPairs = 20;
  const linePositions = new Float32Array(maxPairs * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setDrawRange(0, 0);

  const lineMat = new THREE.LineBasicMaterial({
    color: 0xf9a8d4,
    transparent: true,
    opacity: CONFIG.socialLineMaxOpacity,
    depthWrite: false
  });
  _socialLinesMesh = new THREE.LineSegments(lineGeo, lineMat);
  scene.add(_socialLinesMesh);

  // 玩家點擊地面導航目標光圈
  const ringGeo = new THREE.RingGeometry(5, 8, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  _clickTargetRing = new THREE.Mesh(ringGeo, ringMat);
  _clickTargetRing.visible = false;
  scene.add(_clickTargetRing);
}

function showGroundClickMarker(pos) {
  if (!_clickTargetRing || !pos) return;
  _clickTargetRing.position.set(pos.x, 0.6, pos.z);
  _clickTargetRing.visible = true;
  _clickTargetFade = 1.0;
}

export function initFairies() {
  for (const old of fairies) {
    old.disposeMesh();
  }
  fairies.length = 0;
  nextFairyId = 1;

  // 初始建立兩隻精靈：#1（原色銀白，桌機 #1）、#2（色相 340°，桌機 #2），桌機 #3~#8 為空
  const f1 = new Fairy({
    id: nextFairyId++,
    homeDeskId: 1,
    initialHue: null,
    parentIds: [],
    isMutant: false
  });
  const f2 = new Fairy({
    id: nextFairyId++,
    homeDeskId: 2,
    initialHue: CONFIG.secondFairyHue,
    parentIds: [],
    isMutant: false
  });

  fairies.push(f1, f2);
  selectedFairy = f1;

  const dayN = formatLogDayLabel(0);
  logDeskEvent(1, 'BIRTH', `第 ${dayN} 日，在此誕生，初代誕生，原色銀白`);
  logDeskEvent(2, 'BIRTH', `第 ${dayN} 日，在此誕生，初代誕生，色相 ${CONFIG.secondFairyHue}°`);

  return fairies;
}

export function spawnOffspringFairy(emptyDesk, genetics) {
  if (!emptyDesk) return null;
  const babyId = nextFairyId++;
  emptyDesk.ownerId = babyId;

  const baby = new Fairy({
    id: babyId,
    homeDeskId: emptyDesk.id,
    initialHue: genetics.hue,
    parentIds: genetics.parentIds,
    isMutant: genetics.isMutant,
    playBirthAnim: true
  });
  fairies.push(baby);
  prepareDeskMemoryForNewOwner(emptyDesk, baby, fairies);
  return baby;
}

export function handleFairyRemoved(removedFairy) {
  if (removedFairy) {
    removedFairy.disposeMesh();
  }
  if (selectedFairy === removedFairy) {
    selectedFairy = fairies[0] || null;
  }
}

export function getFairyPickMeshes() {
  return fairies.filter(f => f.hitMesh).map(f => f.hitMesh);
}

export function updateSocialBondLinesAndMarkers(realDtSec) {
  if (_clickTargetRing && _clickTargetRing.visible) {
    _clickTargetFade = Math.max(0, _clickTargetFade - realDtSec * 0.9);
    _clickTargetRing.material.opacity = _clickTargetFade * 0.75;
    const s = 1 + (1 - _clickTargetFade) * 0.7;
    _clickTargetRing.scale.set(s, 1, s);
    if (_clickTargetFade <= 0.01) {
      _clickTargetRing.visible = false;
    }
  }

  if (!_socialLinesMesh) return;
  if (isFairyHidden || fairies.length < 2) {
    _socialLinesMesh.geometry.setDrawRange(0, 0);
    return;
  }

  const attr = _socialLinesMesh.geometry.getAttribute('position');
  const arr = attr.array;
  let vertexCount = 0;

  for (let i = 0; i < fairies.length; i++) {
    for (let j = i + 1; j < fairies.length; j++) {
      const a = fairies[i];
      const b = fairies[j];
      if (areFairiesInSocialRange(a, b, isFairyHidden)) {
        const base = vertexCount * 3;
        if (base + 5 < arr.length) {
          arr[base]     = a.pos.x;
          arr[base + 1] = a.pos.y + 5.8;
          arr[base + 2] = a.pos.z;
          arr[base + 3] = b.pos.x;
          arr[base + 4] = b.pos.y + 5.8;
          arr[base + 5] = b.pos.z;
          vertexCount += 2;
        }
      }
    }
  }

  attr.needsUpdate = true;
  _socialLinesMesh.geometry.setDrawRange(0, vertexCount);
}
