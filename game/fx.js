// 먼지, 불꽃, 총알 궤적, 충격파. 한 번에 묶어 그린다
import * as THREE from 'three/webgpu';
import { uv, smoothstep, vec3 } from 'three/tsl';
const M = new THREE.Matrix4(), V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 0, 1), C = new THREE.Color();
export function createFx(scene, camera) {
  const pool = (add, n) => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }); m.opacityNode = smoothstep(0.5, add ? 0 : 0.12, uv().sub(0.5).length()).mul(add ? 1 : 0.42); const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, n); for (let i = 0; i < n; i++) o.setColorAt(i, C.set(0xffffff)); o.frustumCulled = false; o.count = 0; scene.add(o); return { o, l: [], n }; };
  const A = { dust: pool(false, 150), fire: pool(true, 170) };
  const add = (k, x, y, z, vx, vy, vz, size, life, color, grow = 0, g = 0) => { const p = A[k]; if (p.l.length >= p.n) p.l.shift(); p.l.push({ x, y, z, vx, vy, vz, size, life, t: life, c: new THREE.Color(color), grow, g }); };
  const tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5).rotateX(Math.PI / 2), new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 40), lines = []; for (let i = 0; i < 40; i++) tr.setColorAt(i, C.set(0xffffff)); tr.count = 0; tr.frustumCulled = false; scene.add(tr);
  const rnd = (a) => (Math.random() - 0.5) * a, flash = new THREE.PointLight(0xffc070, 0, 14, 1.8); scene.add(flash);
  const cg = new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 8), cases = new THREE.InstancedMesh(cg, new THREE.MeshStandardNodeMaterial({ color: 0xb98a3a, metalness: 1, roughness: 0.3 }), 24), cl = []; cases.frustumCulled = false; cases.count = 0; scene.add(cases);
  return {
    puff(p, n = 6, size = 0.4, color = 0x6b5a42, sp = 1.4) { for (let i = 0; i < n; i++) add('dust', p.x + rnd(0.2), p.y + rnd(0.2), p.z + rnd(0.2), rnd(sp), Math.random() * sp * 0.7, rnd(sp), size * (0.6 + Math.random() * 0.8), 0.5 + Math.random() * 0.6, color, 1.4); },
    spark(p, n = 7, color = 0xffb050, sp = 6) { for (let i = 0; i < n; i++) add('fire', p.x, p.y, p.z, rnd(sp), rnd(sp) + 1, rnd(sp), 0.05 + Math.random() * 0.06, 0.2 + Math.random() * 0.25, color, 0, 9); },
    glow(p, size, life, color) { add('fire', p.x, p.y, p.z, 0, 0, 0, size, life, color, 0.6); },
    flame(p, r = 0.4, color = 0xff7020) { add('fire', p.x + rnd(r), p.y + rnd(r), p.z + rnd(r), rnd(0.4), 1.4, rnd(0.4), 0.3 + Math.random() * 0.25, 0.4, color, -0.4); },
    boom(p, r) { for (let i = 0; i < 16; i++) add('fire', p.x, p.y, p.z, rnd(r * 4), rnd(r * 3) + 1, rnd(r * 4), r * 0.45, 0.25 + Math.random() * 0.25, i % 2 ? 0xff8a30 : 0xffd070, 1); this.puff(p, 8, r * 0.5, 0x40382e, r * 1.6); this.light(p, 90); },
    light(p, i = 40, c = 0xffc070) { flash.position.copy(p); flash.intensity = i; flash.color.set(c); },
    trace(a, b, color = 0xffd9a0, w = 1) { if (lines.length > 39) lines.shift(); lines.push({ a: a.clone(), b: b.clone(), t: 0.07, c: color, w }); },
    casing(p, r, u) { if (cl.length > 23) cl.shift(); cl.push({ p: p.clone(), v: r.clone().multiplyScalar(1.6 + Math.random()).addScaledVector(u, 1.4 + Math.random()), a: Math.random() * 6, t: 1.4 }); },
    update(dt, floor) {
      flash.intensity *= Math.exp(-dt * 26);
      for (const k in A) { const p = A[k]; p.l = p.l.filter((q) => (q.t -= dt) > 0); p.l.forEach((q, i) => { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= q.g * dt; q.vx *= 1 - dt * 1.5; q.vz *= 1 - dt * 1.5; const f = q.t / q.life, s = q.size * (1 + q.grow * (1 - f)) * (k === 'fire' ? f : Math.min(1, f * 2.2)); M.compose(V.set(q.x, q.y, q.z), camera.quaternion, S.setScalar(s)); p.o.setMatrixAt(i, M); p.o.setColorAt(i, k === 'fire' ? C.copy(q.c).multiplyScalar(f * 2) : q.c); }); p.o.count = p.l.length; if (p.l.length) { p.o.instanceMatrix.needsUpdate = true; p.o.instanceColor.needsUpdate = true; } }
      for (let i = lines.length; i--;) if ((lines[i].t -= dt) <= 0) lines.splice(i, 1); lines.forEach((l, i) => { V.copy(l.b).sub(l.a); const L = V.length() || 1; Q.setFromUnitVectors(UP, V.divideScalar(L)); M.compose(V.copy(l.a).add(l.b).multiplyScalar(0.5), Q, S.set(l.w, l.w, L)); tr.setMatrixAt(i, M); tr.setColorAt(i, C.set(l.c).multiplyScalar(l.t * 9)); }); tr.count = lines.length; if (lines.length) { tr.instanceMatrix.needsUpdate = true; tr.instanceColor.needsUpdate = true; }
      for (let i = cl.length; i--;) if ((cl[i].t -= dt) <= 0) cl.splice(i, 1); cl.forEach((c, i) => { c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); c.a += dt * 18; if (c.p.y < floor + 0.02) { c.p.y = floor + 0.02; c.v.multiplyScalar(0.3); c.v.y *= -0.4; } Q.setFromAxisAngle(V.set(1, 0.3, 0).normalize(), c.a); M.compose(c.p, Q, S.setScalar(1)); cases.setMatrixAt(i, M); }); cases.count = cl.length; if (cl.length) cases.instanceMatrix.needsUpdate = true;
    },
  };
}
