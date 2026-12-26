// Seats, dashboard, screens, steering wheel, console. LHD: the driver sits at +z.
import { Outline, clamp, lerp, smax, smin, sstep, box, rect, capsule, pchip } from './num.mjs';
import { Mesh, nets, dc, cut, inside, band, offset, merge, patch, tube, lathe, openEdges, flange } from './mesh.mjs';
import { bevelBox, rot } from './details.mjs';

const wBack = pchip([[-40, 205], [0, 222], [150, 236], [330, 262], [450, 260], [545, 212], [625, 152], [700, 134], [790, 118]]);
export function seat({ th = 23, h = 10.5, back = 790, low = false } = {}) {
  const S = Math.sin(th * Math.PI / 180), C = Math.cos(th * Math.PI / 180), flute = t => 3.4 * Math.abs(Math.cos(t * Math.PI / 44)) ** 0.7;
  const cush = (x, y, z) => { const a = Math.abs(z), k = -x / 500, ins = sstep(140, 120, a); const top = 26 + 34 * k + 52 * sstep(146, 226, a) * sstep(-0.1, 0.25, k) + (flute(z) - 3) * ins; return smax(smax(smax(y - top, a - (232 + 18 * k), 46), Math.max(-505 - x + 0.02 * a * a / 25, x - 60), 60), -118 - y, 40); };
  const sn = (x, y) => { const Y = y - 12; return [x * S + Y * C, -x * C + Y * S]; };
  const bk = (x, y, z) => { const [s, n] = sn(x, y), a = Math.abs(z), ins = sstep(136, 116, a) * sstep(590, 545, s); const nf = 44 + 22 * Math.exp(-(((s - 190) / 150) ** 2)) - 18 * sstep(300, 560, s) + 16 * sstep(560, 660, s) + 66 * sstep(140, 226, a) * sstep(560, 400, s) * sstep(-60, 80, s) + (flute(z) - 3) * ins; const nb = 58 - 14 * sstep(250, 700, s); return smax(smax(smax(n - nf, a - wBack(s), 44), -n - nb, 46), Math.max(s - back, -s - 60), 54); };
  const f = (x, y, z) => smin(cush(x, y, z), bk(x, y, z), 18);
  let m = nets(f, [-540, -140, -300], [440, 830, 300], h, { L: 1.7, relax: 2 });
  const isBack = (x, y) => { const [s, n] = sn(x, y); return n < 40 + 0.0 && s > 30 && x > -40; };
  const [shellB, front] = cut(m, (x, y, z) => { const [s, n] = sn(x, y); return Math.max(n + 26, 20 - s); });
  const inset = (x, y, z) => { const [s] = sn(x, y); const w = 131; return Math.max(Math.abs(z) - w, x > -60 && y > 60 ? s - 588 : -200 , -478 - x); };
  const [ins, rest] = cut(front, inset); const out = [];
  const [seam, core] = cut(ins, (x, y, z) => -inset(x, y, z) - 2.6);
  out.push(['leather2', core], ['stitch', seam], ['leather', rest], ['trim', shellB]);
  return out;
}

