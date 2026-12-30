// 안개 낀 백악기 숲: 땅, 큰 나무, 양치식물, 풀, 햇빛
import * as THREE from 'three/webgpu';
import {
  positionWorld, positionLocal, positionGeometry, normalWorld, normalGeometry, uv, time, sin, cos, mix, smoothstep, vec2, vec3, vec4, float, texture, mx_noise_float,
  instanceIndex, hash, color, normalWorldGeometry, pow, dot, max, normalize,
} from 'three/tsl';
import { noiseTexture, triplanar, bumpFromGradient } from './textures.js';

export const SUN = new THREE.Vector3(-0.42, 0.62, 0.66).normalize();
export const heightAt = (x, z) => {
  const r = Math.hypot(x, z), far = Math.min(1, Math.max(0, (r - 22) / 30));
  return (Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.07 + Math.sin(x * 0.9 + z * 0.7) * 0.02) + far * far * (Math.sin(x * 0.09) * 1.3 + Math.cos(z * 0.11 + 1) * 1.3 + 2.2);
};
let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const FOG = 0x9fae98;

function cardTexture(draw, w = 256, h = 512) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const frondTexture = () => cardTexture((g, w, h) => {
  g.fillStyle = 'rgba(58,84,28,0)'; g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const t = i / 34, y = h - 12 - t * (h - 24), l = w * 0.47 * Math.sin(Math.min(1, t * 1.6 + 0.25) * 1.57) * Math.pow(1 - t, 0.55);
    for (const s of [-1, 1]) {
      g.fillStyle = `hsl(${78 + R() * 22},${42 + R() * 14}%,${20 + R() * 13}%)`;
      g.beginPath(); g.moveTo(w / 2, y + 7); g.quadraticCurveTo(w / 2 + s * l * 0.5, y - 14, w / 2 + s * l, y - 24 - t * 12); g.quadraticCurveTo(w / 2 + s * l * 0.5, y + 7, w / 2, y - 4); g.fill();
    }
  }
  g.strokeStyle = '#5b5a26'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 14); g.stroke();
});
const leafTexture = () => cardTexture((g, w, h) => {
  for (let i = 0; i < 330; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * w * 0.44, l = 12 + R() * 15;
    g.save(); g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.rotate(R() * 6.28);
    g.fillStyle = `hsl(${74 + R() * 30},${38 + R() * 18}%,${15 + R() * 17}%)`;
    g.beginPath(); g.ellipse(0, 0, l, l * 0.36, 0, 0, 6.28); g.fill(); g.restore();
  }
}, 512, 512);

