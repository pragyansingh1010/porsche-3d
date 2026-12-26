// Wheel faces (one sector each, repeated when loaded) and brake calipers. Nominal 20-inch rim: lip radius 262.
import { clamp, lerp, smin, smax, sstep, box, rect, pchip } from './num.mjs';
import { Mesh, nets, cut, inside, refine, patch, openEdges, merge } from './mesh.mjs';
const D = Math.PI / 180, R0 = 262; export const MAPW = 144, MAPH = 144;

const segw = (x, y, a, b) => { const ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey), 0, 1); return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t) - lerp(a[2], b[2], t); };
const pol = (r, deg, w) => [r * Math.cos(deg * D), r * Math.sin(deg * D), w];
// Each design: n sectors, branches of [radius, angle, half-width], dish = depth at the hub, face = share that is machined.
export const DESIGNS = {
  carreraS: { n: 5, sym: 1, br: [[[30, 0, 25], [120, 0, 27.5], [252, 0, 32]]], hub: 46, dish: 30, k: 5, ch: 4, th: 34, two: 1, flat: 1, bolts: 5 },
  classic: { n: 5, sym: 1, br: [[[40, 0, 14], [92, 5, 11.5], [170, 10, 10.5], [252, 13, 11.5]]], hub: 44, dish: 34, k: 12, ch: 3.5, th: 30, two: 0, bolts: 5 },
  spyder: { n: 5, sym: 1, br: [[[36, 0, 19], [104, 0, 14]], [[84, 0, 11], [128, 5.5, 9.5], [190, 11.5, 8.2], [252, 15.5, 8.5]]], hub: 50, dish: 38, k: 12, ch: 3, th: 30, two: 0, lock: 1 },
  turbo: { n: 5, sym: 0, br: [[[36, -7, 14], [130, -9, 9.5], [252, -14, 12]], [[36, 9, 14], [130, 8, 9.5], [252, 5, 12]]], hub: 46, dish: 32, k: 9, ch: 3.5, th: 30, two: 1, bolts: 5 },
  exclusive: { n: 10, sym: 1, br: [[[36, 0, 9.5], [150, 0, 7.5], [252, 0, 9]], [[150, 0, 5], [205, 4.5, 5], [252, 10.5, 5.5]]], hub: 52, dish: 36, k: 9, ch: 2.6, th: 28, two: 1, bolts: 5 },
  aero: { n: 5, sym: 0, br: [[[30, 0, 24], [110, -3, 33], [180, -7, 46], [252, -12, 62]]], hub: 50, dish: 20, k: 14, ch: 3, th: 26, two: 1, bolts: 0, disc: 1 },
  missionE: { n: 5, sym: 1, br: [[[36, 0, 17], [120, 0, 20], [205, 0, 37], [252, 0, 58]]], hub: 46, dish: 28, k: 10, ch: 4, th: 30, two: 1, cutv: [[150, 0, 1.5], [256, 0, 25]], bolts: 5 },
  techno: { n: 7, sym: 1, br: [[[36, 0, 12], [140, 0, 10], [252, 0, 13]], [[112, 0, 6], [160, 8, 6], [214, 16, 6], [252, 21, 8]]], hub: 50, dish: 30, k: 10, ch: 3, th: 30, two: 1, bolts: 5 },
};
export function wheelSector(d, h = 7) {
  const fine = b => { if (b.length < 3) return b.map(q => pol(...q)); const A = pchip(b.map(q => [q[0], q[1]])), W = pchip(b.map(q => [q[0], q[2]])), r0 = b[0][0], r1 = b[b.length - 1][0], o = []; for (let i = 0; i <= 40; i++) { const r = r0 + (r1 - r0) * i / 40; o.push(pol(r, A(r), W(r))); } return o; };
  const P = Math.PI / d.n, brs = d.br.map(fine), cv = d.cutv && d.cutv.map(q => pol(...q));
  const shape = (x, y) => { let v = 1e3; for (const b of brs) { let q = 1e3, w = 1e3; for (let i = 0; i + 1 < b.length; i++) { q = Math.min(q, segw(x, y, b[i], b[i + 1])); if (d.sym) w = Math.min(w, segw(x, -y, b[i], b[i + 1])); } if (b === brs[0] && d.sym && d.br[0].every(p => p[1] === 0)) v = Math.min(v, q); else { v = smin(v, q, d.k); if (d.sym) v = smin(v, w, d.k); } } if (cv) v = smax(v, -Math.min(segw(x, y, cv[0], cv[1])), 6); return v; };
  const plan = (x, y) => { const r = Math.hypot(x, y); let a = Math.atan2(y, x), v = 1e3; for (const s of [-1, 0, 1]) { const b = a - s * 2 * P, X = r * Math.cos(b), Y = r * Math.sin(b); v = smin(v, shape(X, Y), d.k); } v = smin(v, r - d.hub, d.k * 1.6); return smin(v, 247 - r, d.k * 0.8); };
  const holes = (x, y, v) => { v = smax(v, (d.lock ? 33 : 30) - Math.hypot(x, y), 2); if (d.bolts) for (let i = 0; i < d.bolts; i++) { const b = (i + 0.5) * 2 * Math.PI / d.bolts; v = Math.max(v, 10.5 - Math.hypot(x - 64 * Math.cos(b), y - 64 * Math.sin(b))); } return v; };
  const E = (x, y) => holes(x, y, plan(x, y)), dE = (x, y) => { const e = 0.25, gx = E(x + e, y) - E(x - e, y), gy = E(x, y + e) - E(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l]; };
  // how deep inside a spoke every spot of the sector lies, in 1/64 mm: columns run across the sector, rows from radius 18 to 262
  const map = new Int32Array(MAPW * MAPH); for (let j = 0; j < MAPH; j++) for (let i = 0; i < MAPW; i++) { const r = 18 + 244 * (j + 0.5) / MAPH, a = ((i + 0.5) / MAPW - 0.5) * 2 * P; map[j * MAPW + i] = Math.round(64 * clamp(-E(r * Math.cos(a), r * Math.sin(a)), -3, 40)); }
  const top = (x, y) => { const r = Math.hypot(x, y); return -4 - d.dish * (1 - sstep(20, 262, r)) - (d.flat ? 0 : 1.5); };
  const S = Math.sin(P), C = Math.cos(P), n0 = Math.ceil(262 / h), n1 = Math.ceil(2 * (S * 262 + 6) / h);
  let m = patch((u, v) => [u, v, 0], -4, 258, n0, -S * 262 - 6, S * 262 + 6, n1);
  m = refine(m, (x, y) => Math.min(Math.abs(E(x, y)), Math.abs(E(x, y) + d.ch), Math.abs(Math.hypot(x, y) - 257)), h * 0.55, 1);
  m = inside(m, (x, y) => x < -6 ? 20 : y * C - x * S, { snap: 0.2 }); m = inside(m, (x, y) => -y * C - x * S, { snap: 0.2 }); m = inside(m, (x, y) => Math.hypot(x, y) - 257);
  m = inside(m, (x, y) => E(x, y));
  const wallE = openEdges(m).filter(([a, b]) => [a, b].every(v => Math.abs(E(m.p[3 * v], m.p[3 * v + 1])) < 0.6 && Math.hypot(m.p[3 * v], m.p[3 * v + 1]) < 254)), wall = new Mesh();
  for (const [a, b] of wallE) { const q = [a, b].map(v => { const x = m.p[3 * v], y = m.p[3 * v + 1], g = dE(x, y), z = top(x, y) - d.ch; return [x, y, z, g]; }), s = wall.nv; for (const [x, y, z, g] of q) { wall.p.push(x, y, z, x + g[0] * 3.5, y + g[1] * 3.5, z - d.th); const nz = 0.12; wall.n.push(g[0], g[1], nz, g[0], g[1], nz); } wall.i.push(s + 2, s, s + 1, s + 2, s + 1, s + 3); }
  const [flat, cham] = cut(m, (x, y) => E(x, y) + d.ch);
  const lift = (M, f) => { for (let v = 0; v < M.nv; v++) { const x = M.p[3 * v], y = M.p[3 * v + 1], [z, n] = f(x, y); M.p[3 * v + 2] = z; const l = Math.hypot(...n); M.n[3 * v] = n[0] / l; M.n[3 * v + 1] = n[1] / l; M.n[3 * v + 2] = n[2] / l; } };
  const nTop = (x, y) => { const e = 1; return [-(top(x + e, y) - top(x - e, y)) / (2 * e), -(top(x, y + e) - top(x, y - e)) / (2 * e), 1]; };
  lift(flat, (x, y) => [top(x, y), nTop(x, y)]); lift(cham, (x, y) => { const g = dE(x, y), t = clamp(E(x, y) + d.ch, 0, d.ch); return [top(x, y) - t, [g[0], g[1], 1]]; });
  if (d.two === 1 && d.flat) { const [hubM, faceM] = cut(flat, (x, y) => Math.hypot(x, y) - 58); return { map, two: d.two, face: faceM, side: merge([hubM, cham, wall]), n: d.n, lock: !!d.lock, bolts: d.bolts || 0, dish: d.dish }; }
  return { map, two: d.two, face: flat, side: merge([cham, wall]), n: d.n, lock: !!d.lock, bolts: d.bolts || 0, dish: d.dish };
}
// Caliper sits at the disc edge, centred on angle 0 (+x), outer face towards +z.
export function caliper(span = 34, r0 = 128, r1 = 226, w = 62) {
  const f = (x, y, z) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x) / D, A = Math.abs(a), arc = (A - span) * D * r, o = Math.abs(z);
    let v = smax(smax(r - (r1 - 12 * sstep(span * 0.5, span, A)), (r0 + 18 * sstep(0.3, 1, A / span)) - r, 12), arc, 16); v = smax(v, o - w + 9 * sstep(span * 0.62, span, A), 12); // the ends slope back
    const pist = Math.min(...[-1, 0, 1].map(k => Math.hypot(r - 163, (a - k * span * 0.54) * D * 163)));
    v = smin(v, smax(pist - 17, o - w - 3.6, 5), 7);
    v = smax(v, -Math.max(o - 19, r - (r1 - 16)), 3); // slot for the disc
    v = smax(v, -Math.max(rect(r - (r1 - 6), (a) * D * r, 20, 34, 6), o - 34), 4); // window with pads
    return v;
  };
  return nets(f, [90, -160, -80], [250, 160, 80], 3, { L: 1.4, relax: 2 });
}
