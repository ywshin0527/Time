// 숲과 하늘, 낮밤. 구역별로 나눠 보이는 곳만 그린다.
import * as THREE from 'three/webgpu';
import { positionWorld, positionLocal, positionGeometry, normalGeometry, normalWorldGeometry, uv, time, sin, cos, mix, smoothstep, vec2, vec3, vec4, float, texture, mx_noise_float, instanceIndex, hash, pow, dot, max, normalize, uniform, cameraPosition, mod, floor, step } from 'three/tsl';
import { noiseTexture, triplanar, bumpFromGradient } from './textures.js';

export const LIMIT = 112;
const sm = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
export const heightAt = (x, z) => {
  const r = Math.sqrt(x * x + z * z), f = sm(16, 50, r), e = Math.max(0, r - LIMIT) / 18;
  return Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.07 + (Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) * 2.6 + Math.sin(x * 0.09) * Math.sin(z * 0.083) * 0.8) * f + e * e * 7;
};
const heightNode = (p) => { const f = smoothstep(16, 50, p.length()); return sin(p.x.mul(0.31)).mul(cos(p.y.mul(0.27))).mul(0.07).add(sin(p.x.mul(0.031).add(1)).mul(cos(p.y.mul(0.027))).mul(2.6).add(sin(p.x.mul(0.09)).mul(sin(p.y.mul(0.083))).mul(0.8)).mul(f)); };
let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function cardTexture(draw, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const frondTexture = () => cardTexture((g, w, h) => {
  for (let i = 0; i < 34; i++) { const t = i / 34, y = h - 12 - t * (h - 24), l = w * 0.47 * Math.sin(Math.min(1, t * 1.6 + 0.25) * 1.57) * Math.pow(1 - t, 0.55);
    for (const s of [-1, 1]) { g.fillStyle = `hsl(${78 + R() * 22},${42 + R() * 14}%,${20 + R() * 13}%)`; g.beginPath(); g.moveTo(w / 2, y + 7); g.quadraticCurveTo(w / 2 + s * l * 0.5, y - 14, w / 2 + s * l, y - 24 - t * 12); g.quadraticCurveTo(w / 2 + s * l * 0.5, y + 7, w / 2, y - 4); g.fill(); } }
  g.strokeStyle = '#5b5a26'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 14); g.stroke();
}, 256, 512);
const leafTexture = () => cardTexture((g, w, h) => { for (let i = 0; i < 330; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * w * 0.44, l = 12 + R() * 15; g.save(); g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.rotate(R() * 6.28); g.fillStyle = `hsl(${74 + R() * 30},${38 + R() * 18}%,${15 + R() * 17}%)`; g.beginPath(); g.ellipse(0, 0, l, l * 0.36, 0, 0, 6.28); g.fill(); g.restore(); } }, 512, 512);

