// ==================== shim.js：提供原 p5.js 數學／色彩同名輔助與 Three.js 螢幕座標投影 ====================
import * as THREE from 'three';

const _projVec = new THREE.Vector3();

export function constrain(val, minVal, maxVal) {
  return Math.min(maxVal, Math.max(minVal, val));
}

export function lerp(start, stop, amt) {
  return start + (stop - start) * amt;
}

// 可覆寫的亂數產生器（支援瀏覽器預設 Math.random 與自動化測試固定種子）
let _rng = Math.random;
export function setRandomSource(fn) {
  _rng = typeof fn === 'function' ? fn : Math.random;
}

export function random(a, b) {
  const r = _rng();
  if (a === undefined) return r;
  if (Array.isArray(a)) return a[Math.floor(r * a.length)];
  if (b === undefined) return r * a;
  return a + (b - a) * r;
}

export function hslToRgb(h, s, l) {
  const normH = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = normH / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0, g1 = 0, b1 = 0;
  if (hp >= 0 && hp < 1)      { r1 = c; g1 = x; b1 = 0; }
  else if (hp >= 1 && hp < 2) { r1 = x; g1 = c; b1 = 0; }
  else if (hp >= 2 && hp < 3) { r1 = 0; g1 = c; b1 = x; }
  else if (hp >= 3 && hp < 4) { r1 = 0; g1 = x; b1 = c; }
  else if (hp >= 4 && hp < 5) { r1 = x; g1 = 0; b1 = c; }
  else if (hp >= 5 && hp <= 6){ r1 = c; g1 = 0; b1 = x; }
  const m = l - c / 2;
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255)
  ];
}

/**
 * 將 Three.js 3D 世界座標投影至螢幕像素座標
 * @returns {{ x: number, y: number, visible: boolean, scale: number }}
 */
export function projectWorldToScreen(worldPos, camera, viewportWidth, viewportHeight) {
  if (!camera || !worldPos) {
    return { x: viewportWidth * 0.5, y: viewportHeight * 0.5, visible: false, scale: 1 };
  }
  _projVec.set(worldPos.x, worldPos.y, worldPos.z);
  const dist = Math.max(10, camera.position.distanceTo(_projVec));
  _projVec.project(camera);

  const visible = _projVec.z >= -1 && _projVec.z <= 1;
  const x = (_projVec.x * 0.5 + 0.5) * viewportWidth;
  const y = (-_projVec.y * 0.5 + 0.5) * viewportHeight;
  const scale = constrain(450 / dist, 0.45, 2.2);
  return { x, y, visible, scale };
}