function merge(list) {
  const o = { position: [], normal: [], uv: [] }, idx = []; let base = 0;
  for (const g of list) {
    for (const k in o) for (const v of g.attributes[k].array) o[k].push(v);
    for (const i of g.index.array) idx.push(i + base);
    base += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  for (const k in o) g.setAttribute(k, new THREE.Float32BufferAttribute(o[k], k === 'uv' ? 2 : 3));
  return g;
}
function trunk(kind) {
  const H = 38, g = new THREE.CylinderGeometry(1, 1, H, 40, 44, true), p = g.attributes.position, n = 5 + kind;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + H / 2, a = Math.atan2(p.getZ(i), p.getX(i));
    const root = Math.exp(-y * 0.75) * 1.7 * Math.pow(Math.abs(Math.cos(a * n / 2 + kind)), 3);
    const r = 0.62 * (1 - y / H * 0.86) + root + Math.sin(a * 7 + y * 0.3) * 0.025 + Math.sin(a * 3 + y * 0.6 + kind) * 0.05;
    p.setXYZ(i, Math.cos(a) * r + Math.sin(y * 0.16 + kind * 2) * 0.55 - Math.sin(kind * 2) * 0.55, y - 0.4, Math.sin(a) * r + Math.cos(y * 0.13 + kind) * 0.4 - Math.cos(kind) * 0.4);
  }
  g.computeVertexNormals(); return g;
}
function plant(fronds, length, lift) {
  const list = [];
  for (let i = 0; i < fronds; i++) {
    const g = new THREE.PlaneGeometry(length * 0.38, length, 2, 7), p = g.attributes.position, a = i / fronds * 6.28 + R() * 0.5, L = lift * (0.75 + R() * 0.5);
    for (let v = 0; v < p.count; v++) {
      const t = p.getY(v) / length + 0.5, x = p.getX(v);
      p.setXYZ(v, x, Math.sin(t * 2.15) * L * length * 0.62 - Math.abs(x) * 0.35, t * length * 0.8);
    }
    g.rotateY(a); g.computeVertexNormals();
    const n = g.attributes.normal; for (let v = 0; v < n.count; v++) { if (n.getY(v) < 0) n.setXYZ(v, -n.getX(v), -n.getY(v), -n.getZ(v)); }
    list.push(g);
  }
  return merge(list);
}
function tuft() {
  const list = [];
  for (let i = 0; i < 7; i++) {
    const h = 0.16 + R() * 0.26, g = new THREE.PlaneGeometry(0.026, h, 1, 2), p = g.attributes.position, bend = 0.08 + R() * 0.24;
    for (let v = 0; v < p.count; v++) { const t = p.getY(v) / h + 0.5; p.setXYZ(v, p.getX(v) * (1 - t * 0.9), t * h, t * t * bend); }
    g.rotateY(R() * 6.28); g.translate((R() - 0.5) * 0.24, 0, (R() - 0.5) * 0.24);
    const n = g.attributes.normal; for (let v = 0; v < n.count; v++) n.setXYZ(v, 0, 1, 0);
    list.push(g);
  }
  return merge(list);
}
function scatter(scene, geo, mat, count, place, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, count), o = new THREE.Object3D();
  for (let i = 0; i < count; i++) { o.rotation.set(0, R() * 6.28, 0); place(o, i); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
  m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m;
}

