// Triangle meshes: surface nets, exact cutting along curves, flanges and shells.
export class Mesh {
  constructor(p = [], n = [], i = []) { this.p = p; this.n = n; this.i = i; }
  get nv() { return this.p.length / 3; } get nt() { return this.i.length / 3; }
  clone() { return new Mesh(this.p.slice(), this.n.slice(), this.i.slice()); }
  map(fn) { const p = this.p; for (let q = 0; q < p.length; q += 3) { const r = fn(p[q], p[q + 1], p[q + 2]); p[q] = r[0]; p[q + 1] = r[1]; p[q + 2] = r[2]; } return this; }
  xf(m) { // 3x4 row-major [r|t]; rotation part assumed rigid for normals
    const p = this.p, n = this.n;
    for (let q = 0; q < p.length; q += 3) {
      const x = p[q], y = p[q + 1], z = p[q + 2], a = n[q], b = n[q + 1], c = n[q + 2];
      p[q] = m[0] * x + m[1] * y + m[2] * z + m[3]; p[q + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; p[q + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      n[q] = m[0] * a + m[1] * b + m[2] * c; n[q + 1] = m[4] * a + m[5] * b + m[6] * c; n[q + 2] = m[8] * a + m[9] * b + m[10] * c;
    }
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
    if (det < 0) for (let q = 0; q < this.i.length; q += 3) { const t = this.i[q + 1]; this.i[q + 1] = this.i[q + 2]; this.i[q + 2] = t; }
    return this;
  }
  move(x, y, z) { const p = this.p; for (let q = 0; q < p.length; q += 3) { p[q] += x; p[q + 1] += y; p[q + 2] += z; } return this; }
  mirrorZ() { const m = this.clone(); for (let q = 2; q < m.p.length; q += 3) { m.p[q] = -m.p[q]; m.n[q] = -m.n[q]; } for (let q = 0; q < m.i.length; q += 3) { const t = m.i[q + 1]; m.i[q + 1] = m.i[q + 2]; m.i[q + 2] = t; } return m; }
  flip() { for (let q = 0; q < this.n.length; q++) this.n[q] = -this.n[q]; for (let q = 0; q < this.i.length; q += 3) { const t = this.i[q + 1]; this.i[q + 1] = this.i[q + 2]; this.i[q + 2] = t; } return this; }
  add(m) { const o = this.nv; for (const v of m.p) this.p.push(v); for (const v of m.n) this.n.push(v); for (const v of m.i) this.i.push(v + o); return this; }
  compact() {
    const map = new Int32Array(this.nv).fill(-1), p = [], n = []; let c = 0;
    const i = this.i.map(v => { if (map[v] < 0) { map[v] = c++; p.push(this.p[3 * v], this.p[3 * v + 1], this.p[3 * v + 2]); n.push(this.n[3 * v], this.n[3 * v + 1], this.n[3 * v + 2]); } return map[v]; });
    return new Mesh(p, n, i);
  }
  bbox() { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let q = 0; q < this.p.length; q += 3) for (let c = 0; c < 3; c++) { const v = this.p[q + c]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; } return b; }
}
export const merge = list => { const m = new Mesh(); let f; for (const x of list) if (x && x.nt) { f = f === undefined || f === x.f ? x.f || null : null; m.add(x); } if (f) m.f = f; return m; };
// A mesh with .f lies on the zero level of that field: points added later go back onto it and get its true normal, so reflections stay straight.
const tmpG = [0, 0, 0]; function exact(f, P, N, v) { const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2]; grad(f, x, y, z, 0.8, tmpG); const [a, b, c] = tmpG, gg = a * a + b * b + c * c + 1e-9, l = Math.sqrt(gg), t = clampAbs(f(x, y, z) / gg, 1.5 / l); P[3 * v] = x - a * t; P[3 * v + 1] = y - b * t; P[3 * v + 2] = z - c * t; N[3 * v] = a / l; N[3 * v + 1] = b / l; N[3 * v + 2] = c / l; }

export function grad(f, x, y, z, e, out) {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e);
  out[0] = a / (2 * e); out[1] = b / (2 * e); out[2] = c / (2 * e); return out;
}

