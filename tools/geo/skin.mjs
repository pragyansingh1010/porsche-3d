// Cuts the outer body into panels, glass, lights and trim.
import { Outline, pchip, clamp, smax } from './num.mjs';
import { Mesh, nets, refine, cut, inside, outside, openEdges, flange, shell, offset, merge } from './mesh.mjs';

export const side = o => (x, y) => o.sd(x, y);
export const plan = o => (x, y, z) => o.sd(x, z);
export const front = o => (x, y, z) => o.sd(z, y);
const mir = p => { const a = p.slice(), b = []; for (let i = p.length - 1; i >= 0; i--) if (Math.abs(p[i][1]) > 0.5) b.push([p[i][0], -p[i][1], ...p[i].slice(2)]); return a.concat(b); };
const mirZ = p => { const b = []; for (let i = p.length - 1; i >= 0; i--) if (Math.abs(p[i][0]) > 0.5) b.push([-p[i][0], p[i][1], ...p[i].slice(2)]); return p.concat(b); };
export const planOutline = p => new Outline(mir(p), { step: 10 });
export const sideOutline = p => new Outline(p, { step: 10 });
export const faceOutline = (p, centre) => new Outline(centre ? mirZ(p) : p, { step: 6 });

export function outlines(c) {
  const O = {};
  // ---- outlines ----
  const arch = (a, grow = 0) => (x, y, z) => { const dx = (x - a.x) / (a.r + grow), dy = (y - a.y) / (a.ry + grow), q = Math.hypot(dx, dy); return z < 480 ? 60 : (q - 1) * Math.min(a.r, a.ry); };
  O.archF = arch(c.archF); O.archR = arch(c.archR);
  O.dlo = sideOutline(c.dlo); O.door = sideOutline(c.door); if (c.door2) O.door2 = sideOutline(c.door2);
  O.ws = planOutline(c.windscreen); O.rg = planOutline(c.rearGlass); O.bonnet = planOutline(c.bonnet); O.lid = c.lidSide ? null : planOutline(c.lid);
  const beltY = c.beltY ?? 820;
  const F = {
    ws: (x, y, z) => y < beltY - 60 ? 50 + beltY - y : O.ws.sd(x, z), rg: (x, y, z) => y < beltY - 60 ? 50 + beltY - y : O.rg.sd(x, z),
    dlo: (x, y, z) => z < 250 ? 300 - z : O.dlo.sd(x, y), door: (x, y, z) => z < 500 ? 560 - z : O.door.sd(x, y), door2: O.door2 ? (x, y, z) => z < 500 ? 560 - z : O.door2.sd(x, y) : null,
    bonnet: (x, y, z) => y < 420 ? 480 - y : O.bonnet.sd(x, z),
    lid: c.lidFn ? c.lidFn(Outline) : (x, y, z) => y < 560 ? 620 - y : O.lid.sd(x, z),
  };
  const face = (p, ctr, xmax) => { const o = faceOutline(p, ctr); return (x, y, z) => x > xmax ? 40 + (x - xmax) : o.sd(z, y); };
  const back = (p, ctr, xmin) => { const o = faceOutline(p, ctr); return (x, y, z) => x < xmin ? 40 + (xmin - x) : o.sd(z, y); };
  const sideO = (p, zmin = 0) => { const o = sideOutline(p); return (x, y, z) => z < zmin ? 30 + zmin - z : o.sd(x, y); };
  const planO = (p, ymin = 0) => { const o = planOutline(p); return (x, y, z) => y < ymin ? 30 + ymin - y : o.sd(x, z); };
  const mk = d => { const F = shape(d); return d.cut ? (x, y, z) => smax(F(x, y, z), d.cut(x, y, z), d.round ?? 12) : F; }, shape = d => d.fn ? d.fn : d.face ? face(d.face, d.centre, d.xmax ?? 900) : d.tail ? back(d.tail, d.centre, d.xmin ?? c.L - 900) : d.side ? sideO(d.side, d.zmin) : planO(d.plan, d.ymin);
  const zones = (c.zones || []).map(z => ({ ...z, F: mk(z) })), lines = (c.lines || []).map(l => ({ ...l, F: l.fn || mk(l) }));
  return { F, O, mk, zones, lines, face, back, sideO, planO };
}

