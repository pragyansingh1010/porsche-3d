// Everything behind the skin: cabin shell, jambs, luggage tubs, solid doors and lids.
import { clamp, smax, smin, sstep, box, rect, capsule, pchip, Outline } from './num.mjs';
import { nets, dc, cut, inside, outside, flange, openEdges, merge, refine } from './mesh.mjs';

// cached 2D distance: exact at nodes, bilinear between
export function fast2(fn, u0, u1, v0, v1, s = 9) {
  const nu = Math.ceil((u1 - u0) / s) + 1, nv = Math.ceil((v1 - v0) / s) + 1, a = new Float32Array(nu * nv).fill(NaN);
  const at = (i, j) => { const q = i + j * nu; let v = a[q]; if (v !== v) v = a[q] = fn(u0 + i * s, v0 + j * s); return v; };
  return (u, v) => { const U = clamp((u - u0) / s, 0, nu - 1.001), V = clamp((v - v0) / s, 0, nv - 1.001), i = U | 0, j = V | 0, t = U - i, w = V - j; return (at(i, j) * (1 - t) + at(i + 1, j) * t) * (1 - w) + (at(i, j + 1) * (1 - t) + at(i + 1, j + 1) * t) * w; };
}
const ex = (d, r) => Math.exp(-(d / r) * (d / r));

