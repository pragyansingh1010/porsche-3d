// The room takes its colour from the car's paint. Lights are eight soft panels.
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, gam = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
export function toLch(hex) { const n = parseInt(hex.slice(1), 16), r = lin((n >> 16) / 255), g = lin((n >> 8 & 255) / 255), b = lin((n & 255) / 255); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, q), Math.atan2(q, a)]; }
export function fromLch(L, C, h) { for (let k = 0; k < 24; k++) { const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]; if (k === 23 || c.every(v => v > -0.002 && v < 1.002)) return '#' + c.map(v => Math.round(255 * gam(cl(v))).toString(16).padStart(2, '0')).join(''); C *= 0.93; } }
export function roomOf(hex) {
  const [L, C, h] = toLch(hex), sat = ss(0.012, 0.07, C), k = ss(0.22, 0.86, L), wl = mix(0.25 + 0.5 * k, 0.37 + 0.2 * k, sat), wc = Math.min(C * mix(0.8, 1.02, sat), 0.185), light = wl > 0.6;
  return { wall: fromLch(wl, wc, h), floor: fromLch(wl - 0.035, wc * 0.96, h), glow: fromLch(Math.min(0.93, wl + (light ? 0.17 : 0.18)), wc * 1.12, h), deep: fromLch(wl * (light ? 0.78 : 0.42), wc * 0.5, h), amb: light ? 0.62 : 0.22, text: fromLch(Math.min(0.975, wl + (light ? 0.27 : 0.24)), wc * (light ? 0.4 : 0.95), h), light, ink: light ? '#101113' : '#ffffff', L: wl };
}
export const ROOMS = { red: roomOf('#b8000f'), green: roomOf('#2b4a35'), silver: roomOf('#b4b8bc') };
const P = (c, u, v, k, col) => ({ c, u, v, k, col });
export const LIGHTS = {
  hero: [
    P([0, 5.0, 0.4], [3.2, 0, 0], [0, 0, 0.95], 7), // overhead
    P([-6.8, 3.2, 4.6], [1.6, 0, 2.1], [0.2, 1.2, 0], 4), // front corner
    P([0, 5.0, 4.8], [4.6, 0, 0], [0, 0.16, -0.24], 12), // thin line along the shoulder
    P([0, 3.6, -4.8], [5.0, 0, 0], [0, 0.4, 0.2], 11), // rim, behind
    P([-5.8, 2.8, -4.0], [1.1, 0, -1.0], [0, 0.9, 0], 6),
  ],
};
