// Lights, intakes, mirrors, exhausts, wipers and lettering.
import { Outline, clamp, lerp, smax, smin, sstep, box, rect, capsule, pchip } from './num.mjs';
import { Mesh, nets, dc, cut, inside, outside, band, openEdges, flange, shell, offset, merge, patch, tube, lathe, refine } from './mesh.mjs';

export function bevelBox(a, b, c, r = 1.5) { // half sizes
  const m = new Mesh(), id = {}; const ax = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], S = [a, b, c];
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const [n, u, v] = ax[k], q = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], N = [0, 0, 0]; p[n] = s * S[n]; p[u] = i * (S[u] - r); p[v] = j * (S[v] - r); N[n] = s; const key = [k, s, i, j].join(); id[key] = m.nv; q.push(m.nv); m.p.push(...p); m.n.push(...N); } if (s > 0) m.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); else m.i.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  const at = (k, sx) => { const [n, u, v] = ax[k]; return id[[k, sx[n], sx[u], sx[v]].join()]; };
  const tri = (x, y, z) => { const P = m.p, u = [0, 1, 2].map(k => P[3 * y + k] - P[3 * x + k]), w = [0, 1, 2].map(k => P[3 * z + k] - P[3 * x + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], d = n[0] * m.n[3 * x] + n[1] * m.n[3 * x + 1] + n[2] * m.n[3 * x + 2] + n[0] * m.n[3 * y] + n[1] * m.n[3 * y + 1] + n[2] * m.n[3 * y + 2] + n[0] * m.n[3 * z] + n[1] * m.n[3 * z + 1] + n[2] * m.n[3 * z + 2]; if (d > 0) m.i.push(x, y, z); else m.i.push(x, z, y); };
  for (let e = 0; e < 3; e++) for (const s of [-1, 1]) for (const t of [-1, 1]) { const u = (e + 1) % 3, v = (e + 2) % 3, A = [0, 0, 0], C = [0, 0, 0]; A[e] = -1; C[e] = 1; A[u] = C[u] = s; A[v] = C[v] = t; const p = at(u, A), q = at(u, C), w = at(v, C), z = at(v, A); tri(p, q, w); tri(p, w, z); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]));
  return m;
}
export const rot = (ax, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ax === 'x' ? [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0] : ax === 'y' ? [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0] : [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
export const dome = (r, h, seg = 28) => { const pr = []; for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; pr.push([r * Math.cos(t), h * Math.sin(t)]); } return lathe(pr.map(q => [Math.max(q[0], 0.01), q[1]]), seg); }; // points towards +z
const face = m => m.xf([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0]); // +z -> -x (points forward)

export function surf(f, L) {
  const hunt = (g, a, b, n = 60) => { let p = g(a), t0 = a; for (let i = 1; i <= n; i++) { const t = a + (b - a) * i / n, v = g(t); if (p > 0 && v <= 0) { let u = t0, w = t; for (let k = 0; k < 26; k++) { const m = (u + w) / 2; if (g(m) > 0) u = m; else w = m; } return (u + w) / 2; } p = v; t0 = t; } return NaN; };
  return { front: (y, z) => hunt(x => f(x, y, z), -40, L * 0.5, 200), rear: (y, z) => hunt(x => f(x, y, z), L + 40, L * 0.5, 200), top: (x, z) => hunt(y => f(x, y, z), 2000, 200, 160), side: (x, y) => hunt(z => f(x, y, z), 1250, 100, 120) };
}

export function details(c, B, S, put) {
  const f = B.f, L = c.L, X = surf(f, L), P = S.patches, { mk } = S, D = c.det || {};
  const edgesIn = (m, keep = () => true) => openEdges(m).filter(([a, b]) => !(m.p[3 * a + 2] < 0.05 && m.p[3 * b + 2] < 0.05) && keep(m, a, b));
  const full = m => { const q = merge([m, m.mirrorZ()]); return q; };
  const uvOf = (m, fn) => { const o = []; for (let v = 0; v < m.nv; v++) o.push(...fn(m.p[3 * v], m.p[3 * v + 1], m.p[3 * v + 2])); return o; };
  const tools = { f, X, P, mk, put, edgesIn, full, uvOf, S, c };

  // openings in a black panel: walls, mesh behind, slats that follow the surface
  const openings = (src, list, mat = 'gloss', node = 'body') => {
    let rest = src;
    for (const o of list) {
      const F = mk(o); rest = refine(rest, F, 7, 1); let op;[op, rest] = cut(rest, F); if (!op.nt) continue;
      const wall = edgesIn(op); put(node, o.wall || 'gloss', flange(op, wall, -0.01, { round: 0 })); const fl = flange(op, wall, o.depth ?? 70, { round: 0.5 }); put(node, o.wall || 'gloss', fl.flip());
      put(node, o.back || 'grille', offset(op, -(o.depth ?? 70) + 2));
      for (const s of o.slats || []) { const hh = s.h ?? 4.5, yc = typeof s.y === 'function' ? s.y : () => s.y; let q; if (s.vert !== undefined) q = band(op, (x, y, z) => (s.across === 'x' ? x : z) - (typeof s.vert === 'function' ? s.vert(x, y, z) : s.vert), -hh, hh); else { q = band(op, (x, y, z) => y - yc(z, x), -hh, hh); if (s.z0 !== undefined && q.nt) q = band(q, (x, y, z) => z, s.z0, s.z1); } if (q.nt) put(node, s.mat || o.slatMat || 'gloss', shell(q, -(s.in ?? 9), -(s.out ?? 38))); }
    }
    return rest;
  };
  tools.openings = openings;

  // ---- headlights ----
  for (const lm of D.lamps || []) {
    const pt = P[lm.zone]; if (!pt || !pt.nt) continue; const F = S.zones.find(z => z.name === lm.zone).F;
    put('body', 'lens', offset(pt, -0.8)); const [inn, ring] = cut(pt, (x, y, z) => F(x, y, z) + (lm.ring ?? 9)); put('body', 'frit', offset(ring, -1.6));
    const back = offset(pt, -(lm.depth ?? 78)); put('body', 'lampin', back); const fl = flange(pt, edgesIn(pt), lm.depth ?? 78, { round: 0.5 }); put('body', 'lampin', fl.flip());
    for (const m of lm.mods || []) {
      const xs = X.front(m.y, m.z), d = m.d ?? 34; if (!(xs > -50)) { console.log('lamp module misses the surface', m.y, m.z); continue; }
      const e = 4, gy = (f(xs, m.y + e, m.z) - f(xs, m.y - e, m.z)) / (2 * e), gx = (f(xs + e, m.y, m.z) - f(xs - e, m.y, m.z)) / (2 * e), pitch = m.pitch ?? Math.atan2(gy, -gx) * 180 / Math.PI * (lm.lean ?? 0.62), place = q => q.xf(rot('x', m.roll ?? 0)).xf(rot('z', -pitch)).xf(rot('y', m.yaw ?? -14)).move(xs + d, m.y, m.z);
      if (m.t === 'proj') { const r = m.r ?? 15; put('body', 'lampglass', place(face(dome(r, r * 0.55)))); put('body', 'chrome', place(face(lathe([[r + 4.5, -6], [r + 4.5, 3], [r + 1.2, 4], [r, 0], [r, -4]], 36)))); put('body', 'gloss', place(face(lathe([[r + 9, -30], [r + 9, 0], [r + 4.6, 0]], 36)))); }
      else if (m.t === 'ring') { put('body', 'led', place(face(lathe([[m.r - 3, -2], [m.r - 2.4, 1.4], [m.r + 2.4, 1.4], [m.r + 3, -2]], 48)))); }
      else if (m.t === 'box') put('body', m.mat || 'gloss', place(bevelBox(m.dx ?? 22, m.h / 2, m.w / 2, 3)));
      else { put('body', m.mat || 'led', place(bevelBox(3.5, m.h / 2, m.w / 2, Math.min(2, m.h * 0.3)).move(-2, 0, 0))); if (m.box !== 0) put('body', 'gloss', place(bevelBox(13, m.h / 2 + 4.5, m.w / 2 + 5, 2.5).move(12.5, 0, 0))); }
    }
  }
  // marker / fog strips: lens over a lit bar
  for (const mk1 of D.markers || []) { const pt = P[mk1.zone]; if (!pt || !pt.nt) continue; const F = S.zones.find(z => z.name === mk1.zone).F; put('body', 'lens', offset(pt, -0.6)); put('body', 'lampin', offset(pt, -16)); put('body', 'lampin', flange(pt, edgesIn(pt), 16, { round: 0.5 }).flip()); const q = inside(pt, (x, y, z) => F(x, y, z) + (mk1.inset ?? 9)); if (q.nt) put('body', mk1.mat || 'ledsoft', shell(q, -6, -12)); }

  // ---- mirrors ----
  { const m = c.mirror, [cx, cy, cz] = m.at, sc = m.s ?? 1, [rx, ry, rz] = (m.r || [200, 58, 118]).map(v => v * sc), tl = m.tilt ?? 0.33;
    const pl = (x, y, z) => (x - cx - (z - cz) * tl - (y - cy) * 0.05) * 0.94;
    const hs = (x, y, z) => { const u = (x - cx) / rx, v = (y - cy - (x - cx) * 0.05) / ry, w = (z - cz - (x - cx) * -0.16) / rz; const q = Math.pow(Math.abs(u) ** 2.2 + Math.abs(v) ** 2.5 + Math.abs(w) ** 2.6, 1 / 2.4); return smax((q - 1) * ry * 0.95, pl(x, y, z), 13); };
    const hb = [[cx - rx - 20, cy - ry - 25, cz - rz - 40], [cx + 80, cy + ry + 25, cz + rz + 40]];
    let h = nets(hs, hb[0], hb[1], 8.5, { L: 1.8, relax: 2 }); const gl = (x, y, z) => Math.max(-(pl(x, y, z) + 5.5), hs(x, y, z) + 40 < 0 ? -1 : -1);
    const [rear, shellM] = cut(h, (x, y, z) => -(pl(x, y, z) + 2.4)); // rear face
    const mg = (x, y, z) => { const v = (y - cy) / ry, w = (z - cz - (x - cx) * -0.16) / rz; return (Math.pow(Math.abs(v) ** 2.8 + Math.abs(w) ** 2.8, 1 / 2.8) - 0.86) * ry; };
    const [mirr, rim] = cut(rear, mg); put('door', 'mirror', offset(mirr, -3)); put('door', 'gloss', rim);
    const [cap, low] = cut(shellM, (x, y, z) => (m.split ?? -16) + cy + (x - cx) * 0.05 - y); put('door', 'paint', cap); put('door', 'gloss', low);
    const z0 = X.side(m.foot[0], m.foot[1]) || cz - rz; const ft = (x, y, z) => { const t = clamp((z - z0) / (cz - rz * 0.45 - z0), 0, 1), px = lerp(m.foot[0], cx - rx * 0.42, t), py = lerp(m.foot[1], cy - ry * 0.55, t); return Math.max(Math.hypot(Math.max(Math.abs(x - px) - lerp(52, 34, t), 0), Math.max(Math.abs(y - py) - lerp(9, 5, t), 0)) - 9, z0 - 14 - z, z - (cz - rz * 0.25)); };
    put('door', 'gloss', nets(ft, [m.foot[0] - 120, Math.min(m.foot[1], cy - ry) - 50, z0 - 26], [m.foot[0] + 140, cy + 20, cz], 7, { L: 1.8, relax: 1 }));
  }
  // ---- exhausts ----
  for (const e of D.pipes || []) {
    // the tip is cut along the bumper, which curves away towards the corner
    const xa = X.rear(e.y + e.ry + 60, Math.max(0, e.z - e.rx)), xb = X.rear(e.y + e.ry + 60, e.z + e.rx), lean = e.lean ?? (xa > 0 && xb > 0 ? clamp((xb - xa) / (Math.min(e.z, e.rx) + e.rx), -1, 0) : 0);
    const n = e.pow ?? 2.4, ring = (rx, ry, x) => t => { const c1 = Math.cos(t), s1 = Math.sin(t), q = Math.pow(Math.abs(c1) ** n + Math.abs(s1) ** n, -1 / n); return [x + lean * rx * q * c1, e.y + ry * q * s1, e.z + rx * q * c1]; };
    const xs = X.rear(e.y, e.z), x1 = xs > 0 ? Math.min(e.x, xs + 12) : e.x, prof = [[-70, 0], [-2, 0], [0, -1.2], [0.4, -3], [-1.4, -4.6], [-60, -6]];
    put('body', e.mat || 'chrome', patch((u, v) => { const k = Math.max(0, Math.min(Math.floor(v), prof.length - 2)), t = v - k, dx = lerp(prof[k][0], prof[k + 1][0], t), dr = lerp(prof[k][1], prof[k + 1][1], t); return ring(e.rx + dr, e.ry + dr, x1 + dx)(u); }, 0, Math.PI * 2, 64, 0, prof.length - 1, (prof.length - 1) * 2, {}));
    put('body', 'dark', patch((u, v) => ring((e.rx - 6) * v, (e.ry - 6) * v, x1 - 58)(u), 0, Math.PI * 2, 40, 0.02, 1, 3, { flip: true }));
  }
  // ---- number plate ----
  if (D.plate) { // laid against the bodywork: the lean with the smallest gap, just far enough out that nothing pokes through. It casts no baked shadow, which would smear across the large triangles around it
    const p = D.plate, hits = []; for (let z = 0; z <= 264; z += 22) for (let y = p.y - 62; y <= p.y + 62; y += 4) { const x = X.rear(y, z); if (x > 0) hits.push([x, y]); } let best = { gap: 1e9, x: p.x, tilt: p.tilt ?? 8 };
    for (let t = -10; t <= 16; t += 0.5) { const a = t * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), need = hits.map(([x, y]) => [(y - p.y + 3 * si) / co, x]).filter(([v]) => Math.abs(v) < 57).map(([v, x]) => x + 3 * co + v * si); if (!need.length) continue; const out = Math.max(...need), gap = need.reduce((s, n) => s + out - n, 0) / need.length; if (gap < best.gap) best = { gap, x: out + 1, tilt: t }; }
    if (process.env.PLATE) console.log(`plate ${c.id}: was ${p.x}, ${p.tilt}; now ${best.x.toFixed(1)}, ${best.tilt}, mean gap ${best.gap.toFixed(1)} mm`);
    const { x, tilt } = best, m = bevelBox(3, 55, 260, 2).xf(rot('z', tilt)).move(x, p.y, 0); put(p.node || 'body', 'gloss', m, { sym: false, ao: 'free' }); const q = patch((u, v) => [0, v, -u], -254, 254, 1, -50, 50, 1); const z = q.xf(rot('z', tilt)).move(x + 3.6, p.y, 0); put(p.node || 'body', 'plate', z, { sym: false, ao: 'free', uv: [0, 0, 1, 0, 0, 1, 1, 1] }); }
  // ---- wipers ----
  for (const w of D.wipers || []) { const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, z = lerp(w.a[1], w.b[1], t), x = lerp(w.a[0], w.b[0], t) + (w.bow ?? -14) * 4 * t * (1 - t); pts.push([x, X.top(x, Math.abs(z)) + 9, z]); } put('body', 'matte', tube(pts, 1, { seg: 6, section: t => [Math.cos(t) * 3.2, Math.sin(t) * 9] }), { sym: false }); const a = w.arm, A = []; for (let i = 0; i <= 8; i++) { const t = i / 8, z = lerp(a[1], pts[7][2], t), x = lerp(a[0], pts[7][0], t); A.push([x, Math.max(X.top(x, Math.abs(z)), 0) + 13 + 8 * Math.sin(t * Math.PI), z]); } put('body', 'matte', tube(A, 1, { seg: 6, section: t => [Math.cos(t) * 8, Math.sin(t) * 4] }), { sym: false }); }
  if (c.special) c.special(tools);
  return tools;
}
