// 소리도 파일 없이 합성한다: 포효, 발소리, 무는 소리, 숲의 배경음
let ctx, out, wet, noise;
export function startSound() {
  if (ctx) return ctx.resume();
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const n = ctx.sampleRate * 3; noise = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
  const rev = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.5); }
  rev.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.3; wet.connect(rev).connect(out);
  // 바람과 벌레
  const wind = hiss('lowpass', 420, 0.035, 1e9), lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.02; lfo.connect(lg).connect(wind.gain); lfo.start();
  const bug = hiss('bandpass', 5200, 0.006, 1e9, 14), b = ctx.createOscillator(), bg = ctx.createGain(); b.frequency.value = 13; bg.gain.value = 0.005; b.connect(bg).connect(bug.gain); b.start();
}
function hiss(type, freq, vol, dur, q = 0.7) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f).connect(g).connect(out); s.start(0, Math.random() * 2); if (dur < 1e6) s.stop(ctx.currentTime + dur);
  return Object.assign(g, { filter: f });
}
const env = (p, pts) => { const t = ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(pts[0][1], t); for (const [a, v] of pts.slice(1)) p.linearRampToValueAtTime(v, t + a); };
export function step(dist) {
  if (!ctx) return; const v = Math.min(1, 5 / (dist + 2));
  const o = ctx.createOscillator(), g = ctx.createGain(); env(o.frequency, [[0, 74], [0.22, 30]]); env(g.gain, [[0, 0], [0.012, v], [0.4, 0]]);
  o.connect(g).connect(out); g.connect(wet); o.start(); o.stop(ctx.currentTime + 0.45);
  const h = hiss('lowpass', 520, 0, 0.35); env(h.gain, [[0, v * 0.5], [0.3, 0]]);
}
export function roar(dist, len = 2.6) {
  if (!ctx) return; const v = Math.min(1, 9 / (dist + 4)), t = ctx.currentTime;
  const mix = ctx.createGain(), sh = ctx.createWaveShaper(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  const c = new Float32Array(512); for (let i = 0; i < 512; i++) c[i] = Math.tanh((i / 256 - 1) * 4); sh.curve = c;
  lp.type = 'lowpass'; lp.Q.value = 2.5; env(lp.frequency, [[0, 260], [0.35, 1500], [len * 0.6, 1100], [len, 220]]);
  for (const [m, a] of [[1, 0.5], [1.51, 0.3], [2.03, 0.22], [3.2, 0.1]]) {
    const o = ctx.createOscillator(), q = ctx.createGain(); o.type = 'sawtooth'; q.gain.value = a;
    env(o.frequency, [[0, 48 * m], [0.3, 92 * m], [len * 0.5, 74 * m], [len, 34 * m]]);
    const wob = ctx.createBufferSource(), wg = ctx.createGain(); wob.buffer = noise; wob.loop = true; wob.playbackRate.value = 0.004; wg.gain.value = 26 * m; wob.connect(wg).connect(o.frequency); wob.start(0, Math.random()); wob.stop(t + len);
    o.connect(q).connect(mix); o.start(); o.stop(t + len);
  }
  const n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); n.buffer = noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 0.8; ng.gain.value = 0.6;
  n.connect(nf).connect(ng).connect(mix); n.start(); n.stop(t + len);
  env(g.gain, [[0, 0], [0.18, 0.55 * v], [len * 0.65, 0.45 * v], [len, 0]]);
  mix.connect(sh).connect(lp).connect(g); g.connect(out); g.connect(wet);
}
export function snap() {
  if (!ctx) return; const h = hiss('bandpass', 1500, 0, 0.16, 1.2); env(h.gain, [[0, 0.9], [0.1, 0]]);
  const o = ctx.createOscillator(), g = ctx.createGain(); env(o.frequency, [[0, 190], [0.12, 45]]); env(g.gain, [[0, 0.9], [0.18, 0]]); o.connect(g).connect(out); g.connect(wet); o.start(); o.stop(ctx.currentTime + 0.2);
}
