// Writes a car file: a header, then the streams of every part, deflated together. src/car.js reads it.
// Streams hold the step from one vertex to the next, written so that small steps up or down are small numbers. That packs far better than the values themselves.
import { deflateRawSync } from 'node:zlib';
const steps = (list, comp, bits) => { // low bytes and high bytes apart
  const n = list.length / comp, M = 1 << bits, o = new Uint8Array(list.length * 2); let q = 0; for (let k = 0; k < comp; k++) { let pr = 0; for (let v = 0; v < n; v++) { const x = list[v * comp + k]; let d = x - pr; pr = x; if (d >= M / 2) d -= M; else if (d < -M / 2) d += M; const z = d < 0 ? -2 * d - 1 : 2 * d; o[q] = z & 255; o[q + n] = z >> 8; q++; } q += n; } return o; };
const varints = list => { const o = []; for (let z of list) { while (z > 127) { o.push(z & 127 | 128); z >>>= 7; } o.push(z); } return Uint8Array.from(o); };
const byStep = list => { let pr = 0; return varints(Array.from(list, v => { const d = v - pr; pr = v; return d < 0 ? -d * 2 - 1 : d * 2; })); };
const byAge = list => { let top = 0; return varints(Array.from(list, v => v === top ? (top++, 0) : top - v)); }; // 0 is the next new vertex, otherwise how many ago it came
export const OCT = 14, clamp01 = x => Math.min(1, Math.max(0, x));
export function writer(head) {
  const bufs = []; let off = 0; const push = u8 => { const o = off; bufs.push(u8); off += u8.length; return o; }; head.v = 2; head.parts = [];
  return { push,
    // m: { p, n, light (0 to 255), i, j (triangles for far away), uv }, info: what else the site needs to know about the part
    part(info, m) {
      const n = m.p.length / 3, at = new Int32Array(n).fill(-1), from = []; for (const v of m.i) if (at[v] < 0) { at[v] = from.length; from.push(v); } for (let v = 0; v < n; v++) if (at[v] < 0) { at[v] = from.length; from.push(v); } // in the order of first use
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) { const x = m.p[3 * v + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
      const sc = m.sc || Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 65535 || 1e-6, q = new Uint16Array(n * 3), o = new Uint16Array(n * 2), l = new Uint8Array(n), O = (1 << OCT) - 1; let pl = 0;
      from.forEach((s, v) => { for (let k = 0; k < 3; k++) q[3 * v + k] = Math.round((m.p[3 * s + k] - lo[k]) / sc); let x = m.n[3 * s], y = m.n[3 * s + 1], z = m.n[3 * s + 2]; const a = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= a; y /= a; z /= a; if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)]; o[2 * v] = Math.round((x * 0.5 + 0.5) * O); o[2 * v + 1] = Math.round((y * 0.5 + 0.5) * O); l[v] = m.light[s] - pl; pl = m.light[s]; });
      const e = { ...info, nv: n, ni: m.i.length, lo, sc, p: push(steps(q, 3, 16)), n: push(steps(o, 2, OCT)), a: push(l), i: push(byAge(Array.from(m.i, v => at[v]))) };
      if (m.j && m.j !== m.i) { e.j = push(byStep(Array.from(m.j, v => at[v]))); e.nj = m.j.length; } if (m.uv) { const u = new Uint16Array(n * 2); from.forEach((s, v) => { for (let k = 0; k < 2; k++) u[2 * v + k] = Math.round(clamp01(m.uv[2 * s + k]) * 65535); }); e.uv = push(steps(u, 2, 16)); } head.parts.push(e);
    },
    end() { const hj = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4); len.writeUInt32LE(hj.length); return deflateRawSync(Buffer.concat([len, hj, ...bufs.map(b => Buffer.from(b.buffer, b.byteOffset, b.length))]), { level: 9, memLevel: 9 }); } };
}
