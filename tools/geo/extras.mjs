// Luggage, engine and other things behind the lids. Each car lists what it carries.
import { clamp, lerp, smax, smin, sstep, box, rect, capsule } from './num.mjs';
import { Mesh, nets, dc, cut, inside, band, offset, merge, patch, tube, lathe } from './mesh.mjs';
import { bevelBox, rot, dome } from './details.mjs';
const up = m => m.xf([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0]); // +z -> +y

export function extras(c, B, S, put) {
  const A = { ao: 'in' };
  for (const e of c.extras || []) {
    if (e.t === 'bag') { // soft weekender with straps
      const [x, y, z] = e.at, [a, b, d] = e.s, f = (X, Y, Z) => box(X - x, Y - y, Z - z, a, b * (1 - 0.10 * Math.abs((X - x) / a) ** 2), d, Math.min(a, b, d) * 0.55) + 1.2 * Math.sin(X * 0.05) * Math.sin(Z * 0.043);
      let m = nets(f, [x - a - 15, y - b - 15, z - d - 15], [x + a + 15, y + b + 15, z + d + 15], 12, { L: 1.4 }); const [st, rest] = cut(m, (X, Y, Z) => Math.abs(Math.abs(e.long === 'z' ? Z - z : X - x) - (e.long === 'z' ? d : a) * 0.45) - 13); put('body', 'leather', rest, { sym: false, ...A }); put('body', 'trim', offset(st, 2), { sym: false, ...A });
      const h = []; for (let i = 0; i <= 16; i++) { const t = i / 16 * Math.PI; h.push(e.long === 'z' ? [x, y + b - 4 + 46 * Math.sin(t), z - 70 * Math.cos(t)] : [x - 70 * Math.cos(t), y + b - 4 + 46 * Math.sin(t), z]); } put('body', 'trim', tube(h, 7, { seg: 8, up: e.long === 'z' ? [1, 0, 0] : [0, 0, 1] }), { sym: false, ...A });
    }
    if (e.t === 'fans') { // 911: two cooling fans under the lid, over the flat-six
      const [x, y, z] = e.at, R = e.r; const plate = (X, Y, Z) => { const a = Math.abs(Z); let v = smax(rect(X - x, a, e.hx, e.hz, 60), Math.abs(Y - y + 26 + (X - x) * (e.slope || 0)) - 26, 10); v = Math.max(v, -(Math.hypot(X - x, a - z) - R - 4)); return v; };
      put('body', 'matte', inside(dc(plate, [x - e.hx - 20, y - 130, -26], [x + e.hx + 20, y + 110, e.hz + 20], 12, { L: 1.4 }), (X, Y, Z) => -Z), A);
      const tilt = Math.atan(e.slope || 0) * -180 / Math.PI, set = m => m.xf(rot('z', tilt)).move(x, y, z);
      put('body', 'gloss', set(up(lathe([[R + 12, -4], [R + 12, 6], [R + 7, 10], [R, 8], [R - 2, -46]], 56))), A); put('body', 'alu', set(up(lathe([[34, -26], [34, 4], [28, 9], [0.1, 10]], 36))), A);
      for (let i = 0; i < 9; i++) { const a = i / 9 * 360, bl = patch((u, v) => { const r = lerp(30, R - 5, v), w = lerp(15, 27, v), t = u * w; return [r, -10 + t * lerp(-0.75, -0.4, v), t + 10 * v * v]; }, -1, 1, 4, 0, 1, 8); const b2 = bl.clone().flip(); const both = merge([bl, b2]).xf(rot('y', a)); put('body', 'fan', set(both), A); }
      put('body', 'dark', set(up(lathe([[R, -44], [0.1, -44]], 40))), A);
      // engine cover with lettering, oil and coolant caps
      if (e.cover) { const k = e.cover; put('body', 'gloss', bevelBox(k.s[0], k.s[1], k.s[2], 8).xf(rot('z', tilt)).move(...k.at), { sym: false, ...A }); const q = patch((u, v) => [u, 0, v], -k.s[0] * 0.42, k.s[0] * 0.42, 1, -k.s[2] * 0.86, k.s[2] * 0.86, 1, { flip: true }); if (q.n[1] < 0) q.flip(); const uv = [0, 0, 0, 1, 1, 0, 1, 1], uv2 = []; for (let i = 0; i < q.nv; i++) uv2.push(0.5 - q.p[3 * i + 2] / (k.s[2] * 1.72), 0.5 - q.p[3 * i] / (k.s[0] * 0.84)); put('body', 'badge', q.xf(rot('z', tilt)).move(k.at[0], k.at[1] + k.s[1] + 0.8, k.at[2]), { sym: false, uv: uv2, ...A }); }
      for (const [cx, cz, col] of e.caps || []) put('body', col, up(lathe([[30, -30], [30, 4], [26, 10], [0.1, 11]], 28)).move(cx, y - (cx - x) * (e.slope || 0) + 4, cz), { sym: false, ...A });
    }
    if (e.t === 'v8') { // Panamera: covers, intake and hot-V plumbing
      const [x, y] = e.at; const cov = (X, Y, Z) => { const a = Math.abs(Z); let v = smax(smax(Math.abs(X - x) - 250, a - 205, 50), Math.abs(Y - y + 0.0009 * a * a) - 36, 16); return v; };
      put('body', 'gloss', inside(dc(cov, [x - 270, y - 90, -26], [x + 270, y + 50, 230], 5, { L: 1.4 }), (X, Y, Z) => -Z), A); for (const a of [118, 158]) { const g = patch((u, v) => [x + u, y + 36.7 - 0.0009 * v * v, v], -204, 204, 1, a - 6, a + 6, 1); if (g.n[1] < 0) g.flip(); put('body', 'matte', g, A); } const q = patch((u, v) => [u, 0, v], -34, 34, 1, -84, 84, 1, { flip: true }); if (q.n[1] < 0) q.flip(); const uv = []; for (let i = 0; i < q.nv; i++) uv.push(0.5 - q.p[3 * i + 2] / 168, 0.5 - q.p[3 * i] / 68); put('body', 'badge', q.move(x, y + 37, 0), { sym: false, uv, ...A });
      for (const s of [0, 1, 2, 3]) put('body', 'alu', tube(Array.from({ length: 12 }, (_, i) => { const t = i / 11; return [x - 165 + s * 110, y - 20 - 120 * t * t, 205 + 130 * t]; }), 25, { seg: 14, up: [1, 0, 0] }), A);
      put('body', 'matte', nets((X, Y, Z) => box(X - x + 322, Y - y + 34, Z, 60, 46, 300, 30), [x - 402, y - 104, -320], [x - 242, y + 36, 320], 14, { L: 1.2 }), { sym: false, ...A }); put('body', 'alu', tube([[x - 270, y + 6, 120], [x - 240, y + 24, 160], [x - 120, y + 10, 262]], 32, { seg: 14 }), A); for (const [cx, cz, col] of e.caps || []) put('body', col, up(lathe([[27, -40], [27, 4], [23, 9], [0.1, 10]], 28)).move(cx, y + 14, cz), { sym: false, ...A });
    }
    if (e.t === 'motor') put('body', 'badge', (() => { const q = patch((u, v) => [u, 0, v], -30, 30, 1, -110, 110, 1, { flip: true }); if (q.n[1] < 0) q.flip(); return q.move(...e.at); })(), { sym: false, uv: [0, 0, 0, 1, 1, 0, 1, 1], ...A });
  }
}
