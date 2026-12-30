// 나무집: 큰 나무 위에 단계별로 지어지고, 밟을 수 있는 바닥과 사다리·집라인 자리를 알려준다
import * as THREE from 'three/webgpu';
import { attribute, vec3, mix, smoothstep, mx_noise_float, uniform, float, positionGeometry } from 'three/tsl';
import { trunk, barkMaterial, merge, heightAt } from './world.js';
import { bumpFromGradient } from './textures.js';
export const DECK = 6.6, TOP = 13;
let sd = 5; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
function woodMaterial(thatch) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), lp = attribute('lp', 'vec3'), r = attribute('rnd', 'float'), p = lp.add(r.mul(37));
  const g = mx_noise_float(p.mul(thatch ? vec3(2, 60, 60) : vec3(0.7, 16, 16))), f = mx_noise_float(p.mul(vec3(3, 70, 70))), dirt = mx_noise_float(positionGeometry.mul(1.4));
  m.colorNode = (thatch ? mix(vec3(0.09, 0.065, 0.03), vec3(0.3, 0.23, 0.11), g.mul(0.5).add(0.5)) : mix(vec3(0.055, 0.034, 0.02), vec3(0.24, 0.155, 0.088), g.mul(0.45).add(0.5))).mul(f.mul(0.25).add(0.95)).mul(r.mul(0.55).add(0.7)).mul(dirt.mul(0.25).add(0.95)); m.normalNode = bumpFromGradient(vec3(0), positionGeometry, g.mul(0.004).add(f.mul(0.0012))); return m;
}
class Kit {
  constructor() { this.list = []; }
  // 판자/통나무: 길이는 x 방향. a→b 로 놓는다
  beam(a, b, w, h, round, up = [0, 1, 0]) {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), L = D.length(), g = round ? new THREE.CylinderGeometry(w / 2, w / 2 * (0.9 + R() * 0.1), L, 8, 1).rotateZ(Math.PI / 2) : new THREE.BoxGeometry(L, h, w, 1, 1, 1);
    const n = g.attributes.position.count, r = R(); g.setAttribute('lp', new THREE.Float32BufferAttribute(g.attributes.position.array.slice(), 3)); g.setAttribute('rnd', new THREE.Float32BufferAttribute(new Float32Array(n).fill(r), 1));
    const X = D.normalize(), Z = new THREE.Vector3().crossVectors(X, new THREE.Vector3(...up)); if (Z.lengthSq() < 1e-4) Z.set(0, 0, 1); Z.normalize(); const Y = new THREE.Vector3().crossVectors(Z, X); g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(A.addScaledVector(X, L / 2))); this.list.push(g); return this;
  }
  mesh(mat) { const m = new THREE.Mesh(merge(this.list, { lp: 3, rnd: 1 }), mat); m.castShadow = m.receiveShadow = true; return m; }
}
function deck(k, x, y, z, r, hole) {      // 둥근 바닥
  const w = 0.3; for (let i = -r + w / 2; i < r; i += w) { const c = Math.sqrt(Math.max(0, r * r - i * i)), h = Math.abs(i) < hole ? Math.sqrt(hole * hole - i * i) : 0, e = () => (R() - 0.5) * 0.14, dy = (R() - 0.5) * 0.02; for (const [a, b] of h ? [[-c, -h], [h, c]] : [[-c, c]]) if (b - a > 0.2) k.beam([x + a + e(), y - 0.04 + dy, z + i], [x + b + e(), y - 0.04 + dy, z + i], w - 0.025, 0.07); }
  const n = Math.round(r * 2.4); for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; k.beam([x + Math.cos(a) * (r - 0.12), y - 0.17, z + Math.sin(a) * (r - 0.12)], [x + Math.cos(b) * (r - 0.12), y - 0.17, z + Math.sin(b) * (r - 0.12)], 0.17, 0, true); if (i % 2 === 0) k.beam([x + Math.cos(a) * hole * 0.8, y - 2.3, z + Math.sin(a) * hole * 0.8], [x + Math.cos(a) * r * 0.86, y - 0.2, z + Math.sin(a) * r * 0.86], 0.2, 0, true); }
}
function rail(k, x, y, z, r, gaps) {
  const n = Math.round(r * 3.6); const open = (a) => gaps.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 0.75 / r + 0.1); const pt = (a, h) => [x + Math.cos(a) * (r - 0.14), y + h, z + Math.sin(a) * (r - 0.14)];
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; if (!open(a)) k.beam(pt(a, -0.1), pt(a, 1.05 + R() * 0.08), 0.1, 0, true); if (open(a) || open(b)) continue; k.beam(pt(a - 0.03, 0.98), pt(b + 0.03, 0.98 + R() * 0.03), 0.08, 0, true); k.beam(pt(a, 0.5), pt(b, 0.52), 0.055, 0, true); }
}
export function createHouse(scene, world) {
  const wood = woodMaterial(), thatch = woodMaterial(true), rope = new THREE.MeshStandardNodeMaterial({ color: 0x8a6f45, roughness: 1 }), glow = new THREE.MeshBasicNodeMaterial(), lit = uniform(0.2); glow.colorNode = vec3(1, 0.55, 0.18).mul(lit);
  const home = new THREE.Mesh(trunk(1, 44, 40, 2.1), barkMaterial(world.bark, 2)); home.castShadow = home.receiveShadow = true; scene.add(home);
  const G = [0, 1, 2, 3, 4].map(() => { const g = new THREE.Group(); g.visible = false; scene.add(g); return g; });
  const tube = (a, b, sag, r = 0.025, seg = 14) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(A.clone().lerp(B, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0))); } const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 5), rope); m.castShadow = true; return m; };
  const lanterns = []; const lantern = (g, x, y, z) => { const k = new Kit(); k.beam([x, y, z], [x, y - 0.035, z], 0.2, 0, true); k.beam([x, y - 0.3, z], [x, y - 0.33, z], 0.2, 0, true); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; k.beam([x + Math.cos(a) * 0.085, y, z + Math.sin(a) * 0.085], [x + Math.cos(a) * 0.085, y - 0.32, z + Math.sin(a) * 0.085], 0.018, 0, true); } const m = k.mesh(wood); m.castShadow = false; g.add(m); const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), glow); b.position.set(x, y - 0.19, z); b.scale.y = 1.5; g.add(b, tube([x, y, z], [x, y + 0.5, z], 0, 0.008, 2)); };
  const lamps = [[4.4, 2.35, 2.2], [-4, 2.35, -2.6]].map(([x, y, z]) => { const l = new THREE.PointLight(0xff9a45, 0, 16, 1.6); l.position.set(x, DECK + y - 0.3, z); scene.add(l); return l; });
  const ladder = (k, x, z, nx, nz, y0, y1) => { const sx = -nz * 0.26, sz = nx * 0.26; for (const s of [-1, 1]) k.beam([x + sx * s, y0, z + sz * s], [x + sx * s, y1 + 1, z + sz * s], 0.075, 0, true); for (let y = y0 + 0.3; y < y1 + 0.8; y += 0.33) k.beam([x - sx * 1.15, y, z - sz * 1.15], [x + sx * 1.15, y + (R() - 0.5) * 0.03, z + sz * 1.15], 0.05, 0, true); };
  const RAD = 5.4, LA = 1.2;                               // 갑판 반지름, 사다리 각도
  const lx = Math.cos(LA) * (RAD + 0.12), lz = Math.sin(LA) * (RAD + 0.12), ZA = -2.2, zx = Math.cos(ZA) * (RAD - 0.3), zz = Math.sin(ZA) * (RAD - 0.3), ze = [Math.cos(ZA) * 44, 0, Math.sin(ZA) * 44]; ze[1] = heightAt(ze[0], ze[2]);
  const B1 = [world.trees[0].x, world.trees[0].z], B2 = [world.trees[1].x, world.trees[1].z], ba = Math.atan2(B1[1], B1[0]), bb = Math.atan2(B2[1], B2[0]);
  { // 1단계: 발판, 사다리, 집라인
    const k = new Kit(); deck(k, 0, DECK, 0, RAD, 1.75); ladder(k, lx, lz, Math.cos(LA), Math.sin(LA), 0, DECK); for (const [x, z] of [[4.4, 2.2], [-4, -2.6]]) { k.beam([x, DECK, z], [x, DECK + 2.7, z], 0.11, 0, true); k.beam([x, DECK + 2.62, z], [x * 0.87, DECK + 2.75, z * 0.87], 0.08, 0, true); lantern(G[1], x * 0.93, DECK + 2.2, z * 0.93); }
    k.beam([zx, DECK - 0.5, zz], [zx, DECK + 2.9, zz], 0.2, 0, true); k.beam([ze[0], ze[1] - 0.3, ze[2]], [ze[0], ze[1] + 2, ze[2]], 0.24, 0, true); for (let i = 0; i < 3; i++) { const x = -2.6 + i * 0.75; k.beam([x, DECK + 0.02, 3.4], [x, DECK + 0.5, 3.4], 0.62, 0, true); } G[1].add(k.mesh(wood), tube([zx, DECK + 2.7, zz], [ze[0], ze[1] + 1.7, ze[2]], 1.2, 0.03, 40));
  }
  { // 2단계: 오두막과 난간
    const k = new Kit(), t = new Kit(), y = DECK, X0 = -4.6, X1 = -1.9, Z0 = -2.4, Z1 = 2.1, H = 2.3; rail(k, 0, y, 0, RAD, [LA, ZA, ba, bb]);
    for (const [x, z] of [[X0, Z0], [X0, Z1], [X1, Z0], [X1, Z1]]) k.beam([x, y, z], [x, y + H + 0.1, z], 0.18, 0, true);
    for (let h = 0.1; h < H; h += 0.2) { const win = h > 0.95 && h < 1.65, j = () => (R() - 0.5) * 0.08, Y = y + h; for (const [a, b] of win ? [[Z0, -0.75], [0.55, Z1]] : [[Z0, Z1]]) k.beam([X0, Y, a + j()], [X0, Y, b + j()], 0.05, 0.185); k.beam([X0 + j(), Y, Z0], [X1 + j(), Y, Z0], 0.05, 0.185); k.beam([X0 + j(), Y, Z1], [X1 + j(), Y, Z1], 0.05, 0.185); if (h > 1.95) k.beam([X1, Y, Z0], [X1, Y, Z1], 0.05, 0.185); else k.beam([X1, Y, Z0], [X1, Y, -1.75 + j()], 0.05, 0.185); }
    const cx = (X0 + X1) / 2, ry = y + H + 1.25; k.beam([cx, ry, Z0 - 0.6], [cx, ry, Z1 + 0.6], 0.15, 0, true);
    for (const s of [-1, 1]) for (let r = 0; r < 8; r++) for (let z = Z0 - 0.55; z < Z1 + 0.5; z += 0.19) { const a = r / 8, b = a + 0.22, W = (X1 - X0) / 2 + 0.55, f = (q) => [cx + s * W * q, ry + 0.1 - q * 1.5 + 0.03 * R(), z + (R() - 0.5) * 0.07]; t.beam(f(a), f(Math.min(1.06, b)), 0.23, 0.05); }
    k.beam([X0 + 0.1, y + 0.45, Z0 + 0.5], [X1 - 0.6, y + 0.45, Z0 + 0.5], 0.9, 0.08); k.beam([X0 + 0.7, y + 0.8, 1.5], [X1 - 0.3, y + 0.8, 1.5], 0.7, 0.07); for (const x of [X0 + 0.8, X1 - 0.4]) k.beam([x, y, 1.5], [x, y + 0.8, 1.5], 0.08, 0, true); G[2].add(k.mesh(wood), t.mesh(thatch)); lantern(G[2], X1 + 0.45, y + 1.95, 1.8);
  }
  const bridge = (g, a, b, y) => { const A = new THREE.Vector3(a[0], y, a[1]), D = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]), L = D.length(), n = Math.round(L / 0.27), S = new THREE.Vector3(-D.z / L, 0, D.x / L), k = new Kit(), p = (t, s, h) => [A.x + D.x * t + S.x * s, y - Math.sin(t * Math.PI) * 0.45 + h, A.z + D.z * t + S.z * s]; for (let i = 0; i <= n; i++) k.beam(p(i / n, -0.62 - R() * 0.05, -0.04), p(i / n, 0.62 + R() * 0.05, -0.04), 0.2, 0.045); for (const s of [-0.6, 0.6]) { g.add(tube(p(0, s, 1), p(1, s, 1), 0.42), tube(p(0, s, -0.06), p(1, s, -0.06), 0.45)); for (let i = 1; i < 12; i++) g.add(tube(p(i / 12, s, 0), p(i / 12, s, 0.99), 0, 0.01, 1)); } g.add(k.mesh(wood)); };
  const dir = (p, r) => { const l = Math.hypot(...p); return [p[0] / l * r, p[1] / l * r]; }, off = (p, r) => { const l = Math.hypot(...p); return [p[0] - p[0] / l * r, p[1] - p[1] / l * r]; }, SR = 2.9;
  { const k = new Kit(); for (const [p, a] of [[B1, ba], [B2, bb]]) { deck(k, p[0], DECK, p[1], SR, 0.8); rail(k, p[0], DECK, p[1], SR, [a + Math.PI]); bridge(G[3], dir(p, RAD - 0.1), off(p, SR - 0.1), DECK); lantern(G[3], p[0] + 1.1, DECK + 2.1, p[1] + 1.1); k.beam([p[0] + 0.5, DECK + 2.6, p[1] + 0.5], [p[0] + 1.3, DECK + 2.6, p[1] + 1.3], 0.08, 0, true); } G[3].add(k.mesh(wood)); }
  const turret = new THREE.Group(), T2 = 0.2;
  { // 4단계: 망루와 자동 석궁, 말뚝 울타리
    const k = new Kit(); deck(k, 0, TOP, 0, 3.7, 1.35); rail(k, 0, TOP, 0, 3.7, [T2]); ladder(k, Math.cos(T2) * 3.0, Math.sin(T2) * 3.0, Math.cos(T2), Math.sin(T2), DECK, TOP); for (let i = 0; i < 54; i++) { const a = i / 54 * 6.283; if (i % 9 < 2) continue; const x = Math.cos(a) * 13.2, z = Math.sin(a) * 13.2, h = 1.7 + R() * 0.5; k.beam([x, -0.3, z], [x + Math.cos(a) * 0.75, h, z + Math.sin(a) * 0.75], 0.24, 0, true); } G[4].add(k.mesh(wood));
    const t = new Kit(); t.beam([-0.9, 0, 0], [0.8, 0, 0], 0.16, 0.14); for (const s of [-1, 1]) { t.beam([0.65, 0.02, 0], [0.45, 0.06, s * 0.55], 0.07, 0, true); t.beam([0.45, 0.06, s * 0.55], [0.1, 0.06, s * 0.95], 0.05, 0, true); } t.beam([-0.3, 0.1, 0], [1.05, 0.1, 0], 0.035, 0, true); t.beam([0, -1, 0], [0, 0, 0], 0.15, 0, true); turret.add(t.mesh(wood)); turret.position.set(-2.3, TOP + 1.25, 1.2); G[4].add(turret);
  }
  // 바닥 가시 함정
  const tk = new Kit(); for (let i = 0; i < 9; i++) { const a = R() * 6.28, r = R() * 0.6; tk.beam([Math.cos(a) * r, -0.1, Math.sin(a) * r], [Math.cos(a) * r * 1.4 + (R() - 0.5) * 0.3, 0.75 + R() * 0.4, Math.sin(a) * r * 1.4], 0.09, 0, true); } const trapGeo = merge(tk.list, { lp: 3, rnd: 1 }), trapMesh = new THREE.InstancedMesh(trapGeo, wood, 12), traps = []; trapMesh.castShadow = true; trapMesh.count = 0; trapMesh.frustumCulled = false; scene.add(trapMesh);
  for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 9 + (i % 3) * 1.6; traps.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); trapMesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(a).setPosition(traps[i].x, heightAt(traps[i].x, traps[i].z), traps[i].z)); }

  const house = {
    stage: 1, traps: 0, trapSpots: traps, turret, radius: RAD, side: [B1, B2], wood, rope,
    ladders: [{ x: lx, z: lz, y0: 0, y1: DECK, a: LA, stage: 1, r: RAD }, { x: Math.cos(T2) * 3.0, z: Math.sin(T2) * 3.0, y0: DECK, y1: TOP, a: T2, stage: 4, r: 3.0 }], zip: { a: new THREE.Vector3(zx, DECK + 2.7, zz), b: new THREE.Vector3(ze[0], ze[1] + 1.7, ze[2]) },
    set(stage, n) { house.stage = stage; house.traps = n; G.forEach((g, i) => { g.visible = i > 0 && i <= stage; }); trapMesh.count = n; },
    // (x,z)에서 y 보다 낮은 가장 높은 바닥
    floor(x, z, y) {
      let h = heightAt(x, z); const r = Math.hypot(x, z), up = (v) => { if (v <= y + 0.55 && v > h) h = v; };
      if (r < RAD) up(DECK); if (house.stage >= 4 && r < 3.7 && !(r > 2.5 && Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - T2), Math.cos(Math.atan2(z, x) - T2))) < 0.17)) up(TOP);
      if (house.stage >= 3) for (const p of house.side) { if (Math.hypot(x - p[0], z - p[1]) < SR) up(DECK); const l = Math.hypot(...p), t = (x * p[0] + z * p[1]) / l, s = Math.abs(x * p[1] - z * p[0]) / l, a = RAD - 0.4, b = l - SR + 0.4; if (s < 0.62 && t > a && t < b) up(DECK - Math.sin((t - a) / (b - a) * Math.PI) * 0.43); } return h;
    },
    // 난간 안쪽으로 되돌린다
    fence(p, y) {
      if (house.stage < 2 || Math.abs(y - DECK) > 0.7) return; const r = Math.hypot(p.x, p.z), a = Math.atan2(p.z, p.x), near = (g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 0.13;
      if (house.stage >= 3) for (const q of house.side) { const l = Math.hypot(...q), t = (p.x * q[0] + p.z * q[1]) / l, s = (p.x * q[1] - p.z * q[0]) / l; if (t > RAD - 0.5 && t < l - SR + 0.5 && Math.abs(s) < 1.2) { const c = Math.max(-0.45, Math.min(0.45, s)); p.x += q[1] / l * (c - s); p.z -= q[0] / l * (c - s); return; } const dx = p.x - q[0], dz = p.z - q[1], d = Math.hypot(dx, dz); if (d < SR + 0.3) { if (d > SR - 0.35) { p.x = q[0] + dx / d * (SR - 0.35); p.z = q[1] + dz / d * (SR - 0.35); } return; } }
      if (r > RAD - 0.35 && r < RAD + 0.4 && !near(LA) && !near(ZA)) { p.x *= (RAD - 0.35) / r; p.z *= (RAD - 0.35) / r; }
    },
    light(n, t) { lit.value = 0.25 + n * 3.4; lamps.forEach((l, i) => { l.intensity = n * 38 * (0.9 + Math.sin(t * 9 + i * 2) * 0.05 + Math.sin(t * 23 + i) * 0.04); }); },
  };
  house.set(1, 0); return house;
}
