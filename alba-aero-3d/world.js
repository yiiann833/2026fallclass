// ==================== world.js：3D 灰盒場景、分區查詢、8 台桌機、日夜光影與 20cm A* 導航格 ====================
import * as THREE from 'three';
import { constrain, lerp, random, projectWorldToScreen } from './shim.js';
import { CONFIG, getDayNightPhase, isPhaseDaytime } from './rules.js';

// ==================== 8 台桌機世界座標唯一定義處 ====================
const DESK_LAYOUT_TABLE = {
  // 大廳（x: -280 ~ +280, z: -800 ~ 0）：4 台
  1: { x: -140, y: 0, z: -580, zone: '大廳' },
  2: { x:  140, y: 0, z: -580, zone: '大廳' },
  3: { x: -140, y: 0, z: -220, zone: '大廳' },
  4: { x:  140, y: 0, z: -220, zone: '大廳' },
  // 辦公室 A（x: -600 ~ -280, z: -800 ~ 0）：2 台
  5: { x: -440, y: 0, z: -620, zone: '辦公室 A' },
  6: { x: -440, y: 0, z: -220, zone: '辦公室 A' },
  // 辦公室 B（x: +280 ~ +600, z: -800 ~ 0）：2 台
  7: { x:  440, y: 0, z: -620, zone: '辦公室 B' },
  8: { x:  440, y: 0, z: -220, zone: '辦公室 B' }
};

// 門洞清單（皆為 100 公分寬通道，供導航驗證與距離時間表統計）
export const DOORWAYS = [
  { id: 'door_A_hall', label: '辦公室A↔大廳門', x: -280, z: -410, minX: -290, maxX: -270, minZ: -460, maxZ: -360 },
  { id: 'door_B_hall', label: '辦公室B↔大廳門', x:  280, z: -410, minX:  270, maxX:  290, minZ: -460, maxZ: -360 },
  { id: 'door_A_terrace', label: '辦公室A→露台門', x: -450, z: 0, minX: -500, maxX: -400, minZ: -10, maxZ: 10 },
  { id: 'door_hall_terrace', label: '大廳→露台門', x: 0, z: 0, minX: -50, maxX: 50, minZ: -10, maxZ: 10 },
  { id: 'door_B_terrace', label: '辦公室B→露台門', x: 450, z: 0, minX: 400, maxX: 500, minZ: -10, maxZ: 10 }
];

export const TERRACE_CENTER = { x: 0, y: 0, z: 250 };

/**
 * 桌機世界座標唯一換算函式（其他檔案不得自行計算桌機位置）
 */
export function getDeskWorldPosition(deskId) {
  const entry = DESK_LAYOUT_TABLE[Number(deskId)] || DESK_LAYOUT_TABLE[1];
  return { x: entry.x, y: entry.y, z: entry.z };
}

/**
 * 依桌機編號回傳主機頂部 USB 孔的 3D 世界座標（y = 桌面 75 + 主機 40 = 115 公分）
 */
export function getUsbPosition(deskId) {
  const dp = getDeskWorldPosition(deskId);
  return {
    x: dp.x,
    y: dp.y + CONFIG.deskTableHeight + CONFIG.deskTowerHeight,
    z: dp.z + 10
  };
}

/**
 * 依桌機編號回傳桌機正前方 30 公分的地面導航目標點（y = 0）
 */
export function getDeskFrontGroundPosition(deskId) {
  const dp = getDeskWorldPosition(deskId);
  return {
    x: dp.x,
    y: 0,
    z: dp.z + CONFIG.deskTableDepth * 0.5 + CONFIG.deskFrontStopOffsetCm
  };
}

// ==================== 分區查詢（集中於 world.js） ====================
export function isOutdoor(pos) {
  if (!pos) return false;
  return (
    pos.x >= -CONFIG.terraceWidth * 0.5 &&
    pos.x <= CONFIG.terraceWidth * 0.5 &&
    pos.z > 0 &&
    pos.z <= CONFIG.terraceDepth
  );
}

export function isIndoor(pos) {
  if (!pos) return false;
  return (
    pos.x >= -CONFIG.indoorWidth * 0.5 &&
    pos.x <= CONFIG.indoorWidth * 0.5 &&
    pos.z >= -CONFIG.indoorDepth &&
    pos.z <= 0
  );
}

export function getZoneName(pos) {
  if (!pos) return '未知';
  if (pos.z > 0) return '露台';
  if (pos.x < CONFIG.hallMinX) return '辦公室 A';
  if (pos.x > CONFIG.hallMaxX) return '辦公室 B';
  return '大廳';
}

// ==================== Desk 類別與全域 desks 陣列 ====================
export const desks = [];

