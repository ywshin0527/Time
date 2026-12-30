// 티라노사우루스: 부드럽게 합쳐지는 근육 덩어리(SDF)로 몸을 빚고, 뼈대를 심어 코드로 움직인다.
// 좌표: x = 앞, y = 위, z = 옆 (단위: m). 기본 자세에서 입은 JAW_REST 만큼 벌어져 있다.
import * as THREE from 'three/webgpu';
import {
  attribute, positionGeometry, normalGeometry, texture, vec3, float, mix, smoothstep, abs, sin, pow, max, mx_noise_float,
} from 'three/tsl';
import { scaleTexture, triplanar, bumpFromGradient } from './textures.js';

const HEAD = [4.0, 4.85], HINGE = [4.1, 4.62], JAW_REST = 0.5;
const LEG = { hip: [0.1, 3.3], knee: [0.8, 2.2], ankle: [-0.28, 1.12], toe: [0.2, 0.2], z: 0.56 };

/* ---------- 뼈대 ---------- */
const BONES = [
  ['hips', null, 0, 3.45, 0], ['spine', 'hips', 0.9, 3.5, 0], ['chest', 'spine', 1.9, 3.55, 0],
  ['neck1', 'chest', 2.75, 3.85, 0], ['neck2', 'neck1', 3.4, 4.4, 0], ['head', 'neck2', HEAD[0], HEAD[1], 0],
  ['jaw', 'head', HINGE[0], HINGE[1], 0],
  ['tail1', 'hips', -0.9, 3.5, 0], ['tail2', 'tail1', -1.9, 3.5, 0], ['tail3', 'tail2', -2.9, 3.48, 0],
  ['tail4', 'tail3', -3.9, 3.48, 0], ['tail5', 'tail4', -4.9, 3.5, 0], ['tail6', 'tail5', -5.9, 3.55, 0],
];
for (const [s, k] of [['L', -1], ['R', 1]]) {
  BONES.push(['thigh' + s, 'hips', ...LEG.hip, LEG.z * k], ['shin' + s, 'thigh' + s, ...LEG.knee, LEG.z * k],
    ['meta' + s, 'shin' + s, ...LEG.ankle, LEG.z * k], ['toes' + s, 'meta' + s, ...LEG.toe, LEG.z * k],
    ['arm' + s, 'chest', 2.5, 3.0, 0.5 * k], ['fore' + s, 'arm' + s, 2.42, 2.55, 0.6 * k]);
}
const ID = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
// 척추 사슬: 꼬리 끝 → 머리. 점의 위치에 따라 이웃한 두 뼈를 섞는다.
const CHAIN = ['tail6', 'tail5', 'tail4', 'tail3', 'tail2', 'tail1', 'hips', 'spine', 'chest', 'neck1', 'neck2', 'head'];
const CHAIN_X = [-6.4, -5.4, -4.4, -3.4, -2.4, -1.4, -0.1, 1.3, 2.3, 3.05, 3.62, 4.08];

/* ---------- 근육 덩어리 ---------- */
const P = [];
const cone = (bone, a, b, ra, rb, sz = 1, k = 0.12) => P.push({ t: 0, bone, a, b, ra, rb, sz, k });
const ell = (bone, c, r, k = 0.12, rot = 0) => P.push({ t: 1, bone, c, r, k, cs: Math.cos(rot), sn: Math.sin(rot) });
const cut = (c, r, k = 0.04) => P.push({ t: 1, sub: true, bone: 'head', c, r, k, cs: 1, sn: 0 });

