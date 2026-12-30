// 모든 소리를 그 자리에서 합성한다
let ctx, out, wet, noise, drum; const cap = { n: 0 };
export function startSound() {
  if (ctx) return ctx.resume(); try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const n = ctx.sampleRate * 3; noise = ctx.createBuffer(1, n, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  out = ctx.createDynamicsCompressor(); out.connect(ctx.destination); const rev = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.5); } rev.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.28; wet.connect(rev).connect(out);
  const wind = hiss('lowpass', 420, 0.03, 0), lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.018; lfo.connect(lg).connect(wind.gain); lfo.start();
}
export const pause = (p) => ctx && (p ? ctx.suspend() : ctx.resume());
function hiss(type, freq, vol, dur, q = 0.7, to = out) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol; s.connect(f).connect(g).connect(to); s.start(0, Math.random() * 2); if (dur) s.stop(ctx.currentTime + dur); g.f = f; return g; }
const env = (p, pts) => { const t = ctx.currentTime; p.setValueAtTime(pts[0][1], t); for (const [a, v] of pts.slice(1)) p.linearRampToValueAtTime(v, t + a); };
function tone(type, f, g, dur, echo) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; env(o.frequency, f); env(a.gain, g); o.connect(a).connect(out); if (echo) a.connect(wet); o.start(); o.stop(ctx.currentTime + dur); }
const near = (d, k = 8) => Math.min(1, k / (d + k * 0.6));
const ok = (max = 14) => { if (!ctx || ctx.state !== 'running' || cap.n >= max) return false; cap.n++; setTimeout(() => cap.n--, 260); return true; };
export function step(d, big = 1) { const v = near(d, 5) * big; if (v < 0.06 || !ok(8)) return; tone('sine', [[0, 74], [0.22, 30]], [[0, 0], [0.012, v], [0.4, 0]], 0.42, true); const h = hiss('lowpass', 520, 0, 0.3); env(h.gain, [[0, v * 0.45], [0.26, 0]]); }
export function walk() { if (!ok(8)) return; const h = hiss('bandpass', 700 + Math.random() * 500, 0, 0.12, 0.8); env(h.gain, [[0, 0], [0.02, 0.07], [0.11, 0]]); }
// 종류별 울음: 음높이, 길이
const VOICE = { trex: [52, 2.5, 1], raptor: [270, 0.7, 0.55], trike: [88, 1.3, 0.8], ankylo: [66, 1.1, 0.7], ptera: [620, 0.6, 0.4] };
export function roar(kind, d, k = 1) {
  if (!ok(10)) return; const [f, len, vol] = VOICE[kind], v = near(d, 10) * vol * k, t = ctx.currentTime, mix = ctx.createGain(), sh = ctx.createWaveShaper(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), c = new Float32Array(256); for (let i = 0; i < 256; i++) c[i] = Math.tanh((i / 128 - 1) * 4); sh.curve = c;
  lp.type = 'lowpass'; lp.Q.value = 2.5; const top = Math.max(1500, f * 6); env(lp.frequency, [[0, top * 0.2], [len * 0.14, top], [len * 0.6, top * 0.7], [len, top * 0.15]]);
  for (const [m, a] of [[1, 0.5], [1.51, 0.3], [2.03, 0.22]]) { const o = ctx.createOscillator(), q = ctx.createGain(), w = ctx.createBufferSource(), wg = ctx.createGain(); o.type = 'sawtooth'; q.gain.value = a; const p = f * m * (0.92 + Math.random() * 0.16); env(o.frequency, [[0, p * 0.9], [len * 0.13, p * 1.75], [len * 0.5, p * 1.4], [len, p * 0.65]]); w.buffer = noise; w.loop = true; w.playbackRate.value = 0.005; wg.gain.value = p * 0.5; w.connect(wg).connect(o.frequency); w.start(0, Math.random()); w.stop(t + len); o.connect(q).connect(mix); o.start(); o.stop(t + len); }
  const h = hiss('bandpass', f * 9, 0.55, len, 0.8, mix); void h; env(g.gain, [[0, 0], [len * 0.07, 0.5 * v], [len * 0.65, 0.4 * v], [len, 0]]); mix.connect(sh).connect(lp).connect(g); g.connect(out); g.connect(wet);
}
export function shot(b, quiet) { if (!ok(16)) return; const P = [[0.5, 1900, 0.16, 150], [0.95, 1100, 0.3, 95], [0.6, 1700, 0.17, 125], [1, 900, 0.5, 75], [0.55, 1400, 0.15, 110], [0.25, 2600, 0.1, 300]][b], v = P[0] * (quiet ? 0.32 : 1); const h = hiss('lowpass', quiet ? 900 : P[1] * 3, 0, P[2] + 0.1, 0.5); env(h.gain, [[0, v], [P[2] * 0.25, v * 0.35], [P[2], 0]]); env(h.f.frequency, [[0, P[1] * 4], [P[2], 300]]); if (!quiet) h.connect(wet); tone('triangle', [[0, P[3] * 2], [0.07, P[3] * 0.5]], [[0, v * 0.9], [P[2] * 0.7, 0]], P[2] + 0.05); }
const click = (f, v, at = 0) => setTimeout(() => { if (!ok()) return; const h = hiss('bandpass', f, 0, 0.06, 3); env(h.gain, [[0, v], [0.045, 0]]); }, at);
export const reload = (t) => { click(1800, 0.35, 60); click(1200, 0.4, t * 550); click(2600, 0.4, t * 850); };
export const dry = () => click(3000, 0.3);
export function bow(v = 1) { if (!ok()) return; tone('triangle', [[0, 260], [0.12, 90]], [[0, 0.35 * v], [0.16, 0]], 0.18); const h = hiss('highpass', 2500, 0, 0.2); env(h.gain, [[0, 0.15], [0.16, 0]]); }
export function swing() { if (!ok()) return; const h = hiss('bandpass', 900, 0, 0.22, 1); env(h.gain, [[0, 0], [0.07, 0.3], [0.2, 0]]); env(h.f.frequency, [[0, 500], [0.1, 1900], [0.2, 500]]); }
export function hit(armor, d = 3) { if (!ok(18)) return; const v = near(d, 14) * 0.5; if (armor) return tone('square', [[0, 1900], [0.05, 1300]], [[0, v * 0.18], [0.07, 0]], 0.08); const h = hiss('lowpass', 800, 0, 0.1); env(h.gain, [[0, v], [0.08, 0]]); }
export function bite(d) { if (!ok()) return; const v = near(d, 7), h = hiss('bandpass', 1500, 0, 0.16, 1.2); env(h.gain, [[0, 0.8 * v], [0.1, 0]]); tone('sine', [[0, 190], [0.12, 45]], [[0, 0.8 * v], [0.18, 0]], 0.2, true); }
export function boom(d) { if (!ok(18)) return; const v = near(d, 14), h = hiss('lowpass', 900, 0, 0.9); env(h.gain, [[0, v], [0.8, 0]]); tone('sine', [[0, 95], [0.5, 24]], [[0, v], [0.7, 0]], 0.75, true); }
export function ui(k) { if (!ok(20)) return; const N = { pick: [660, 990], good: [523, 659, 784], bad: [220, 165], win: [392, 523, 659, 784, 1047], horn: [147, 147, 110], bell: [784, 523] }[k]; N.forEach((f, i) => setTimeout(() => { if (!ctx) return; k === 'horn' ? tone('sawtooth', [[0, f * 0.97], [0.8, f]], [[0, 0], [0.08, 0.16], [0.6, 0.12], [0.9, 0]], 0.95, true) : tone('triangle', [[0, f], [0.3, f]], [[0, 0], [0.01, 0.16], [0.28, 0]], 0.32, true); }, i * (k === 'horn' ? 700 : 85))); }
// 밤의 북소리
export function drums(level) { clearInterval(drum); if (!level) return; let i = 0; const P = level > 1 ? [1, 0, 0.5, 0.7, 1, 0, 0.7, 0.4] : [1, 0, 0, 0.5, 0.8, 0, 0, 0]; drum = setInterval(() => { const v = P[i++ % 8]; if (v && ctx?.state === 'running') tone('sine', [[0, 88], [0.16, 42]], [[0, 0], [0.008, 0.26 * v], [0.32, 0]], 0.35, true); }, level > 1 ? 190 : 260); }
