// 공룡 한 마리: 거리별 모델 3단계, 뼈대, 걷기·달리기·날기, 총알 판정
import * as THREE from 'three/webgpu';
import { attribute, positionGeometry, normalGeometry, uniform, vec3, float, mix, smoothstep, abs, sin, pow, mx_noise_float } from 'three/tsl';
import { scaleTexture, triplanar, bumpFromGradient } from './textures.js';
import { SPECIES } from './species.js';
import { sculpt } from './sculpt.js';

const GEO = {}, MAT = {}; let scales;
const { sin: S, cos: K, hypot, atan2, acos, abs: A, PI } = Math, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, wrap = (r) => atan2(S(r), K(r));

export async function loadDinos(progress) {
  scales = scaleTexture();
  const jobs = Object.keys(SPECIES).flatMap((n) => [0, 1, 2].map((l) => [n, l])).sort((a, b) => a[1] - b[1]); let done = 0; const total = jobs.length;
  const store = (n, l, g) => {
    const b = new THREE.BufferGeometry(), f = (k, a, s) => b.setAttribute(k, new THREE.BufferAttribute(a, s));
    f('position', g.pos, 3); f('normal', g.nor, 3); f('bake', g.bake, 3); f('kind', g.kind, 1); f('skinIndex', g.si, 4); f('skinWeight', g.sw, 4); b.setIndex(new THREE.BufferAttribute(g.idx, 1));
    b.computeBoundingSphere(); (GEO[n] ||= [])[l] = b; progress(++done / total);
  };
  const local = async () => { for (let j; (j = jobs.shift());) { store(...j, sculpt(SPECIES[j[0]], j[1])); await new Promise((r) => setTimeout(r)); } };
  const worker = () => new Promise((ok) => {
    let w, cur; const next = () => { cur = jobs.shift(); cur ? w.postMessage(cur) : (w.terminate(), ok()); }, fail = () => { if (cur) jobs.unshift(cur); cur = null; w?.terminate(); ok(); };
    try { w = new Worker(new URL('./sculpt-worker.js', import.meta.url), { type: 'module' }); } catch { return ok(); }
    w.onerror = fail; w.onmessage = ({ data }) => { store(...data); next(); }; next();
  });
  await Promise.all(Array.from({ length: clamp((navigator.hardwareConcurrency || 4) - 1, 1, 5) }, worker));
  await local();
  for (const n in SPECIES) MAT[n] = material(SPECIES[n]);
}