export function inner(c, B, S, put) {
  const f = B.f, L = c.L, W = c.W / 2, O = S.O, I = c.inner;
  const q = (o, u0 = -200, u1 = L + 200, v0 = -50, v1 = 1900) => fast2((x, y) => o.sd(x, y), u0, u1, v0, v1), qp = o => fast2((x, z) => o.sd(x, Math.abs(z)), -200, L + 200, -W - 100, W + 100);
  const door = q(O.door), dlo = q(O.dlo), door2 = O.door2 ? q(O.door2) : null, bon = qp(O.bonnet), ws = qp(O.ws), rg = qp(O.rg), lid = O.lid ? qp(O.lid) : null;
  const FO = class { constructor(p, o) { const w = new Outline(p, o); this.sd = fast2((x, z) => w.sd(x, z), -200, L + 400, -W - 100, W + 100); } }, lf = c.lidFn ? c.lidFn(FO) : null, thick = c.glassInLid ? (x, y, a) => 38 * sstep(100, 40, Math.abs(Flid(x, y, a) + 20)) : null;
  const Flid = (x, y, z) => lf ? lf(x, y, z) : lid ? (y < 560 ? 620 - y : lid(x, z)) : S.F.lid(x, y, z);
  const zf = {}; for (const z of S.zones) if (z.hole) zf[z.name] = z;
  // ---- cabin cavity ----
  const xF = pchip(I.front), xR = pchip(I.rear), zS = pchip(I.sill || [[0, 690], [330, 690], [430, 760], [470, 1400]]);
  const cabin = (x, y, z, F) => { const a = Math.abs(z); let v = smax(F + (I.wall ?? 46) + (thick && F > -140 && F < 0 && y > 600 ? thick(x, y, a) : 0), (xF(y) - x) * 0.85, 40); v = smax(v, (x - xR(y)) * 0.85, 50); v = smax(v, I.floor + 26 * ex(z, 150) * (x > I.tunnel?.[0] ? 1 : 1) - y, 34); v = smax(v, (a - zS(y)) * 0.8, 24); const t = I.tunnelH ?? 150; if (t) v = smax(v, -(rect(z, y - I.floor + 60, 118, t + 60, 50)) * (x < (I.tunnelEnd ?? 9e9) ? 1 : 0) - (x < (I.tunnelEnd ?? 9e9) ? 0 : 400), 24); for (const w of [c.archF, c.archR]) v = smax(v, 30 - Math.max(Math.hypot(x - w.x, y - w.y) - (w.r + 20), (c.wellZ ?? 500) - a), 20); return v; };
  const well = (x, y, a) => { let d = 1e3; for (const w of [c.archF, c.archR]) d = Math.min(d, Math.max(Math.hypot(x - w.x, y - w.y) - (w.r + 20), (c.wellZ ?? 500) - a)); return d; };
  const sillT = (I.sill || [[470]]).at(-1)[0], side = y => y < sillT ? zS(0) + 8 : 480; // below the sill's top an opening stops at the sill, clear of the footwell floor
  const doorHole = (d, x, y, z, F) => Math.min(Math.max(d(x, y) - 1, -(F + 64), side(y) - z, 20 - well(x, y, z)), Math.max(d(x, y) + 26, 560 - z, 26 - well(x, y, z)));
  const tubs = I.tubs || [];
  const tubF = (t, x, y, z) => { const e = t.taper ? (y - t.y0) * t.taper : 0; const a = rect(x - (t.x0 + t.x1) / 2, z, (t.x1 - t.x0) / 2 + e, t.z + e, t.r ?? 90); return smax(smax(a, t.y0 - y, t.k ?? 45), y - t.y1, 20); };
  const lampAt = (x, y, a, F) => { const o = zf.lampF; if (!o || x > L * 0.3 || F < -190 || o.F(x, y, a) > 230) return 1e3; const e = 3, gx = f(x + e, y, a) - f(x - e, y, a), gy = f(x, y + e, a) - f(x, y - e, a), gz = f(x, y, a + e) - f(x, y, a - e), k = -F / (Math.hypot(gx, gy, gz) || 1); return o.F(x + gx * k, y + gy * k, a + gz * k); }; // distance to the lamp's outline, measured on the skin above this point
  const solid = (x, y, z) => {
    const F = f(x, y, z), a = Math.abs(z); let v = F + 6; if (v > 60) return v; const la = lampAt(x, y, a, F), hole = k => k === 'lampF' ? Math.max(Math.min(la - 3, Math.max(zf[k].F(x, y, a) + 3, 30 - bon(x, a))), -(F + zf[k].hole)) : Math.max(zf[k].F(x, y, a) + 3, -(F + zf[k].hole));
    v = smax(v, -cabin(x, y, z, F), 8);
    v = Math.max(v, -doorHole(door, x, y, a, F)); if (door2) v = Math.max(v, -doorHole(door2, x, y, a, F));
    if (y > (c.beltY ?? 820) - 40) {
      v = Math.max(v, -Math.max(dlo(x, y) + 9, 300 - a, -(F + 130)));
      v = Math.max(v, -Math.max(ws(x, a) + 24, -(F + 130)), -Math.max(rg(x, a) + 26, -(F + (I.rgDepth ?? 120))));
    }
    // bonnet landing, then the tubs
    const arch = 28 - well(x, y, a);
    if (y > 420) { const keep = Math.max(arch, 19 - la); v = Math.max(v, -Math.max(bon(x, a) - 1, -(F + 24), arch), -smax(Math.max(bon(x, a) - 1, -(F + 40)), keep, 18), -smax(Math.max(bon(x, a) + 46, -(F + 110)), keep, 14)); }
    const pocket = smax(Math.max(Flid(x, y, a) + (I.lidInset ?? 46), -(F + (I.lidDeep ?? 110))), arch, 14); v = Math.max(v, -Math.max(Flid(x, y, a) - 1, -(F + (I.lidLand ?? 40)), arch), -pocket);
    if (tubs.length) { const w = 30 - well(x, y, a); for (const t of tubs) { let q = smax(tubF(t, x, y, a), w, 14); if (t.x0 > L / 2 && !t.bare) q = smax(q, F + (I.lidLand ?? 40) + 30, 24); if (q < 40) for (const k in zf) q = Math.max(q, 18 - hole(k)); if (t.x0 > L / 2 && !t.bare) q = smin(q, pocket, 92); v = smax(v, -q, 6); } }
    for (const w of [c.archF, c.archR]) v = Math.max(v, -Math.max(Math.hypot(x - w.x, y - w.y) - (w.r + 20), (c.wellZ ?? 500) - a));
    for (const k in zf) v = Math.max(v, -hole(k));
    return v;
  };
  // everything here is on show once the doors and lids are open, so the whole car gets the fine grid
  const lb = c.lidBox || [O.lid.bb[0], 600, O.lid.bb[2], O.lid.bb[3], c.H0], hr = 10;
  let m = dc(solid, [-40, 60, -3 * hr], [L + 40, c.H0 + 30, W + 30], hr);
  m = inside(m, (x, y, z) => -z); for (let v = 0; v < m.nv; v++) if (Math.abs(m.p[3 * v + 2]) < 0.02) m.p[3 * v + 2] = 0;
  m = inside(m, (x, y, z) => f(x, y, z) + 9.5);
  // painted jambs round the doors and the rear lid, dark trim, carpet; under the bonnet black trim runs right up to the wings
  const jl = (I.lidLand ?? 40) + 22, edges = S.zones.filter(z => z.edge), split = (node, m, o) => { for (const z of edges) { const [a, b] = cut(m, z.F); if (a.nt) put(node, 'matte', a, o); m = b; } put(node, 'paint', m, o); };
  const nearDoor = (x, y, z) => { const s = Math.max(side(y) - 12 - z, x < L / 2 ? 4 - bon(x, z) : -1e3); let d = Math.max(door(x, y) - 30, s); if (door2) d = Math.min(d, Math.max(door2(x, y) - 30, s)); return d; };
  const [jamb, rest] = cut(m, (x, y, z) => Math.max(-(f(x, y, z) + 74), 14 - well(x, y, z), Math.min(nearDoor(x, y, z), Math.max(Flid(x, y, z) - 20, -(f(x, y, z) + jl), -(Flid(x, y, z) + (I.lidInset ?? 46) - 16)))), { snap: 0.2 });
  split('body', jamb, { ao: 'in' });
  const inCab = (x, y, z) => { const F = f(x, y, z); return cabin(x, y, z, F) - 30; };
  const [cab, dark] = cut(rest, inCab, { snap: 0 });
  const inTub = (x, y, z) => { let d = 1e3; for (const t of tubs) if (!t.bare) d = Math.min(d, tubF(t, x, y, z) - 12, t.x0 > L / 2 ? Math.max(lb[0] - 90 - x, t.y0 - 40 - y) : 1e3); return d; };
  const [tub, dk] = cut(dark, inTub, { snap: 0 });
  put('body', 'felt', tub, { ao: 'in' }); put('body', 'dark', dk, { ao: 'in' });
  const [floor, up] = cut(cab, (x, y) => y - (I.floor + (I.carpetUp ?? 150)), { snap: 0.2 }); put('body', 'carpet', floor, { ao: 'in' });
  const [mid, roof] = cut(up, (x, y) => y - (c.beltY ?? 820) - 60, { snap: 0.2 }); put('body', 'trim', mid, { ao: 'in' }); put('body', 'liner', roof, { ao: 'in' });

  // ---- solid doors ----
  const arm = I.arm || { a: [1760, 590], b: [2560, 640] };
  const solidDoor = (node, D, A, x0, x1, big) => {
    const seg = (x, y) => { const ex1 = A.b[0] - A.a[0], ey = A.b[1] - A.a[1], t = clamp(((x - A.a[0]) * ex1 + (y - A.a[1]) * ey) / (ex1 * ex1 + ey * ey), 0, 1); return [Math.hypot(x - A.a[0] - ex1 * t, y - A.a[1] - ey * t), t]; };
    const T = (x, y) => { const [d, t] = seg(x, y); const y0 = I.floor + 90; let th = 66 - 16 * sstep(c.beltY - 90, c.beltY + 20, y); th += 62 * sstep(62, 22, d) * (0.65 + 0.35 * t); th += 44 * sstep(150, 60, Math.abs(y - (y0 + 40))) * sstep(x0 + 90, x0 + 230, x) * sstep(x1 - 60, x1 - 220, x); return th; };
    const F1 = (x, y, z) => { const F = f(x, y, z); let d = D(x, y); for (const w of [c.archF, c.archR]) { const gr = 16 + 34 * sstep(-18, -38, F); d = Math.max(d, (1 - Math.hypot((x - w.x) / (w.r + gr), (y - w.y) / (w.ry + gr))) * w.r); } return smax(smax(F + 3, d + 5, 5), -(F + T(x, y)) * 0.9, 9); };
    let s = dc((x, y, z) => z < 420 ? 200 : Math.max(F1(x, y, z), beltLine(x) + 4 > y ? -1e3 : (y - beltLine(x) - 4)), [x0 - 40, 120, 560], [x1 + 40, c.beltY + 170, W + 30], 13);
    s = inside(s, (x, y, z) => f(x, y, z) + 7); const [out, inn] = cut(s, (x, y, z) => -(f(x, y, z) + 34));
    split(node, out, { ao: 'door' });
    const yT = x => { const t = clamp((x - A.a[0]) / (A.b[0] - A.a[0]), 0, 1); return A.a[1] + (A.b[1] - A.a[1]) * t; };
    const [low, hi] = cut(inn, (x, y) => y - yT(x) + 34); put(node, 'trim', low, { ao: 'door' });
    const [mid1, hi2] = cut(hi, (x, y) => y - yT(x) - 58); put(node, 'leather2', mid1, { ao: 'door' });
    const [strip, top] = cut(hi2, (x, y) => y - yT(x) - 84); put(node, 'inlay', strip, { ao: 'door' }); put(node, 'leather', top, { ao: 'door' });
    // pull, speaker ring, switch pack
    return { T, yT };
  };
  const bl0 = pchip(c.beltLine), beltLine = x => bl0(x) - 10;
  const dA = solidDoor('door', door, arm, O.door.bb[0], O.door.bb[2]); let dB; if (door2) dB = solidDoor('door2', door2, I.arm2, O.door2.bb[0], O.door2.bb[2]);

  // ---- lids ----
  const lidSolid = (node, D, t0, rib, lo, hi, glass) => {
    let s = dc((x, y, z) => { const F = f(x, y, z), a = Math.abs(z); let v = smax(smax(F + 3, D(x, y, a) + 5, 5), -(F + t0 + rib(x, y, a)), 7); if (glass) v = Math.max(v, -(glass(x, y, a) + 34)); return v; }, lo, hi, 5);
    s = inside(s, (x, y, z) => -z); s = inside(s, (x, y, z) => f(x, y, z) + 6.5); const [out, inn] = cut(s, (x, y, z) => -(f(x, y, z) + 15)); put(node, 'paint', out, { ao: 'door' }); put(node, 'felt', inn, { ao: 'door' });
  };
  const bb = O.bonnet.bb; const br = I.bonnetRib || ((x, y, z) => 9 * sstep(60, 34, bon(x, z) + 110 > 0 ? 0 : 200));
  lidSolid('bonnet', (x, y, z) => y < 420 ? 480 - y : bon(x, z), 20, (x, y, z) => 14 * sstep(-58, -40, bon(x, z)) + 7 * sstep(0.25, 0.75, 0.5 + 0.5 * Math.cos((x - bb[0]) / 46)) * sstep(-70, -100, bon(x, z)), [bb[0] - 30, 440, -39], [bb[2] + 30, 1300, bb[3] + 40]);
  lidSolid('lid', Flid, I.lidT ?? 22, (x, y, z) => (I.lidRib ?? 14) * sstep(-62, -42, Flid(x, y, z)), [lb[0] - 40, lb[1], -39], [lb[2] + 60, lb[4] + 40, lb[3] + 50], c.glassInLid ? (x, y, z) => y < c.beltY - 60 ? 200 : rg(x, z) : null);
  return { cabin, doorT: dA, door2T: dB, beltLine };
}
