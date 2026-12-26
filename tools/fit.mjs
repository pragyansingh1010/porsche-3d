// How far is a car's outline from Porsche's side picture? node tools/fit.mjs taycan
import { buildBody } from './geo/body.mjs';
for (const id of process.argv.slice(2)) {
  const c = (await import(`./cars/${id}.mjs`)).default, B = buildBody(c), f = B.f, k = c.k, hc = c.c / (1 / k - 1), L = c.L, W = c.W / 2, out = [], n = c.sil.length;
  const top = (x, z) => { let a = 1800, b = a; if (f(x, 300, z) > 0 && f(x, 500, z) > 0 && f(x, 700, z) > 0) return NaN; for (; b > 200; b -= 12) if (f(x, b, z) < 0) break; a = b + 12; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (f(x, m, z) > 0) a = m; else b = m; } return a; };
  for (let i = 1; i < n - 1; i++) { const X = L - i * L / (n - 1); let best = -1, bz = 0; for (let z = 0; z <= W; z += 20) { const sc = 1 / (1 - (1 - k) * z / W), x = L / 2 + (X - L / 2) / sc, y = top(x, z); if (y !== y) continue; const Y = hc / k + (y - hc) * sc - (1 / k - 1) * 0; if (Y > best) { best = Y; bz = z; } } out.push([Math.round(X), c.sil[i], Math.round(best - c.sil[i]), bz]); }
  console.log(id, 'x:diff(z) ', out.map(o => `${o[0]}:${o[2] > 0 ? '+' : ''}${o[2]}${o[3] ? '(' + o[3] + ')' : ''}`).join('  '));
  let wm = 0, hm = 0; for (let x = 200; x < L - 100; x += 60) { for (let y = 250; y < 1000; y += 50) { let a = 1100, b = 0; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (f(x, y, m) > 0) a = m; else b = m; } if (a > wm) wm = a; } const t = top(x, 0); if (t > hm) hm = t; } console.log('  half width', wm.toFixed(0), 'of', W, '| height', hm.toFixed(0), 'of', c.H0);
}
