// How fast each car gains speed. The curve is fitted so that 0 to 100 km/h, 0 to 200 km/h and top speed match Porsche's published figures; what lies between them is calculated.
const K = 1 / 3.6;
const time = (f, to, n = 240) => { let t = 0, v0 = 0.02; const d = (to - v0) / n; for (let i = 0; i < n; i++) t += d / f(v0 + d * (i + 0.5)); return t; };
// a0: grip at the start, p: power for the weight, vm: top speed, e: how suddenly the pull ends there
const curve = (a0, p, vm, e) => v => { const q = p / Math.max(v, 0.1), m = 1 / Math.pow(Math.pow(a0, -6) + Math.pow(q, -6), 1 / 6); return Math.max(0, m * (1 - Math.pow(Math.min(1, v / vm), e))); };
export function fitPace({ t100, t200, top, e }) {
  const vm = top * K; let lo = 20, hi = 900, a0 = 10; const grip = p => { let a = 3, b = 40; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (time(curve(m, p, vm, e), 100 * K) > t100) a = m; else b = m; } return (a + b) / 2; };
  for (let i = 0; i < 40; i++) { const p = (lo + hi) / 2; a0 = grip(p); if (time(curve(a0, p, vm, e), 200 * K) > t200) lo = p; else hi = p; }
  const p = (lo + hi) / 2, f = curve(a0, p, vm, e); return { f, a0, p, vm, t100: time(f, 100 * K), t200: time(f, 200 * K) };
}