// 몸통
ell('chain', [0.0, 3.42, 0], [1.05, 0.82, 0.58], 0.3);
ell('chain', [1.1, 3.2, 0], [1.3, 0.94, 0.76], 0.35);
ell('chain', [2.05, 3.28, 0], [0.95, 0.82, 0.68], 0.35);
cone('chain', [-0.6, 3.98, 0], [2.3, 4.02, 0], 0.2, 0.22, 0.8, 0.3);
ell('chain', [2.35, 3.2, 0.36], [0.5, 0.52, 0.27], 0.2, 0.3);          // 어깨
ell('chain', [0.62, 2.62, 0], [0.75, 0.42, 0.42], 0.3);
// 목 (S자)
cone('chain', [2.4, 3.55, 0], [3.2, 4.12, 0], 0.62, 0.47, 0.8, 0.35);
cone('chain', [3.15, 4.12, 0], [4.05, 4.8, 0], 0.46, 0.36, 0.8, 0.3);
cone('chain', [2.7, 3.95, 0.16], [3.95, 4.95, 0.13], 0.24, 0.19, 1, 0.14);
cone('chain', [2.9, 3.45, 0], [3.95, 4.48, 0], 0.26, 0.2, 0.9, 0.22);
// 꼬리
cone('chain', [-0.5, 3.45, 0], [-2.4, 3.46, 0], 0.76, 0.5, 0.72, 0.35);
cone('chain', [-2.3, 3.46, 0], [-4.6, 3.48, 0], 0.5, 0.27, 0.76, 0.2);
cone('chain', [-4.5, 3.48, 0], [-7.0, 3.62, 0], 0.275, 0.05, 0.85, 0.15);
cone('chain', [-0.6, 3.25, 0.3], [-2.6, 3.4, 0.14], 0.3, 0.17, 1, 0.22);   // 꼬리-허벅지 근육
// 등 돌기
for (let i = 0; i < 46; i++) {
  const x = 3.75 - i * 0.215, y = x > 2.6 ? 4.17 + (x - 2.6) * 0.84 : x > -0.7 ? 4.2 : 4.17 + (x + 0.7) * 0.118;
  ell('chain', [x, y + (i % 2) * 0.02, 0], [0.075, 0.05, 0.03], 0.07, -0.3);
}
// 다리
const z = LEG.z;
ell('thighR', [0.32, 2.86, z], [0.66, 0.95, 0.4], 0.22, 0.5);
cone('thighR', [0.1, 3.35, z - 0.02], [0.76, 2.25, z], 0.56, 0.33, 0.76, 0.2);
ell('thighR', [-0.1, 2.75, z], [0.27, 0.62, 0.23], 0.2, 0.45);
ell('shinR', [0.8, 2.22, z], [0.24, 0.23, 0.2], 0.12);
cone('shinR', [0.74, 2.14, z], [-0.24, 1.16, z], 0.31, 0.165, 0.85, 0.12);
ell('shinR', [0.36, 1.86, z + 0.02], [0.5, 0.3, 0.24], 0.14, 0.8);
cone('shinR', [0.18, 1.8, z], [-0.36, 1.22, z], 0.13, 0.065, 0.8, 0.12);     // 아킬레스건
ell('metaR', [-0.28, 1.12, z], [0.2, 0.2, 0.19], 0.1);
cone('metaR', [-0.26, 1.08, z], [0.18, 0.26, z], 0.165, 0.195, 1.05, 0.1);
ell('toesR', [0.22, 0.17, z], [0.27, 0.17, 0.25], 0.1);
const TOES = [[0.98, z], [0.78, z + 0.42], [0.8, z - 0.33]];
for (const [tx, tz] of TOES) {
  const at = (t) => [0.25 + (tx - 0.25) * t, 0, z + (tz - z) * t];
  const [a, b, c] = [at(0), at(0.55), at(1)];
  cone('toesR', [a[0], 0.17, a[2]], [b[0], 0.15, b[2]], 0.125, 0.1, 1, 0.07);
  cone('toesR', [b[0], 0.15, b[2]], [c[0], 0.1, c[2]], 0.1, 0.075, 1, 0.04);
  for (const t of [0.35, 0.68, 0.95]) { const p = at(t); ell('toesR', [p[0], 0.09, p[2]], [0.11, 0.085, 0.105], 0.04); }
}
cone('metaR', [-0.02, 0.5, z - 0.12], [-0.12, 0.38, z - 0.2], 0.06, 0.045, 1, 0.06);
// 앞다리
cone('armR', [2.5, 3.02, 0.5], [2.42, 2.57, 0.6], 0.17, 0.1, 1, 0.12);
cone('foreR', [2.42, 2.56, 0.6], [2.72, 2.36, 0.58], 0.095, 0.06, 1, 0.05);
cone('foreR', [2.71, 2.37, 0.6], [2.87, 2.25, 0.63], 0.045, 0.032, 1, 0.04);
cone('foreR', [2.71, 2.36, 0.56], [2.84, 2.21, 0.54], 0.045, 0.03, 1, 0.04);
// 머리뼈
const h = (x, y, zz = 0) => [HEAD[0] + x, HEAD[1] + y, zz];
ell('head', h(0.26, 0.1), [0.44, 0.38, 0.35], 0.16);
cone('head', h(0.35, 0.13), h(1.27, 0.06), 0.34, 0.235, 0.7, 0.12);
cone('head', h(0.5, 0.36), h(1.28, 0.2), 0.08, 0.075, 1.2, 0.08);
cone('head', h(0.42, -0.07, 0.19), h(1.32, -0.05, 0.1), 0.1, 0.085, 0.8, 0.07);
ell('head', h(1.36, 0.04), [0.18, 0.225, 0.16], 0.08);
ell('head', h(0.17, -0.05, 0.24), [0.3, 0.29, 0.15], 0.1);
cone('head', h(0.3, 0.33, 0.2), h(0.68, 0.33, 0.18), 0.07, 0.055, 1, 0.05);   // 눈썹뼈
ell('head', h(0.62, 0.365, 0.18), [0.12, 0.065, 0.05], 0.06, -0.25);         // 뿔
ell('head', h(0.34, 0.385, 0.2), [0.08, 0.06, 0.05], 0.04);
for (let i = 0; i < 9; i++) ell('head', h(0.72 + i * 0.075, 0.405 - i * 0.017, (i % 2 ? 1 : 0) * 0.035), [0.04, 0.04, 0.035], 0.03);
cut(h(0.9, -0.3), [0.62, 0.23, 0.13], 0.05);           // 입천장
cut(h(0.83, 0.13, 0.3), [0.17, 0.1, 0.085], 0.09);     // 눈 앞 구멍의 움푹한 곳
cut(h(1.43, 0.12, 0.13), [0.055, 0.032, 0.05], 0.025);  // 콧구멍
cut(h(0.47, 0.215, 0.3), [0.09, 0.075, 0.085], 0.03);    // 눈구멍
cut(h(0.02, 0.12, 0.36), [0.05, 0.07, 0.06], 0.05);     // 귀
// 아래턱 (닫힌 자세로 적고 JAW_REST 만큼 벌린다)
const jawRot = (p) => {
  const c = Math.cos(-JAW_REST), s = Math.sin(-JAW_REST), x = p[0] - HINGE[0], y = p[1] - HINGE[1];
  return [HINGE[0] + x * c - y * s, HINGE[1] + x * s + y * c, p[2]];
};
const j = (x, y, zz = 0) => jawRot(h(x, y, zz));
cone('jaw', j(0.12, -0.27, 0.2), j(1.18, -0.27, 0.095), 0.135, 0.09, 0.7, 0.08);
cone('jaw', j(0.2, -0.36), j(1.1, -0.34), 0.13, 0.075, 1.35, 0.1);
ell('jaw', j(1.25, -0.28), [0.14, 0.105, 0.125], 0.07, -JAW_REST);
ell('jaw', j(0.13, -0.2, 0.22), [0.2, 0.25, 0.11], 0.09, -JAW_REST);

