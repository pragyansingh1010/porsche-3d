// Quick look at one body: node tools/shell-test.mjs 911
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildBody } from './geo/body.mjs';
import { nets, inside } from './geo/mesh.mjs';
const id = process.argv[2] || '911', h = +(process.argv[3] || 16);
const c = (await import(`./cars/${id}.mjs`)).default, t0 = performance.now(), B = buildBody(c), t1 = performance.now();
let m = nets(B.f, [-60, 60, -3 * h], [c.L + 60, c.H0 + 60, c.W / 2 + 60], h); const t2 = performance.now();
m = inside(m, (x, y, z) => -z);
const b = m.bbox(); console.log(id, 'tables', t1 - t0 | 0, 'mesh', t2 - t1 | 0, 'cut', performance.now() - t2 | 0, 'ms; tris', m.nt, 'box', b.map(Math.round).join(' '));
// centre silhouette against the pictures
const prof = {}; for (let q = 0; q < m.p.length; q += 3) { const i = Math.round(m.p[q] / 98.74); if (Math.abs(m.p[q] - i * 98.74) < 9) prof[i] = Math.max(prof[i] || 0, m.p[q + 1]); }
if (c.sil) console.log('height error (mm) nose->tail:', c.sil.map((v, i) => prof[i] ? Math.round(prof[i] - v) : '-').join(' '));
mkdirSync('.cache', { recursive: true });
writeFileSync(`.cache/${id}-shell.json`, JSON.stringify({ parts: [{ mat: 'paint', p: m.p.map(v => +v.toFixed(2)), n: m.n.map(v => +v.toFixed(4)), i: m.i }], L: c.L, WB: c.WB, hubF: c.hubF, hubR: c.hubR, rF: c.rF, rR: c.rR }));