export function nets(f, lo, hi, h, { L = 1.35, relax = 2, eps = 0.8, project = 3 } = {}) {
  const S = 4, nx = Math.ceil((hi[0] - lo[0]) / h / S) * S, ny = Math.ceil((hi[1] - lo[1]) / h / S) * S, nz = Math.ceil((hi[2] - lo[2]) / h / S) * S;
  const sx = nx + 1, sy = ny + 1, sz = nz + 1, V = new Float32Array(sx * sy * sz).fill(NaN), C = new Int32Array(nx * ny * nz).fill(-1);
  const val = (i, j, k) => { const q = i + sx * (j + sy * k); let v = V[q]; if (v !== v) { v = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); if (v === 0) v = 1e-7; V[q] = v; } return v; };
  const P = [], cells = [], thr = S * h * 0.866 * L;
  const doCell = (i, j, k) => {
    const c = i + nx * (j + ny * k); if (C[c] !== -1) return;
    const v = [val(i, j, k), val(i + 1, j, k), val(i, j + 1, k), val(i + 1, j + 1, k), val(i, j, k + 1), val(i + 1, j, k + 1), val(i, j + 1, k + 1), val(i + 1, j + 1, k + 1)];
    let m = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) m |= 1 << q;
    if (m === 0 || m === 255) { C[c] = -2; return; }
    let x = 0, y = 0, z = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let b = 1; b < 8; b <<= 1) if (!(a & b)) { const e = a | b; if ((v[a] < 0) !== (v[e] < 0)) { const t = v[a] / (v[a] - v[e]); x += (a & 1) + (b === 1 ? t : 0); y += ((a >> 1) & 1) + (b === 2 ? t : 0); z += ((a >> 2) & 1) + (b === 4 ? t : 0); n++; } }
    C[c] = cells.length / 3; cells.push(i, j, k); P.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h);
  };
  for (let K = 0; K < nz; K += S) for (let J = 0; J < ny; J += S) for (let I = 0; I < nx; I += S) {
    let mn = 1e9, sg = 0; for (let q = 0; q < 8; q++) { const v = val(I + (q & 1) * S, J + ((q >> 1) & 1) * S, K + ((q >> 2) & 1) * S); mn = Math.min(mn, Math.abs(v)); sg |= v < 0 ? 1 : 2; }
    if (sg !== 3 && mn > thr) continue;
    for (let k = K; k < K + S; k++) for (let j = J; j < J + S; j++) for (let i = I; i < I + S; i++) doCell(i, j, k);
  }
  const Q = []; const cid = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1; const c = i + nx * (j + ny * k); if (C[c] === -1) doCell(i, j, k); return C[c]; };
  for (let c = 0; c < cells.length / 3; c++) {
    const i = cells[3 * c], j = cells[3 * c + 1], k = cells[3 * c + 2], a = val(i, j, k) < 0;
    // walk the open directions too, so nothing is missed
    if (a !== (val(i + 1, j, k) < 0)) { const q = [cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    if (a !== (val(i, j + 1, k) < 0)) { const q = [cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    if (a !== (val(i, j, k + 1) < 0)) { const q = [cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    const v7 = val(i + 1, j + 1, k + 1) < 0;
    if (v7 !== (val(i, j + 1, k + 1) < 0)) { cid(i, j + 1, k); cid(i, j, k + 1); cid(i, j + 1, k + 1); }
    if (v7 !== (val(i + 1, j, k + 1) < 0)) { cid(i + 1, j, k); cid(i, j, k + 1); cid(i + 1, j, k + 1); }
    if (v7 !== (val(i + 1, j + 1, k) < 0)) { cid(i + 1, j, k); cid(i, j + 1, k); cid(i + 1, j + 1, k); }
  }
  const nv = P.length / 3, g = [0, 0, 0], N = new Array(nv * 3).fill(0);
  const proj = (it) => {
    for (let v = 0; v < nv; v++) {
      let x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2];
      const f0 = f(x, y, z), gx = (f(x + eps, y, z) - f0) / eps, gy = (f(x, y + eps, z) - f0) / eps, gz = (f(x, y, z + eps) - f0) / eps, gg = gx * gx + gy * gy + gz * gz + 1e-9;
      let F = f0; for (let q = 0; q < it; q++) { let t = F / gg; const l = Math.abs(t) * Math.sqrt(gg); if (l > h * 0.7) t *= h * 0.7 / l; x -= gx * t; y -= gy * t; z -= gz * t; if (q < it - 1) F = f(x, y, z); }
      P[3 * v] = x; P[3 * v + 1] = y; P[3 * v + 2] = z; const l = Math.sqrt(gg); N[3 * v] = gx / l; N[3 * v + 1] = gy / l; N[3 * v + 2] = gz / l;
    }
  };
  if (project) proj(project);
  for (let r = 0; r < relax; r++) {
    const A = new Float64Array(nv * 3), D = new Float64Array(nv);
    for (const q of Q) for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) & 3]; for (let c = 0; c < 3; c++) { A[3 * a + c] += P[3 * b + c]; A[3 * b + c] += P[3 * a + c]; } D[a]++; D[b]++; }
    for (let v = 0; v < nv; v++) if (D[v]) {
      const dx = A[3 * v] / D[v] - P[3 * v], dy = A[3 * v + 1] / D[v] - P[3 * v + 1], dz = A[3 * v + 2] / D[v] - P[3 * v + 2], d = dx * N[3 * v] + dy * N[3 * v + 1] + dz * N[3 * v + 2];
      P[3 * v] += 0.6 * (dx - d * N[3 * v]); P[3 * v + 1] += 0.6 * (dy - d * N[3 * v + 1]); P[3 * v + 2] += 0.6 * (dz - d * N[3 * v + 2]);
    }
    proj(2);
  }
  // unfold any triangle that ended up facing the wrong way
  if (project) for (let r = 0; r < 6; r++) {
    const bad = new Set(), nb = new Map();
    for (const q of Q) for (const [a, b, c] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]], [q[1], q[2], q[3]], [q[0], q[1], q[3]]]) {
      const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2], vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1e-9;
      if ((x * (N[3 * a] + N[3 * b] + N[3 * c]) + y * (N[3 * a + 1] + N[3 * b + 1] + N[3 * c + 1]) + z * (N[3 * a + 2] + N[3 * b + 2] + N[3 * c + 2])) / l < 0.5) { for (const v of q) bad.add(v); break; }
    }
    if (!bad.size) break;
    for (const q of Q) for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) & 3]; if (bad.has(a)) { if (!nb.has(a)) nb.set(a, []); nb.get(a).push(b); } if (bad.has(b)) { if (!nb.has(b)) nb.set(b, []); nb.get(b).push(a); } }
    const mv = []; for (const [v, l] of nb) { let x = 0, y = 0, z = 0; for (const u of l) { x += P[3 * u]; y += P[3 * u + 1]; z += P[3 * u + 2]; } mv.push([v, x / l.length, y / l.length, z / l.length]); }
    for (const [v, x, y, z] of mv) { P[3 * v] = x; P[3 * v + 1] = y; P[3 * v + 2] = z; }
    for (const [v] of mv) { let x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2]; const F = f(x, y, z); grad(f, x, y, z, eps, g); const gg = g[0] ** 2 + g[1] ** 2 + g[2] ** 2 + 1e-9, t = clampAbs(F / gg, h * 0.4 / Math.sqrt(gg)); P[3 * v] = x - g[0] * t; P[3 * v + 1] = y - g[1] * t; P[3 * v + 2] = z - g[2] * t; const l = Math.sqrt(gg); N[3 * v] = g[0] / l; N[3 * v + 1] = g[1] / l; N[3 * v + 2] = g[2] / l; }
  }
  for (let v = 0; v < nv; v++) { grad(f, P[3 * v], P[3 * v + 1], P[3 * v + 2], eps, g); const l = Math.hypot(g[0], g[1], g[2]) || 1; N[3 * v] = g[0] / l; N[3 * v + 1] = g[1] / l; N[3 * v + 2] = g[2] / l; }
  const I = [], d2 = (a, b) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2;
  for (const [a, b, c, d] of Q) if (d2(a, c) <= d2(b, d)) I.push(a, b, c, a, c, d); else I.push(b, c, d, b, d, a);
  return new Mesh(P, N, I);
}