/* ---------- 거리 함수 ---------- */
function prim(p, x, y, zz) {
  if (p.t === 0) {
    const s = p.sz, az = p.a[2] / s, dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], dz = p.b[2] / s - az;
    const px = x - p.a[0], py = y - p.a[1], pz = zz / s - az;
    let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return (Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - p.ra - (p.rb - p.ra) * t) * Math.min(1, s);
  }
  const ox = x - p.c[0], oy = y - p.c[1], pz = zz - p.c[2], r = p.r;
  const px = ox * p.cs + oy * p.sn, py = oy * p.cs - ox * p.sn;
  const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  return k1 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
}
function field(list, x, y, zz) {
  zz = Math.abs(zz);
  let d = 9;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], k = p.k;
    if (p.sub) {
      const e = -prim(p, x, y, zz), q = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.max(d, e) + q * q * k * 0.25;
    } else {
      const e = prim(p, x, y, zz), q = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - q * q * k * 0.25;
    }
  }
  return d;
}
// 한 점 주변에서 영향을 줄 수 있는 덩어리만 추린다
function near(x, y, zz, rad) {
  zz = Math.abs(zz);
  const ds = P.map((p) => prim(p, x, y, zz));
  let m = 9;
  P.forEach((p, i) => { if (!p.sub && ds[i] < m) m = ds[i]; });
  return P.filter((p, i) => ds[i] < (p.sub ? rad * 2.2 + 0.1 : m + rad * 2.2 + 0.4));
}

/* ---------- 표면 뽑기 (surface nets) ---------- */
const pause = () => new Promise((r) => setTimeout(r));
async function extract(min, maxi, cell, keep, out, tick) {
  const B = 8, n = min.map((m, i) => Math.ceil((maxi[i] - m) / cell / B) * B + 1);
  const [nx, ny, nz] = n, grid = new Float32Array(nx * ny * nz).fill(9), id = (i, jj, k) => i + nx * (jj + ny * k);
  const rad = B * cell * 0.87, active = [];
  let last = performance.now();
  for (let bx = 0; bx < nx - 1; bx += B) {
    for (let by = 0; by < ny - 1; by += B) for (let bz = 0; bz < nz - 1; bz += B) {
      const cx = min[0] + (bx + B / 2) * cell, cy = min[1] + (by + B / 2) * cell, cz = min[2] + (bz + B / 2) * cell;
      const l = near(cx, cy, cz, rad), d = field(l, cx, cy, cz);
      if (d > rad * 1.6 || d < -rad * 2.5) continue;
      active.push([bx, by, bz]);
      for (let k = bz; k <= bz + B; k++) for (let q = by; q <= by + B; q++) for (let i = bx; i <= bx + B; i++)
        grid[id(i, q, k)] = field(l, min[0] + i * cell, min[1] + q * cell, min[2] + k * cell);
    }
    if (performance.now() - last > 30) { tick(bx / nx); await pause(); last = performance.now(); }
  }
  const vid = new Map();
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const each = (f) => { for (const [bx, by, bz] of active) for (let k = bz; k < bz + B; k++) for (let q = by; q < by + B; q++) for (let i = bx; i < bx + B; i++) f(i, q, k); };
  const v = new Float32Array(8);
  each((i, q, k) => {
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = grid[id(i + corner[c][0], q + corner[c][1], k + corner[c][2])]; if (v[c] < 0) mask |= 1 << c; }
    if (!mask || mask === 255) return;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) {
      const t = v[a] / (v[a] - v[b]), A = corner[a], C = corner[b];
      sx += A[0] + (C[0] - A[0]) * t; sy += A[1] + (C[1] - A[1]) * t; sz += A[2] + (C[2] - A[2]) * t; m++;
    }
    const x = min[0] + (i + sx / m) * cell;
    vid.set(id(i, q, k), keep(x) ? out.pos.push(x, min[1] + (q + sy / m) * cell, min[2] + (k + sz / m) * cell) / 3 - 1 : -1);
  });
  const quad = (a, b, c, d, flip) => {
    a = vid.get(a); b = vid.get(b); c = vid.get(c); d = vid.get(d);
    if (!(a >= 0 && b >= 0 && c >= 0 && d >= 0)) return;
    flip ? out.idx.push(a, c, b, a, d, c) : out.idx.push(a, b, c, a, c, d);
  };
  each((i, q, k) => {
    const s = grid[id(i, q, k)] < 0;
    if (q && k && s !== grid[id(i + 1, q, k)] < 0) quad(id(i, q - 1, k - 1), id(i, q, k - 1), id(i, q, k), id(i, q - 1, k), !s);
    if (i && k && s !== grid[id(i, q + 1, k)] < 0) quad(id(i - 1, q, k - 1), id(i - 1, q, k), id(i, q, k), id(i, q, k - 1), !s);
    if (i && q && s !== grid[id(i, q, k + 1)] < 0) quad(id(i - 1, q - 1, k), id(i, q - 1, k), id(i, q, k), id(i - 1, q, k), !s);
  });
}

