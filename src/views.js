// Where the camera stands for each scene and each part. The car turns on its platform; the camera stays on the open side of the room.
// eye and look are metres from the platform centre, hw is half the width of the picture at the point looked at.
import { D2R } from './oval.js';
export const local = (car, yaw, [x, y, z]) => { const X = x / 1000 + car.off, Z = z / 1000, a = yaw * D2R, c = Math.cos(a), s = Math.sin(a); return [X * c + Z * s, y / 1000, -X * s + Z * c]; };
const near = (p, dir, d) => { const l = Math.hypot(...dir); return p.map((v, i) => v + dir[i] / l * d); };
const tall = a => a < 1.05, hatch = car => ['panamera', 'macan', 'cayenne'].includes(car.id); // a raised tailgate needs room on the right
export const hero = a => ({ yaw: 34, eye: [0, 0.95, 8.6], look: [0, tall(a) ? 0.55 : 0.70, 0], hw: tall(a) ? 2.75 : Math.max(3.45, 3.62 * Math.min(1, 1.7 / a) + 0), sh: [0, 0] });
export const track = a => tall(a) ? 8.6 : 9.5; // half length of the oval
export const range = a => ({ yaw: 30, eye: [0, 1.45, 11.4], look: [0, tall(a) ? 0.5 : 0.74, 0], hw: tall(a) ? 3.4 : 4.5, sh: [0, tall(a) ? 0.04 : 0.02] });
export const open = (a, car) => { const L = car.info.L / 1000; return { yaw: 21, eye: [0, 2.25, 9.6], look: [0, 0.80, 0], hw: tall(a) ? 2.9 * L / 4.75 : (hatch(car) ? 5.2 : 4.95) * L / 4.75, sh: tall(a) ? [0, -0.42] : [hatch(car) ? 0.045 : 0, 0.02] }; };
export function part(key, a, car, at) {
  const t = tall(a), sh = t ? [0, -0.46] : [0.30, 0], h = car.info, w = h.W / 2, k = t ? 0.78 : 1, go = (yaw, p, dir, d, hw, look = p) => { const q = local(car, yaw, p), l = local(car, yaw, look); return { yaw, eye: near(l, dir, d), look: l, hw: hw * k, sh, q }; };
  switch (key) {
    case 'paint': return { yaw: 32, eye: [0, 1.15, 9.4], look: [0, 0.66, 0], hw: t ? 2.9 : 3.95 * h.L / 4750, sh };
    case 'wheels': return go(22, [h.hubF[0], h.rF + 40, w], [-0.34, 0.17, 1], 3.9, 1.04);
    case 'brakes': return go(8, [h.hubR[0], h.rR, w], [-0.16, 0.08, 1], 3.0, 0.72);
    case 'lampF': return go(58, at.lampF, [-0.30, 0.20, 1], 3.4, 0.86);
    case 'lampR': return go(-64, [h.L - 60, at.lampR[1] - 60, 200], [0.12, 0.17, 1], 4.8, 1.55);
    case 'front': return go(48, [at.front[0] + 60, at.front[1] + 60, 60], [-0.10, 0.86, 1], 3.9, 1.35);
    case 'rear': { const boot = !['911', '718'].includes(car.id); return go(boot ? -60 : -56, [at.rear[0] - (boot ? -60 : 40), at.rear[1] - (boot ? 40 : 0), 0], [0.10, boot ? 0.26 : 0.62, 1], boot ? 4.8 : 4.2, boot ? 1.62 : 1.45); }
    case 'xray': return { yaw: 26, eye: [0, 2.55, 9.4], look: [0, 0.58, 0], hw: t ? 2.75 * h.L / 4750 : 4.05 * h.L / 4750, sh };
    case 'charge': return go(14, at.charge, [0.1, 0.16, 1], 3.4, 1.05);
    case 'cabin': { const yaw = -58, [x, y, z] = at.cabin; return { yaw, eye: local(car, yaw, [x + 560, y + 250, 30]), look: local(car, yaw, [x - 500, y - 110, 60]), hw: t ? 0.62 : 1.24, sh: t ? [0, -0.42] : [0.28, 0], via: [local(car, yaw, [x + 420, y + 420, 1900]), local(car, yaw, [x - 200, y, 0])] }; }
  }
}