function material(sp) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: sp.type === 'flyer' ? THREE.DoubleSide : THREE.FrontSide }), q = sp.skin, V = (a) => vec3(...a), rest = positionGeometry, rn = normalGeometry, u = sp.unit;
  const tint = uniform(new THREE.Color(1, 1, 1)).onObjectUpdate(({ object }) => object.userData.tint), flash = uniform(0).onObjectUpdate(({ object }) => object.userData.fx.x), glow = uniform(0).onObjectUpdate(({ object }) => object.userData.fx.y);
  const bake = attribute('bake', 'vec3'), kind = attribute('kind', 'float'), isHorn = smoothstep(0.4, 0.6, kind).mul(smoothstep(1.6, 1.4, kind)), isEye = smoothstep(1.4, 1.6, kind), soft = isHorn.add(isEye).oneMinus();
  const ao = mix(float(1), bake.x, soft), mouth = smoothstep(0.25, 0.75, bake.y).mul(soft), headA = bake.z.mul(soft);
  const fine = triplanar(scales, rest, rn, q.scale), big = triplanar(scales, rest.add(0.37), rn, q.scale * 0.3), r1 = rest.div(u);
  const n1 = mx_noise_float(r1.mul(1.3)), n2 = mx_noise_float(r1.mul(vec3(5, 2.2, 3))), n3 = mx_noise_float(r1.mul(11)), up = rn.y.add(n1.mul(0.3)).add(n2.mul(0.12));
  // 배는 밝고 등은 어둡다. 무늬 가장자리는 밝게, 군데군데 얼룩
  const raw = sin(rest.x.mul(q.freq).add(n1.mul(3.4)).add(r1.y.mul(1.6))).mul(0.6).add(n2.mul(0.65)).add(n3.mul(0.16)), where = smoothstep(-0.5, 0.35, up).mul(headA.mul(-0.55).add(1)), stripe = smoothstep(0.16, 0.5, raw).mul(where), halo = smoothstep(-0.12, 0.2, raw).mul(stripe.oneMinus()).mul(where);
  let c = mix(V(q.belly), V(q.flank), smoothstep(-0.55, 0.0, up)); c = mix(c, V(q.back), smoothstep(0.05, 0.8, up)); c = mix(c, V(q.flank).mul(1.45), halo.mul(0.3)); c = mix(c, V(q.stripe), stripe.mul(0.88));
  c = c.mul(mix(1, 0.8, smoothstep(0.0, 0.5, n3.add(n2.mul(0.4))).mul(where))).mul(mix(1, 1.22, smoothstep(0.1, 0.5, n1)));
  c = mix(c, V(q.face), headA.mul(smoothstep(-0.1, 0.8, rn.y.add(n2.mul(0.6)))).mul(0.72));
  // 큰 비늘은 하나하나 밝기가 다르고, 비늘 사이는 어둡다
  const knob = smoothstep(0.72, 0.9, big.w).mul(smoothstep(0.35, 0.8, big.z));
  c = c.mul(tint).mul(mix(0.72, 1.26, fine.w)).mul(mix(0.88, 1.12, big.w)).mul(mix(0.34, 1.08, smoothstep(0.02, 0.5, fine.z))).mul(mix(0.7, 1.05, smoothstep(0.0, 0.42, big.z))).mul(knob.mul(0.22).add(1));
  if (sp.type !== 'flyer') c = mix(c, vec3(0.12, 0.088, 0.058), smoothstep(0.75 * u, 0, rest.y.add(n2.mul(0.3 * u))).mul(0.6));
  c = mix(c, mix(vec3(0.2, 0.035, 0.032), vec3(0.42, 0.13, 0.115), n2.mul(0.5).add(0.5)), mouth);
  const horn = mix(mix(vec3(0.27, 0.17, 0.075), vec3(0.62, 0.53, 0.38), smoothstep(0.05, 0.6, bake.x)), vec3(0.05, 0.04, 0.032), bake.y.mul(smoothstep(0.55, 0.45, bake.y).mul(0.0).add(1)).mul(0.9)).mul(mx_noise_float(rest.mul(vec3(30, 12, 30))).mul(0.14).add(1));
  const er = bake.xy.length(), slit = smoothstep(0.045, 0.1, abs(bake.x).add(pow(abs(bake.y), 2).mul(0.22))), iris = mix(mix(V(q.eye), V(q.eye).mul(0.35), smoothstep(0.12, 0.6, er)), vec3(0.02, 0.012, 0.008), smoothstep(0.55, 0.72, er)).mul(slit);
  c = c.mul(mix(0.35, 1, ao)); c = mix(mix(c, horn, isHorn), iris, isEye);
  m.colorNode = mix(c, vec3(0.9, 0.12, 0.05), flash.mul(0.45)); m.aoNode = ao;
  m.roughnessNode = mix(mix(mix(mix(0.8, 0.44, fine.z.mul(0.6).add(big.z.mul(0.4))).add(n3.mul(0.08)), float(0.22), mouth), float(0.35), isHorn), float(0.07), isEye);
  m.clearcoatNode = mouth.mul(0.6).add(isEye); m.clearcoatRoughnessNode = float(0.1);
  m.emissiveNode = iris.mul(isEye).mul(glow.mul(3).add(0.12)).add(tint.mul(tint).mul(flash.mul(0.05)));
  const fold = pow(abs(sin(r1.x.mul(15).add(r1.y.mul(8)).add(n1.mul(6)).add(n2.mul(2.2)))), 0.55).mul(smoothstep(-0.3, 0.3, n1.add(n2.mul(0.5))).mul(0.8).add(0.2)).add(n3.mul(0.35)), dry = mouth.oneMinus().mul(soft), k = 1 / q.scale;
  m.normalNode = bumpFromGradient(fine.xy3.mul(0.085 * k).add(big.xy3.mul(0.23 * k)).mul(dry), rest, fold.mul(0.0062 * u).mul(headA.mul(-0.6).add(1)).mul(dry));
  return m;
}