/* ---------- 뼈 가중치 ---------- */
function weigh(x, y, zz, list, w) {
  w.fill(0);
  const side = zz < 0 ? 'L' : 'R', az = Math.abs(zz);
  let m = 9; const ds = list.map((p) => (p.sub ? 9 : prim(p, x, y, az)));
  for (const d of ds) if (d < m) m = d;
  let chain = 0;
  list.forEach((p, i) => {
    const e = Math.exp(-(ds[i] - m) / (p.bone === 'jaw' || p.bone === 'head' ? 0.03 : 0.075));
    if (p.sub || e < 0.004) return;
    if (p.bone === 'chain') chain += e;
    else w[ID[p.bone.endsWith('R') ? p.bone.slice(0, -1) + side : p.bone]] += e;
  });
  if (chain) {
    const s = x + (x > 2.6 ? (y - 3.85 - (x - 2.75) * 0.8) * 0.45 : 0);
    let i = 0; while (i < CHAIN_X.length - 2 && s > CHAIN_X[i + 1]) i++;
    let t = Math.min(1, Math.max(0, (s - CHAIN_X[i]) / (CHAIN_X[i + 1] - CHAIN_X[i])));
    t = t * t * (3 - 2 * t);
    w[ID[CHAIN[i]]] += chain * (1 - t); w[ID[CHAIN[i + 1]]] += chain * t;
  }
}

/* ---------- 이빨·발톱 ---------- */
function spike(out, base, dir, len, r, bend, bone, flat = 0.65) {
  const D = new THREE.Vector3(...dir).normalize(), F = new THREE.Vector3(...bend).normalize();
  const S = new THREE.Vector3().crossVectors(D, F).normalize(), U = new THREE.Vector3().crossVectors(S, D);
  const R = 6, C = 9, o = out.pos.length / 3, p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i <= R; i++) {
    const t = i / R, rad = r * Math.pow(1 - t, 0.75) + 0.0004;
    for (let c = 0; c < C; c++) {
      const a = c / C * 6.2832;
      nn.set(0, 0, 0).addScaledVector(U, Math.cos(a)).addScaledVector(S, Math.sin(a) / flat).addScaledVector(D, 0.25).normalize();
      p.set(...base).addScaledVector(D, len * (t - 0.12)).addScaledVector(U, Math.cos(a) * rad + len * 0.28 * t * t).addScaledVector(S, Math.sin(a) * rad * flat);
      out.pos.push(p.x, p.y, p.z); out.nor.push(nn.x, nn.y, nn.z); out.tip.push(t);
      out.si.push(bone, 0, 0, 0); out.sw.push(1, 0, 0, 0);
    }
  }
  for (let i = 0; i < R; i++) for (let c = 0; c < C; c++) {
    const a = o + i * C + c, b = o + i * C + (c + 1) % C;
    out.idx.push(a, b, a + C, b, b + C, a + C);
  }
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function teethAndClaws() {
  const o = { pos: [], nor: [], tip: [], si: [], sw: [], idx: [] };
  for (const k of [-1, 1]) {
    for (let i = 0; i < 13; i++) {              // 윗니
      const t = i / 12, x = 0.5 + t * 0.98, zz = i > 10 ? 0.115 - (i - 10) * 0.035 : 0.19 - t * 0.075;
      let y = -0.36; const list = near(...h(x, -0.15, zz), 0.2);
      while (y < 0.05 && field(list, ...h(x, y, zz)) > 0) y += 0.006;
      const len = (0.1 + 0.085 * Math.sin(Math.min(1, t * 1.25) * 3.1)) * (0.75 + rnd() * 0.4);
      spike(o, h(x, y + 0.012, zz * k), [-0.12, -1, 0.05 * k], len, 0.023 + len * 0.045, [-1, 0, 0], ID.head);
    }
    for (let i = 0; i < 12; i++) {              // 아랫니
      const t = i / 11, x = 0.5 + t * 0.83, zz = i > 9 ? 0.09 - (i - 9) * 0.03 : 0.165 - t * 0.065;
      let y = 0.05; const c = j(x, -0.2, zz), list = near(...c, 0.3);
      while (y > -0.35 && field(list, ...j(x, y, zz)) > 0) y -= 0.006;
      const len = (0.075 + 0.05 * Math.sin(t * 3)) * (0.75 + rnd() * 0.4), b = j(x, y - 0.01, zz * k);
      const u = j(x - 0.1, y + 1, zz * k), back = [-Math.cos(JAW_REST), Math.sin(JAW_REST), 0];
      spike(o, b, [u[0] - b[0], u[1] - b[1], 0.04 * k], len, 0.02 + len * 0.045, back, ID.jaw);
    }
    const s = k < 0 ? 'L' : 'R';
    for (const [tx, tz] of TOES) {
      const dx = tx - 0.25, dz = tz - z, l = Math.hypot(dx, dz);
      spike(o, [tx + dx / l * 0.03, 0.12, (tz + dz / l * 0.03) * k], [dx / l, -0.12, dz / l * k], 0.24, 0.058, [0, -1, 0], ID['toes' + s], 0.8);
    }
    spike(o, [-0.13, 0.37, (z - 0.21) * k], [-0.3, -0.8, -0.4 * k], 0.12, 0.034, [1, 0, 0], ID['meta' + s], 0.8);
    spike(o, [2.88, 2.24, 0.63 * k], [0.7, -0.6, 0.1 * k], 0.13, 0.027, [-0.5, -1, 0], ID['fore' + s], 0.8);
    spike(o, [2.85, 2.2, 0.54 * k], [0.6, -0.7, -0.05 * k], 0.12, 0.025, [-0.5, -1, 0], ID['fore' + s], 0.8);
  }
  return o;
}
function geometry(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(o.si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(o.sw, 4));
  g.setIndex(o.idx);
  return g;
}

