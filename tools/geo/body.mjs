// Outer body as one smooth field: negative inside, roughly millimetres of distance.
// x runs from the nose to the tail, y up from the ground, z from the centre line to the side.
import { pchip, tab1, Tab2, rails, smax, smin, clamp, sstep } from './num.mjs';

export function buildBody(c) {
  const L = c.L, Wm = c.W / 2 + 80;
  const Hf = rails(c.H, { mirror: true });
  const H = new Tab2((x, z) => Hf(x, Math.abs(z)), -160, L + 160, 12, -100, Wm + 60, 10, c.sH?.[0] ?? 20, c.sH?.[1] ?? 14);
  const Sf = rails(c.S);
  const S = new Tab2((x, y) => Sf(x, y), -160, L + 160, 14, 40, c.beltTop ?? 1250, 14, c.sS?.[0] ?? 30, c.sS?.[1] ?? 24);
  const cap = q => {
    const n0 = pchip(q.n0), g = pchip(q.g), p = pchip(q.plan), add = q.add || (() => 0);
    return new Tab2((y, z) => n0(y) + g(y) * p(Math.abs(z)) + add(y, Math.abs(z)), 40, c.beltTop ?? 1250, 8, -100, Wm + 60, 10, q.sy ?? 9, q.sz ?? 14);
  };
  const N = cap(c.nose), T = cap(c.tail);
  const Rc = tab1(pchip(c.roof), -400, L + 400, 10, c.sR ?? 14), dxb = pchip(c.glassPlan), wx = pchip(c.planFade), cr = pchip(c.crown);
  const R = new Tab2((x, z) => {
    const a = Math.abs(z), d = dxb(a); let q = x; for (let i = 0; i < 12; i++) q = x - d * clamp(wx(q), -1.1, 1.2);
    return Rc(q) - cr(q) * z * z;
  }, c.x0R ?? 600, L + 160, 14, -100, Wm, 12, 12, 14);
  const zb = tab1(pchip(c.G.map(r => [r[0], r[1]])), 0, L + 200, 20, 40), yb = tab1(pchip(c.G.map(r => [r[0], r[2]])), 0, L + 200, 20, 40), mz = tab1(pchip(c.G.map(r => [r[0], r[3]])), 0, L + 200, 20, 40), q2 = c.bulge ?? 1e-4;
  const G = new Tab2((x, y) => { const d = y - yb(x); return zb(x) - (d > 0 ? mz(x) * d + q2 * d * d : -mz(x) * 150 * Math.tanh(-d / 150)); }, 0, L + 160, 20, 400, c.H0 + 160, 16, 0, 10);
  const t1 = p => tab1(pchip(p), -100, L + 100, 20, 40);
  const kS = t1(c.kS), kU = t1(c.kU), kR = t1(c.kR), kN = c.kN ?? 40, kT = c.kT ?? 24, kB = c.kB ?? 36, B = t1(c.bottom);
  const lower = (x, y, z) => {
    z = Math.abs(z);
    H.ev(x, z); const a = (y - H.v) / Math.sqrt(1 + H.du * H.du + H.dv * H.dv);
    S.ev(x, y); const b = (z - S.v) / Math.sqrt(1 + S.du * S.du + S.dv * S.dv);
    let f = smax(a, b, kS(x));
    if (x < L * 0.4) { N.ev(y, z); f = smax(f, (N.v - x) / Math.sqrt(1 + N.du * N.du + N.dv * N.dv), kN); }
    if (x > L * 0.6) { T.ev(y, z); f = smax(f, (x - (L - T.v)) / Math.sqrt(1 + T.du * T.du + T.dv * T.dv), kT); }
    return smax(f, B(x) - y, kB);
  };
  const green = (x, y, z) => {
    z = Math.abs(z);
    R.ev(x, z); const a = (y - R.v) / Math.sqrt(1 + R.du * R.du + R.dv * R.dv);
    G.ev(x, y); const b = (z - G.v) / Math.sqrt(1 + G.du * G.du + G.dv * G.dv);
    let f = smax(a, b, kR(x));
    if (c.greenTail) { const t = c.greenTail; f = smax(f, (x - (t.x + (y - t.y) * t.s - t.c * z * z)) * t.n, t.k); T.ev(y, z); f = smax(f, x - (L - T.v) + 50 - 700 * sstep(t.y, t.y + 220, y), 40); }
    return f;
  };
  const f = (x, y, z) => { const a = lower(x, y, z), g0 = c.greenMin ?? 600; if (y < g0) return a; const b = green(x, y, z); let v = smin(a, b, kU(x) * sstep(g0, g0 + 140, y)); if (c.extra) v = c.extra(x, y, z, v, { smax, smin, H, S, R, G }); return v; };
  return { f, lower, green, H, S, N, T, R, G };
}
