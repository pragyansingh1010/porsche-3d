// Shared helpers for car definitions: undo the perspective of the pictures, build surface rows from a few curves.
import { pchip } from '../geo/num.mjs';
export const kit = (L, k, c, sil) => {
  const s = (m, y) => [L / 2 + (m - L / 2) * k, y * k], r = p => p.map(q => [...s(q[0], q[1]), ...q.slice(2)]);
  const cen = (x0, x1) => sil.map((y, i) => [L - i * L / 46, y - c]).filter(q => q[0] >= x0 && q[0] <= x1).reverse();
  return { s, r, cen };
};
// one row of the top surface: centre, bonnet edge, inner shoulder, crest, outer
export const row = (x, yc, zb, yb, zi, yi, zk, yk, zo, yo) => [x, 0, yc, zb, yb, zi, yi, zk, yk, zo, yo];
export const circle = (cx, cy, r, n = 14) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)]);
export const box = (x0, x1, y0, y1, r = 20) => [[x0 + r, y1], [x1 - r, y1], [x1 - r * 0.3, y1 - r * 0.3], [x1, y1 - r], [x1, y0 + r], [x1 - r * 0.3, y0 + r * 0.3], [x1 - r, y0], [x0 + r, y0], [x0 + r * 0.3, y0 + r * 0.3], [x0, y0 + r], [x0, y1 - r], [x0 + r * 0.3, y1 - r * 0.3]];
// flush or pull handle as a closed line
export const handle = (x, y, w, h, up = 14) => [[x - w, y + up * 0.2], [x - w * 0.86, y + h], [x + w * 0.2, y + h + up * 0.5], [x + w * 0.9, y + h * 0.8 + up * 0.5], [x + w, y + up * 0.3], [x + w * 0.8, y - h * 0.8], [x, y - h], [x - w * 0.8, y - h * 0.9]];
// put a patch that spans several panels onto the right moving part
export const spread = (put, patch, mat, d = 0, offset) => { for (const [k, m] of patch.by || [['body', patch]]) if (m.nt) put(['door', 'door2', 'bonnet', 'lid'].includes(k) ? k : 'body', mat, d ? offset(m, d) : m); };
// the light bar is split where the tailgate ends, so the middle moves with it
export const barPut = (put, S, inside, outside) => (mat, m, o) => { const F = S.F.lid, a = inside(m, (x, y, z) => F(x, y, Math.abs(z)) + 1.8), b = outside(m, (x, y, z) => F(x, y, Math.abs(z)) - 1.8); if (a.nt) put('lid', mat, a, o); if (b.nt) put('body', mat, b, o); };
export const pc = pchip;