const clampAbs = (v, m) => (v > m ? m : v < -m ? -m : v);
const K = 4194304;
// Split triangles whose edges are long near a curve, so cuts are clean.
export function refine(m, near, maxLen, rounds = 2) {
  const F = m.f;
  for (let r = 0; r < rounds; r++) {
    const P = m.p, N = m.n, s = new Float64Array(m.nv).fill(NaN), sv = v => { if (s[v] !== s[v]) s[v] = Math.abs(near(P[3 * v], P[3 * v + 1], P[3 * v + 2])); return s[v]; };
    const mid = new Map(), get = (a, b) => {
      const k = a < b ? a * K + b : b * K + a; let v = mid.get(k); if (v !== undefined) return v;
      const l = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
      if (l > maxLen && Math.min(sv(a), sv(b)) < l * 0.75) {
        v = P.length / 3; for (let c = 0; c < 3; c++) P.push((P[3 * a + c] + P[3 * b + c]) / 2);
        let x = N[3 * a] + N[3 * b], y = N[3 * a + 1] + N[3 * b + 1], z = N[3 * a + 2] + N[3 * b + 2]; const q = Math.hypot(x, y, z) || 1; x /= q; y /= q; z /= q; N.push(x, y, z);
        // lift the midpoint onto the curved surface (quadratic estimate from the normals)
        const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], dz = P[3 * b + 2] - P[3 * a + 2];
        const w = ((dx * N[3 * a] + dy * N[3 * a + 1] + dz * N[3 * a + 2]) - (dx * N[3 * b] + dy * N[3 * b + 1] + dz * N[3 * b + 2])) / 8;
        if (Math.abs(w) < l * 0.15) { P[3 * v] += x * w; P[3 * v + 1] += y * w; P[3 * v + 2] += z * w; } if (F) exact(F, P, N, v);
      } else v = -1;
      mid.set(k, v); return v;
    };
    const I = [], T = m.i; let ch = false;
    for (let q = 0; q < T.length; q += 3) {
      const a = T[q], b = T[q + 1], c = T[q + 2], x = get(a, b), y = get(b, c), z = get(c, a), n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) { I.push(a, b, c); continue; } ch = true;
      if (n === 3) I.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (n === 1) { if (x >= 0) I.push(a, x, c, x, b, c); else if (y >= 0) I.push(a, b, y, a, y, c); else I.push(a, b, z, z, b, c); }
      else { if (x < 0) I.push(a, b, y, a, y, z, z, y, c); else if (y < 0) I.push(b, c, z, b, z, x, x, z, a); else I.push(c, a, x, c, x, y, y, x, b); }
    }
    m = new Mesh(P, N, I); if (!ch) break;
  }
  if (F) m.f = F; return m;
}