export function merge(list, extra = {}) {
  const o = { position: [], normal: [], uv: [] }, size = { position: 3, normal: 3, uv: 2, ...extra }, idx = []; let base = 0; for (const k in extra) o[k] = [];
  for (const g of list) { for (const k in o) for (const v of g.attributes[k].array) o[k].push(v); if (g.index) for (const i of g.index.array) idx.push(i + base); else for (let i = 0; i < g.attributes.position.count; i++) idx.push(i + base); base += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); for (const k in o) g.setAttribute(k, new THREE.Float32BufferAttribute(o[k], size[k])); return g;
}
export function trunk(kind, H = 38, seg = 20, base = 0.62) {
  const g = new THREE.CylinderGeometry(1, 1, H, seg, 22, true), p = g.attributes.position, n = 5 + kind, q = base / 0.62;
  for (let i = 0; i < p.count; i++) {
    const y = Math.pow((p.getY(i) + H / 2) / H, 1.7) * H, a = Math.atan2(p.getZ(i), p.getX(i)), root = Math.exp(-y * 0.75 / q) * 1.7 * q * Math.pow(Math.abs(Math.cos(a * n / 2 + kind)), 3) * (q > 1 ? 0.75 : 1), lean = q > 1 ? 0.2 : 1;
    const r = base * (1 - y / H * 0.86) + root + (Math.sin(a * 7 + y * 0.3) * 0.025 + Math.sin(a * 3 + y * 0.6 + kind) * 0.05) * q;
    p.setXYZ(i, Math.cos(a) * r + (Math.sin(y * 0.16 + kind * 2) - Math.sin(kind * 2)) * 0.55 * lean, y - 0.4, Math.sin(a) * r + (Math.cos(y * 0.13 + kind) - Math.cos(kind)) * 0.4 * lean);
  }
  g.computeVertexNormals(); return g;
}
function plant(fronds, length, lift) {
  const list = [];
  for (let i = 0; i < fronds; i++) {
    const g = new THREE.PlaneGeometry(length * 0.38, length, 2, 5), p = g.attributes.position, L = lift * (0.75 + R() * 0.5);
    for (let v = 0; v < p.count; v++) { const t = p.getY(v) / length + 0.5, x = p.getX(v); p.setXYZ(v, x, Math.sin(t * 2.15) * L * length * 0.62 - Math.abs(x) * 0.35, t * length * 0.8); }
    g.rotateY(i / fronds * 6.28 + R() * 0.5); g.computeVertexNormals(); const n = g.attributes.normal; for (let v = 0; v < n.count; v++) if (n.getY(v) < 0) n.setXYZ(v, -n.getX(v), -n.getY(v), -n.getZ(v)); list.push(g);
  }
  return merge(list);
}
function tuft() {
  const list = [];
  for (let i = 0; i < 7; i++) { const h = 0.16 + R() * 0.26, g = new THREE.PlaneGeometry(0.026, h, 1, 2), p = g.attributes.position, b = 0.08 + R() * 0.24; for (let v = 0; v < p.count; v++) { const t = p.getY(v) / h + 0.5; p.setXYZ(v, p.getX(v) * (1 - t * 0.9), t * h, t * t * b); } g.rotateY(R() * 6.28); g.translate((R() - 0.5) * 0.24, 0, (R() - 0.5) * 0.24); const n = g.attributes.normal; for (let v = 0; v < n.count; v++) n.setXYZ(v, 0, 1, 0); list.push(g); }
  return merge(list);
}
export function barkMaterial(bark, base = 1) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 }), t = triplanar(bark, positionGeometry.mul(vec3(1, 0.28, 1)), normalGeometry.mul(vec3(1, 0.01, 1)).normalize(), 0.62 / base);
  const mossy = smoothstep(0.15, 0.7, mx_noise_float(positionWorld.mul(0.8)).add(normalWorldGeometry.y).add(smoothstep(4 * base, 0, positionWorld.y).mul(0.45)));
  m.colorNode = mix(mix(vec3(0.018, 0.013, 0.01), vec3(0.105, 0.077, 0.053), t.z), vec3(0.07, 0.1, 0.026), mossy.mul(0.75)).mul(t.w.add(0.5)); m.normalNode = bumpFromGradient(t.xy3.mul(0.05 * base), positionGeometry); return m;
}