export class Desk {
  constructor(cfg) {
    this.id = cfg.id;
    this.zone = cfg.zone;
    this.slot = cfg.slot;
    this.ownerId = cfg.ownerId !== undefined ? cfg.ownerId : null;
    this.previousOwners = [];
    this.deskState = 'OK';
    this.stateDaysElapsed = 0;
    this.lastRollDay = 0;
    this.replaceFlashTimer = 0;
    this.memoryLog = [];
    this.pendingDecision = false;
    this.decisionTimerSec = 0;

    this.group = null;
    this.ledMesh = null;
    this.ledMat = null;
    this.usbPortMesh = null;
    this.applyPulseMesh = null;
    this.applyPulseMat = null;
    this.pickMeshes = [];
  }

  buildMesh() {
    const pos = getDeskWorldPosition(this.id);
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    group.userData.deskId = this.id;

    const tw = CONFIG.deskTableWidth;
    const td = CONFIG.deskTableDepth;
    const th = CONFIG.deskTableHeight;

    // 桌面與四腳支援結構（維持純色方塊灰盒，方便看穿下方地面與空間尺度）
    const topThickness = 6;
    const topGeo = new THREE.BoxGeometry(tw, topThickness, td);
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.82,
      metalness: 0.08
    });
    const topMesh = new THREE.Mesh(topGeo, tableMat);
    topMesh.position.set(0, th - topThickness * 0.5, 0);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    topMesh.userData.deskId = this.id;
    group.add(topMesh);

    // 桌體主方塊底座（略內縮讓灰盒層次清晰，整張桌子仍為不可通行障礙）
    const baseGeo = new THREE.BoxGeometry(tw - 8, th - topThickness, td - 8);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.88,
      metalness: 0.05
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, (th - topThickness) * 0.5, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    baseMesh.userData.deskId = this.id;
    group.add(baseMesh);

    // 桌機主機純色方塊（高 40 公分，置於桌面 y = 75 之上，頂部 y = 115）
    const pcW = CONFIG.deskTowerWidth;
    const pcH = CONFIG.deskTowerHeight;
    const pcD = CONFIG.deskTowerDepth;
    const towerGeo = new THREE.BoxGeometry(pcW, pcH, pcD);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.22
    });
    const towerMesh = new THREE.Mesh(towerGeo, towerMat);
    towerMesh.position.set(0, th + pcH * 0.5, 4);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    towerMesh.userData.deskId = this.id;
    group.add(towerMesh);

    // 主機頂部 USB 插槽標記（對應 getUsbPosition: x=0, y=115, z=+10）
    const usbSlotGeo = new THREE.BoxGeometry(4.2, 1.0, 2.6);
    const usbSlotMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.6
    });
    const usbMesh = new THREE.Mesh(usbSlotGeo, usbSlotMat);
    usbMesh.position.set(0, th + pcH + 0.3, 10);
    usbMesh.userData.deskId = this.id;
    group.add(usbMesh);
    this.usbPortMesh = usbMesh;

    // USB 孔旁狀態小指示燈（OK 常亮綠燈、FAULTY 0.8s 紅燈閃爍、DESTROYED 熄滅、換硬碟閃白光）
    const ledGeo = new THREE.SphereGeometry(1.3, 12, 12);
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x34d399,
      emissiveIntensity: 1.4,
      roughness: 0.2
    });
    const ledMesh = new THREE.Mesh(ledGeo, ledMat);
    ledMesh.position.set(4.5, th + pcH + 0.8, 10);
    ledMesh.userData.deskId = this.id;
    group.add(ledMesh);
    this.ledMesh = ledMesh;
    this.ledMat = ledMat;

    // 繁殖申請中（APPLYING）的 USB 脈衝光環
    const pulseGeo = new THREE.RingGeometry(2.5, 5.5, 24);
    pulseGeo.rotateX(-Math.PI / 2);
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
    pulseMesh.position.set(0, th + pcH + 1.1, 10);
    pulseMesh.visible = false;
    group.add(pulseMesh);
    this.applyPulseMesh = pulseMesh;
    this.applyPulseMat = pulseMat;

    this.group = group;
    this.pickMeshes = [topMesh, baseMesh, towerMesh, usbMesh];
    return group;
  }

  updateVisuals(realElapsedSec, ownerBodyColor, applyPulseProgress) {
    if (!this.ledMat) return;

    if (this.replaceFlashTimer > 0) {
      this.ledMat.color.setHex(0xffffff);
      this.ledMat.emissive.setHex(0xffffff);
      this.ledMat.emissiveIntensity = 3.0;
    } else if (this.deskState === 'OK') {
      this.ledMat.color.setHex(0x34d399);
      this.ledMat.emissive.setHex(0x34d399);
      this.ledMat.emissiveIntensity = 1.35;
    } else if (this.deskState === 'FAULTY') {
      const period = CONFIG.deskFaultBlinkPeriodSec || 0.8;
      const blinkOn = (realElapsedSec % period) < period * 0.5;
      if (blinkOn) {
        this.ledMat.color.setHex(0xef4444);
        this.ledMat.emissive.setHex(0xef4444);
        this.ledMat.emissiveIntensity = 2.4;
      } else {
        this.ledMat.color.setHex(0x450a0a);
        this.ledMat.emissive.setHex(0x450a0a);
        this.ledMat.emissiveIntensity = 0.15;
      }
    } else {
      // DESTROYED：指示燈熄滅
      this.ledMat.color.setHex(0x1e293b);
      this.ledMat.emissive.setHex(0x000000);
      this.ledMat.emissiveIntensity = 0.0;
    }

    // 繁殖申請中脈衝光
    if (this.applyPulseMesh && this.applyPulseMat) {
      if (applyPulseProgress >= 0 && applyPulseProgress <= 1 && ownerBodyColor) {
        this.applyPulseMesh.visible = true;
        const s = 1 + applyPulseProgress * 4.5;
        this.applyPulseMesh.scale.set(s, 1, s);
        this.applyPulseMat.color.setRGB(
          ownerBodyColor.r / 255,
          ownerBodyColor.g / 255,
          ownerBodyColor.b / 255
        );
        this.applyPulseMat.opacity = Math.sin(applyPulseProgress * Math.PI) * 0.85;
      } else {
        this.applyPulseMesh.visible = false;
      }
    }
  }
}