/* ---------- 재질 ---------- */
function skinMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial();
  const tex = scaleTexture(), rest = positionGeometry, rn = normalGeometry;
  const bake = attribute('bake', 'vec3');          // x: 그늘, y: 입속, z: 머리
  const ao = bake.x, mouth = smoothstep(0.25, 0.75, bake.y);
  const fine = triplanar(tex, rest, rn, 1.7), big = triplanar(tex, rest.add(0.37), rn, 0.55);
  const n1 = mx_noise_float(rest.mul(1.3)), n2 = mx_noise_float(rest.mul(vec3(5, 2.2, 3))), n3 = mx_noise_float(rest.mul(17));
  // 등은 어둡고 배는 밝게, 옆구리에 흐릿한 줄무늬
  const up = rn.y.add(n1.mul(0.35)).add(n2.mul(0.15));
  const stripe = smoothstep(0.1, 0.75, sin(rest.x.mul(5.2).add(n1.mul(3.4)).add(rest.y.mul(1.6))).mul(0.6).add(n2.mul(0.7)))
    .mul(smoothstep(-0.55, 0.35, up)).mul(bake.z.mul(-0.55).add(1));
  let c = mix(vec3(0.2, 0.135, 0.075), vec3(0.062, 0.043, 0.024), smoothstep(-0.35, 0.7, up));
  c = mix(c, vec3(0.014, 0.011, 0.009), stripe.mul(0.85));
  c = mix(c, vec3(0.085, 0.028, 0.014), bake.z.mul(smoothstep(0.1, 0.9, rn.y.add(n2.mul(0.5)))).mul(0.6));
  c = c.mul(n3.mul(0.22).add(1)).mul(mix(0.55, 1.4, fine.w)).mul(mix(0.8, 1.12, big.w)).mul(mix(0.3, 1.1, smoothstep(0.02, 0.55, fine.z)));
  c = mix(c, vec3(0.1, 0.075, 0.05), smoothstep(0.7, 0.0, rest.y.add(n2.mul(0.25))).mul(0.65));   // 발의 진흙
  c = c.mul(mix(1, mix(0.5, 0.78, smoothstep(4.95, 4.6, rest.y)), bake.z));
  const eyeD = vec3(rest.x.sub(HEAD[0] + 0.47), rest.y.sub(HEAD[1] + 0.21), 0).length();
  c = c.mul(mix(0.35, 1, smoothstep(0.08, 0.24, eyeD)));                     // 눈가 그늘
  const flesh = mix(vec3(0.20, 0.035, 0.032), vec3(0.42, 0.13, 0.115), n2.mul(0.5).add(0.5));
  c = mix(c, flesh, mouth);
  m.colorNode = c.mul(mix(0.35, 1, ao));
  m.aoNode = ao;
  m.roughnessNode = mix(mix(0.78, 0.52, fine.z).add(n3.mul(0.08)), float(0.28), mouth);
  m.clearcoatNode = mouth.mul(0.6);
  m.clearcoatRoughnessNode = float(0.25);
  const dry = mouth.oneMinus();
  // 관절과 목의 굵은 주름
  const fold = pow(abs(sin(rest.x.mul(17).add(rest.y.mul(9)).add(n1.mul(5)).add(n2.mul(1.5)))), 0.6);
  const foldAmt = smoothstep(2.5, 3.1, rest.x).mul(smoothstep(4.15, 3.7, rest.x)).mul(0.55).add(0.12).mul(bake.z.oneMinus());
  m.normalNode = bumpFromGradient(fine.xy3.mul(bake.z.mul(0.02).add(0.034)).add(big.xy3.mul(0.06)).mul(dry), rest, fold.mul(foldAmt).mul(0.012).mul(dry));
  return m;
}
function ivoryMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const t = attribute('tip', 'float'), claw = smoothstep(4.0, 3.8, positionGeometry.y);
  const n = mx_noise_float(positionGeometry.mul(vec3(40, 12, 40))).mul(0.1).add(1);
  m.colorNode = mix(mix(vec3(0.27, 0.17, 0.075), vec3(0.62, 0.53, 0.38), smoothstep(0.05, 0.6, t)), mix(vec3(0.045, 0.036, 0.03), vec3(0.12, 0.1, 0.08), t), claw).mul(n);
  return m;
}
function eyeMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  // 눈동자는 구의 +z 쪽
  const p = positionGeometry.normalize(), r = p.xy.length();
  const slit = smoothstep(0.045, 0.1, abs(p.x).add(pow(abs(p.y), 2).mul(0.22)));
  const fibre = mx_noise_float(vec3(p.xy.normalize().mul(9), r.mul(3))).mul(0.45).add(0.8);
  let c = mix(vec3(0.95, 0.52, 0.06), vec3(0.42, 0.12, 0.012), smoothstep(0.12, 0.6, r)).mul(fibre);
  c = mix(c, vec3(0.02, 0.012, 0.008), smoothstep(0.55, 0.72, r)).mul(slit);
  m.colorNode = c;
  m.emissiveNode = c.mul(max(0, p.z)).mul(0.12);
  return m;
}

