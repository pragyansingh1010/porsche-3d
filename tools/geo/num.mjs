// Numbers, curves and smooth lookup tables. All lengths are millimetres.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smax = (a, b, k) => {
  const m = a > b ? a : b; if (k <= 0) return m;
  const d = Math.abs(a - b); if (d >= k) return m;
  const h = (k - d) / k; return m + h * h * h * k / 6;
};
export const smin = (a, b, k) => -smax(-a, -b, k);

// Monotone cubic through points [[x,y],...], straight beyond the ends.
export function pchip(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0]), n = p.length;
  if (n === 1) return () => p[0][1];
  const h = [], s = [], d = new Array(n);
  for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0]; s[i] = (p[i + 1][1] - p[i][1]) / h[i]; }
  d[0] = s[0]; d[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (s[i - 1] * s[i] <= 0) d[i] = 0;
    else { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; d[i] = (a + b) / (a / s[i - 1] + b / s[i]); }
  }
  return x => {
    if (x <= p[0][0]) return p[0][1] + d[0] * (x - p[0][0]);
    if (x >= p[n - 1][0]) return p[n - 1][1] + d[n - 1] * (x - p[n - 1][0]);
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m][0] <= x) lo = m; else hi = m; }
    const t = (x - p[lo][0]) / h[lo], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[lo][1] + (t3 - 2 * t2 + t) * h[lo] * d[lo] + (3 * t2 - 2 * t3) * p[hi][1] + (t3 - t2) * h[lo] * d[hi];
  };
}

function gauss(src, n, stride, count, step, sigma) {
  if (!(sigma > 0)) return;
  const r = Math.max(1, Math.ceil(3 * sigma / step)), w = []; let W = 0;
  for (let i = -r; i <= r; i++) { const g = Math.exp(-0.5 * (i * step / sigma) ** 2); w.push(g); W += g; }
  const tmp = new Float64Array(n + 2 * r);
  for (let c = 0; c < count.n; c++) {
    const o = count.off(c);
    for (let i = 0; i < n; i++) tmp[i + r] = src[o + i * stride];
    const a0 = tmp[r], a1 = tmp[r + 1], b0 = tmp[r + n - 1], b1 = tmp[r + n - 2];
    for (let i = 1; i <= r; i++) { tmp[r - i] = a0 + (a0 - a1) * i; tmp[r + n - 1 + i] = b0 + (b0 - b1) * i; }
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j <= 2 * r; j++) s += w[j] * tmp[i + j]; src[o + i * stride] = s / W; }
  }
}

// Smooth 1D table (cubic B-spline).
export function tab1(fn, x0, x1, step, sigma = 0) {
  const n = Math.ceil((x1 - x0) / step) + 1, a = new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = fn(x0 + i * step);
  gauss(a, n, 1, { n: 1, off: () => 0 }, step, sigma);
  const at = i => i < 0 ? a[0] + (a[1] - a[0]) * i : i >= n ? a[n - 1] + (a[n - 1] - a[n - 2]) * (i - n + 1) : a[i];
  return x => {
    const u = (x - x0) / step, i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t;
    return ((1 - 3 * t + 3 * t2 - t3) * at(i - 1) + (4 - 6 * t2 + 3 * t3) * at(i) + (1 + 3 * t + 3 * t2 - 3 * t3) * at(i + 1) + t3 * at(i + 2)) / 6;
  };
}