export function initDesks() {
  desks.length = 0;
  for (const cfg of CONFIG.desks) {
    desks.push(new Desk(cfg));
  }
  return desks;
}

export function getDeskById(deskId) {
  return desks.find(d => d.id === Number(deskId)) || desks[0] || null;
}

export function getDeskScreenPosition(deskId, camera, viewportWidth, viewportHeight) {
  const usb = getUsbPosition(deskId);
  return projectWorldToScreen(
    { x: usb.x, y: usb.y + 12, z: usb.z },
    camera,
    viewportWidth,
    viewportHeight
  );
}

// ==================== 牆體與障礙幾何定義（同時供 Three.js 灰盒建模與 A* 導航格使用） ====================
function buildWallBoxes() {
  const H = CONFIG.wallHeight;         // 300
  const T = CONFIG.wallThickness;      // 20
  const doorH = CONFIG.doorHeight;     // 220
  const lintelH = H - doorH;           // 80
  const lintelY = doorH + lintelH * 0.5;
  const boxes = [];

  // 輔助新增牆段：groundObstacle=true 代表阻擋地面行走；門楣 lintel 為 false 不擋導航
  function addWall(minX, maxX, minZ, maxZ, minY, maxY, groundObstacle) {
    boxes.push({ minX, maxX, minZ, maxZ, minY, maxY, groundObstacle });
  }

  // 1. 北外牆 z = -800（x: -610 ~ +610）
  addWall(-610, 610, -810, -790, 0, H, true);
  // 2. 西外牆 x = -600（z: -800 ~ 0）
  addWall(-610, -590, -800, 0, 0, H, true);
  // 3. 東外牆 x = +600（z: -800 ~ 0）
  addWall(590, 610, -800, 0, 0, H, true);

  // 4. 室內西隔間牆 x = -280（門洞 z: -460 ~ -360，寬 100）
  addWall(-290, -270, -800, -460, 0, H, true);
  addWall(-290, -270, -360, 0, 0, H, true);
  addWall(-290, -270, -460, -360, doorH, H, false); // 門楣

  // 5. 室內東隔間牆 x = +280（門洞 z: -460 ~ -360，寬 100）
  addWall(270, 290, -800, -460, 0, H, true);
  addWall(270, 290, -360, 0, 0, H, true);
  addWall(270, 290, -460, -360, doorH, H, false);   // 門楣

  // 6. 南牆 z = 0（三扇 100cm 門通往露台：[-500,-400]、[-50,+50]、[+400,+500]）
  addWall(-600, -500, -10, 10, 0, H, true);
  addWall(-400, -50,  -10, 10, 0, H, true);
  addWall(50,   400,  -10, 10, 0, H, true);
  addWall(500,  600,  -10, 10, 0, H, true);
  // 南牆三扇門的門楣
  addWall(-500, -400, -10, 10, doorH, H, false);
  addWall(-50,  50,   -10, 10, doorH, H, false);
  addWall(400,  500,  -10, 10, doorH, H, false);

  // 7. 露台外圍矮欄杆（高 45 公分，防止走出露台邊界，不遮擋陽光）
  addWall(-610, -595, 0, 505, 0, 45, true);
  addWall(595,  610,  0, 505, 0, 45, true);
  addWall(-610, 610,  495, 510, 0, 45, true);

  return boxes;
}

// ==================== 20 公分 A* 導航格（NavGrid） ====================
export class NavGrid {
  constructor() {
    this.cellSize = CONFIG.navCellSize; // 20 cm
    this.minX = -CONFIG.indoorWidth * 0.5;   // -600
    this.maxX = CONFIG.indoorWidth * 0.5;    // +600
    this.minZ = -CONFIG.indoorDepth;         // -800
    this.maxZ = CONFIG.terraceDepth;         // +500
    this.cols = Math.round((this.maxX - this.minX) / this.cellSize); // 60
    this.rows = Math.round((this.maxZ - this.minZ) / this.cellSize); // 65
    this.walkable = new Uint8Array(this.cols * this.rows);
    this.obstacleBoxes = [];
    this.rebuild();
  }

