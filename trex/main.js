// 1인칭 조작, 티라노의 판단, 화질 자동 조절
import * as THREE from 'three/webgpu';
import { createTRex } from './trex.js';
import { createWorld, heightAt, SUN } from './world.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id), clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EYE = 1.68;

async function boot() {
  const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
  await renderer.init();
  const gpu = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  $('view').append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
  camera.rotation.order = 'YXZ';

  const world = createWorld(scene);
  const rex = await createTRex((t) => { $('bar').style.width = Math.round(t * 92) + '%'; });
  scene.add(rex.group);

  /* ----- 상태 ----- */
  const me = { x: 5.5, z: 10.5, yaw: 0, pitch: 0.12, vx: 0, vz: 0, bob: 0, shake: 0, hurt: 0, out: 0 };
  const ai = { x: -0.5, z: 0, dir: -0.3, speed: 0, turn: 0, mode: 'idle', t: 5, goal: [0, 0], roarT: 9, lungeT: 9, bitten: true, met: false, look: 0, lookP: 0, wake: 0 };
  const pose = { speed: 0, turn: 0, lookYaw: 0, lookPitch: 0, jaw: 0, roar: 0, lunge: 0 };
  me.yaw = Math.atan2(me.x - 1.6, me.z);
  let playing = false, hunt = false;
  const keys = new Set(), stick = { x: 0, y: 0 };

  const roar = () => { if (ai.roarT < 3) return; ai.roarT = 0; sound.roar(Math.hypot(me.x - ai.x, me.z - ai.z)); };
  const setHunt = (v) => { hunt = v; $('chase').setAttribute('aria-pressed', v); $('chase').lastElementChild.textContent = v ? '추격 멈추기' : '추격시키기'; if (v) roar(); ai.mode = v ? 'chase' : 'idle'; ai.t = v ? 1.9 : 3; };

  /* ----- 조작 ----- */
  const canvas = renderer.domElement, touch = matchMedia('(pointer: coarse)').matches;
  const lock = () => { if (!touch) try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* 드래그로 대신 */ } };
  const begin = () => { sound.startSound(); playing = true; document.body.classList.add('playing'); lock(); };
  $('start').onclick = begin; canvas.onclick = () => playing && lock();
  $('roar').onclick = roar; $('chase').onclick = () => setHunt(!hunt);
  addEventListener('keydown', (e) => {
    if (!playing) return; keys.add(e.code); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (e.repeat) return; if (e.code === 'KeyR') roar(); if (e.code === 'KeyF') setHunt(!hunt);
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  const look = (dx, dy, k) => { me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.35, 1.4); };
  let drag = null, sid = null, origin = null;
  addEventListener('mousemove', (e) => { if (playing && document.pointerLockElement === canvas) look(clamp(e.movementX, -150, 150), clamp(e.movementY, -150, 150), 0.0021); });
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing) return;
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.42 && sid === null) { sid = e.pointerId; origin = [e.clientX, e.clientY]; Object.assign($('stick').style, { left: origin[0] + 'px', top: origin[1] + 'px', opacity: 1 }); }
    else drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId === sid) { const x = (e.clientX - origin[0]) / 48, y = (e.clientY - origin[1]) / 48, l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l; $('stick').firstElementChild.style.transform = `translate(${stick.x * 30}px,${stick.y * 30}px)`; }
    else if (drag?.id === e.pointerId && document.pointerLockElement !== canvas) { look(e.clientX - drag.x, e.clientY - drag.y, touch ? 0.006 : 0.0035); drag.x = e.clientX; drag.y = e.clientY; }
  });
  const up = (e) => { if (e.pointerId === sid) { sid = null; stick.x = stick.y = 0; $('stick').style.opacity = 0; } if (drag?.id === e.pointerId) drag = null; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);

  /* ----- 나 ----- */
  function movePlayer(dt) {
    const k = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
    let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - stick.y, r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x;
    const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
    const v = playing && me.out <= 0 ? (k('ShiftLeft', 'ShiftRight') || (touch && l > 0.95) ? 6.4 : 3) : 0, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    me.vx = damp(me.vx, (-s * f + c * r) * v, 9, dt); me.vz = damp(me.vz, (-c * f - s * r) * v, 9, dt);
    me.x += me.vx * dt; me.z += me.vz * dt;
    const R = Math.hypot(me.x, me.z); if (R > 30) { me.x *= 30 / R; me.z *= 30 / R; }
    for (const t of world.trees) { const dx = me.x - t.x, dz = me.z - t.z, d = Math.hypot(dx, dz), m = t.s * 1.25 + 0.35; if (d < m && d > 0.01) { me.x = t.x + dx / d * m; me.z = t.z + dz / d * m; } }
    const dx = me.x - ai.x, dz = me.z - ai.z, d = Math.hypot(dx, dz); if (d < 1.5 && d > 0.01) { me.x = ai.x + dx / d * 1.5; me.z = ai.z + dz / d * 1.5; }
    const sp = Math.hypot(me.vx, me.vz); me.bob += sp * dt * 2.1;
    me.shake = damp(me.shake, 0, 5, dt); me.hurt = damp(me.hurt, 0, 1.6, dt);
    const t = performance.now() / 1000, q = me.shake + pose.roar * 0.4 * clamp(10 / (d + 3), 0, 1);
    camera.position.set(me.x, heightAt(me.x, me.z) + EYE + Math.sin(me.bob) * 0.028 * Math.min(1, sp / 3) + Math.sin(t * 47) * 0.035 * q - (me.out > 0 ? 1.1 * Math.min(1, (2.2 - me.out) * 2) : 0), me.z);
    camera.rotation.set(me.pitch + Math.sin(t * 39) * 0.011 * q, me.yaw + Math.sin(t * 33) * 0.009 * q, Math.cos(me.bob / 2) * 0.004 * Math.min(1, sp / 3) + (me.out > 0 ? 0.5 * Math.min(1, (2.2 - me.out) * 2) : 0));
    $('hurt').style.opacity = me.hurt;
    if (me.out > 0 && (me.out -= dt) <= 0) {   // 다시 일어나 멀리서 시작
      const a = Math.atan2(-ai.z, -ai.x) + 0.4; me.x = clamp(ai.x + Math.cos(a) * 17, -27, 27); me.z = clamp(ai.z + Math.sin(a) * 17, -27, 27);
      me.yaw = Math.atan2(me.x - ai.x, me.z - ai.z); me.pitch = 0.08; $('caught').classList.remove('on');
    }
  }

  /* ----- 티라노 ----- */
  function think(dt) {
    const dx = me.x - ai.x, dz = me.z - ai.z, dist = Math.hypot(dx, dz), bearing = wrap(Math.atan2(-dz, dx) - ai.dir);
    ai.roarT += dt; ai.lungeT += dt; ai.t -= dt;
    let want = 0, steer = 0;
    const roaring = ai.roarT < 2.6;
    if (playing && !ai.met && (ai.wake += dt) > 1.6) { ai.met = true; roar(); }
    if (ai.mode === 'chase') {
      steer = clamp(bearing * 1.7, -1.1, 1.1);
      if (!roaring && me.out <= 0) want = dist > 5 ? (Math.abs(bearing) > 1 ? 1.8 : 5.6) : 0.7;
      if (!roaring && me.out <= 0 && dist < 6.2 && Math.abs(bearing) < 0.6 && ai.lungeT > 1.5) { ai.lungeT = 0; ai.bitten = false; }
      if (!ai.bitten && ai.lungeT > 0.42) {
        ai.bitten = true; sound.snap(); me.shake = Math.max(me.shake, 0.8);
        if (dist < 6.4 && Math.abs(bearing) < 0.5) { me.hurt = 1; me.shake = 3; me.out = 2.2; $('caught').classList.add('on'); setHunt(false); ai.t = 6; }
      }
    } else if (ai.mode === 'walk') {
      const gx = ai.goal[0] - ai.x, gz = ai.goal[1] - ai.z, b = wrap(Math.atan2(-gz, gx) - ai.dir);
      steer = clamp(b * 1.1, -0.45, 0.45); want = Math.abs(b) > 1.3 ? 0.6 : 1.75;
      if (Math.hypot(gx, gz) < 2.5 || ai.t < 0) { ai.mode = 'idle'; ai.t = 4 + Math.random() * 4; }
    } else {
      if (Math.abs(bearing) > 0.9 && dist < 16 && ai.met) steer = Math.sign(bearing) * 0.35;
      if (ai.t < 0 && ai.met) { const a = Math.random() * 6.28, r = 4 + Math.random() * 10; ai.goal = [Math.cos(a) * r, Math.sin(a) * r]; ai.mode = 'walk'; ai.t = 14; }
    }
    if (roaring) { want = 0; steer *= 0.25; }
    ai.speed = damp(ai.speed, want, want > ai.speed ? 1.6 : 3, dt); ai.turn = damp(ai.turn, steer, 4, dt);
    ai.dir += ai.turn * dt; ai.x += Math.cos(ai.dir) * ai.speed * dt; ai.z -= Math.sin(ai.dir) * ai.speed * dt;
    const R = Math.hypot(ai.x, ai.z); if (R > 19) { ai.x *= 19 / R; ai.z *= 19 / R; }
    const notice = playing || !ai.met ? 1 : 0.6;
    ai.look = damp(ai.look, Math.abs(bearing) < 2.3 ? bearing * notice : 0, 3, dt);
    ai.lookP = damp(ai.lookP, dist < 25 ? Math.atan2(EYE - 4.6, Math.max(2.5, dist - 3.5)) * 0.9 : 0, 3, dt);
    const env = (t, a, b, c) => clamp(t / a, 0, 1) * clamp((c - t) / (c - b), 0, 1), smooth = (v) => v * v * (3 - 2 * v);
    pose.roar = smooth(env(ai.roarT, 0.35, 1.9, 2.6)); pose.lunge = smooth(env(ai.lungeT, 0.36, 0.5, 1.1));
    const bite = ai.lungeT < 0.4 ? smooth(clamp(ai.lungeT / 0.25, 0, 1)) : 0;
    pose.jaw = 1 - Math.max(pose.roar, bite, ai.mode === 'chase' ? 0.3 : 0.06);
    Object.assign(pose, { speed: ai.speed, turn: ai.turn, lookYaw: ai.look, lookPitch: ai.lookP });
    rex.animate(dt, pose, () => { sound.step(dist); me.shake = Math.max(me.shake, clamp(5 / (dist + 1) - 0.25, 0, 1.3) * (0.5 + ai.speed / 6)); });
    rex.group.position.set(ai.x, heightAt(ai.x, ai.z), ai.z); rex.group.rotation.y = ai.dir;
    world.sun.target.position.set(Math.round(ai.x), 1, Math.round(ai.z)); world.sun.position.copy(SUN).multiplyScalar(45).add(world.sun.target.position);
  }

  /* ----- 화질 자동 조절 ----- */
  const LEVELS = [[0.5, 0.3], [0.65, 0.45], [0.8, 0.65], [1, 0.85], [1.25, 1], [1.6, 1]];
  let level = touch ? 2 : 3, ceil = LEVELS.length - 1, good = 0, frames = 0, clock = 0; const grassN = world.grass.count;
  const size = () => {
    renderer.setPixelRatio(Math.min(LEVELS[level][0], Math.max(1, devicePixelRatio))); renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 0.8 ? 78 : 62; camera.updateProjectionMatrix(); world.grass.count = Math.round(grassN * LEVELS[level][1]);
  };
  const measure = (dt) => {
    frames++; clock += dt; if (clock < 1) return;
    const fps = frames / clock; frames = clock = 0; $('fps').textContent = `${gpu} · ${Math.round(fps)}fps`;
    if (document.hidden) return;
    if (fps < 48 && level > 0) { ceil = Math.max(0, level - 1); level--; good = 0; size(); }
    else if (fps > 57 && level < ceil && ++good > 3) { level++; good = 0; size(); }
  };
  addEventListener('resize', size); size();

  let prev = performance.now();
  const tick = (now) => {
    const raw = (now - prev) / 1000, dt = clamp(raw, 0, 0.05); prev = now;
    if (!window.__freeze) { think(dt); movePlayer(dt); }
    if (raw < 0.5) measure(raw);
    renderer.render(scene, camera);
  };
  think(0.001); movePlayer(0.001);
  await renderer.compileAsync(scene, camera);
  $('bar').style.width = '100%'; $('start').disabled = false; $('start').textContent = '숲으로 들어가기';
  document.body.classList.add('ready');
  renderer.setAnimationLoop(tick);
  window.__rex = { rex, pose, ai, me, camera, scene, renderer, think, movePlayer, tick, triangles: rex.triangles };
}
boot().catch((e) => { console.error(e); $('start').textContent = '이 기기에서는 3D를 열 수 없어요'; $('note').textContent = '최신 크롬이나 엣지에서 하드웨어 가속을 켠 뒤 다시 열어 주세요.'; });