/* ---------- 조립 ---------- */
export async function createTRex(progress = () => {}) {
  const out = { pos: [], idx: [] }, CUT = 3.62;
  await extract([-7.2, -0.08, -1.25], [4.0, 4.7, 1.25], 0.034, (x) => x < CUT + 0.05, out, (t) => progress(t * 0.5));
  await extract([CUT - 0.1, 3.3, -0.56], [5.7, 5.5, 0.56], 0.0165, (x) => x > CUT, out, (t) => progress(0.5 + t * 0.2));

  const n = out.pos.length / 3, nor = new Float32Array(n * 3), bake = new Float32Array(n * 3);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), w = new Float32Array(BONES.length);
  const cache = new Map(), C = 0.3; let last = performance.now();
  for (let i = 0; i < n; i++) {
    let x = out.pos[i * 3], y = out.pos[i * 3 + 1], zz = out.pos[i * 3 + 2];
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(zz / C), key = cx * 1e6 + cy * 1e3 + cz;
    let l = cache.get(key);
    if (!l) cache.set(key, l = near((cx + 0.5) * C, (cy + 0.5) * C, (cz + 0.5) * C, 0.4));
    const e = 0.006, f = (a, b, c) => field(l, x + a, y + b, zz + c);
    let nx = f(e, 0, 0) - f(-e, 0, 0), ny = f(0, e, 0) - f(0, -e, 0), nz = f(0, 0, e) - f(0, 0, -e);
    const q = Math.hypot(nx, ny, nz) || 1; nx /= q; ny /= q; nz /= q;
    const d = Math.max(-0.012, Math.min(0.012, f(0, 0, 0)));
    x -= nx * d; y -= ny * d; zz -= nz * d;
    out.pos[i * 3] = x; out.pos[i * 3 + 1] = y; out.pos[i * 3 + 2] = zz;
    nor.set([nx, ny, nz], i * 3);
    let occ = 0;
    for (const [s, k] of [[0.05, 0.4], [0.14, 0.35], [0.3, 0.35]]) occ += k * Math.max(0, 1 - f(nx * s, ny * s, nz * s) / s);
    // 입속 판별
    const hx = x - HEAD[0], hy = y - HEAD[1], az = Math.abs(zz);
    const cs = Math.cos(JAW_REST), sn = Math.sin(JAW_REST), rx = x - HINGE[0], ry = y - HINGE[1];
    const jy = HINGE[1] + rx * sn + ry * cs - HEAD[1], jx = HINGE[0] + rx * cs - ry * sn - HEAD[0];
    const jn = nx * sn + ny * cs, lip = 0.185 - Math.max(0, hx - 0.4) * 0.075;
    let mouth = 0;
    if (hx > 0.12 && hx < 1.46 && hy < 0.02 && hy > -0.34 && ny < 0.25 && az < lip) mouth = Math.min(1, (lip - az) * 22) * Math.min(1, (0.25 - ny) * 3);
    if (jx > 0.12 && jx < 1.3 && jy > -0.34 && jy < 0.0 && jn > 0.15 && az < lip - 0.015) mouth = Math.max(mouth, Math.min(1, (lip - 0.015 - az) * 24) * Math.min(1, (jn - 0.15) * 3));
    bake.set([Math.pow(Math.max(0.08, 1 - occ), 1.1), mouth, Math.min(1, Math.max(0, (x - 3.75) / 0.6))], i * 3);
    weigh(x, y, zz, l, w);
    let sum = 0; const top = [];
    for (let s = 0; s < 4; s++) { let b = 0; for (let t = 1; t < w.length; t++) if (w[t] > w[b]) b = t; top.push([b, w[b]]); sum += w[b]; w[b] = -1; }
    top.forEach(([b, v], s) => { si[i * 4 + s] = v > 0 ? b : 0; sw[i * 4 + s] = Math.max(0, v) / sum; });
    if ((i & 511) === 0 && performance.now() - last > 30) { progress(0.7 + 0.3 * i / n); await pause(); last = performance.now(); }
  }

  const bones = BONES.map(([name, , x, y, zz]) => Object.assign(new THREE.Bone(), { name, userData: { p: [x, y, zz] } }));
  BONES.forEach(([, parent, x, y, zz], i) => {
    if (!parent) return bones[i].position.set(x, y, zz);
    const p = BONES[ID[parent]]; bones[ID[parent]].add(bones[i]); bones[i].position.set(x - p[2], y - p[3], zz - p[4]);
  });
  const group = new THREE.Group(); group.add(bones[0]); group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const add = (geo, mat) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m;
  };
  const body = geometry({ pos: out.pos, nor, si, sw, idx: out.idx });
  body.setAttribute('bake', new THREE.Float32BufferAttribute(bake, 3));
  add(body, skinMaterial());
  const t = teethAndClaws(), tg = geometry(t);
  tg.setAttribute('tip', new THREE.Float32BufferAttribute(t.tip, 1));
  add(tg, ivoryMaterial());

  const B = Object.fromEntries(bones.map((b) => [b.name, b])), lids = [];
  B.head.scale.set(1.2, 1.26, 1.2);      // 티라노다운 큰 머리
  const eyeGeo = new THREE.SphereGeometry(0.075, 40, 28), eyeMat = eyeMaterial();
  const lidMat = new THREE.MeshStandardNodeMaterial({ color: 0x2a1c10, roughness: 0.7 });
  for (const k of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(0.47, 0.212, 0.212 * k);
    eye.rotation.y = k > 0 ? 0.3 : Math.PI - 0.3; B.head.add(eye);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0785, 28, 12, 0, 6.2832, 0, 1.5708), lidMat);
    lid.position.copy(eye.position); lid.userData.k = k; B.head.add(lid); lids.push(lid);
  }
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshPhysicalNodeMaterial({ color: 0x7a2c2a, roughness: 0.35, clearcoat: 0.6 }));
  const tp = j(0.62, -0.235); tongue.scale.set(0.42, 0.04, 0.085); tongue.rotation.z = -JAW_REST;
  tongue.position.set(tp[0] - HINGE[0], tp[1] - HINGE[1], 0); B.jaw.add(tongue);

  return { group, B, animate: makeAnimator(B, lids), triangles: (out.idx.length + t.idx.length) / 3 };
}