export function createWorld(scene) {
  const U = { sun: uniform(new THREE.Vector3(0, 1, 0)), fog: uniform(new THREE.Color()), top: uniform(new THREE.Color()), glow: uniform(new THREE.Color()), night: uniform(0) };
  scene.fog = new THREE.FogExp2(0x9fae98, 0.0165);
  const dir = normalize(positionWorld.sub(cameraPosition)), g0 = max(0, dot(dir, U.sun)), sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 20), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
  const cell = floor(dir.mul(110)), star = step(0.9965, hash(cell.x.mul(7.1).add(cell.y.mul(157)).add(cell.z.mul(1131)))).mul(U.night).mul(smoothstep(0.12, 0.5, dir.y)).mul(0.8);
  sky.material.colorNode = mix(U.fog, U.top, smoothstep(0.06, 0.75, dir.y)).add(U.glow.mul(pow(g0, 7).mul(0.45).add(pow(g0, 90).mul(1.5)).add(smoothstep(0.9985, 0.9992, g0).mul(U.night).mul(5)))).add(star); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  const W = 32, Hh = 16, px = new Float32Array(W * Hh * 4); for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const e = (y + 0.5) / Hh * 2 - 1, s = Math.max(0, 1 - Math.abs(e - 0.4) * 2) * Math.max(0, Math.cos((x / W - 0.65) * 6.28)); px.set(e > 0 ? [0.5 + s * 1.4, 0.62 + s * 1.1, 0.62 + s * 0.7, 1] : [0.13, 0.12, 0.07, 1], (x + y * W) * 4); }
  const env = new THREE.DataTexture(px, W, Hh, THREE.RGBAFormat, THREE.FloatType); env.mapping = THREE.EquirectangularReflectionMapping; env.magFilter = env.minFilter = THREE.LinearFilter; env.needsUpdate = true; scene.environment = env;
  const sun = new THREE.DirectionalLight(0xffdca6, 6.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 110 }); scene.add(sun, sun.target);

  const noise = noiseTexture('ground'), bark = noiseTexture('bark'), P = positionWorld;
  const gg = new THREE.PlaneGeometry(300, 300, 220, 220); gg.rotateX(-Math.PI / 2); for (let i = 0, p = gg.attributes.position; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i))); gg.computeVertexNormals();
  const gm = new THREE.MeshStandardNodeMaterial(), turn = (a, s) => vec2(P.x.mul(Math.cos(a)).sub(P.z.mul(Math.sin(a))), P.x.mul(Math.sin(a)).add(P.z.mul(Math.cos(a)))).mul(s), wide = mx_noise_float(P.xz.mul(0.35)).add(mx_noise_float(P.xz.mul(0.11)).mul(0.8)), t1 = texture(noise, turn(0.4, 0.23)), t3 = texture(noise, turn(1.1, 0.61));
  const yard = smoothstep(17, 5, P.xz.length()), moss = smoothstep(-0.35, 0.3, wide.add(t1.z).sub(0.5).sub(yard.mul(0.7)));
  gm.colorNode = mix(mix(vec3(0.075, 0.052, 0.033), vec3(0.12, 0.075, 0.038), smoothstep(0.42, 0.66, t3.z.add(wide.mul(0.12)))), vec3(0.05, 0.075, 0.018), moss.mul(0.8)).mul(t3.w.add(0.55)).mul(t1.z.add(0.5)); gm.roughnessNode = mix(float(0.62), float(0.95), smoothstep(0.35, 0.55, t1.z));
  const gr = t1.xy.mul(2).sub(1).mul(0.05).add(t3.xy.mul(2).sub(1).mul(0.045)); gm.normalNode = bumpFromGradient(vec3(gr.x, 0, gr.y), P); const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; scene.add(ground);

  // 구역별 묶음
  const chunks = [], CELL = 42;
  const scatter = (geo, mat, list, shadow = true) => { const by = {}; for (const o of list) (by[Math.floor(o.x / CELL) + ',' + Math.floor(o.z / CELL)] ||= []).push(o); const d = new THREE.Object3D(); for (const k in by) { const m = new THREE.InstancedMesh(geo, mat, by[k].length); by[k].forEach((o, i) => { d.position.set(o.x, o.y ?? heightAt(o.x, o.z) - 0.03, o.z); d.rotation.set(0, o.a ?? R() * 6.28, 0); d.scale.set(o.s, o.sy ?? o.s, o.s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); chunks.push(m); } };
  const ring = (n, a, b, lo, hi, gap = 0) => { const l = []; let tries = 0; while (l.length < n && tries++ < n * 30) { const q = R() * 6.28, r = Math.sqrt(a * a + R() * (b * b - a * a)), x = Math.cos(q) * r, z = Math.sin(q) * r; if (gap && l.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < gap * gap)) continue; l.push({ x, z, s: lo + R() * (hi - lo) }); } return l; };
  // 나무 (집 옆 두 그루는 다리로 이어질 자리)
  const trees = [{ x: 15, z: 3, s: 1.3 }, { x: -9, z: 13, s: 1.3 }], bm = barkMaterial(bark);
  for (const t of ring(760, 21, 134, 0.65, 1.5, 3.6)) if (Math.sin(t.x * 0.07 + 2) * Math.cos(t.z * 0.06) < 0.45) trees.push(t);
  for (let k = 0; k < 3; k++) scatter(trunk(k), bm, trees.filter((_, i) => i % 3 === k).map((t) => ({ ...t, y: heightAt(t.x, t.z), sy: 0.9 + t.s * 0.2 })));
  const sway = (amt, sp) => vec3(sin(time.mul(sp).add(P.x.mul(0.6)).add(P.z.mul(0.45))), 0, cos(time.mul(sp * 0.8).add(P.x))).mul(amt);
  const card = (map, amt, sp) => { const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.45, roughness: 0.7 }), c = texture(map); m.colorNode = vec4(c.rgb.mul(hash(instanceIndex).mul(0.6).add(0.7)), c.a); m.emissiveNode = c.rgb.mul(vec3(0.5, 0.6, 0.15)).mul(U.night.oneMinus().mul(0.22)); m.positionNode = positionLocal.add(sway(1, sp).mul(uv().y.mul(uv().y)).mul(amt)); return m; };
  const leaf = card(leafTexture(), 0.12, 0.9), quads = []; for (let i = 0; i < 6; i++) { const g = new THREE.PlaneGeometry(4.8, 4.8); g.rotateX(-1.57 + (R() - 0.5) * 2.2); g.rotateY(R() * 6.28); g.translate((R() - 0.5) * 3, (R() - 0.5) * 2, (R() - 0.5) * 3); quads.push(g); } const leafGeo = merge(quads), lv = [];
  for (const t of trees) for (let i = 0; i < 6; i++) { const a = R() * 6.28, r = R() * 5; lv.push({ x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, y: heightAt(t.x, t.z) + 12 + R() * 23, s: 0.8 + R() * 0.8 }); }
  for (let i = 0; i < 46; i++) { const a = R() * 6.28, r = 4 + R() * 9; lv.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 21 + R() * 17, s: 1 + R() }); } scatter(leafGeo, leaf, lv);
  const frond = card(frondTexture(), 0.05, 1.5); scatter(plant(9, 1.5, 0.75), frond, ring(1500, 19, 125, 0.6, 1.5), false); scatter(plant(13, 3.2, 1), frond, ring(320, 24, 125, 0.7, 1.3)); scatter(plant(7, 0.6, 0.6), frond, ring(900, 7, 100, 0.5, 1.2), false);
  const rg = new THREE.IcosahedronGeometry(1, 4); for (let i = 0, p = rg.attributes.position; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 3 + y * 2) + 0.1 * Math.sin(y * 5 + q * 4) + 0.05 * Math.sin(q * 11 + x * 9); p.setXYZ(i, x * k, y * k * 0.68, q * k); } rg.computeVertexNormals();
  const rm = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 }), rt = triplanar(noise, positionGeometry, normalGeometry, 0.5); rm.colorNode = mix(vec3(0.1, 0.095, 0.085), vec3(0.24, 0.225, 0.2), rt.z).mul(rt.w.add(0.55)).mul(mix(vec3(1), vec3(0.55, 0.75, 0.25), smoothstep(0.35, 0.9, normalWorldGeometry.y.add(rt.z.mul(0.5)).sub(0.2)))); rm.normalNode = bumpFromGradient(rt.xy3.mul(0.09), positionGeometry);
  const rocks = ring(230, 20, 120, 0.25, 1.6); scatter(rg, rm, rocks);
  // 풀: 나를 따라다니는 50m 짜리 풀밭. 위치·바람 모두 그래픽카드가 계산
  const N = 26000, SZ = 52, id = instanceIndex.toFloat(), hx = hash(id), hz = hash(id.add(50000)), ctr = uniform(new THREE.Vector2()), off = vec2(hx, hz).mul(SZ), gp = mod(off.sub(ctr), SZ).sub(SZ / 2).add(ctr), d = gp.sub(ctr).length();
  const patch = sin(gp.x.mul(0.42).add(1.3)).mul(cos(gp.y.mul(0.37))).add(sin(gp.x.mul(0.17).sub(gp.y.mul(0.21)))), keep = smoothstep(-0.55, 0.25, patch.add(hash(id.add(9)).sub(0.5))).mul(smoothstep(SZ / 2, SZ / 2 - 9, d)).mul(smoothstep(4.5, 13, gp.length().add(hash(id.add(77)).mul(5)))), an = hash(id.add(333)).mul(6.28), sc = hash(id.add(21)).mul(0.9).add(0.6).mul(keep);
  const gmat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 }), q = positionGeometry; gmat.colorNode = mix(vec3(0.04, 0.06, 0.015), mix(vec3(0.14, 0.23, 0.045), vec3(0.3, 0.27, 0.09), hx.mul(hx)), uv().y);
  const wind = sin(time.mul(1.7).add(gp.x.mul(0.6)).add(gp.y.mul(0.45))).mul(0.05).mul(uv().y.mul(uv().y)); gmat.positionNode = vec3(q.x.mul(cos(an)).sub(q.z.mul(sin(an))).mul(sc).add(gp.x).add(wind), q.y.mul(sc).add(heightNode(gp)).sub(0.01), q.x.mul(sin(an)).add(q.z.mul(cos(an))).mul(sc).add(gp.y));
  const grass = new THREE.InstancedMesh(tuft(), gmat, N), I = new THREE.Matrix4(); for (let i = 0; i < N; i++) grass.setMatrixAt(i, I); grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);
  // 떠다니는 먼지, 밤에는 반딧불
  const mm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), mo = (s) => hash(id.add(s)); const mp = mod(vec2(mo(1), mo(9000)).mul(40).sub(ctr), 40).sub(20).add(ctr);
  mm.positionNode = vec3(mp.x.add(sin(time.mul(0.2).add(id)).mul(0.8)), heightNode(mp).add(mo(5000).mul(5)).add(0.3).add(sin(time.mul(0.3).add(id.mul(2))).mul(0.3)), mp.y); mm.scaleNode = vec2(mix(0.022, 0.05, U.night)); mm.colorNode = mix(vec3(1, 0.85, 0.55), vec3(0.6, 1, 0.2), U.night); mm.opacityNode = smoothstep(0.5, 0.05, uv().sub(0.5).length()).mul(mix(0.5, sin(time.mul(2).add(id.mul(3))).max(0), U.night)); const motes = new THREE.Sprite(mm); motes.count = 260; motes.frustumCulled = false; scene.add(motes);

  const grid = new Map(), key = (x, z) => Math.floor(x / 6) * 1000 + Math.floor(z / 6); const solid = [...trees.map((t) => ({ x: t.x, z: t.z, r: t.s * 1.0 + 0.1 })), ...rocks.filter((r) => r.s > 0.8).map((r) => ({ x: r.x, z: r.z, r: r.s * 0.95, low: r.s * 0.6 }))]; for (const t of solid) { const k = key(t.x, t.z); grid.has(k) ? grid.get(k).push(t) : grid.set(k, [t]); }
  const around = (x, z, f) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const t of grid.get(key(x + i * 6, z + j * 6)) || []) f(t); };
  const C = (h) => new THREE.Color(h), mixC = (o, a, b, t) => o.copy(a).lerp(b, t), pal = { fog: [C(0x9fae98), C(0xc07a48), C(0x20323c), C(0x4a1a1c)], top: [C(0x5f8294), C(0x54506e), C(0x060d18), C(0x1a0508)], glow: [C(0xffcc80), C(0xff8030), C(0x8fb0d8), C(0xff4030)], light: [C(0xffdca6), C(0xff9a52), C(0x9cc0ff), C(0xff7a66)] };
  const world = {
    sun, grass, trees, rocks, bark, noise, around, U, grassN: N, dusk: 0, night: 0,
    // a: 0 아침 ~ 1 저녁, night 0~1, red: 붉은 달
    setTime(a, dusk, night, red) {
      world.night = night; U.night.value = night; for (const [k, o] of [['fog', U.fog.value], ['top', U.top.value], ['glow', U.glow.value], ['light', sun.color]]) { mixC(o, pal[k][0], pal[k][1], dusk); o.lerp(pal[k][red ? 3 : 2], night); }
      scene.fog.color.copy(U.fog.value); scene.fog.density = 0.0165 + night * 0.004; const el = night > 0.5 ? 0.95 : 0.35 + Math.sin(Math.PI * a) * 0.75 * (1 - dusk) - dusk * 0.12, az = night > 0.5 ? 2.2 : 1.9 + a * 1.7;
      U.sun.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)); sun.intensity = (6.5 - dusk * 2) * (1 - night) * 1 + 3.4 * Math.max(0, night * 2 - 1); scene.environmentIntensity = 0.6 - dusk * 0.15 - night * 0.12;
    },
    update(x, z) { ctr.value.set(x, z); sky.position.set(x, 0, z); const X = Math.round(x), Z = Math.round(z); sun.target.position.set(X, heightAt(X, Z), Z); sun.position.copy(U.sun.value).multiplyScalar(55).add(sun.target.position); for (const m of chunks) { const c = m.boundingSphere; m.visible = Math.hypot(c.center.x - x, c.center.z - z) - c.radius < 95; } },
  };
  world.setTime(0.2, 0, 0); return world;
}