// Cut along fn = 0. Returns [inside (fn<0), outside], each with .rim: edges that lie on the cut.
export function cut(m, fn, { snap = 0.28 } = {}) {
  const F = m.f; m = m.clone(); if (F) m.f = F; const P = m.p, N = m.n, T = m.i, nv = m.nv, s = new Array(nv);
  let any = 0; for (let v = 0; v < nv; v++) { s[v] = fn(P[3 * v], P[3 * v + 1], P[3 * v + 2]); any |= s[v] < 0 ? 1 : 2; }
  if (any === 1) { m.rim = []; const e = new Mesh(); e.rim = []; return [m, e]; } if (any === 2) { m.rim = []; const e = new Mesh(); e.rim = []; return [e, m]; }
  if (snap) {
    const el = new Float64Array(nv).fill(1e9), hit = new Uint8Array(nv);
    for (let q = 0; q < T.length; q += 3) for (let e = 0; e < 3; e++) { const a = T[q + e], b = T[q + (e + 1) % 3]; if ((s[a] < 0) !== (s[b] < 0)) hit[a] = hit[b] = 1; const l = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]); if (l < el[a]) el[a] = l; if (l < el[b]) el[b] = l; }
    for (let v = 0; v < nv; v++) if (hit[v] && Math.abs(s[v]) < snap * el[v]) {
      const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2], e = 0.4; let gx = (fn(x + e, y, z) - s[v]) / e, gy = (fn(x, y + e, z) - s[v]) / e, gz = (fn(x, y, z + e) - s[v]) / e;
      const d = gx * N[3 * v] + gy * N[3 * v + 1] + gz * N[3 * v + 2]; gx -= d * N[3 * v]; gy -= d * N[3 * v + 1]; gz -= d * N[3 * v + 2];
      const gg = gx * gx + gy * gy + gz * gz; if (gg < 0.04) continue; const t = s[v] / gg; if (Math.abs(t) * Math.sqrt(gg) > 0.45 * el[v]) continue;
      P[3 * v] -= gx * t; P[3 * v + 1] -= gy * t; P[3 * v + 2] -= gz * t; s[v] = 0; if (F) exact(F, P, N, v);
    }
  }
  const E = new Map(), mid = (a, b) => {
    const k = a < b ? a * K + b : b * K + a; let v = E.get(k); if (v !== undefined) return v;
    const t = s[a] / (s[a] - s[b]); v = P.length / 3; for (let c = 0; c < 3; c++) P.push(P[3 * a + c] + (P[3 * b + c] - P[3 * a + c]) * t);
    const x = N[3 * a] + (N[3 * b] - N[3 * a]) * t, y = N[3 * a + 1] + (N[3 * b + 1] - N[3 * a + 1]) * t, z = N[3 * a + 2] + (N[3 * b + 2] - N[3 * a + 2]) * t, l = Math.hypot(x, y, z) || 1; N.push(x / l, y / l, z / l); if (F) exact(F, P, N, v); s.push(0); E.set(k, v); return v;
  };
  const A = [], B = [], put = (arr, l) => { for (let q = 2; q < l.length; q++) arr.push(l[0], l[q - 1], l[q]); };
  for (let q = 0; q < T.length; q += 3) {
    const t = [T[q], T[q + 1], T[q + 2]], z0 = t.map(v => s[v]); const mn = Math.min(...z0), mx = Math.max(...z0);
    if (mx <= 0 && mn < 0) { A.push(...t); continue; } if (mn >= 0) { B.push(...t); continue; }
    const a = [], b = []; for (let e = 0; e < 3; e++) { const u = t[e], w = t[(e + 1) % 3], x = s[u], y = s[w]; if (x <= 0) a.push(u); if (x >= 0) b.push(u); if ((x < 0 && y > 0) || (x > 0 && y < 0)) { const v = mid(u, w); a.push(v); b.push(v); } }
    if (a.length === 4 && s[a[0]] === 0 && 0) a.reverse(); put(A, a); put(B, b);
  }
  const fin = idx => {
    const cnt = new Map(); for (let q = 0; q < idx.length; q += 3) for (let e = 0; e < 3; e++) { const a = idx[q + e], b = idx[q + (e + 1) % 3]; if (s[a] === 0 && s[b] === 0) { const k = a < b ? a * K + b : b * K + a; cnt.set(k, cnt.has(k) ? null : [a, b]); } }
    const o = new Mesh(P, N, idx), map = new Map(), p = [], n = []; let c = 0; const re = v => { let w = map.get(v); if (w === undefined) { w = c++; map.set(v, w); p.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); n.push(N[3 * v], N[3 * v + 1], N[3 * v + 2]); } return w; };
    o.i = idx.map(re); o.p = p; o.n = n; o.rim = []; for (const e of cnt.values()) if (e) o.rim.push([re(e[0]), re(e[1])]); if (F) o.f = F; return o;
  };
  return [fin(A), fin(B)];
}
export const inside = (m, fn, o) => cut(m, fn, o)[0];
export const outside = (m, fn, o) => cut(m, fn, o)[1];