/* ---------- 움직임 ---------- */
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const L1 = len(LEG.hip, LEG.knee), L2 = len(LEG.knee, LEG.ankle);
const A1 = ang(LEG.hip, LEG.knee), A2 = ang(LEG.knee, LEG.ankle);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

function makeAnimator(B, lids) {
  let phase = 0, time = 0, blink = 2, turnLag = 0; const down = { L: true, R: true };
  // s: {speed, turn, lookYaw, lookPitch, jaw(1 = 다문 입), roar(0~1), lunge(0~1)} → 발이 땅에 닿은 순간 onStep(side)
  return function animate(dt, s, onStep) {
    time += dt;
    const v = Math.abs(s.speed), run = ss(2.5, 6, v), move = clamp(v / 1.2 + Math.abs(s.turn) * 0.9, 0, 1);
    const T = 1.75 - run * 0.85, duty = 0.64 - run * 0.18;
    phase = (phase + dt * (move > 0.02 ? 1 / T : 0)) % 1;
    const breath = Math.sin(time * (1.5 + run * 3)), w = phase * Math.PI * 2;
    const bob = Math.sin(w * 2 + 0.6) * (0.05 + run * 0.06) * move, roll = Math.sin(w) * 0.045 * move;
    const crouch = -0.06 - 0.1 * move - 0.12 * run - 0.12 * s.lunge - 0.08 * s.roar, pitch = -0.02 - run * 0.05 - s.lunge * 0.12 + s.roar * 0.07;
    const hx = 0, hy = 3.45 + crouch + bob;
    B.hips.position.set(hx, hy, Math.sin(w) * 0.07 * move);
    B.hips.rotation.set(roll, Math.sin(w) * 0.06 * move, pitch);

    for (const [side, off] of [['L', 0], ['R', 0.5]]) {
      const p = (phase + off) % 1, S = s.speed * T * duty, st = p < duty;
      let fx, fy = LEG.toe[1], heel, toe;
      if (st) {
        const t = p / duty; fx = S * (0.5 - t); heel = -0.95 * ss(0.55, 1, t) * move; toe = -0.25 * ss(0.85, 1, t) * move;
        fy += 0.12 * ss(0.8, 1, t) * move;
      } else {
        const t = (p - duty) / (1 - duty), e = t * t * (3 - 2 * t);
        fx = S * (e - 0.5); fy += (Math.sin(t * Math.PI) * (0.42 + run * 0.35) + 0.12 * (1 - ss(0, 0.4, t))) * move;
        heel = (-0.95 * (1 - ss(0, 0.5, t)) + 0.3 * Math.sin(t * Math.PI)) * move; toe = (-0.95 * Math.sin(Math.PI * Math.pow(t, 0.7)) - 0.25 * (1 - ss(0, 0.3, t))) * move;
      }
      if (st && !down[side] && move > 0.25) onStep?.(side);
      down[side] = st;
      // 발끝 목표 → 발목 → 두 마디 IK (엉덩이 기준 평면)
      const c = Math.cos(heel), q = Math.sin(heel), ax = LEG.ankle[0] - LEG.toe[0], ay = LEG.ankle[1] - LEG.toe[1];
      const tx = LEG.toe[0] + fx - 0.05, ankleX = tx + ax * c - ay * q, ankleY = fy + ax * q + ay * c;
      const cp = Math.cos(pitch), sp = Math.sin(pitch), ox = LEG.hip[0], oy = LEG.hip[1] - 3.45;
      const px = hx + ox * cp - oy * sp, py = hy + ox * sp + oy * cp;
      const dx = ankleX - px, dy = ankleY - py, D = clamp(Math.hypot(dx, dy), 0.4, L1 + L2 - 0.02);
      const a = Math.atan2(dy, dx), k = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
      const w1 = a + k, kx = px + Math.cos(w1) * L1, ky = py + Math.sin(w1) * L1;
      const w2 = Math.atan2(py + Math.sin(a) * D - ky, px + Math.cos(a) * D - kx);
      const wrap = (r) => Math.atan2(Math.sin(r), Math.cos(r)), r1 = wrap(w1 - A1), r2 = wrap(w2 - A2);
      B['thigh' + side].rotation.set(-roll, 0, wrap(r1 - pitch)); B['shin' + side].rotation.z = wrap(r2 - r1);
      B['meta' + side].rotation.z = wrap(heel - r2); B['toes' + side].rotation.z = toe - heel;
    }

    // 몸통·목·머리: 시선은 목 전체에 나누고, 걸을 때 머리는 수평을 지킨다
    const yaw = clamp(s.lookYaw, -1.25, 1.25), lp = clamp(s.lookPitch, -0.7, 0.5), shake = s.roar * Math.sin(time * 31) * 0.022;
    B.spine.rotation.set(-roll * 0.5, yaw * 0.06 - Math.sin(w) * 0.05 * move, breath * 0.008 + s.roar * 0.05);
    B.chest.rotation.set(-roll * 0.4, yaw * 0.12, breath * 0.012 + s.roar * 0.06 - s.lunge * 0.05);
    const br = 1 + breath * 0.012 + s.roar * 0.02; B.spine.scale.set(1, br, br); B.chest.scale.set(1, 1 / br, 1 / br);
    const nod = Math.sin(w * 2 + 1.9) * 0.035 * move;
    B.neck1.rotation.set(0, yaw * 0.27, -0.1 * run + lp * 0.3 + nod - s.lunge * 0.42 - s.roar * 0.16);
    B.neck2.rotation.set(0, yaw * 0.27, lp * 0.3 - nod * 0.5 - s.lunge * 0.2 - s.roar * 0.05 + breath * 0.008);
    B.head.rotation.set(shake * 2 + Math.sin(time * 0.7) * 0.02, yaw * 0.28 + shake, -0.1 + lp * 0.4 - pitch - nod * 0.5 + s.lunge * 0.5 + s.roar * 0.2 + shake);
    B.jaw.rotation.z = s.jaw * (JAW_REST - 0.03) - (1 - s.jaw) * 0.2 + breath * 0.012 + shake * 1.5;

    turnLag += (s.turn - turnLag) * Math.min(1, dt * 2.5);
    for (let i = 1; i <= 6; i++) {
      const q = Math.sin(w - i * 0.55) * 0.055 * move + Math.sin(time * 0.8 - i * 0.6) * 0.035;
      B['tail' + i].rotation.set(0, q + turnLag * 0.13 + s.roar * Math.sin(time * 3 - i) * 0.03, (i < 3 ? 0.012 : 0.03) - pitch * 0.3 + Math.sin(w * 2 - i * 0.6) * 0.018 * move + s.lunge * 0.04);
    }
    for (const [side, k] of [['L', 1], ['R', -1]]) {
      B['arm' + side].rotation.z = -0.15 + Math.sin(w + k) * 0.08 * move + breath * 0.03 + s.roar * 0.3;
      B['fore' + side].rotation.z = 0.2 + breath * 0.05 + s.roar * 0.25;
    }
    blink -= dt; if (blink < 0) blink = 2.5 + Math.random() * 4;
    const shut = blink < 0.18 ? Math.sin(blink / 0.18 * Math.PI) : 0;
    for (const l of lids) l.rotation.x = l.userData.k * (-0.55 + shut * 1.5 + s.roar * 0.25);
  };
}
