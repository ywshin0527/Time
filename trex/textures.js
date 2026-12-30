// 그림 파일 없이 코드로 만드는 무늬. 텍스처 한 장에 기울기(RG), 높이(B), 조각별 밝기(A)를 담는다.
import * as THREE from 'three/webgpu';
import { texture, vec3, vec4, normalView, positionView, dFdx, dFdy, cross, dot, pow, abs, sign, faceDirection } from 'three/tsl';

const hash = (x, y, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const mod = (a, n) => ((a % n) + n) % n;

function pack(N, height, tint, gain) {
  const d = new Uint8Array(N * N * 4), at = (x, y) => height[mod(x, N) + mod(y, N) * N], b = (v) => Math.max(0, Math.min(255, v));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = x + y * N;
    d[i * 4] = b(127.5 + (at(x + 1, y) - at(x - 1, y)) * gain); d[i * 4 + 1] = b(127.5 + (at(x, y + 1) - at(x, y - 1)) * gain);
    d[i * 4 + 2] = b(height[i] * 255); d[i * 4 + 3] = b(tint[i] * 255);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
// 비늘: 크고 작은 조약돌 모양 칸
export function scaleTexture(N = 1024, G = 30) {
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  const pts = []; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) pts.push([x + 0.5 + (hash(x, y) - 0.5) * 0.85, y + 0.5 + (hash(x, y, 1) - 0.5) * 0.85, hash(x, y, 2)]);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N * G, v = py / N * G, cx = Math.floor(u), cy = Math.floor(v);
    let a = 9, b = 9, t = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const p = pts[mod(cx + i, G) + mod(cy + j, G) * G];
      const dx = p[0] + cx + i - mod(cx + i, G) - u, dy = p[1] + cy + j - mod(cy + j, G) - v, d = Math.sqrt(dx * dx + dy * dy) - p[2] * 0.16;
      if (d < a) { b = a; a = d; t = p[2]; } else if (d < b) b = d;
    }
    const e = Math.min(1, (b - a) * 2.1);
    H[px + py * N] = Math.sqrt(e) * (0.75 + t * 0.25); T[px + py * N] = t;
  }
  return pack(N, H, T, 420);
}
function fbm(x, y, per, oct) {
  let s = 0, a = 0.5;
  for (let o = 0; o < oct; o++, per *= 2, a *= 0.5) {
    const u = x * per, v = y * per, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, p = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g);
    const n = (a1, b1) => hash(mod(i + a1, per), mod(j + b1, per), o);
    s += a * ((n(0, 0) * (1 - p) + n(1, 0) * p) * (1 - q) + (n(0, 1) * (1 - p) + n(1, 1) * p) * q);
  }
  return s;
}
export function noiseTexture(kind, N = 512) {
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = x + y * N;
    if (kind === 'bark') {
      const w = fbm(u, v, 4, 4), r = Math.abs(Math.sin((u * 9 + w * 1.7) * Math.PI));
      H[i] = Math.pow(r, 0.55) * 0.7 + fbm(u * 1, v, 16, 4) * 0.35; T[i] = w;
    } else { H[i] = fbm(u, v, 6, 6); T[i] = fbm(u, v, 24, 4); }
  }
  return pack(N, H, T, kind === 'bark' ? 260 : 700);
}
// 세 방향에서 비춰 이음매 없이 입힌다. xy3 = 공간 기울기, z = 높이, w = 조각 밝기
export function triplanar(tex, p, n, scale) {
  let k = pow(abs(n), vec3(4)); k = k.div(dot(k, vec3(1)));
  const q = p.mul(scale), X = texture(tex, q.zy), Y = texture(tex, q.xz), Z = texture(tex, q.xy);
  const gx = X.xy.mul(2).sub(1), gy = Y.xy.mul(2).sub(1), gz = Z.xy.mul(2).sub(1);
  const xy3 = vec3(0, gx.y, gx.x).mul(k.x).add(vec3(gy.x, 0, gy.y).mul(k.y)).add(vec3(gz.x, gz.y, 0).mul(k.z)).mul(scale * 4);
  const r = X.mul(k.x).add(Y.mul(k.y)).add(Z.mul(k.z));
  return { xy3, z: r.z, w: r.w };
}
// 기울기로 법선을 흔든다. rest 는 뼈대가 움직이기 전 위치라 무늬가 피부에 붙어 있다.
export function bumpFromGradient(g, rest, extraHeight) {
  const sx = dFdx(positionView), sy = dFdy(positionView), N = normalView;
  let hx = dot(g, dFdx(rest)), hy = dot(g, dFdy(rest));
  if (extraHeight) { hx = hx.add(dFdx(extraHeight)); hy = hy.add(dFdy(extraHeight)); }
  const r1 = cross(sy, N), r2 = cross(N, sx), det = dot(sx, r1).mul(faceDirection);
  return abs(det).mul(N).sub(sign(det).mul(r1.mul(hx).add(r2.mul(hy)))).normalize();
}
