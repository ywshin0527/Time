// 공룡 조각기: 근육 덩어리(SDF)를 부드럽게 합쳐 표면을 뽑고, 그늘과 뼈 가중치를 굽는다.
// three.js 를 쓰지 않으므로 웹 워커에서도 돈다. 좌표: x 앞, y 위, z 옆 (m)
export class Clay {
  constructor() { this.P = []; this.spikes = []; this.eyes = []; this.blobs = []; }
  cone(bone, a, b, ra, rb, sz = 1, k = 0.12) { this.P.push({ t: 0, bone, a, b, ra, rb, sz, k }); }
  ell(bone, c, r, k = 0.12, rot = 0) { this.P.push({ t: 1, bone, c, r, k, cs: Math.cos(rot), sn: Math.sin(rot) }); }
  cut(bone, c, r, k = 0.04) { this.P.push({ t: 1, sub: true, bone, c, r, k, cs: 1, sn: 0 }); }
  spike(bone, base, dir, len, r, bend = [0, 1, 0], flat = 0.7, tone = 0) { this.spikes.push({ bone, base, dir, len, r, bend, flat, tone }); }
  spikes2(bone, base, dir, len, r, bend, flat, tone) {      // 좌우 한 쌍
    for (const [s, k] of [['L', -1], ['R', 1]]) this.spike(bone.replace(/R$/, s), [base[0], base[1], base[2] * k], [dir[0], dir[1], dir[2] * k], len, r, bend, flat, tone);
  }
}
function prim(p, x, y, z) {
  if (p.t === 0) {
    const s = p.sz, az = p.a[2] / s, dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], dz = p.b[2] / s - az;
    const px = x - p.a[0], py = y - p.a[1], pz = z / s - az;
    let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t;
    return (Math.sqrt(qx * qx + qy * qy + qz * qz) - p.ra - (p.rb - p.ra) * t) * (s < 1 ? s : 1);
  }
  const ox = x - p.c[0], oy = y - p.c[1], pz = z - p.c[2], r = p.r, px = ox * p.cs + oy * p.sn, py = oy * p.cs - ox * p.sn;
  const a = px / r[0], b = py / r[1], c = pz / r[2], k0 = Math.sqrt(a * a + b * b + c * c);
  const d = a / r[0], e = b / r[1], f = c / r[2], k1 = Math.sqrt(d * d + e * e + f * f);
  return k1 < 1e-6 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
}
function field(list, x, y, z) {
  if (z < 0) z = -z; let d = 9;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], k = p.k, v = prim(p, x, y, z), e = p.sub ? -v : v, q = Math.max(k - Math.abs(d - e), 0) / k;
    d = p.sub ? Math.max(d, e) + q * q * k * 0.25 : Math.min(d, e) - q * q * k * 0.25;
  }
  return d;
}
const near = (P, x, y, z, rad) => {
  z = Math.abs(z); const ds = P.map((p) => prim(p, x, y, z)); let m = 9;
  P.forEach((p, i) => { if (!p.sub && ds[i] < m) m = ds[i]; });
  return P.filter((p, i) => ds[i] < (p.sub ? rad * 2.2 + 0.1 : m + rad * 2.2 + 0.4));
};
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
function extract(P, { min, max, cell, from = -99, to = 99 }, out) {
  const B = 8, [nx, ny, nz] = min.map((m, i) => Math.ceil((max[i] - m) / cell / B) * B + 1), id = (i, j, k) => i + nx * (j + ny * k);
  const grid = new Float32Array(nx * ny * nz).fill(9), rad = B * cell * 0.87, active = [];
  for (let bx = 0; bx < nx - 1; bx += B) for (let by = 0; by < ny - 1; by += B) for (let bz = 0; bz < nz - 1; bz += B) {
    const c = [min[0] + (bx + 4) * cell, min[1] + (by + 4) * cell, min[2] + (bz + 4) * cell], l = near(P, ...c, rad), d = field(l, ...c);
    if (d > rad * 1.7 || d < -rad * 2.5) continue;
    active.push([bx, by, bz]);
    for (let k = bz; k <= bz + B; k++) for (let j = by; j <= by + B; j++) for (let i = bx; i <= bx + B; i++) grid[id(i, j, k)] = field(l, min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  }
  const vid = new Map(), v = new Float32Array(8);
  const each = (f) => { for (const [bx, by, bz] of active) for (let k = bz; k < bz + B; k++) for (let j = by; j < by + B; j++) for (let i = bx; i < bx + B; i++) f(i, j, k); };
  each((i, j, k) => {
    let mask = 0; for (let c = 0; c < 8; c++) { v[c] = grid[id(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2])]; if (v[c] < 0) mask |= 1 << c; }
    if (!mask || mask === 255) return;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of EDGE) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]), A = CORNER[a], C = CORNER[b]; sx += A[0] + (C[0] - A[0]) * t; sy += A[1] + (C[1] - A[1]) * t; sz += A[2] + (C[2] - A[2]) * t; m++; }
    const x = min[0] + (i + sx / m) * cell;
    vid.set(id(i, j, k), x > from && x < to ? out.pos.push(x, min[1] + (j + sy / m) * cell, min[2] + (k + sz / m) * cell) / 3 - 1 : -1);
  });
  const quad = (a, b, c, d, f) => { a = vid.get(a); b = vid.get(b); c = vid.get(c); d = vid.get(d); if (a >= 0 && b >= 0 && c >= 0 && d >= 0) f ? out.idx.push(a, c, b, a, d, c) : out.idx.push(a, b, c, a, c, d); };
  each((i, j, k) => {
    const s = grid[id(i, j, k)] < 0;
    if (j && k && s !== grid[id(i + 1, j, k)] < 0) quad(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), !s);
    if (i && k && s !== grid[id(i, j + 1, k)] < 0) quad(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), !s);
    if (i && j && s !== grid[id(i, j, k + 1)] < 0) quad(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), !s);
  });
}
const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function sculpt(sp, lod) {
  const c = sp.clay, P = c.P, u = sp.unit, ID = Object.fromEntries(sp.bones.map((b, i) => [b[0], i]));
  const out = { pos: [], idx: [] };
  for (const r of sp.regions) extract(P, { ...r, cell: r.cell * [1, 2, 3.4][lod] }, out);
  const n0 = out.pos.length / 3, nor = [], bake = [], kind = [], si = [], sw = [], w = new Float32Array(sp.bones.length), cache = new Map(), C = 0.3 * u;
  for (let i = 0; i < n0; i++) {
    let x = out.pos[i * 3], y = out.pos[i * 3 + 1], z = out.pos[i * 3 + 2];
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C), key = cx * 1e6 + cy * 1e3 + cz;
    let l = cache.get(key); if (!l) cache.set(key, l = near(P, (cx + 0.5) * C, (cy + 0.5) * C, (cz + 0.5) * C, 0.4 * u));
    const e = 0.006 * u, f = (a, b, d) => field(l, x + a, y + b, z + d);
    const [nx, ny, nz] = nrm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)]);
    const d = Math.max(-0.015 * u, Math.min(0.015 * u, f(0, 0, 0))); x -= nx * d; y -= ny * d; z -= nz * d;
    out.pos[i * 3] = x; out.pos[i * 3 + 1] = y; out.pos[i * 3 + 2] = z; nor.push(nx, ny, nz);
    let occ = 0; for (const [s, k] of [[0.05 * u, 0.4], [0.14 * u, 0.35], [0.3 * u, 0.35]]) occ += k * Math.max(0, 1 - f(nx * s, ny * s, nz * s) / s);
    bake.push(Math.pow(Math.max(0.08, 1 - occ), 1.1), sp.mouth ? sp.mouth(x, y, z, nx, ny) : 0, Math.min(1, Math.max(0, (x - sp.headX[0]) / (sp.headX[1] - sp.headX[0])))); const hz = sp.horny ? sp.horny(x, y, z, nx, ny) : 0; kind.push(hz); if (hz > 0) { bake[bake.length - 3] *= sp.hornTone ?? 0.5; bake[bake.length - 2] = 0.25; }
    // 가까운 덩어리의 뼈를 섞는다
    w.fill(0); const side = z < 0 ? 'L' : 'R', az = Math.abs(z); let m = 9, chain = 0;
    const ds = l.map((p) => (p.sub ? 9 : prim(p, x, y, az))); for (const q of ds) if (q < m) m = q;
    l.forEach((p, q) => {
      const g = Math.exp(-(ds[q] - m) / ((p.bone === 'jaw' || p.bone === 'head' ? 0.03 : 0.075) * u)); if (p.sub || g < 0.004) return;
      if (p.bone === 'chain') chain += g; else w[ID[p.bone.endsWith('R') ? p.bone.slice(0, -1) + side : p.bone]] += g;
    });
    if (chain) for (const [b, a] of chainWeight(sp, x, y)) w[ID[b]] += chain * a;
    let sum = 0; const top = [];
    for (let s = 0; s < 4; s++) { let b = 0; for (let t = 1; t < w.length; t++) if (w[t] > w[b]) b = t; top.push([b, w[b]]); sum += Math.max(0, w[b]); w[b] = -1; }
    for (const [b, v] of top) { si.push(v > 0 ? b : 0); sw.push(Math.max(0, v) / sum); }
  }
  const vert = (p, n, b, k, bones) => { out.pos.push(...p); nor.push(...n); bake.push(...b); kind.push(k); for (let i = 0; i < 4; i++) { si.push(bones[i] ? ID[bones[i][0]] : 0); sw.push(bones[i] ? bones[i][1] : 0); } return out.pos.length / 3 - 1; };
  // 이빨, 발톱, 뿔
  for (const s of c.spikes) {
    const D = nrm(s.dir), S = nrm(crs(D, nrm(s.bend))), U = crs(S, D), big = s.len > 0.3 * u, R = lod ? 2 : big ? 10 : 4, K = lod ? 4 : big ? 14 : 6, o = out.pos.length / 3;
    const bones = s.bone === 'chain' ? chainWeight(sp, s.base[0], s.base[1]) : [[s.bone, 1]];
    for (let i = 0; i <= R; i++) for (let q = 0; q < K; q++) {
      const t = i / R, rad = s.r * Math.pow(1 - t, 0.75) + 0.0004, a = q / K * 6.2832, ca = Math.cos(a), sa = Math.sin(a), len = s.len * (t - 0.12), up = ca * rad + s.len * 0.28 * t * t;
      vert(s.base.map((b, j) => b + D[j] * len + U[j] * up + S[j] * sa * rad * s.flat), nrm(D.map((d, j) => U[j] * ca + S[j] * sa / s.flat + d * 0.25)), [t, s.tone, 0], 1, bones);
    }
    for (let i = 0; i < R; i++) for (let q = 0; q < K; q++) { const a = o + i * K + q, b = o + i * K + (q + 1) % K; out.idx.push(a, b, a + K, b, b + K, a + K); }
  }
  const ball = (p, r, yaw, k, bone, seg, rot = 0) => {
    const o = out.pos.length / 3, W = seg, H = seg / 2 | 0, cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= H; i++) for (let j = 0; j <= W; j++) {
      const a = i / H * Math.PI, b = j / W * 6.2832, l = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)], q = [l[0] * r[0], l[1] * r[1], l[2] * r[2]];
      const g = (v) => { const x = v[0] * cy + v[2] * sy, z = v[2] * cy - v[0] * sy; return [x * cr - v[1] * sr, x * sr + v[1] * cr, z]; }, w2 = g(q);
      vert([p[0] + w2[0], p[1] + w2[1], p[2] + w2[2]], nrm(g(l.map((v, m) => v / r[m]))), k === 2 ? l : [0.7, 1, 1], k, [[bone, 1]]);
    }
    for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const a = o + i * (W + 1) + j, b = a + W + 1; out.idx.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  for (const e of c.eyes) for (const k of [-1, 1]) ball([e.p[0], e.p[1], e.p[2] * k], [e.r, e.r, e.r], k > 0 ? 0.3 : Math.PI - 0.3, 2, 'head', lod ? 8 : 20);
  for (const b of c.blobs) ball(b.p, b.r, 0, 0, b.bone, lod ? 8 : 16, b.rot);
  sp.extra?.(vert, out.idx, lod);
  return { pos: new Float32Array(out.pos), nor: new Float32Array(nor), bake: new Float32Array(bake), kind: new Float32Array(kind), si: new Uint16Array(si), sw: new Float32Array(sw), idx: new Uint32Array(out.idx) };
}
function chainWeight(sp, x, y) {
  const X = sp.chainX, s = sp.chainS ? sp.chainS(x, y) : x; let i = 0; while (i < X.length - 2 && s > X[i + 1]) i++;
  let t = Math.min(1, Math.max(0, (s - X[i]) / (X[i + 1] - X[i]))); t = t * t * (3 - 2 * t);
  return [[sp.chain[i], 1 - t], [sp.chain[i + 1], t]];
}
export const probe = (P, x, y, z) => field(near(P, x, y, z, 0.3), x, y, z);
