// Builds one car: node tools/build-car.mjs 911  ->  public/cars/911.bin
// Geometry stages and shadow baking run in parallel workers; finished stages are cached by content.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto'; import { writer, clamp01 } from './geo/pack.mjs'; import { fileURLToPath } from 'node:url'; import os from 'node:os';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), CACHE = ROOT + '.cache/', self = fileURLToPath(import.meta.url);
const flat = parts => { const o = []; for (const p of parts) o.push({ node: p.node, mat: p.mat, sym: p.sym, ao: p.ao, p: Float32Array.from(p.m.p), n: Float32Array.from(p.m.n), i: Uint32Array.from(p.m.i), uv: p.uv ? Float32Array.from(p.uv) : null }); return o; };

if (!isMainThread) {
  const { job } = workerData;
  if (job === 'geo') {
    const { id, stage } = workerData, c = (await import(`./cars/${id}.mjs`)).default, { buildBody } = await import('./geo/body.mjs'), { outlines, skin } = await import('./geo/skin.mjs');
    const B = buildBody(c), S = outlines(c), parts = [], put = (dao) => (node, mat, m, o = {}) => { if (m && m.nt) parts.push({ node, mat, m, sym: o.sym !== false, ao: o.ao || dao, uv: o.uv }); }, t = performance.now();
    if (stage === 'skin') { const P = skin(c, B, S, put('ext')), { details } = await import('./geo/details.mjs'); details(c, B, P, put('ext')); for (const k in P.patches) if (P.patches[k].nt && !(c.used || []).includes(k)) console.log(`  ${id}: zone "${k}" is not used`); }
    if (stage === 'inner') { const { inner } = await import('./geo/inner.mjs'); inner(c, B, S, put('in')); }
    if (stage === 'cabin') { const { interior } = await import('./geo/interior.mjs'); interior(c, B, S, put('in')); const { extras } = await import('./geo/extras.mjs'); extras(c, B, S, put('in')); }
    const out = flat(parts); parentPort.postMessage({ out, ms: performance.now() - t }, out.flatMap(p => [p.p.buffer, p.n.buffer, p.i.buffer]));
  } else {
    // shadow baking: share of light each vertex receives
    const { MeshBVH } = await import('three-mesh-bvh'), T = await import('three'); const { sets, P, N, which, from, to, out, rays, maxD } = workerData, bv = sets.map(s => { if (!s) return null; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(s.p, 3)); g.setIndex(new T.BufferAttribute(s.i, 1)); return MeshBVH.deserialize(s.bvh, g, { setIndex: true }); });
    const dirs = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, a = i * 2.399963, r = Math.sqrt(u); dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); }
    const ray = new T.Ray();
    for (let v = from; v < to; v++) {
      const w = which[v], b = bv[w], md = maxD[w], nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2]; const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), bb = nx * ny * a, tx = 1 + s * nx * nx * a, ty = s * bb, tz = -s * nx, ux = bb, uy = s + ny * ny * a, uz = -ny; let occ = 0;
      const lf = w === 0 ? 4 : 2.6, ox = P[3 * v] + nx * lf, oy = P[3 * v + 1] + ny * lf, oz = P[3 * v + 2] + nz * lf;
      for (const d of dirs) { const dx = tx * d[0] + ux * d[1] + nx * d[2], dy = ty * d[0] + uy * d[1] + ny * d[2], dz = tz * d[0] + uz * d[1] + nz * d[2]; ray.origin.set(ox, oy, oz); ray.direction.set(dx, dy, dz); const h = b && b.raycastFirst(ray, T.DoubleSide, 0, md); let o = h ? 1 - (h.distance / md) ** 1.5 : 0; if (w === 0 && dy < -0.02) { const g = -oy / dy; if (!h || g < h.distance) o = Math.max(o, 0.6 * Math.max(0, 1 - g / 1600)); } occ += o; }
      out[v] = 1 - occ / rays;
    }
    parentPort.postMessage('ok');
  }
} else {
  const id = process.argv[2], fast = process.argv.includes('--fast'), T0 = performance.now(); mkdirSync(CACHE + 'geo', { recursive: true }); mkdirSync(ROOT + 'public/cars', { recursive: true });
  const src = readdirSync(ROOT + 'tools/geo').map(f => readFileSync(ROOT + 'tools/geo/' + f, 'utf8')), key = s => createHash('md5').update(readFileSync(ROOT + `tools/cars/${id}.mjs`)).update(readdirSync(ROOT + 'tools/geo').filter(f => ({ skin: /num|mesh|body|skin|details/, inner: /num|mesh|body|skin|inner/, cabin: /num|mesh|body|skin|interior|extras|details|inner/ })[s].test(f)).map(f => readFileSync(ROOT + 'tools/geo/' + f, 'utf8')).join()).digest('hex').slice(0, 12);
  const v8 = await import('node:v8'); const times = {};
  const stage = s => { const file = `${CACHE}geo/${id}-${s}-${key(s)}.v8`; if (existsSync(file)) { times[s] = 'cached'; return v8.deserialize(readFileSync(file)); } return new Promise((ok, no) => { const w = new Worker(self, { workerData: { job: 'geo', id, stage: s } }); w.on('message', m => { times[s] = (m.ms | 0) + 'ms'; writeFileSync(file, v8.serialize(m.out)); ok(m.out); }); w.on('error', no); }); };
  const c = (await import(`./cars/${id}.mjs`)).default, all = (await Promise.all(['skin', 'inner', 'cabin'].map(stage))).flat();
  const tj = performance.now();
  // join by node + material, then thin out flat areas
  const { MeshoptSimplifier: MS, MeshoptEncoder: ME } = await import('meshoptimizer'); await MS.ready; await ME.ready;
  const groups = new Map(); for (const p of all) { const k = [p.node, p.mat, p.sym ? 1 : 0, p.ao, p.uv ? 1 : 0].join('|'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const parts = []; let before = 0, after = 0, far = 0;
  for (const [k, list] of groups) {
    const [node, mat, sym, ao, uv] = k.split('|'); let nv = 0, ni = 0; for (const p of list) { nv += p.p.length / 3; ni += p.i.length; } let P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), I = new Uint32Array(ni), U = uv === '1' ? new Float32Array(nv * 2) : null, a = 0, b = 0;
    for (const p of list) { P.set(p.p, a * 3); N.set(p.n, a * 3); if (U) U.set(p.uv, a * 2); for (let q = 0; q < p.i.length; q++) I[b + q] = p.i[q] + a; b += p.i.length; a += p.p.length / 3; }
    before += ni / 3;
    if (ni > 900 && !U) { const q = /leather|felt|carpet|dark|trim|liner|grille|lampin/.test(mat) ? [1.1, 1.3] : mat === 'paint' ? [+(process.env.PW || 4), 0.3] : /frit|gloss|lens|led|glass/.test(mat) ? [+(process.env.GW || 2.5), 0.45] : [2.5, 0.45]; const [r] = MS.simplifyWithAttributes(I, P, 3, N, 3, [q[0], q[0], q[0]], null, 300, q[1], ['LockBorder', 'ErrorAbsolute']); I = r; }
    const [re, cnt] = ME.reorderMesh(I, true, true), P2 = new Float32Array(cnt * 3), N2 = new Float32Array(cnt * 3), U2 = U && new Float32Array(cnt * 2);
    for (let v = 0; v < re.length; v++) if (re[v] !== 0xffffffff) { const w = re[v]; for (let q = 0; q < 3; q++) { P2[3 * w + q] = P[3 * v + q]; N2[3 * w + q] = N[3 * v + q]; } if (U) { U2[2 * w] = U[2 * v]; U2[2 * w + 1] = U[2 * v + 1]; } }
    let J = I; if (I.length > 240 && !U) { const soft = !/paint|gloss|glass|frit|chrome|accent|alu/.test(mat), tgt = Math.max(60, Math.floor(I.length / 3 * (soft ? 0.12 : 0.2)) * 3); const w = soft ? 0.8 : 3; J = MS.simplifyWithAttributes(I, P2, 3, N2, 3, [w, w, w], null, tgt, soft ? 9 : 4.5, ['ErrorAbsolute'])[0]; } far += J.length / 3;
    after += I.length / 3; parts.push({ node, mat, sym: sym === '1', ao, p: P2, n: N2, i: I, j: J, uv: U2 });
  }
  if (process.argv.includes('--stats')) { const by = {}; for (const p of parts) { const b = by[p.mat] ||= [0, 0]; b[0] += p.i.length / 3; b[1] += p.j.length / 3; } console.log(Object.entries(by).sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join(', ')); }
  const t1 = performance.now();
  // occluder sets: 0 closed car, 1 car without doors and lids, 2.. each moving part alone
  const clear = /glass|lens|led|letters|mark/, moving = [...new Set(parts.map(p => p.node))].filter(n => n !== 'body');
  const { MeshBVH } = await import('three-mesh-bvh'), T3 = await import('three'), bvh = (P, I) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(P, 3)); g.setIndex(new T3.BufferAttribute(I, 1)); const b = new MeshBVH(g, { strategy: 0, maxLeafSize: 6 }); return { p: P, i: g.index.array, bvh: MeshBVH.serialize(b, { cloneBuffers: false }) }; };
  const occ = p => { if (!p.oi) p.oi = p.i.length > 600 ? MS.simplify(p.i, p.p, 3, 60, p.ao === 'ext' ? 1.2 : 3, ['ErrorAbsolute'])[0] : p.i; return p.oi; };
  const mk = sel => { let nv = 0, ni = 0; const l = parts.filter(p => !clear.test(p.mat) && sel(p)).map(p => ({ ...p, i: occ(p) })); for (const p of l) { const s = p.sym ? 2 : 1; nv += s * p.p.length / 3; ni += s * p.i.length; } const P = new Float32Array(new SharedArrayBuffer(nv * 12)), I = new Uint32Array(new SharedArrayBuffer(ni * 4)); let a = 0, b = 0; for (const p of l) for (const s of p.sym ? [1, -1] : [1]) { for (let q = 0; q < p.p.length; q += 3) { P[3 * a + q] = p.p[q]; P[3 * a + q + 1] = p.p[q + 1]; P[3 * a + q + 2] = p.p[q + 2] * s; } for (let q = 0; q < p.i.length; q++) I[b + q] = p.i[q] + a; b += p.i.length; a += p.p.length / 3; } return ni ? bvh(P, I) : null; };
  const sets = [mk(p => p.ao === 'ext' || p.mat === 'dark' || p.mat === 'carpet'), mk(p => p.node === 'body'), ...moving.map(n => mk(p => p.node === n))], maxD = [700, 1100, ...moving.map(() => 260)];
  let nv = 0; for (const p of parts) { p.o = nv; nv += p.p.length / 3; } const P = new Float32Array(new SharedArrayBuffer(nv * 12)), N = new Float32Array(new SharedArrayBuffer(nv * 12)), which = new Uint8Array(new SharedArrayBuffer(nv)), out = new Float32Array(new SharedArrayBuffer(nv * 4));
  for (const p of parts) { P.set(p.p, p.o * 3); N.set(p.n, p.o * 3); which.fill(p.ao === 'ext' ? 0 : p.node === 'body' ? 1 : 2 + moving.indexOf(p.node), p.o, p.o + p.p.length / 3); }
  const nw = fast ? 0 : Math.min(8, Math.max(2, os.availableParallelism() >> 1)), rays = 44; if (fast) out.fill(1);
  try { os.setPriority(0, 10); } catch {}
  const chunk = Math.ceil(nv / (nw * 4)); // interleave so every worker gets a fair share
  await Promise.all(Array.from({ length: nw }, (_, k) => new Promise((ok, no) => { const w = new Worker(self, { workerData: { job: 'ao', sets, P, N, which, from: Math.floor(nv * k / nw), to: Math.floor(nv * (k + 1) / nw), out, rays, maxD } }); w.on('message', ok); w.on('error', no); })));
  // even out ray noise along the mesh
  for (const p of parts) { const n = p.p.length / 3; for (let r = 0; r < 2; r++) { const s = new Float32Array(n), d = new Float32Array(n); for (let q = 0; q < p.i.length; q += 3) for (let e = 0; e < 3; e++) { const a = p.i[q + e], b = p.i[q + (e + 1) % 3]; s[a] += out[p.o + b]; d[a]++; s[b] += out[p.o + a]; d[b]++; } for (let v = 0; v < n; v++) if (d[v]) out[p.o + v] = out[p.o + v] * 0.5 + 0.5 * s[v] / d[v]; } }
  const t2 = performance.now();
  // contact shadow on the floor
  const sw = 144, sh = 72, pad = 700, shadow = new Uint8Array(sw * sh);
  { const n = sw * sh, p2 = new Float32Array(new SharedArrayBuffer(n * 12)), n2 = new Float32Array(new SharedArrayBuffer(n * 12)), w2 = new Uint8Array(new SharedArrayBuffer(n)), o2 = new Float32Array(new SharedArrayBuffer(n * 4)); for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { const q = i + j * sw; p2[3 * q] = -pad + (c.L + 2 * pad) * (i + 0.5) / sw; p2[3 * q + 1] = 1; p2[3 * q + 2] = (j + 0.5) / sh * (c.W / 2 + pad); n2[3 * q + 1] = 1; } if (fast) o2.fill(1); else { const W4 = Math.min(6, nw);
    // tyres are added when the page loads, so stand-ins are used here
    const cyl = (x, r, w) => { const P = [], I = []; for (const s of [1, -1]) { const z0 = s * (c.W / 2 - 24), z1 = s * (c.W / 2 - 24 - w), b = P.length / 3; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; for (const z of [z0, z1]) P.push(x + Math.cos(a) * r, r + Math.sin(a) * r, z); } for (let i = 0; i < 24; i++) { const a = b + 2 * i, e = b + 2 * ((i + 1) % 24); I.push(a, e, e + 1, a, e + 1, a + 1); } P.push(x, r, z0, x, r, z1); const k = P.length / 3 - 2; for (let i = 0; i < 24; i++) { const a = b + 2 * i, e = b + 2 * ((i + 1) % 24); I.push(k, a, e, k + 1, a + 1, e + 1); } } return [P, I]; };
    const s0 = sets[0], [pa, ia] = cyl(c.hubF[0], c.rF, 245), [pb, ib] = cyl(c.hubR[0], c.rR, 300); const NP = new Float32Array(new SharedArrayBuffer((s0.p.length + pa.length + pb.length) * 4)), NI = new Uint32Array(new SharedArrayBuffer((s0.i.length + ia.length + ib.length) * 4)); NP.set(s0.p); NP.set(pa, s0.p.length); NP.set(pb, s0.p.length + pa.length); NI.set(s0.i); NI.set(ia.map(v => v + s0.p.length / 3), s0.i.length); NI.set(ib.map(v => v + (s0.p.length + pa.length) / 3), s0.i.length + ia.length);
    const floorSet = bvh(NP, NI);
    await Promise.all(Array.from({ length: W4 }, (_, k) => new Promise((ok, no) => { const w = new Worker(self, { workerData: { job: 'ao', sets: [floorSet], P: p2, N: n2, which: w2, from: Math.floor(n * k / W4), to: Math.floor(n * (k + 1) / W4), out: o2, rays: 90, maxD: [2600] } }); w.on('message', ok); w.on('error', no); }))); } for (let q = 0; q < n; q++) shadow[q] = Math.round(255 * Math.min(1, Math.max(0, o2[q]))); }
  const t3 = performance.now();
  // 16-bit positions, 14-bit directions, 8-bit light
  const head = { id, L: c.L, W: c.W, H: c.H0, WB: c.WB, hubF: c.hubF, hubR: c.hubR, rF: c.rF, rR: c.rR, hinges: c.hinges, meta: c.meta || {}, shadow: { w: sw, h: sh, pad } }, file = writer(head);
  for (const p of parts) file.part({ node: p.node, mat: p.mat, sym: p.sym }, { p: p.p, n: p.n, light: Uint8Array.from({ length: p.p.length / 3 }, (_, v) => Math.round(255 * clamp01(out[p.o + v]))), i: p.i, j: p.j, uv: p.uv });
  head.shadow.o = file.push(shadow); const z = file.end(); writeFileSync(ROOT + `public/cars/${id}.bin`, z);
  console.log(`${id}: ${before | 0} -> ${after | 0} tris (half), far ${far | 0}, ${parts.length} parts, ${(z.length / 1e6).toFixed(2)} MB | skin ${times.skin}, inner ${times.inner}, cabin ${times.cabin}, light ${(t2 - t1) | 0}ms, floor ${(t3 - t2) | 0}ms, join ${(t1 - tj) | 0}ms, total ${((performance.now() - T0) / 1000).toFixed(1)}s`);
}