export function interior(c, B, S, put) {
  const I = c.inner, K = c.cockpit, A = { ao: 'in' };
  const st = seat({}); for (const q of K.seats) { for (const [mat, m] of st) { const w = m.clone(); const s = q.s ?? 1; w.map((x, y, z) => [x * s, y * s, z * (q.w ?? s)]); w.move(q.x, q.y, q.z); put('body', mat, w, A); } put('body', 'dark', bevelBox(200, 34, 190, 8).move(q.x - 240, q.y - 140 * (q.s ?? 1), q.z), A); }
  // small rear seats (coupé) or a full bench
  if (K.jump) { const j = K.jump, f = (x, y, z) => { const a = Math.abs(z) - j.z, t = Math.abs(a), th = 0.36, X = x - j.x, Y = y - j.y; const cu = smax(smax(Y - 10 - 26 * sstep(90, 180, t), Math.max(-300 - X, X - 60), 40), Math.max(t - 205, -90 - Y), 40); const s = X * th + Y, n = -X + Y * th; const b = smax(smax(n - 30 - 30 * sstep(90, 180, t), Math.max(s - j.h, -s - 40), 50), Math.max(t - 205 + 0.0002 * s * s, -n - 60), 44); return smin(cu, b, 16); }; let m = nets(f, [j.x - 340, j.y - 110, -8], [j.x + 260, j.y + j.h + 40, j.z + 240], 12, { L: 1.6, relax: 2 }); m = inside(m, (x, y, z) => -z); const [ins, o] = cut(m, (x, y, z) => Math.abs(z - j.z) - 100); put('body', 'leather2', ins, A); put('body', 'leather', o, A); }

  // ---- dashboard ----
  const d = K.dash, X = d.x, Y = d.y, zD = K.wheel.z, W = d.w;
  const sec = new Outline([[X - 360, Y - 40], [X - 300, Y - 4], [X - 180, Y + 4], [X - 60, Y + 4], [X - 8, Y - 10], [X, Y - 34], [X - 12, Y - 80], [X - 16, Y - 108], [X - 6, Y - 128], [X - 10, Y - 170], [X - 52, Y - 232], [X - 140, Y - 300], [X - 300, Y - 320], [X - 380, Y - 160]], { step: 14 });
  const secF = (() => { const q = new Map(); return (x, y) => sec.sd(x, y); })();
  const hood = (x, y, z) => { const u = (z - zD) / 235, h = 40 * Math.exp(-(Math.abs(u) ** 3.4)); return smax(smax(y - (Y + h - 10 * sstep(X - 130, X + 20, x)), Math.abs(z - zD) - 235, 50), Math.max(Y - 60 - y, x - (X + 26), X - 260 - x), 34); };
  const dashF = (x, y, z) => { let v = secF(x, y); v = smin(v, hood(x, y, z), 26); v = smax(v, Math.abs(z) - W, 20);
    v = Math.max(v, -Math.max(rect(z - zD, y - (Y - 26), 186, 62, 26), X - 42 - x)); // cluster recess
    v = Math.max(v, -Math.max(rect(z, y - (Y - 54), (d.cw ?? 150) + 4, 57, 14), X - 34 - x)); // centre screen recess
    for (const s of [-1, 1]) v = Math.max(v, -Math.max(rect(z - s * (W - 78), y - (Y - 58), 56, 24, 12), X - 70 - x));
    return v; };
  const m = dc(dashF, [X - 400, Y - 345, -W - 20], [X + 50, Y + 70, W + 20], 11, { L: 1.4 });
  const [low, up] = cut(m, (x, y) => y - (Y - 92)); const [trimB, top] = cut(up, (x, y) => y - (Y - 116) - 30 + 0 * x);
  const [strip, low2] = cut(low, (x, y, z) => Math.max(Y - 122 - y, X - 90 - x)); put('body', 'inlay', strip, { sym: false, ...A }); put('body', 'leather2', low2, { sym: false, ...A }); put('body', 'leather', up, { sym: false, ...A });
  // screens: slightly curved glass with picture coordinates
  const screen = (mat, z0, y0, w, hh, x, bend, lean) => { const g = patch((u, v) => [x - bend * u * u + lean * v, y0 + v * hh, z0 - u * w], -1, 1, 20, -1, 1, 4, {}); const uv = []; for (let j = 0; j <= 4; j++) for (let i = 0; i <= 20; i++) uv.push(i / 20, j / 4); if (g.n[0] < 0) g.flip(); put('body', mat, g, { sym: false, uv, ...A }); };
  screen('cluster', zD, Y - 24, 172, 52, X - 24, 16, -8); screen('centre', 0, Y - 54, d.cw ?? 150, 53, X - 6, 3, -5);
  for (const s of [-1, 1]) { put('body', 'dark', bevelBox(4, 24, 56, 2).move(X - 66, Y - 58, s * (W - 78)), { sym: false, ...A }); for (const k of [-12, 0, 12]) put('body', 'alu', bevelBox(12, 1.6, 54, 1).move(X - 28, Y - 58 + k, s * (W - 78)), { sym: false, ...A }); }
  // passenger screen or plain pad
  if (K.passenger) screen('passenger', -zD, Y - 54, 150, 42, X - 1, 3, -5);

  // ---- steering wheel ----
  { const w = K.wheel, tl = w.tilt ?? 24, R = w.r ?? 178, parts = [];
    const rim = []; for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2, y = Math.cos(t), z = Math.sin(t); rim.push([0, y * R * (y < -0.86 ? 0.985 : 1), z * R]); } parts.push(['leather', tube(rim, 1, { seg: 14, closed: true, up: [1, 0, 0], section: t => [Math.cos(t) * 13.5, Math.sin(t) * 16.5] })]);
    const hub = (x, y, z) => { const r = Math.hypot(y * 1.12, z); let v = smax(r - 66 + 4 * Math.abs(y / 66), Math.abs(x + 6) - 24 + r * r * 0.0022, 14); for (const [a, ww, l] of [[90, 24, R - 6], [-90, 24, R - 6], [180, 21, R - 6]]) { const q = a * Math.PI / 180, u = y * Math.cos(q) + z * Math.sin(q), t = -y * Math.sin(q) + z * Math.cos(q); v = smin(v, smax(smax(Math.abs(t) - lerp(ww + 6, ww - 6, clamp(u / l, 0, 1)), Math.abs(x - 5 + 14 * sstep(60, 150, u) - 8) - 9, 8), Math.max(-u, u - l), 6), 14); } return v; };
    const hm = nets(hub, [-50, -190, -190], [45, 90, 190], 7.5, { L: 1.8, relax: 2 }); const [pad, sp] = cut(hm, (x, y, z) => Math.hypot(y * 1.12, z) - 62); parts.push(['leather', pad], ['gloss', sp]);
    parts.push(['alu', lathe([[20, 26], [20, 29], [17, 30.5], [0.1, 30.5]], 36).xf([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0])]); for (const s of [-1, 1]) { parts.push(['alu', bevelBox(3, 17, 30, 2).move(14, 0, s * 112)]); parts.push(['gloss', bevelBox(4, 26, 34, 3).xf(rot('x', s * -14)).move(-30, 26, s * 112)]); } parts.push(['alu', lathe([[17, -8], [17, 10], [13, 13], [0.1, 13]], 28).xf([0, 0, 1, 10, 1, 0, 0, -62, 0, 1, 0, -60])]);
    for (const [mat, q] of parts) put('body', mat, q.xf(rot('z', tl)).move(w.x, w.y, w.z), { sym: false, ...A });
    put('body', 'trim', nets((x, y, z) => { const t = clamp((w.x - x) / 200, 0, 1); return smax(rect(y - (w.y - 78 * t - 18), z - w.z, 40 + 14 * t, 44 + 20 * t, 26), Math.max(x - (w.x - 24), X - 60 - x), 10); }, [X - 80, w.y - 190, w.z - 100], [w.x, w.y + 70, w.z + 100], 12, { L: 1.6 }), { sym: false, ...A }); }

  // ---- centre console ----
  { const k = K.console, yC = pchip(k.top), wC = pchip(k.w); const f = (x, y, z) => { const u = Math.abs(z); let v = smax(smax(y - yC(x) - 6 * sstep(wC(x) - 34, wC(x) - 10, u), u - wC(x), 9), Math.max(k.x0 - x, x - k.x1), 26); v = Math.max(v, I.floor - 10 - y); if (k.cup) v = Math.max(v, -Math.max(rect(x - k.cup, u, 86, 52, 20), yC(x) - 62 - y)); return v; };
    const m2 = inside(dc(f, [k.x0 - 20, I.floor - 10, -39], [k.x1 + 20, yC(k.x0) + 60, 190], 6.5, { L: 1.0 }), (x, y, z) => -z); const [t, sd] = cut(m2, (x, y, z) => Math.max(yC(x) - 3 - y, Math.abs(z) - wC(x) + 24)); put('body', 'gloss', t, A); const [rail, rest] = cut(sd, (x, y, z) => yC(x) - 8 - y); put('body', 'inlay', rail, A); put('body', 'leather2', rest, A);
    put('body', 'alu', bevelBox(17, 13, 12, 5).move(k.shift, yC(k.shift) + 11, 0), { sym: false, ...A }); for (let i = 0; i < 5; i++) put('body', 'alu', bevelBox(9, 2.5, 15, 1.5).move(k.shift - 70 - i * 0, yC(k.shift - 70) + 2, -72 + i * 36), { sym: false, ...A });
    if (k.arm) { const a = k.arm; put('body', 'leather', nets((x, y, z) => box(x - a[0], y - a[1], z, a[2], 30, wC(a[0]) - 8, 24) + 0.0, [a[0] - a[2] - 20, a[1] - 50, -150], [a[0] + a[2] + 20, a[1] + 50, 150], 12, { L: 1.2 }), { sym: false, ...A }); } }
  // pedals, belts
  for (const [z, w, y] of [[zD - 128, 26, 330], [zD - 30, 42, 350]]) put('body', 'alu', bevelBox(5, w === 26 ? 62 : 34, w, 3).xf(rot('z', 28)).move(K.pedal ?? X - 300, y, z), { sym: false, ...A });
  for (const b of K.belts || []) { const pts = b.map(p => p), path = []; for (let i = 0; i + 1 < pts.length; i++) for (let q = 0; q < 6; q++) { const t = q / 6; path.push([0, 1, 2].map(k => lerp(pts[i][k], pts[i + 1][k], t))); } path.push(pts[pts.length - 1]); put('body', 'belt', tube(path, 1, { seg: 8, up: [1, 0, 0], section: t => [Math.cos(t) * 1.6, Math.sin(t) * 23] }), A); }
  // rear-view mirror
  if (K.rvm) { const r = K.rvm; put('body', 'gloss', nets((x, y, z) => box(x - r[0], y - r[1], z, 11, 32, 122, 11), [r[0] - 30, r[1] - 50, -140], [r[0] + 30, r[1] + 50, 140], 9, { L: 1.2 }), { sym: false, ...A }); put('body', 'mirror', bevelBox(1, 27, 116, 0.6).move(r[0] + 11.4, r[1], 0), { sym: false, ...A }); put('body', 'gloss', tube([[r[0] - 8, r[1] + 10, 0], [r[0] - 40, r[1] + 62, 0]], 9, { seg: 8 }), { sym: false, ...A }); }
  // sun visors
  for (const v of K.visors || []) put('body', 'liner', bevelBox(76, 7, 168, 5).xf(rot('z', v[3] ?? -18)).move(v[0], v[1], v[2]), A);
}