const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3();
export class Dino {
  constructor(kind) {
    const sp = SPECIES[kind]; Object.assign(this, { kind, sp, lod: 1, phase: Math.random(), time: Math.random() * 9, lag: 0, tick: 0, down: {} });
    this.group = new THREE.Group(); this.fx = new THREE.Vector2(); this.tint = new THREE.Color(1, 1, 1);
    const ID = Object.fromEntries(sp.bones.map((b, i) => [b[0], i])), bones = sp.bones.map(([name]) => Object.assign(new THREE.Bone(), { name }));
    sp.bones.forEach(([, par, x, y, z], i) => { if (!par) return bones[i].position.set(x, y, z); const p = sp.bones[ID[par]]; bones[ID[par]].add(bones[i]); bones[i].position.set(x - p[2], y - p[3], z - p[4]); });
    this.pivot = new THREE.Group(); this.pivot.add(bones[0]); this.group.add(this.pivot); this.group.updateMatrixWorld(true);
    this.B = Object.fromEntries(bones.map((b) => [b.name, b])); this.root = bones[0].position.clone(); const sk = new THREE.Skeleton(bones);
    this.meshes = GEO[kind].map((g, l) => { const m = new THREE.SkinnedMesh(g, MAT[kind]); m.bind(sk, tmpM.identity()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.userData.tint = this.tint; m.userData.fx = this.fx; m.visible = l === 1; this.pivot.add(m); return m; });
    this.s = { speed: 0, turn: 0, lookYaw: 0, lookPitch: 0, jaw: 0.95, roar: 0, lunge: 0, swing: 0, down: 0, climb: 0, bank: 0 };
  }
  setLod(l) { if (l === this.lod) return; this.meshes.forEach((m, i) => { m.visible = i === l; }); this.lod = l; }
  // 광선과 몸의 판정 구. 맞으면 {t, mul, part}
  hit(o, d, max) {
    let best = null; const k = this.group.scale.x;
    for (const [b, x, y, z, r, mul] of this.sp.hits) {
      tmpV.set(x, y, z).applyMatrix4(this.B[b].matrixWorld); const ox = o.x - tmpV.x, oy = o.y - tmpV.y, oz = o.z - tmpV.z, R = r * k, B = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - R * R, q = B * B - c;
      if (q < 0) continue; const t = Math.max(0, -B - Math.sqrt(q)); if (-B + Math.sqrt(q) < 0 || t > max || (best && t >= best.t)) continue; best = { t, mul, part: b };
    }
    return best;
  }
  bone(name, out, x = 0, y = 0, z = 0) { return out.set(x, y, z).applyMatrix4(this.B[name].matrixWorld); }
  animate(dt, onStep) {
    this.time += dt; const s = this.s, k = 1 - s.down * 0.9; if (s.down > 0) { s.speed *= k; s.turn *= k; }
    this.sp.type === 'flyer' ? this.fly(dt) : this.walk(dt, onStep);
    this.pivot.rotation.set(s.down * 1.32, 0, s.climb * 1.25); this.pivot.position.y = this.sp.type === 'flyer' ? 0 : s.down * ({ trex: 0.72, raptor: 0.17, trike: 0.7, ankylo: 0.8 }[this.kind] * 0.95 - this.sp.hipY * 0.25);
  }
  walk(dt, onStep) {
    const { B, sp, s } = this, g = sp.gait, h = sp.hipY, u = h / 3.45, biped = sp.type === 'biped', v = A(s.speed), run = ss(g.walk * 1.4, g.run, v), move = clamp(v / (g.walk * 0.7) + A(s.turn) * 0.9, 0, 1);
    const T = g.T + (g.Tr - g.T) * run, duty = 0.64 - run * 0.2, t = this.time; this.phase = (this.phase + (move > 0.02 ? dt / T : 0)) % 1;
    const w = this.phase * PI * 2, breath = S(t * (1.5 + run * 3)), bob = S(w * 2 + 0.6) * (0.05 + run * 0.06) * move * u, roll = S(w) * 0.045 * move, dead = s.down;
    const crouch = (biped ? -0.06 - 0.1 * move - 0.12 * run - 0.12 * s.lunge - 0.08 * s.roar : -0.03 - 0.03 * move) * u, pitch = biped ? -0.02 - run * 0.05 - s.lunge * 0.12 + s.roar * 0.07 : S(w * 2) * 0.02 * run + s.roar * 0.05 - s.lunge * 0.05;
    const hy = this.root.y + crouch + bob; B.hips.position.set(this.root.x, hy, S(w) * 0.07 * move * u); B.hips.rotation.set(roll, S(w) * 0.06 * move, pitch);
    for (const L of sp.legs) {
      const L1 = hypot(L.knee[0] - L.hip[0], L.knee[1] - L.hip[1]), L2 = hypot(L.ankle[0] - L.knee[0], L.ankle[1] - L.knee[1]), A1 = atan2(L.knee[1] - L.hip[1], L.knee[0] - L.hip[0]), A2 = atan2(L.ankle[1] - L.knee[1], L.ankle[0] - L.knee[0]);
      for (const [side, off] of [['L', 0], ['R', 0.5]]) {
        const p = (this.phase + off + L.off) % 1, stride = s.speed * T * duty, st = p < duty, H = biped ? 1 : 0.5; let fx, fy = L.toe[1], heel, toe;
        if (st) { const e = p / duty; fx = stride * (0.5 - e); heel = -0.95 * H * ss(0.55, 1, e) * move; toe = -0.25 * ss(0.85, 1, e) * move; fy += 0.12 * u * ss(0.8, 1, e) * move; }
        else { const q = (p - duty) / (1 - duty), e = q * q * (3 - 2 * q); fx = stride * (e - 0.5); fy += (S(q * PI) * g.lift * (1 + run * 0.8) + 0.12 * u * (1 - ss(0, 0.4, q))) * move; heel = (-0.95 * (1 - ss(0, 0.5, q)) + 0.3 * S(q * PI)) * move * H; toe = (-0.95 * S(PI * Math.pow(q, 0.7)) - 0.25 * (1 - ss(0, 0.3, q))) * move * H; }
        const key = L.n + side; if (st && this.down[key] === false && move > 0.25) onStep?.(key); this.down[key] = st;
        if (dead > 0) { heel -= dead * 0.5; toe -= dead * 0.6; fy += dead * (side === 'L' ? 0.3 : 0.12) * h; fx += dead * 0.12 * h * (side === 'L' ? 1 : -1); }
        const c = K(heel), q = S(heel), ax = L.ankle[0] - L.toe[0], ay = L.ankle[1] - L.toe[1], X = L.toe[0] + fx + ax * c - ay * q, Y = fy + ax * q + ay * c, cp = K(pitch), sp2 = S(pitch), ox = L.hip[0] - this.root.x, oy = L.hip[1] - this.root.y;
        const px = this.root.x + ox * cp - oy * sp2, py = hy + ox * sp2 + oy * cp, dx = X - px, dy = Y - py, D = clamp(hypot(dx, dy), A(L1 - L2) + 0.02, (L1 + L2) * 0.995), a = atan2(dy, dx), kn = acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)) * L.bend;
        const w1 = a + kn, w2 = atan2(py + S(a) * D - py - S(w1) * L1, px + K(a) * D - px - K(w1) * L1), r1 = wrap(w1 - A1), r2 = wrap(w2 - A2), n = L.n;
        B[n + 'thigh' + side].rotation.set(-roll, 0, wrap(r1 - pitch)); B[n + 'shin' + side].rotation.z = wrap(r2 - r1); B[n + 'meta' + side].rotation.z = wrap(heel - r2); B[n + 'toes' + side].rotation.z = toe - heel;
      }
    }
    const yaw = clamp(s.lookYaw, -1.25, 1.25), lp = clamp(s.lookPitch, -0.7, 0.5), shake = s.roar * S(t * 31) * 0.022, nod = S(w * 2 + 1.9) * 0.035 * move, br = 1 + breath * 0.012 + s.roar * 0.02;
    B.spine.scale.set(1, br, br); B.chest.scale.set(1, 1 / br, 1 / br);
    if (biped) {
      B.spine.rotation.set(-roll * 0.5, yaw * 0.06 - S(w) * 0.05 * move, breath * 0.008 + s.roar * 0.05); B.chest.rotation.set(-roll * 0.4, yaw * 0.12, breath * 0.012 + s.roar * 0.06 - s.lunge * 0.05);
      B.neck1.rotation.set(0, yaw * 0.27, -0.1 * run + lp * 0.3 + nod - s.lunge * 0.42 - s.roar * 0.16 - dead * 0.35); B.neck2.rotation.set(0, yaw * 0.27, lp * 0.3 - nod * 0.5 - s.lunge * 0.2 - s.roar * 0.05 + breath * 0.008 - dead * 0.25);
      B.head.rotation.set(shake * 2 + S(t * 0.7) * 0.02, yaw * 0.28 + shake, -0.1 + lp * 0.4 - pitch - nod * 0.5 + s.lunge * 0.5 + s.roar * 0.2 + shake); B.jaw.rotation.z = s.jaw * (sp.jawRest - 0.03) - (1 - s.jaw) * 0.2 + breath * 0.012 + shake * 1.5;
      for (const [side, q] of [['L', 1], ['R', -1]]) { B['arm' + side].rotation.z = -0.15 + S(w + q) * 0.08 * move + breath * 0.03 + s.roar * 0.3 + s.lunge * 0.9; B['fore' + side].rotation.z = 0.2 + breath * 0.05 + s.roar * 0.25 - s.lunge * 0.5; }
    } else {
      B.spine.rotation.set(0, 0, 0); B.chest.rotation.set(0, yaw * 0.08, 0);
      B.neck1.rotation.set(0, yaw * 0.3, nod * 0.6 - s.lunge * 0.25 - run * 0.12 + lp * 0.25 - dead * 0.2); B.head.rotation.set(shake * 2, yaw * 0.4 + S(t * 0.6) * 0.04 + shake, S(t * 0.9) * 0.025 - run * 0.14 + s.lunge * 0.55 + s.roar * 0.35 + lp * 0.3);
    }
    this.lag += (s.turn - this.lag) * Math.min(1, dt * 2.5);
    for (let i = 1; i <= 6; i++) { const q = S(w - i * 0.55) * 0.055 * move + S(t * 0.8 - i * 0.6) * 0.035; B['tail' + i].rotation.set(0, q + this.lag * 0.13 + s.roar * S(t * 3 - i) * 0.03 + s.swing * 0.34, (biped ? (i < 3 ? 0.012 : 0.03) : 0.015) - pitch * 0.3 + S(w * 2 - i * 0.6) * 0.018 * move + s.lunge * 0.04); }
  }
  fly(dt) {
    const { B, s } = this, t = this.time; this.phase += dt * (s.lunge > 0.3 ? 0.4 : 1.15); const w = this.phase * PI * 2, f = S(w) * (s.lunge > 0.3 ? 0.12 : 0.55) * (1 - s.down), g = S(w - 0.9) * (1 - s.down), dive = s.lunge;
    B.hips.position.y = this.root.y - S(w) * 0.09; B.hips.rotation.set(s.bank, 0, s.lookPitch * 0.8 - dive * 0.35);
    for (const [side, k] of [['L', 1], ['R', -1]]) { B['wing1' + side].rotation.set((f + 0.12) * k, dive * 0.5 * k, 0); B['wing2' + side].rotation.set(g * 0.3 * k, -dive * 0.7 * k + s.down * k, 0); B['wing3' + side].rotation.set(g * 0.25 * k, dive * 0.5 * k, 0); B['wing4' + side].rotation.set(S(w - 1.5) * 0.25 * k, 0.05 * k, 0); B['hind' + side].rotation.z = S(w) * 0.08; }
    B.neck1.rotation.set(0, s.lookYaw * 0.25, 0.25 - dive * 0.2); B.neck2.rotation.set(0, s.lookYaw * 0.25, 0.05); B.head.rotation.set(0, s.lookYaw * 0.3, -0.4 + dive * 0.3 + S(t) * 0.04); B.jaw.rotation.z = s.jaw * this.sp.jawRest - (1 - s.jaw) * 0.25; B.tail1.rotation.z = f * 0.2;
  }
}