// Keep the part where lo < fn < hi (works for bands thinner than a triangle).
export const band = (m, fn, lo, hi) => { const a = cut(m, (x, y, z) => fn(x, y, z) - hi)[0]; return a.nt ? cut(a, (x, y, z) => lo - fn(x, y, z))[0] : a; };

// All open edges of a mesh.
export function openEdges(m) {
  const cnt = new Map(); for (let q = 0; q < m.i.length; q += 3) for (let e = 0; e < 3; e++) { const a = m.i[q + e], b = m.i[q + (e + 1) % 3], k = a < b ? a * K + b : b * K + a; cnt.set(k, cnt.has(k) ? null : [a, b]); }
  return [...cnt.values()].filter(Boolean);
}
// Turn-in along an edge list: a rounded lip going inwards by depth.
export function flange(m, edges, depth, { round = 2, lean = 0 } = {}) {
  const D = typeof depth === 'function' ? depth : () => depth, RR = typeof round === 'function' ? round : () => round;
  const P = m.p, N = m.n, T = new Map(), o = new Mesh();
  for (const [a, b] of edges) {
    const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], dz = P[3 * b + 2] - P[3 * a + 2];
    for (const v of [a, b]) { const nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2], t = T.get(v) || [0, 0, 0]; t[0] += dy * nz - dz * ny; t[1] += dz * nx - dx * nz; t[2] += dx * ny - dy * nx; T.set(v, t); }
  }
  const id = new Map();
  for (const [v, t] of T) {
    const l = Math.hypot(...t) || 1, x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2], a = N[3 * v], b = N[3 * v + 1], c = N[3 * v + 2], tx = t[0] / l, ty = t[1] / l, tz = t[2] / l;
    id.set(v, o.nv); const depth = D(x, y, z), round = RR(x, y, z), r = round * 0.29, q = 0.7071;
    o.p.push(x, y, z, x - a * r + tx * r * 1.4, y - b * r + ty * r * 1.4, z - c * r + tz * r * 1.4, x - a * round + tx * round * 0.62, y - b * round + ty * round * 0.62, z - c * round + tz * round * 0.62, x - a * depth + tx * lean, y - b * depth + ty * lean, z - c * depth + tz * lean);
    o.n.push(a, b, c, a * q + tx * q, b * q + ty * q, c * q + tz * q, tx, ty, tz, tx, ty, tz);
  }
  for (const [a, b] of edges) { const u = id.get(a), v = id.get(b); for (let r = 0; r < 3; r++) o.i.push(v + r, u + r, u + r + 1, v + r, u + r + 1, v + r + 1); }
  return o;
}
// Give a patch thickness. up/down are offsets along the normal.
export function shell(m, up, down, { side = true } = {}) {
  const o = m.clone(), n = m.nv; for (let q = 0; q < m.p.length; q++) o.p[q] = m.p[q] + m.n[q] * up;
  const bk = m.clone(); for (let q = 0; q < m.p.length; q++) bk.p[q] = m.p[q] + m.n[q] * down; bk.flip();
  const out = merge([o, bk]);
  if (side) {
    const e = openEdges(m), P = m.p, N = m.n;
    for (const [a, b] of e) {
      const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], dz = P[3 * b + 2] - P[3 * a + 2], nx = N[3 * a], ny = N[3 * a + 1], nz = N[3 * a + 2];
      let tx = dy * nz - dz * ny, ty = dz * nx - dx * nz, tz = dx * ny - dy * nx; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const s = out.nv; for (const [v, w] of [[a, up], [b, up], [b, down], [a, down]]) { out.p.push(P[3 * v] + N[3 * v] * w, P[3 * v + 1] + N[3 * v + 1] * w, P[3 * v + 2] + N[3 * v + 2] * w); out.n.push(tx, ty, tz); }
      out.i.push(s + 1, s, s + 3, s + 1, s + 3, s + 2);
    }
  }
  return out;
}
export const offset = (m, d) => { const o = m.clone(); for (let q = 0; q < m.p.length; q++) o.p[q] = m.p[q] + m.n[q] * d; return o; };
// Flat grid patch over a function: P(u,v) -> [x,y,z]; normals from differences.
export function patch(fn, u0, u1, nu, v0, v1, nv, { flip = false } = {}) {
  const m = new Mesh(), e = 1e-3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv, p = fn(u, v), du = (u1 - u0) * e, dv = (v1 - v0) * e, a = fn(u + du, v), a0 = fn(u - du, v), b = fn(u, v + dv), b0 = fn(u, v - dv);
    const A = [a[0] - a0[0], a[1] - a0[1], a[2] - a0[2]], B = [b[0] - b0[0], b[1] - b0[1], b[2] - b0[2]]; let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l * (flip ? -1 : 1)); m.p.push(...p); m.n.push(...n);
  }
  const w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i + j * w, b = a + 1, c = b + w, d = a + w; if (flip) m.i.push(a, c, b, a, d, c); else m.i.push(a, b, c, a, c, d); }
  return m;
}
// Lathe around the z axis: profile [[r,z],...], smooth normals unless crease flag.
export function lathe(prof, seg = 96, { a0 = 0, a1 = Math.PI * 2 } = {}) {
  const m = new Mesh(), rows = [];
  for (let k = 0; k + 1 < prof.length; k++) { const p = prof[k], q = prof[k + 1]; let nr = q[1] - p[1], nz = -(q[0] - p[0]); const l = Math.hypot(nr, nz) || 1; rows.push([p, q, nr / l, nz / l]); }
  const nrm = (k, end) => { const r = rows[k]; const o = rows[end ? k + 1 : k - 1]; if (!o) return [r[2], r[3]]; const d = r[2] * o[2] + r[3] * o[3]; if (d < 0.72) return [r[2], r[3]]; const x = r[2] + o[2], y = r[3] + o[3], l = Math.hypot(x, y); return [x / l, y / l]; };
  rows.forEach((r, k) => {
    const b = m.nv, n0 = nrm(k, 0), n1 = nrm(k, 1);
    for (let s = 0; s <= seg; s++) { const t = a0 + (a1 - a0) * s / seg, c = Math.cos(t), i = Math.sin(t); m.p.push(r[0][0] * c, r[0][0] * i, r[0][1], r[1][0] * c, r[1][0] * i, r[1][1]); m.n.push(n0[0] * c, n0[0] * i, n0[1], n1[0] * c, n1[0] * i, n1[1]); }
    for (let s = 0; s < seg; s++) { const a = b + 2 * s; m.i.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  });
  return m;
}
// Sweep a closed 2D section along a path of points (z-up frame kept steady).
export function tube(path, r, { seg = 10, closed = false, up = [0, 1, 0], section = null } = {}) {
  const m = new Mesh(), n = path.length;
  for (let k = 0; k < n; k++) {
    const a = path[closed ? (k - 1 + n) % n : Math.max(k - 1, 0)], b = path[closed ? (k + 1) % n : Math.min(k + 1, n - 1)]; let T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...T) || 1; T = T.map(x => x / l);
    let S = [T[1] * up[2] - T[2] * up[1], T[2] * up[0] - T[0] * up[2], T[0] * up[1] - T[1] * up[0]]; const sl = Math.hypot(...S) || 1; S = S.map(x => x / sl); const U = [S[1] * T[2] - S[2] * T[1], S[2] * T[0] - S[0] * T[2], S[0] * T[1] - S[1] * T[0]];
    const R = typeof r === 'function' ? r(k / (n - 1)) : r;
    for (let s = 0; s < seg; s++) { const t = s / seg * Math.PI * 2; let c = Math.cos(t), i = Math.sin(t), cx = c * R, cy = i * R; if (section) { [cx, cy] = section(t, k / (n - 1)); } const nl = Math.hypot(c, i); m.p.push(path[k][0] + S[0] * cx + U[0] * cy, path[k][1] + S[1] * cx + U[1] * cy, path[k][2] + S[2] * cx + U[2] * cy); m.n.push((S[0] * c + U[0] * i) / nl, (S[1] * c + U[1] * i) / nl, (S[2] * c + U[2] * i) / nl); }
  }
  const K2 = closed ? n : n - 1; for (let k = 0; k < K2; k++) for (let s = 0; s < seg; s++) { const a = k * seg + s, b = k * seg + (s + 1) % seg, c = ((k + 1) % n) * seg + (s + 1) % seg, d = ((k + 1) % n) * seg + s; m.i.push(a, c, b, a, d, c); }
  return m;
}
// Recompute smooth normals from faces (area weighted), splitting is not done.
export function autoNormals(m) {
  const n = new Float64Array(m.p.length), P = m.p; for (let q = 0; q < m.i.length; q += 3) { const [a, b, c] = [m.i[q] * 3, m.i[q + 1] * 3, m.i[q + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const v of [a, b, c]) { n[v] += x; n[v + 1] += y; n[v + 2] += z; } }
  m.n = Array.from(n); for (let q = 0; q < m.n.length; q += 3) { const l = Math.hypot(m.n[q], m.n[q + 1], m.n[q + 2]) || 1; m.n[q] /= l; m.n[q + 1] /= l; m.n[q + 2] /= l; } return m;
}

// Dual contouring: like nets, but keeps sharp edges sharp and gives every face its own clean normal.
export function dc(f, lo, hi, h, { L = 1.6, eps = 0.5, crease = 0.9, lam = 0.03 } = {}) {
  const S = 4, nx = Math.ceil((hi[0] - lo[0]) / h / S) * S, ny = Math.ceil((hi[1] - lo[1]) / h / S) * S, nz = Math.ceil((hi[2] - lo[2]) / h / S) * S;
  const sx = nx + 1, sy = ny + 1, sz = nz + 1, V = new Float32Array(sx * sy * sz).fill(NaN), C = new Int32Array(nx * ny * nz).fill(-1);
  const val = (i, j, k) => { const q = i + sx * (j + sy * k); let v = V[q]; if (v !== v) { v = Math.fround(f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)); if (v === 0) v = 1e-7; V[q] = v; } return v; };
  const X = [new Int32Array(sx * sy * sz).fill(-1), new Int32Array(sx * sy * sz).fill(-1), new Int32Array(sx * sy * sz).fill(-1)], XP = [], g = [0, 0, 0];
  const cross = (i, j, k, ax) => { // point and normal where edge meets the surface
    const id = i + sx * (j + sy * k); let r = X[ax][id]; if (r >= 0) return r;
    let a = val(i, j, k), b = ax === 0 ? val(i + 1, j, k) : ax === 1 ? val(i, j + 1, k) : val(i, j, k + 1), t0 = 0, t1 = 1; const p = [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h], q = p.slice(); let t = a / (a - b);
    for (let n = 0; n < 4; n++) { q[ax] = p[ax] + t * h; const v = f(q[0], q[1], q[2]); if (Math.abs(v) < 0.02) break; if ((v < 0) === (a < 0)) { t0 = t; a = v; } else { t1 = t; b = v; } t = t0 + (t1 - t0) * clampAbs(a / (a - b), 1); if (t - t0 < 0.05 * (t1 - t0) || t1 - t < 0.05 * (t1 - t0)) t = (t0 + t1) / 2; }
    q[ax] = p[ax] + t * h; grad(f, q[0], q[1], q[2], eps, g); const l = Math.hypot(...g) || 1; r = XP.length / 6; XP.push(q[0], q[1], q[2], g[0] / l, g[1] / l, g[2] / l); X[ax][id] = r; return r;
  };
  const P = [], VN = [], sharp = [], cells = [], thr = S * h * 0.866 * L;
  const doCell = (i, j, k) => {
    const c = i + nx * (j + ny * k); if (C[c] !== -1) return;
    const v = [val(i, j, k), val(i + 1, j, k), val(i, j + 1, k), val(i + 1, j + 1, k), val(i, j, k + 1), val(i + 1, j, k + 1), val(i, j + 1, k + 1), val(i + 1, j + 1, k + 1)];
    let m = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) m |= 1 << q; if (m === 0 || m === 255) { C[c] = -2; return; }
    const xs = []; for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) if (!(a & (1 << b)) && (v[a] < 0) !== (v[a | (1 << b)] < 0)) xs.push(cross(i + (a & 1), j + ((a >> 1) & 1), k + ((a >> 2) & 1), b));
    let cx = 0, cy = 0, cz = 0, nx0 = 0, ny0 = 0, nz0 = 0; for (const x of xs) { cx += XP[6 * x]; cy += XP[6 * x + 1]; cz += XP[6 * x + 2]; nx0 += XP[6 * x + 3]; ny0 += XP[6 * x + 4]; nz0 += XP[6 * x + 5]; } const n = xs.length; cx /= n; cy /= n; cz /= n;
    let a00 = lam * n, a11 = lam * n, a22 = lam * n, a01 = 0, a02 = 0, a12 = 0, b0 = 0, b1 = 0, b2 = 0, md = 1;
    for (const x of xs) { const A = XP[6 * x + 3], B = XP[6 * x + 4], D = XP[6 * x + 5], e = A * (XP[6 * x] - cx) + B * (XP[6 * x + 1] - cy) + D * (XP[6 * x + 2] - cz); a00 += A * A; a11 += B * B; a22 += D * D; a01 += A * B; a02 += A * D; a12 += B * D; b0 += A * e; b1 += B * e; b2 += D * e; for (const y of xs) { const d = A * XP[6 * y + 3] + B * XP[6 * y + 4] + D * XP[6 * y + 5]; if (d < md) md = d; } }
    const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11, det = a00 * c00 + a01 * c01 + a02 * c02 || 1e-9;
    let x = (c00 * b0 + c01 * b1 + c02 * b2) / det, y = (c01 * b0 + (a00 * a22 - a02 * a02) * b1 + (a01 * a02 - a00 * a12) * b2) / det, z = (c02 * b0 + (a01 * a02 - a00 * a12) * b1 + (a00 * a11 - a01 * a01) * b2) / det;
    const X0 = lo[0] + i * h, Y0 = lo[1] + j * h, Z0 = lo[2] + k * h, mg = 0.12 * h, cl = (w, o) => Math.min(Math.max(w, o - mg), o + h + mg);
    C[c] = cells.length / 3; cells.push(i, j, k); P.push(cl(cx + x, X0), cl(cy + y, Y0), cl(cz + z, Z0)); const l = Math.hypot(nx0, ny0, nz0) || 1; VN.push(nx0 / l, ny0 / l, nz0 / l); sharp.push(md < crease);
  };
  for (let K = 0; K < nz; K += S) for (let J = 0; J < ny; J += S) for (let I = 0; I < nx; I += S) { let mn = 1e9, sg = 0; for (let q = 0; q < 8; q++) { const v = val(I + (q & 1) * S, J + ((q >> 1) & 1) * S, K + ((q >> 2) & 1) * S); mn = Math.min(mn, Math.abs(v)); sg |= v < 0 ? 1 : 2; } if (sg !== 3 && mn > thr) continue; for (let k = K; k < K + S; k++) for (let j = J; j < J + S; j++) for (let i = I; i < I + S; i++) doCell(i, j, k); }
  const Q = [], cid = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1; const c = i + nx * (j + ny * k); if (C[c] === -1) doCell(i, j, k); return C[c]; };
  for (let c = 0; c < cells.length / 3; c++) {
    const i = cells[3 * c], j = cells[3 * c + 1], k = cells[3 * c + 2], a = val(i, j, k) < 0;
    if (a !== (val(i + 1, j, k) < 0)) { const q = [cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    if (a !== (val(i, j + 1, k) < 0)) { const q = [cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    if (a !== (val(i, j, k + 1) < 0)) { const q = [cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k)]; if (Math.min(...q) >= 0) Q.push(a ? q : q.reverse()); }
    const v7 = val(i + 1, j + 1, k + 1) < 0;
    if (v7 !== (val(i, j + 1, k + 1) < 0)) { cid(i, j + 1, k); cid(i, j, k + 1); cid(i, j + 1, k + 1); }
    if (v7 !== (val(i + 1, j, k + 1) < 0)) { cid(i + 1, j, k); cid(i, j, k + 1); cid(i + 1, j, k + 1); }
    if (v7 !== (val(i + 1, j + 1, k) < 0)) { cid(i + 1, j, k); cid(i, j + 1, k); cid(i + 1, j + 1, k); }
  }
  // triangles; sharp corners get split normals
  const o = new Mesh(), weld = new Map(), fn = (a, b, c) => { const u = [P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1], P[3 * b + 2] - P[3 * a + 2]], w = [P[3 * c] - P[3 * a], P[3 * c + 1] - P[3 * a + 1], P[3 * c + 2] - P[3 * a + 2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1e-9; return [n[0] / l, n[1] / l, n[2] / l, l]; };
  const gc = (a, b, c) => { const x = (P[3 * a] + P[3 * b] + P[3 * c]) / 3, y = (P[3 * a + 1] + P[3 * b + 1] + P[3 * c + 1]) / 3, z = (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3; const r = grad(f, x, y, z, eps, [0, 0, 0]), l = Math.hypot(...r) || 1; return [r[0] / l, r[1] / l, r[2] / l]; };
  const vert = (v, n) => { const key = v + ':' + Math.round(n[0] * 40) + ',' + Math.round(n[1] * 40) + ',' + Math.round(n[2] * 40); let w = weld.get(key); if (w === undefined) { w = o.nv; weld.set(key, w); o.p.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); o.n.push(...n); } return w; };
  const tri = (a, b, c) => {
    const F = fn(a, b, c); if (F[3] < 1e-3) return; const any = sharp[a] || sharp[b] || sharp[c]; let G = null; if (any) { G = gc(a, b, c); if (G[0] * F[0] + G[1] * F[1] + G[2] * F[2] < 0.6) G = F; }
    const cv = v => { if (!sharp[v]) { const n = [VN[3 * v], VN[3 * v + 1], VN[3 * v + 2]]; return vert(v, n); } const x = (P[3 * a] + P[3 * b] + P[3 * c]) / 3, y = (P[3 * a + 1] + P[3 * b + 1] + P[3 * c + 1]) / 3, z = (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3; const r = grad(f, P[3 * v] + (x - P[3 * v]) * 0.3, P[3 * v + 1] + (y - P[3 * v + 1]) * 0.3, P[3 * v + 2] + (z - P[3 * v + 2]) * 0.3, eps, [0, 0, 0]), l = Math.hypot(...r) || 1; let n = [r[0] / l, r[1] / l, r[2] / l]; if (n[0] * G[0] + n[1] * G[1] + n[2] * G[2] < 0.8) n = G.slice(0, 3); return vert(v, n); };
    o.i.push(cv(a), cv(b), cv(c));
  };
  for (const [a, b, c, d] of Q) {
    let alt = (P[3 * a] - P[3 * c]) ** 2 + (P[3 * a + 1] - P[3 * c + 1]) ** 2 + (P[3 * a + 2] - P[3 * c + 2]) ** 2 > (P[3 * b] - P[3 * d]) ** 2 + (P[3 * b + 1] - P[3 * d + 1]) ** 2 + (P[3 * b + 2] - P[3 * d + 2]) ** 2;
    if (sharp[a] || sharp[b] || sharp[c] || sharp[d]) { const sc = (x, y, z) => { const F = fn(x, y, z), G = gc(x, y, z); return F[0] * G[0] + F[1] * G[1] + F[2] * G[2]; }; const s1 = Math.min(sc(a, b, c), sc(a, c, d)), s2 = Math.min(sc(b, c, d), sc(b, d, a)); if (Math.abs(s1 - s2) > 0.02) alt = s2 > s1; }
    if (alt) { tri(b, c, d); tri(b, d, a); } else { tri(a, b, c); tri(a, c, d); }
  }
  return o;
}