// Smooth 2D table (bicubic B-spline) with derivatives. ev() fills .v .du .dv
export class Tab2 {
  constructor(fn, u0, u1, su, v0, v1, sv, sigU = 0, sigV = 0) {
    this.u0 = u0; this.v0 = v0; this.su = su; this.sv = sv;
    const nu = this.nu = Math.ceil((u1 - u0) / su) + 1, nv = this.nv = Math.ceil((v1 - v0) / sv) + 1;
    const a = this.a = new Float64Array(nu * nv);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) a[i + j * nu] = fn(u0 + i * su, v0 + j * sv);
    gauss(a, nu, 1, { n: nv, off: c => c * nu }, su, sigU);
    gauss(a, nv, nu, { n: nu, off: c => c }, sv, sigV);
    this.v = 0; this.du = 0; this.dv = 0;
  }
  ev(u, v) {
    const nu = this.nu, nv = this.nv, a = this.a;
    let U = (u - this.u0) / this.su, W = (v - this.v0) / this.sv, eu = 0, ev = 0;
    if (U < 1) { eu = U - 1; U = 1; } else if (U > nu - 2.001) { eu = U - (nu - 2.001); U = nu - 2.001; }
    if (W < 1) { ev = W - 1; W = 1; } else if (W > nv - 2.001) { ev = W - (nv - 2.001); W = nv - 2.001; }
    const i = Math.floor(U), j = Math.floor(W), t = U - i, s = W - j;
    const t2 = t * t, t3 = t2 * t, s2 = s * s, s3 = s2 * s;
    const b0 = (1 - 3 * t + 3 * t2 - t3) / 6, b1 = (4 - 6 * t2 + 3 * t3) / 6, b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6, b3 = t3 / 6;
    const d0 = (-1 + 2 * t - t2) / 2, d1 = (-4 * t + 3 * t2) / 2, d2 = (1 + 2 * t - 3 * t2) / 2, d3 = t2 / 2;
    const c0 = (1 - 3 * s + 3 * s2 - s3) / 6, c1 = (4 - 6 * s2 + 3 * s3) / 6, c2 = (1 + 3 * s + 3 * s2 - 3 * s3) / 6, c3 = s3 / 6;
    const e0 = (-1 + 2 * s - s2) / 2, e1 = (-4 * s + 3 * s2) / 2, e2 = (1 + 2 * s - 3 * s2) / 2, e3 = s2 / 2;
    let val = 0, du = 0, dv = 0, q = (j - 1) * nu + i;
    let r = b0 * a[q - 1] + b1 * a[q] + b2 * a[q + 1] + b3 * a[q + 2], g = d0 * a[q - 1] + d1 * a[q] + d2 * a[q + 1] + d3 * a[q + 2];
    val += c0 * r; du += c0 * g; dv += e0 * r; q += nu;
    r = b0 * a[q - 1] + b1 * a[q] + b2 * a[q + 1] + b3 * a[q + 2]; g = d0 * a[q - 1] + d1 * a[q] + d2 * a[q + 1] + d3 * a[q + 2];
    val += c1 * r; du += c1 * g; dv += e1 * r; q += nu;
    r = b0 * a[q - 1] + b1 * a[q] + b2 * a[q + 1] + b3 * a[q + 2]; g = d0 * a[q - 1] + d1 * a[q] + d2 * a[q + 1] + d3 * a[q + 2];
    val += c2 * r; du += c2 * g; dv += e2 * r; q += nu;
    r = b0 * a[q - 1] + b1 * a[q] + b2 * a[q + 1] + b3 * a[q + 2]; g = d0 * a[q - 1] + d1 * a[q] + d2 * a[q + 1] + d3 * a[q + 2];
    val += c3 * r; du += c3 * g; dv += e3 * r;
    this.v = val + du * eu + dv * ev; this.du = du / this.su; this.dv = dv / this.sv;
    return this.v;
  }
}

// Surface from "rails": rows [x, a0,b0, a1,b1, ...] where rail j sits at lateral position a_j with value b_j.
export function rails(rows, { mirror = false } = {}) {
  const m = (rows[0].length - 1) / 2, A = [], B = [];
  for (let j = 0; j < m; j++) { A.push(pchip(rows.map(r => [r[0], r[1 + 2 * j]]))); B.push(pchip(rows.map(r => [r[0], r[2 + 2 * j]]))); }
  let cx = NaN, cf = null;
  return (x, a) => {
    if (x !== cx) {
      cx = x; const p = [];
      for (let j = 0; j < m; j++) p.push([A[j](x), B[j](x)]);
      if (mirror) for (let j = m - 1; j >= 0; j--) if (p[j][0] > 0.5) p.push([-p[j][0], p[j][1]]);
      cf = pchip(p);
    }
    return cf(mirror ? Math.abs(a) : a);
  };
}