  rebuild() {
    const pad = CONFIG.obstaclePaddingCm;
    this.obstacleBoxes = [];

    // 地面牆體障礙
    for (const w of buildWallBoxes()) {
      if (!w.groundObstacle) continue;
      this.obstacleBoxes.push({
        minX: w.minX - pad,
        maxX: w.maxX + pad,
        minZ: w.minZ - pad,
        maxZ: w.maxZ + pad
      });
    }

    // 8 張桌子障礙
    const halfW = CONFIG.deskTableWidth * 0.5 + pad;
    const halfD = CONFIG.deskTableDepth * 0.5 + pad;
    for (const cfg of CONFIG.desks) {
      const dp = getDeskWorldPosition(cfg.id);
      this.obstacleBoxes.push({
        minX: dp.x - halfW,
        maxX: dp.x + halfW,
        minZ: dp.z - halfD,
        maxZ: dp.z + halfD
      });
    }

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const { x, z } = this.cellToWorld(c, r);
        this.walkable[r * this.cols + c] = this.isPointBlocked(x, z) ? 0 : 1;
      }
    }
  }

  isPointBlocked(x, z) {
    if (x < this.minX + 6 || x > this.maxX - 6 || z < this.minZ + 6 || z > this.maxZ - 6) {
      return true;
    }
    for (const b of this.obstacleBoxes) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        return true;
      }
    }
    return false;
  }

  worldToCell(x, z) {
    const c = constrain(Math.floor((x - this.minX) / this.cellSize), 0, this.cols - 1);
    const r = constrain(Math.floor((z - this.minZ) / this.cellSize), 0, this.rows - 1);
    return { c, r };
  }

  cellToWorld(c, r) {
    return {
      x: this.minX + (c + 0.5) * this.cellSize,
      y: 0,
      z: this.minZ + (r + 0.5) * this.cellSize
    };
  }

  isWalkableCell(c, r) {
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    return this.walkable[r * this.cols + c] === 1;
  }

  /**
   * 目標點若在障礙內，以 BFS 退到最近可走格
   */
  findNearestWalkableCell(startC, startR) {
    if (this.isWalkableCell(startC, startR)) return { c: startC, r: startR };

    const visited = new Uint8Array(this.cols * this.rows);
    const queue = [{ c: startC, r: startR }];
    visited[startR * this.cols + startC] = 1;
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [1, -1], [-1, 1], [-1, -1]
    ];

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      if (this.isWalkableCell(curr.c, curr.r)) {
        return curr;
      }
      for (const [dc, dr] of dirs) {
        const nc = curr.c + dc;
        const nr = curr.r + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const idx = nr * this.cols + nc;
        if (!visited[idx]) {
          visited[idx] = 1;
          queue.push({ c: nc, r: nr });
        }
      }
    }
    return { c: startC, r: startR };
  }

  /**
   * 八方向 A* 尋路（禁止斜角穿牆角），回傳世界座標節點陣列 [{x, y:0, z}, ...]
   */
  findPath(startPos, targetPos) {
    const rawStart = this.worldToCell(startPos.x, startPos.z);
    const rawGoal = this.worldToCell(targetPos.x, targetPos.z);
    const start = this.findNearestWalkableCell(rawStart.c, rawStart.r);
    const goal = this.findNearestWalkableCell(rawGoal.c, rawGoal.r);

    const exactTargetWalkable = !this.isPointBlocked(targetPos.x, targetPos.z);
    const finalPoint = exactTargetWalkable
      ? { x: targetPos.x, y: 0, z: targetPos.z }
      : this.cellToWorld(goal.c, goal.r);

    if (start.c === goal.c && start.r === goal.r) {
      return [finalPoint];
    }

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total);
    const fScore = new Float32Array(total);
    const cameFrom = new Int32Array(total);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    gScore.fill(Infinity);
    fScore.fill(Infinity);
    cameFrom.fill(-1);

    const startIdx = start.r * this.cols + start.c;
    const goalIdx = goal.r * this.cols + goal.c;

    const octileHeuristic = (c, r) => {
      const dx = Math.abs(c - goal.c);
      const dz = Math.abs(r - goal.r);
      const diag = Math.min(dx, dz);
      return (diag * Math.SQRT2 + (Math.max(dx, dz) - diag)) * this.cellSize;
    };

    gScore[startIdx] = 0;
    fScore[startIdx] = octileHeuristic(start.c, start.r);
    const openList = [startIdx];
    inOpen[startIdx] = 1;

    const neighbors = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
    ];

    while (openList.length > 0) {
      let bestPos = 0;
      let current = openList[0];
      let bestF = fScore[current];
      for (let i = 1; i < openList.length; i++) {
        const cand = openList[i];
        if (fScore[cand] < bestF) {
          bestF = fScore[cand];
          current = cand;
          bestPos = i;
        }
      }

      if (current === goalIdx) {
        const path = [];
        let cur = goalIdx;
        while (cur !== -1 && cur !== startIdx) {
          const r = Math.floor(cur / this.cols);
          const c = cur % this.cols;
          path.push(this.cellToWorld(c, r));
          cur = cameFrom[cur];
        }
        path.reverse();
        if (path.length > 0) {
          path[path.length - 1] = finalPoint;
        } else {
          path.push(finalPoint);
        }
        return path;
      }

      openList[bestPos] = openList[openList.length - 1];
      openList.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      const curR = Math.floor(current / this.cols);
      const curC = current % this.cols;

      for (const [dc, dr, costFactor] of neighbors) {
        const nc = curC + dc;
        const nr = curR + dr;
        if (!this.isWalkableCell(nc, nr)) continue;

        // 對角移動時，兩側正交格也必須可走，防止穿過牆角或桌角
        if (dc !== 0 && dr !== 0) {
          if (!this.isWalkableCell(curC + dc, curR) || !this.isWalkableCell(curC, curR + dr)) {
            continue;
          }
        }

        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;

        const tentativeG = gScore[current] + costFactor * this.cellSize;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + octileHeuristic(nc, nr);
          if (!inOpen[nIdx]) {
            openList.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    return [finalPoint];
  }

  /**
   * 計算路徑總長度（公分）
   */
  computePathLength(startPos, waypoints) {
    if (!waypoints || waypoints.length === 0) return 0;
    let total = 0;
    let prev = startPos;
    for (const wp of waypoints) {
      total += Math.hypot(wp.x - prev.x, wp.z - prev.z);
      prev = wp;
    }
    return total;
  }

  /**
   * WASD 即時地面移動碰撞滑動解算
   */
  resolveWalkableMove(currPos, nextX, nextZ) {
    if (!this.isPointBlocked(nextX, nextZ)) {
      return { x: nextX, z: nextZ };
    }
    if (!this.isPointBlocked(nextX, currPos.z)) {
      return { x: nextX, z: currPos.z };
    }
    if (!this.isPointBlocked(currPos.x, nextZ)) {
      return { x: currPos.x, z: nextZ };
    }
    return { x: currPos.x, z: currPos.z };
  }

  /**
   * 取得指定區域內的隨機可走地面點
   */
  getRandomWalkablePointInZone(zoneName = null) {
    let minX = -560, maxX = 560, minZ = -760, maxZ = 460;
    if (zoneName === '大廳') {
      minX = -240; maxX = 240; minZ = -750; maxZ = -40;
    } else if (zoneName === '辦公室 A') {
      minX = -560; maxX = -315; minZ = -750; maxZ = -40;
    } else if (zoneName === '辦公室 B') {
      minX = 315; maxX = 560; minZ = -750; maxZ = -40;
    } else if (zoneName === '露台') {
      minX = -540; maxX = 540; minZ = 45; maxZ = 455;
    } else if (zoneName === '大廳社交區') {
      // 位於大廳中央寬敞公共區，讓完成充電回室內的精靈自然相遇累積共處時數
      minX = -26; maxX = 26; minZ = -435; maxZ = -385;
    }

    for (let attempt = 0; attempt < 60; attempt++) {
      const rx = random(minX, maxX);
      const rz = random(minZ, maxZ);
      if (!this.isPointBlocked(rx, rz)) {
        return { x: rx, y: 0, z: rz };
      }
    }
    const cell = this.worldToCell((minX + maxX) * 0.5, (minZ + maxZ) * 0.5);
    const safe = this.findNearestWalkableCell(cell.c, cell.r);
    return this.cellToWorld(safe.c, safe.r);
  }
}

export const navGrid = new NavGrid();

// ==================== Three.js 灰盒場景、日夜天空光影、室內常亮燈與路燈 ====================
const worldSceneRefs = {
  scene: null,
  groundPickMeshes: [],
  deskPickMeshes: [],
  sunLight: null,
  hemiLight: null,
  outdoorAmbient: null,
  streetLights: [],
  streetBulbMats: [],
  navDebugGroup: null,
  skyDayColor: new THREE.Color(0x8ec5fc),
  skyDuskColor: new THREE.Color(0xe08e79),
  skyNightColor: new THREE.Color(0x090e1a),
  currentSkyColor: new THREE.Color(0x8ec5fc)
};

export function buildWorldScene(scene) {
  worldSceneRefs.scene = scene;
  worldSceneRefs.groundPickMeshes = [];
  worldSceneRefs.deskPickMeshes = [];
  worldSceneRefs.streetLights = [];
  worldSceneRefs.streetBulbMats = [];

  scene.background = worldSceneRefs.currentSkyColor.clone();

  // --- 地面分區純色方塊（供點擊地面導航 Raycaster 拾取） ---
  function createFloorSlab(w, d, cx, cz, hexColor, zoneLabel) {
    const geo = new THREE.BoxGeometry(w, 8, d);
    const mat = new THREE.MeshStandardMaterial({
      color: hexColor,
      roughness: 0.92,
      metalness: 0.02
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, -4, cz);
    mesh.receiveShadow = true;
    mesh.userData.isGround = true;
    mesh.userData.zoneLabel = zoneLabel;
    scene.add(mesh);
    worldSceneRefs.groundPickMeshes.push(mesh);
    return mesh;
  }

  // 辦公室 A、大廳、辦公室 B、南側戶外露台
  createFloorSlab(320, 800, -440, -400, 0x263244, '辦公室 A');
  createFloorSlab(560, 800,    0, -400, 0x2d3b4e, '大廳');
  createFloorSlab(320, 800,  440, -400, 0x263244, '辦公室 B');
  createFloorSlab(1200, 500,   0,  250, 0x6b7c6e, '露台');

  // 區域地標邊線，讓分區邊界一眼可辨
  const floorGrid = new THREE.GridHelper(2400, 24, 0x1e293b, 0x162032);
  floorGrid.position.set(0, -3.9, -150);
  scene.add(floorGrid);

  // --- 牆體灰盒（牆高 300，門洞 100×220，露台矮圍欄 45） ---
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.86,
    metalness: 0.05
  });
  const railingMat = new THREE.MeshStandardMaterial({
    color: 0x52606d,
    roughness: 0.85,
    metalness: 0.1
  });

  for (const w of buildWallBoxes()) {
    const sx = w.maxX - w.minX;
    const sy = w.maxY - w.minY;
    const sz = w.maxZ - w.minZ;
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const isRailing = sy <= 60;
    const mesh = new THREE.Mesh(geo, isRailing ? railingMat : wallMat);
    mesh.position.set(
      (w.minX + w.maxX) * 0.5,
      (w.minY + w.maxY) * 0.5,
      (w.minZ + w.maxZ) * 0.5
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // --- 室內單向遮陽屋頂（法線朝下：上方視角與俯視全景自動剔除不擋視線，但對太陽投射真實陰影使室內無陽光） ---
  const roofGeo = new THREE.PlaneGeometry(CONFIG.indoorWidth + 20, CONFIG.indoorDepth + 20);
  roofGeo.rotateX(Math.PI / 2); // 法線朝 -y
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.95,
    side: THREE.FrontSide,
    shadowSide: THREE.DoubleSide
  });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, CONFIG.wallHeight, -CONFIG.indoorDepth * 0.5);
  roofMesh.castShadow = true;
  scene.add(roofMesh);

  // --- 建立 8 台桌機模型 ---
  if (desks.length === 0) initDesks();
  for (const desk of desks) {
    const grp = desk.buildMesh();
    scene.add(grp);
    worldSceneRefs.deskPickMeshes.push(...desk.pickMeshes);
  }

  // --- 光源配置 ---
  // 1. 基礎微弱環境光（夜晚戶外微弱環境光保底）
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.35);
  scene.add(hemiLight);
  worldSceneRefs.hemiLight = hemiLight;

  // 2. 白天戶外太陽方向光（隨日夜相位移動，投射陰影至無屋頂露台）
  const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.8);
  sunLight.position.set(300, 750, 480);
  sunLight.target.position.set(0, 0, -100);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 100;
  sunLight.shadow.camera.far = 2400;
  sunLight.shadow.camera.left = -780;
  sunLight.shadow.camera.right = 780;
  sunLight.shadow.camera.top = 750;
  sunLight.shadow.camera.bottom = -900;
  sunLight.shadow.bias = -0.0006;
  scene.add(sunLight);
  scene.add(sunLight.target);
  worldSceneRefs.sunLight = sunLight;

  // 3. 室內天花板燈常亮（大廳 2 盞、辦公室 A 2 盞、辦公室 B 2 盞，日夜恆亮）
  const ceilingFixturePositions = [
    { x: 0,    z: -600, intensity: 1.55, distance: 760 },
    { x: 0,    z: -210, intensity: 1.55, distance: 760 },
    { x: -440, z: -600, intensity: 1.25, distance: 580 },
    { x: -440, z: -210, intensity: 1.25, distance: 580 },
    { x:  440, z: -600, intensity: 1.25, distance: 580 },
    { x:  440, z: -210, intensity: 1.25, distance: 580 }
  ];
  const ceilingPanelMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  for (const cp of ceilingFixturePositions) {
    const pLight = new THREE.PointLight(0xfffbeb, cp.intensity, cp.distance, 1.15);
    pLight.position.set(cp.x, CONFIG.wallHeight - 16, cp.z);
    scene.add(pLight);

    const fixture = new THREE.Mesh(new THREE.BoxGeometry(36, 3, 14), ceilingPanelMat);
    fixture.position.set(cp.x, CONFIG.wallHeight - 4, cp.z);
    scene.add(fixture);
  }

  // 4. 露台路燈（夜晚點亮，白天關閉；設在露台邊緣不影響中央活動）
  const streetLampCoords = [
    { x: -565, z: 240 },
    { x:    0, z: 478 },
    { x:  565, z: 240 }
  ];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  for (const sl of streetLampCoords) {
    const lampGroup = new THREE.Group();
    lampGroup.position.set(sl.x, 0, sl.z);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.2, 165, 8), postMat);
    post.position.set(0, 82.5, 0);
    post.castShadow = true;
    lampGroup.add(post);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.1
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), bulbMat);
    bulb.position.set(0, 167, 0);
    lampGroup.add(bulb);

    const sLight = new THREE.PointLight(0xffd27d, 0, 560, 1.25);
    sLight.position.set(0, 160, 0);
    lampGroup.add(sLight);

    scene.add(lampGroup);
    worldSceneRefs.streetLights.push(sLight);
    worldSceneRefs.streetBulbMats.push(bulbMat);
  }

  // --- 導航格視覺化除錯層（預設隱藏，可由除錯面板切換） ---
  buildNavGridDebugMesh(scene);

  return worldSceneRefs;
}

