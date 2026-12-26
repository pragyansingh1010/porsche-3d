// The track: an oval, longer along x. Slot 0 is the front, slots 1 and -1 peek in from the sides.
import { clamp } from './motion.js';
export let A = 9.5; export const B = 7, D2R = Math.PI / 180;
const T = [0, 37, 82, 180], M = [37, 41, 58, 108];
export function theta(d) { const s = Math.sign(d), a = clamp(Math.abs(d), 0, 3), i = Math.min(2, Math.floor(a)), t = a - i, t2 = t * t, t3 = t2 * t; return s * D2R * ((2 * t3 - 3 * t2 + 1) * T[i] + (t3 - 2 * t2 + t) * M[i] + (-2 * t3 + 3 * t2) * T[i + 1] + (t3 - t2) * M[i + 1]); }
export const point = d => { const a = theta(d); return [A * Math.sin(a), B * (Math.cos(a) - 1)]; };
export const heading = d => { const a = theta(d); return Math.atan2(B * Math.sin(a), A * Math.cos(a)); };
const N = 600, S = new Float32Array(N + 1);
// On tall screens the oval is a little shorter, so the neighbours still show at the edges.
export const shape = a => { A = a; let [x, z] = point(0); for (let i = 1; i <= N; i++) { const [a, b] = point(3 * i / N); S[i] = S[i - 1] + Math.hypot(a - x, b - z); x = a; z = b; } }; shape(9.5);
export const travel = d => { const a = clamp(Math.abs(d) / 3 * N, 0, N - 1e-6), i = Math.floor(a); return Math.sign(d) * (S[i] + (S[i + 1] - S[i]) * (a - i)); };
export const bend = d => { const a = theta(d); return A * B / (A * A * Math.cos(a) ** 2 + B * B * Math.sin(a) ** 2) ** 1.5; };