// Closed outline. Points [x,y] are joined by a smooth curve; [x,y,1] marks a corner.
export class Outline {
  constructor(pts, { step = 8, open = false } = {}) {
    const n = pts.length, corners = []; pts.forEach((p, i) => { if (p[2]) corners.push(i); });
    let poly = [];
    const seg = (list, closed) => {
      const m = list.length, get = i => closed ? list[(i + m) % m] : (i < 0 ? [2 * list[0][0] - list[1][0], 2 * list[0][1] - list[1][1]] : i >= m ? [2 * list[m - 1][0] - list[m - 2][0], 2 * list[m - 1][1] - list[m - 2][1]] : list[i]);
      const cnt = closed ? m : m - 1;
      for (let i = 0; i < cnt; i++) {
        const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
        const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), k = Math.max(1, Math.round(L / step));
        const t01 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) || 1, t12 = Math.sqrt(L) || 1, t23 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1])) || 1;
        const mx = c => (p2[c] - p1[c]) + t12 * ((p1[c] - p0[c]) / t01 - (p2[c] - p0[c]) / (t01 + t12)), my = c => (p2[c] - p1[c]) + t12 * ((p3[c] - p2[c]) / t23 - (p3[c] - p1[c]) / (t12 + t23));
        const m1 = [mx(0), mx(1)], m2 = [my(0), my(1)];
        for (let q = 0; q < k; q++) {
          const t = q / k, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
          poly.push([h0 * p1[0] + h1 * m1[0] + h2 * p2[0] + h3 * m2[0], h0 * p1[1] + h1 * m1[1] + h2 * p2[1] + h3 * m2[1]]);
        }
      }
      if (!closed) return list[m - 1];
    };
    if (open) { poly.push(seg(pts, false)); }
    else if (!corners.length) seg(pts, true);
    else for (let c = 0; c < corners.length; c++) {
      const a = corners[c], b = corners[(c + 1) % corners.length], list = [pts[a]];
      let i = a; do { i = (i + 1) % n; list.push(pts[i]); } while (i !== b);
      seg(list, false);
    }
    this.open = open; this.poly = poly;
    this.x = Float64Array.from(poly, p => p[0]); this.y = Float64Array.from(poly, p => p[1]);
    this.bb = [Math.min(...this.x), Math.min(...this.y), Math.max(...this.x), Math.max(...this.y)];
  }
  sd(px, py) {
    const X = this.x, Y = this.y, n = X.length, b = this.bb;
    const dx = Math.max(b[0] - px, px - b[2], 0), dy = Math.max(b[1] - py, py - b[3], 0), far = Math.hypot(dx, dy);
    if (far > 120 && !this.open) return far + 5;
    let d = 1e18, inside = false; const cnt = this.open ? n - 1 : n;
    for (let i = 0, j; i < cnt; i++) {
      j = i + 1 === n ? 0 : i + 1;
      const ax = X[i], ay = Y[i], ex = X[j] - ax, ey = Y[j] - ay, wx = px - ax, wy = py - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1), qx = wx - ex * t, qy = wy - ey * t, q = qx * qx + qy * qy;
      if (q < d) d = q;
      if (!this.open && (ay > py) !== (Y[j] > py) && px < (X[j] - ax) * (py - ay) / (Y[j] - ay) + ax) inside = !inside;
    }
    d = Math.sqrt(d); return inside ? -d : d;
  }
}
export const mirrorPts = pts => pts.concat(pts.slice().reverse().filter(p => Math.abs(p[1]) > 0.5).map(p => [p[0], -p[1], p[2]]));

// SDF helpers
export const box = (x, y, z, a, b, c, r = 0) => {
  const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r, qz = Math.abs(z) - c + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
export const rect = (x, y, a, b, r = 0) => {
  const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
export const capsule = (x, y, z, a, b, r) => {
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], wx = x - a[0], wy = y - a[1], wz = z - a[2];
  const t = clamp((wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez), 0, 1);
  return Math.hypot(wx - ex * t, wy - ey * t, wz - ez * t) - r;
};