function buildNavGridDebugMesh(scene) {
  const group = new THREE.Group();
  group.visible = false;

  let walkableCount = 0;
  let blockedCount = 0;
  for (let i = 0; i < navGrid.walkable.length; i++) {
    if (navGrid.walkable[i] === 1) walkableCount++;
    else blockedCount++;
  }

  const tileGeo = new THREE.PlaneGeometry(navGrid.cellSize * 0.84, navGrid.cellSize * 0.84);
  tileGeo.rotateX(-Math.PI / 2);

  const walkMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  const blockMat = new THREE.MeshBasicMaterial({
    color: 0xf87171,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });

  const walkInst = new THREE.InstancedMesh(tileGeo, walkMat, Math.max(1, walkableCount));
  const blockInst = new THREE.InstancedMesh(tileGeo, blockMat, Math.max(1, blockedCount));
  const dummy = new THREE.Object3D();

  let wIdx = 0;
  let bIdx = 0;
  for (let r = 0; r < navGrid.rows; r++) {
    for (let c = 0; c < navGrid.cols; c++) {
      const p = navGrid.cellToWorld(c, r);
      dummy.position.set(p.x, 0.8, p.z);
      dummy.updateMatrix();
      if (navGrid.isWalkableCell(c, r)) {
        walkInst.setMatrixAt(wIdx++, dummy.matrix);
      } else {
        blockInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
  }
  walkInst.instanceMatrix.needsUpdate = true;
  blockInst.instanceMatrix.needsUpdate = true;

  group.add(walkInst);
  group.add(blockInst);
  scene.add(group);
  worldSceneRefs.navDebugGroup = group;
}

export function setNavGridDebugVisible(visible) {
  if (worldSceneRefs.navDebugGroup) {
    worldSceneRefs.navDebugGroup.visible = Boolean(visible);
  }
}

export function getGroundPickMeshes() {
  return worldSceneRefs.groundPickMeshes;
}

export function getDeskPickMeshes() {
  return worldSceneRefs.deskPickMeshes;
}

/**
 * 每幀依日夜相位更新太陽位置、天空色、路燈與 8 台桌機狀態指示燈
 */
export function updateWorldVisuals(realElapsedSec, fairyList, getApplyingPulseProgressFn) {
  const phase = getDayNightPhase();
  const dayFrac = CONFIG.dayFraction;
  const daytime = isPhaseDaytime();

  if (worldSceneRefs.sunLight && worldSceneRefs.hemiLight && worldSceneRefs.scene) {
    if (daytime) {
      // u: 0 (日出) -> 0.5 (正午) -> 1 (日落)
      const u = constrain(phase / dayFrac, 0, 1);
      const sunAngle = u * Math.PI;
      const sunX = Math.cos(sunAngle) * 760;
      const sunY = Math.max(95, Math.sin(sunAngle) * 860);
      const sunZ = 420 + Math.sin(sunAngle) * 180;
      worldSceneRefs.sunLight.position.set(sunX, sunY, sunZ);

      const archStrength = Math.sin(sunAngle);
      worldSceneRefs.sunLight.intensity = lerp(0.45, 2.05, Math.pow(archStrength, 0.65));
      worldSceneRefs.hemiLight.intensity = lerp(0.28, 0.56, archStrength);

      // 天空色隨白天相位變化（清晨／黃昏偏暖橘，正午晴藍）
      const edgeFactor = 1 - Math.sin(sunAngle);
      worldSceneRefs.currentSkyColor
        .copy(worldSceneRefs.skyDayColor)
        .lerp(worldSceneRefs.skyDuskColor, Math.pow(edgeFactor, 2.2) * 0.78);
      worldSceneRefs.scene.background.copy(worldSceneRefs.currentSkyColor);

      for (let i = 0; i < worldSceneRefs.streetLights.length; i++) {
        worldSceneRefs.streetLights[i].intensity = 0;
        worldSceneRefs.streetBulbMats[i].emissiveIntensity = 0.08;
      }
    } else {
      // 夜晚：關閉太陽方向光，降低戶外環境光，點亮露台路燈
      const nightU = constrain((phase - dayFrac) / Math.max(0.001, 1 - dayFrac), 0, 1);
      const duskFade = nightU < 0.12 ? 1 - nightU / 0.12 : (nightU > 0.88 ? (nightU - 0.88) / 0.12 : 0);

      worldSceneRefs.sunLight.intensity = 0;
      worldSceneRefs.hemiLight.intensity = 0.16;
      worldSceneRefs.currentSkyColor
        .copy(worldSceneRefs.skyNightColor)
        .lerp(worldSceneRefs.skyDuskColor, duskFade * 0.25);
      worldSceneRefs.scene.background.copy(worldSceneRefs.currentSkyColor);

      for (let i = 0; i < worldSceneRefs.streetLights.length; i++) {
        worldSceneRefs.streetLights[i].intensity = 1.65;
        worldSceneRefs.streetBulbMats[i].emissiveIntensity = 2.2;
      }
    }
  }

  // 更新每台桌機指示燈與繁殖申請脈衝光
  for (const desk of desks) {
    let ownerColor = null;
    let pulseProgress = -1;
    if (desk.ownerId !== null && Array.isArray(fairyList)) {
      const owner = fairyList.find(f => f.id === desk.ownerId);
      if (owner) {
        ownerColor = owner.bodyColor;
        if (typeof getApplyingPulseProgressFn === 'function') {
          pulseProgress = getApplyingPulseProgressFn(owner);
        }
      }
    }
    desk.updateVisuals(realElapsedSec, ownerColor, pulseProgress);
  }
}

// ==================== 空間距離與時間量測輔助（供啟動驗證與報表使用） ====================
export function computeSpatialTimingReport() {
  const moveSpeed = CONFIG.moveSpeed;   // 90 cm/s
  const climbSpeed = CONFIG.climbSpeed; // 40 cm/s

  const deskRows = desks.map(desk => {
    const start = getDeskFrontGroundPosition(desk.id);
    let nearestDoor = null;
    let nearestDoorDist = Infinity;

    for (const door of DOORWAYS) {
      const doorPt = { x: door.x, y: 0, z: door.z };
      const path = navGrid.findPath(start, doorPt);
      const dist = navGrid.computePathLength(start, path);
      if (dist < nearestDoorDist) {
        nearestDoorDist = dist;
        nearestDoor = door;
      }
    }

    const terracePath = navGrid.findPath(start, TERRACE_CENTER);
    const terraceDist = navGrid.computePathLength(start, terracePath);

    return {
      deskId: desk.id,
      zone: desk.zone,
      frontPos: start,
      nearestDoorLabel: nearestDoor ? nearestDoor.label : '',
      nearestDoorDistCm: Number(nearestDoorDist.toFixed(1)),
      nearestDoorSec: Number((nearestDoorDist / moveSpeed).toFixed(2)),
      terraceCenterDistCm: Number(terraceDist.toFixed(1)),
      terraceCenterSec: Number((terraceDist / moveSpeed).toFixed(2))
    };
  });

  // 露台最遠角落可走點到最遠桌機
  const terraceCorners = [
    navGrid.cellToWorld(0, navGrid.rows - 1),
    navGrid.cellToWorld(navGrid.cols - 1, navGrid.rows - 1)
  ].map(pt => {
    const c = navGrid.worldToCell(pt.x, pt.z);
    const w = navGrid.findNearestWalkableCell(c.c, c.r);
    return navGrid.cellToWorld(w.c, w.r);
  });

  let worstCase = null;
  for (const corner of terraceCorners) {
    for (const desk of desks) {
      const front = getDeskFrontGroundPosition(desk.id);
      const path = navGrid.findPath(corner, front);
      const walkDist = navGrid.computePathLength(corner, path);
      const walkSec = walkDist / moveSpeed;

      const usb = getUsbPosition(desk.id);
      const hoverPos = { x: usb.x, y: usb.y + CONFIG.usbHoverClearanceCm, z: usb.z };
      const climbDist = Math.hypot(hoverPos.x - front.x, hoverPos.y - front.y, hoverPos.z - front.z);
      const climbSec = climbDist / climbSpeed;
      const plugSec = CONFIG.plugInDurationSec;
      const totalSec = walkSec + climbSec + plugSec;

      if (!worstCase || totalSec > worstCase.totalSec) {
        worstCase = {
          fromCorner: { x: Number(corner.x.toFixed(1)), z: Number(corner.z.toFixed(1)) },
          toDeskId: desk.id,
          toDeskZone: desk.zone,
          walkDistCm: Number(walkDist.toFixed(1)),
          walkSec: Number(walkSec.toFixed(2)),
          climbDistCm: Number(climbDist.toFixed(1)),
          climbSec: Number(climbSec.toFixed(2)),
          plugSec: Number(plugSec.toFixed(2)),
          totalSec: Number(totalSec.toFixed(2)),
          leadBudgetSec: Number((CONFIG.homeLeadFraction * CONFIG.gameDayRealSeconds).toFixed(2)),
          arrivesBeforeNight: totalSec < CONFIG.homeLeadFraction * CONFIG.gameDayRealSeconds
        };
      }
    }
  }

  return { deskRows, worstCase };
}