export function createWorld(scene) {
  scene.fog = new THREE.FogExp2(FOG, 0.0165);
  // 하늘: 위는 푸르고 해 쪽은 뿌옇게 밝다
  const dir = normalize(positionWorld.sub(vec3(0, 2, 0))), glow = max(0, dot(dir, vec3(SUN.x, SUN.y, SUN.z)));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.material.colorNode = mix(color(FOG), vec3(0.36, 0.5, 0.58), smoothstep(0.08, 0.8, dir.y)).add(vec3(1, 0.8, 0.5).mul(pow(glow, 7).mul(0.45).add(pow(glow, 90).mul(1.5))));
  sky.renderOrder = -1; scene.add(sky);
  // 반사광용 작은 환경 그림
  const W = 32, Hh = 16, px = new Float32Array(W * Hh * 4);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const e = (y + 0.5) / Hh * 2 - 1, s = Math.max(0, 1 - Math.abs(e - 0.4) * 2) * Math.max(0, Math.cos((x / W - 0.65) * 6.28));
    px.set(e > 0 ? [0.5 + s * 1.4, 0.62 + s * 1.1, 0.62 + s * 0.7, 1] : [0.13, 0.12, 0.07, 1], (x + y * W) * 4);
  }
  const env = new THREE.DataTexture(px, W, Hh, THREE.RGBAFormat, THREE.FloatType);
  env.mapping = THREE.EquirectangularReflectionMapping; env.magFilter = env.minFilter = THREE.LinearFilter; env.needsUpdate = true;
  scene.environment = env; scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight(0xffdca6, 6.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
  scene.add(sun, sun.target);

  const noise = noiseTexture('ground'), bark = noiseTexture('bark');
  // 땅
  const gg = new THREE.PlaneGeometry(220, 220, 200, 200); gg.rotateX(-Math.PI / 2);
  for (let i = 0, p = gg.attributes.position; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
  gg.computeVertexNormals();
  const gm = new THREE.MeshStandardNodeMaterial(), P = positionWorld;
  const turn = (a, s) => vec2(P.x.mul(Math.cos(a)).sub(P.z.mul(Math.sin(a))), P.x.mul(Math.sin(a)).add(P.z.mul(Math.cos(a)))).mul(s);
  const wide = mx_noise_float(P.xz.mul(0.35)).add(mx_noise_float(P.xz.mul(0.11)).mul(0.8)), t1 = texture(noise, turn(0.4, 0.23)), t3 = texture(noise, turn(1.1, 0.61));
  const moss = smoothstep(-0.35, 0.3, wide.add(t1.z).sub(0.5)), litter = smoothstep(0.42, 0.66, t3.z.add(wide.mul(0.12)));
  gm.colorNode = mix(mix(vec3(0.075, 0.052, 0.033), vec3(0.12, 0.075, 0.038), litter), vec3(0.05, 0.075, 0.018), moss.mul(0.8)).mul(t3.w.add(0.55)).mul(t1.z.add(0.5));
  gm.roughnessNode = mix(float(0.62), float(0.95), smoothstep(0.35, 0.55, t1.z));
  const gr = t1.xy.mul(2).sub(1).mul(0.05).add(t3.xy.mul(2).sub(1).mul(0.045));
  gm.normalNode = bumpFromGradient(vec3(gr.x, 0, gr.y), P);
  const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; scene.add(ground);

  // 나무
  const bm = new THREE.MeshStandardNodeMaterial(), bp = positionGeometry.mul(vec3(1, 0.28, 1));
  const bt = triplanar(bark, bp, normalGeometry.mul(vec3(1, 0.01, 1)).normalize(), 0.62), mossy = smoothstep(0.15, 0.7, mx_noise_float(P.mul(0.8)).add(normalWorldGeometry.y).add(smoothstep(4, 0, P.y).mul(0.45)));
  bm.colorNode = mix(mix(vec3(0.018, 0.013, 0.01), vec3(0.105, 0.077, 0.053), bt.z), vec3(0.075, 0.105, 0.028), mossy.mul(0.75)).mul(bt.w.add(0.5));
  bm.roughness = 0.92; bm.normalNode = bumpFromGradient(bt.xy3.mul(0.05), positionGeometry);
  const trees = [];
  while (trees.length < 120) {
    const a = R() * 6.28, r = trees.length < 34 ? 20 + R() * 9 : 27 + R() * 50, x = Math.cos(a) * r, zz = Math.sin(a) * r;
    if (trees.every((t) => Math.hypot(t.x - x, t.z - zz) > 3.4)) trees.push({ x, z: zz, s: 0.65 + R() * 0.85 });
  }
  for (let k = 0; k < 3; k++) {
    const mine = trees.filter((_, i) => i % 3 === k);
    scatter(scene, trunk(k), bm, mine.length, (o, i) => { const t = mine[i]; o.position.set(t.x, heightAt(t.x, t.z), t.z); o.scale.set(t.s, 0.9 + t.s * 0.2, t.s); });
  }
  const sway = (amt, speed) => {
    const w = sin(time.mul(speed).add(positionWorld.x.mul(0.6)).add(positionWorld.z.mul(0.45))); return vec3(w, 0, cos(time.mul(speed * 0.8).add(positionWorld.x))).mul(amt);
  };
  const card = (map, amt, speed) => {
    const m = new THREE.MeshStandardNodeMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.45, roughness: 0.7 });
    const c = texture(map), v = hash(instanceIndex).mul(0.6).add(0.7); m.colorNode = vec4(c.rgb.mul(v), c.a);
    m.emissiveNode = c.rgb.mul(vec3(0.5, 0.6, 0.15)).mul(0.22);      // 잎을 통과한 빛
    m.positionNode = positionLocal.add(sway(1, speed).mul(uv().y.mul(uv().y)).mul(amt));
    return m;
  };
  // 잎 뭉치
  const leaf = card(leafTexture(), 0.12, 0.9), quads = [];
  for (let i = 0; i < 6; i++) { const g = new THREE.PlaneGeometry(4.4, 4.4); g.rotateX(-1.57 + (R() - 0.5) * 2.2); g.rotateY(R() * 6.28); g.translate((R() - 0.5) * 3, (R() - 0.5) * 2, (R() - 0.5) * 3); quads.push(g); }
  scatter(scene, merge(quads), leaf, trees.length * 8, (o, i) => {
    const t = trees[i % trees.length], a = R() * 6.28, r = R() * 5; o.position.set(t.x + Math.cos(a) * r, heightAt(t.x, t.z) + 11 + R() * 24, t.z + Math.sin(a) * r); o.scale.setScalar(0.7 + R() * 0.8);
  });
  // 양치식물
  const frond = card(frondTexture(), 0.05, 1.5);
  const ring = (a, b, min, max) => (o) => {
    const q = R() * 6.28, r = a + Math.pow(R(), 0.8) * (b - a), x = Math.cos(q) * r, zz = Math.sin(q) * r; o.position.set(x, heightAt(x, zz) - 0.03, zz); o.scale.setScalar(min + R() * (max - min));
  };
  scatter(scene, plant(9, 1.5, 0.75), frond, 420, ring(16, 52, 0.6, 1.5));
  scatter(scene, plant(13, 3.2, 1), frond, 90, ring(21, 50, 0.7, 1.3));
  scatter(scene, plant(7, 0.6, 0.6), frond, 260, ring(5, 26, 0.5, 1.2), false);
  // 풀: 그래픽카드가 바람을 계산한다
  const gmat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 }), hu = hash(instanceIndex);
  gmat.colorNode = mix(vec3(0.04, 0.06, 0.015), mix(vec3(0.14, 0.23, 0.045), vec3(0.3, 0.27, 0.09), hu.mul(hu)), uv().y);
  gmat.positionNode = positionLocal.add(sway(0.05, 1.7).mul(uv().y.mul(uv().y)));
  const grass = scatter(scene, tuft(), gmat, 22000, (o) => {
    let x, zz, n, tries = 0;
    do { const q = R() * 6.28, r = Math.sqrt(R()) * 34; x = Math.cos(q) * r; zz = Math.sin(q) * r; n = Math.sin(x * 0.42 + 1.3) * Math.cos(zz * 0.37) + Math.sin(x * 0.17 - zz * 0.21); } while (n < R() * 1.1 - 0.35 && ++tries < 6);
    o.position.set(x, heightAt(x, zz) - 0.01, zz); o.scale.setScalar(0.6 + R() * 0.9);
  }, false);
  // 바위
  const rg = new THREE.IcosahedronGeometry(1, 5);
  for (let i = 0, p = rg.attributes.position; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 3 + y * 2) + 0.1 * Math.sin(y * 5 + q * 4) + 0.05 * Math.sin(q * 11 + x * 9); p.setXYZ(i, x * k, y * k * 0.68, q * k); }
  rg.computeVertexNormals();
  const rm = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 }), rt = triplanar(noise, positionGeometry, normalGeometry, 0.5);
  rm.colorNode = mix(vec3(0.1, 0.095, 0.085), vec3(0.24, 0.225, 0.2), rt.z).mul(rt.w.add(0.55)).mul(mix(vec3(1), vec3(0.55, 0.75, 0.25), smoothstep(0.35, 0.9, normalWorldGeometry.y.add(rt.z.mul(0.5)).sub(0.2))));
  rm.normalNode = bumpFromGradient(rt.xy3.mul(0.09), positionGeometry);
  scatter(scene, rg, rm, 42, ring(14, 40, 0.25, 1.3));
  // 햇빛에 떠다니는 먼지
  const mm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), id = instanceIndex.toFloat();
  const mote = (s) => hash(id.add(s));
  mm.positionNode = vec3(mote(1).sub(0.5).mul(40).add(sin(time.mul(0.2).add(id)).mul(0.8)), mote(5000).mul(6).add(0.3).add(sin(time.mul(0.3).add(id.mul(2))).mul(0.3)), mote(9000).sub(0.5).mul(40));
  mm.scaleNode = vec2(0.022); mm.colorNode = vec3(1, 0.85, 0.55); mm.opacityNode = smoothstep(0.5, 0.05, uv().sub(0.5).length()).mul(0.5);
  const motes = new THREE.Sprite(mm); motes.count = 350; motes.frustumCulled = false; scene.add(motes);
  return { sun, grass, trees };
}