export function skin(c, B, S0, put, h = 12) {
  const f = B.f, W = c.W / 2, { F, O, mk, zones, lines } = S0;
  const all = [F.ws, F.rg, F.dlo, F.door, F.door2, F.bonnet, F.lid, O.archF, O.archR, ...zones.map(z => z.F), ...lines.map(l => l.F)].filter(Boolean);

  // ---- base mesh ----
  let M = nets(f, [-70, 50, -3 * h], [c.L + 70, c.H0 + 60, W + 60], h); M.f = f;
  M = refine(M, (x, y, z) => { let d = 1e9; for (const q of all) { const v = Math.abs(q(x, y, z)); if (v < d) d = v; } return d; }, 9, 1);
  M = inside(M, (x, y, z) => -z); for (let v = 0; v < M.nv; v++) if (Math.abs(M.p[3 * v + 2]) < 0.02) { M.p[3 * v + 2] = 0; M.n[3 * v + 2] = 0; const l = Math.hypot(M.n[3 * v], M.n[3 * v + 1]) || 1; M.n[3 * v] /= l; M.n[3 * v + 1] /= l; }
  M = outside(M, O.archF); M = outside(M, O.archR);
  const P = { patches: {}, F, O, mk, zones };
  let ws, rg, dlo;[ws, M] = cut(M, F.ws);[rg, M] = cut(M, F.rg);[dlo, M] = cut(M, F.dlo);
  P.ws = ws; P.rg = rg; P.dlo = dlo;

  // zones: removed patches handed back by name, or trim in another material
  const g = c.gap ?? 3.6, pieces = { body: M };
  const gapCut = (name, fn, from = 'body') => { const src = pieces[from]; const [a] = cut(src, (x, y, z) => fn(x, y, z) + g / 2), [, b] = cut(src, (x, y, z) => fn(x, y, z) - g / 2); pieces[name] = a; pieces[from] = b; };
  for (const z of zones.filter(z => z.first)) { let q;[q, pieces.body] = cut(pieces.body, z.F); P.patches[z.name] = q; }
  gapCut('door', F.door); if (F.door2) gapCut('door2', F.door2);
  gapCut('bonnet', F.bonnet); gapCut('lid', F.lid);
  for (const z of zones.filter(z => !z.first)) { const got = []; for (const k of Object.keys(pieces)) { const [a, b] = cut(pieces[k], z.F); if (a.nt) { pieces[k] = b; got.push([k, a]); } } P.patches[z.name] = got.length === 1 ? got[0][1] : merge(got.map(q => q[1])); P.patches[z.name].by = got; }
  for (const l of lines) for (const k of l.on || ['body']) { const w = l.gap ?? 2.6, src = pieces[k]; if (!src) continue; const [a] = cut(src, (x, y, z) => l.F(x, y, z) + w / 2), [, b] = cut(src, (x, y, z) => l.F(x, y, z) - w / 2); if (l.name) { pieces[l.name] = a; pieces[k] = b; l.parent = k; } else pieces[k] = merge([a, b]); }

  const nodeOf = { body: 'body', door: 'door', door2: 'door2', bonnet: 'bonnet', lid: 'lid' }; for (const l of lines) if (l.name) nodeOf[l.name] = nodeOf[l.parent] || 'body';
  const nearArch = (x, y, z) => Math.min(Math.abs(O.archF(x, y, z)), Math.abs(O.archR(x, y, z))) < 12;
  for (const k in pieces) {
    const m = pieces[k], e = openEdges(m).filter(([a, b]) => !(m.p[3 * a + 2] < 0.05 && m.p[3 * b + 2] < 0.05));
    const mat = lines.find(l => l.name === k)?.mat || 'paint';
    put(nodeOf[k], mat, m); put(nodeOf[k], mat, flange(m, e, (x, y, z) => nearArch(x, y, z) ? 34 : 13, { round: (x, y, z) => nearArch(x, y, z) ? 7 : 2.2 }));
  }
  P.pieces = pieces;

  // ---- glass ----
  const border = (patch, F0, w, node, o = {}) => { const [a, b] = cut(patch, (x, y, z) => F0(x, y, z) + w(x, y, z)); put(node, o.glass || 'glass', offset(a, -2.5)); put(node, 'frit', offset(b, -2.5)); put(node, 'frit', flange(offset(b, -2.5), openEdges(b).filter(([p, q]) => b.p[3 * p + 2] > 0.05 || b.p[3 * q + 2] > 0.05), 5, { round: 1 })); return a; };
  border(ws, F.ws, c.wsBorder || ((x, y, z) => 30 + 26 * clamp((c.wsBase ?? 1500) - x, 0, 160) / 160), 'body');
  if (c.rearGlassParts) c.rearGlassParts(rg, { put, cut, offset, border, F, flange, openEdges, shell });
  else border(rg, F.rg, () => 34, c.glassInLid ? 'lid' : 'body');
  // side windows: seal strip stays on the body, glass goes with the doors
  const seal = c.seal ?? 13, bl = c.pillarB, bx = y => bl[0][0] + (bl[1][0] - bl[0][0]) * (y - bl[0][1]) / (bl[1][1] - bl[0][1]);
  const lower = pchip(c.beltLine), belt = (x, y) => y - lower(x);
  const [gz, strip] = cut(dlo, (x, y, z) => Math.max(F.dlo(x, y, z) + seal, (c.beltStrip ?? 15) - belt(x, y)));
  const split = (m, xs, put2) => { let rest = m; for (const [fx, name] of xs) { const [a, b] = cut(rest, (x, y) => x - fx(y)); put2(name, a); rest = b; } put2('end', rest); };
  // strip: lower band belongs to the doors, the rest is body seal
  const doorEnd = y => bx(y) + 4, door2End = c.door2 ? c.door2End : null;
  { const [low, up] = cut(strip, (x, y) => belt(x, y) - (c.beltStrip ?? 15) - 1); const st = c.beltMat || 'frit';
    const [d1, r1] = cut(low, (x, y) => x - doorEnd(y)); put('door', st, d1);
    if (door2End) { const [d2, r2] = cut(r1, (x, y) => x - door2End(y)); put('door2', st, d2); put('body', st, r2); } else put('body', st, r1);
    if (c.framed) { const [d3, r3] = cut(up, (x, y) => x - doorEnd(y)); put('door', 'frit', d3); if (door2End) { const [d4, r4] = cut(r3, (x, y) => x - door2End(y)); put('door2', 'frit', d4); put('body', 'frit', r4); } else put('body', 'frit', r3); }
    else put('body', 'rubber', offset(up, -2)); }
  const pw = c.pillarW ?? 30, thick = m => shell(m, -2, -6.5);
  const [gA, rA] = cut(gz, (x, y) => x - (bx(y) - pw)); put('door', 'glass', thick(gA)); const [pA, rB] = cut(rA, (x, y) => x - doorEnd(y)); put('door', 'frit', thick(pA));
  if (c.door2) {
    const [pB, rC] = cut(rB, (x, y) => x - (bx(y) + pw)); put('door2', 'frit', thick(pB));
    const pc = c.pillarC, cx = y => pc[0][0] + (pc[1][0] - pc[0][0]) * (y - pc[0][1]) / (pc[1][1] - pc[0][1]);
    const [gB, rD] = cut(rC, (x, y) => x - (cx(y) - (c.pillarCW ?? 20))); put('door2', 'glass', thick(gB)); const [pC, rE] = cut(rD, (x, y) => x - (cx(y) + (c.pillarCW ?? 20))); const onDoor = c.quarterOnDoor; put(onDoor ? 'door2' : 'body', 'frit', thick(pC)); put(onDoor ? 'door2' : 'body', 'glass', thick(rE));
  } else { const q = c.quarterBorder ?? 34; const [cl, br] = cut(rB, (x, y, z) => Math.max(F.dlo(x, y, z) + seal + q, bx(y) + pw + q - x)); put('body', 'glass', offset(cl, -2.5)); put('body', 'frit', offset(br, -2.5)); }
  return P;
}
