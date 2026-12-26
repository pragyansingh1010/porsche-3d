// One clock for everything that moves, so the site can also be stepped frame by frame.
export const clock = { t: 0, slow: 1 };
const live = new Set();
export const ease = {
  io: t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, soft: t => t * t * t * (t * (6 * t - 15) + 10), out: t => 1 - (1 - t) ** 4, lin: t => t,
  hinge: t => { const s = 0.9; const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; return e + Math.sin(Math.PI * Math.max(0, (t - 0.72) / 0.28)) * 0.018 * s; },
};
export function tween({ ms = 600, delay = 0, ease: e = ease.io, from = 0, to = 1, on, done }) {
  const o = { t: -delay / 1000, d: Math.max(0.001, ms / 1000), run(dt) { this.t += dt; if (this.t < 0) return; const k = Math.min(1, this.t / this.d); on(from + (to - from) * e(k)); if (k >= 1) { live.delete(this); done?.(); } }, stop() { live.delete(this); } };
  live.add(o); return o;
}
export const wait = (ms, done) => tween({ ms, on() {}, done });
export function step(dt) { clock.t += dt; for (const o of [...live]) o.run(dt); }
export const damp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
