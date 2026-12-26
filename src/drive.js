// The drive: a tunnel of light in the colour of the car. The car stands still, the tunnel runs past it.
// Speed follows src/pace.js. Lamps stand 9 m apart and smear into lines before they could flicker faster than three times a second.
import * as THREE from 'three';
import { U, GLSL, MIRROR, lite } from './studio.js';
import { fitPace } from './pace.js';
import { clamp, mix, ss, damp } from './motion.js';

const GAP = 9, ZF = -7.2, ZN = 11.5, TOP = 5.2, FAR = 150, KMH = 3.6;
// how far things smear, in metres each way, at a speed in m/s
export const smear = v => 0.004 + (GAP / 2) * Math.pow(v / 30.5, 2.2);

async function digits(family = 'Archivo Variable') {
  const w = 330, h = 420, c = document.createElement('canvas'); c.width = w * 10; c.height = h; const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, h); x.fillStyle = '#fff'; x.textAlign = 'center'; const f = s => `expanded 800 ${s}px "${family}"`; await document.fonts.load(f(100), '0123456789').catch(() => {});
  x.font = f(400); const m = x.measureText('8'), k = h * 0.94 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), s = 400 * k; x.font = f(s); const q = x.measureText('8'), y = (h + q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2, wide = Math.max(...[...'0123456789'].map(d => x.measureText(d).width)), sx = Math.min(1, (w - 14) / wide);
  for (let i = 0; i < 10; i++) { x.save(); x.translate(w * (i + 0.5), y); x.scale(sx, 1); x.fillText(String(i), 0, 0); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.userData = { cw: w / h }; return t;
}

function tunnel(S, tex) {
  const u = { ...S.F, uDigT: { value: tex }, uDig: { value: new THREE.Vector4(0, 0, 0, 1) }, uDigAt: { value: new THREE.Vector4(0, 0.62, 2.7, 1) }, uDist: { value: 0 }, uSm: { value: 0.01 }, uEdgeOn: { value: -FAR }, uPow: { value: 1 }, uBeam: { value: 1 }, uTail: { value: 0.3 }, uNose: { value: 2.3 } };
  const P = [], N = [], I = [], face = (a, b, n) => { const o = P.length / 3; for (const [z, y] of [a, b]) for (const x of [-FAR, 0, FAR]) { P.push(x, y, z); N.push(...n); } I.push(o, o + 1, o + 4, o, o + 4, o + 3, o + 1, o + 2, o + 5, o + 1, o + 5, o + 4); };
  face([ZF, 0], [ZN, 0], [0, 1, 0]); face([ZF, TOP], [ZF, 0], [0, 0, 1]); face([ZN, 0], [ZN, TOP], [0, 0, -1]); face([ZN, TOP], [ZF, TOP], [0, -1, 0]); for (const e of [-1, 1]) { const o = P.length / 3; for (const [y, z] of [[0, ZF], [0, ZN], [TOP, ZN], [TOP, ZF]]) { P.push(e * FAR, y, z); N.push(-e, 0, 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({ uniforms: u, defines: { TAPS: lite.on ? 6 : 12 }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vWp, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWp = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: /* glsl */`${GLSL}
    varying vec3 vWp, vN; uniform sampler2D uRefl, uDigT; uniform vec2 uRs; uniform mat4 uRm; uniform vec3 uFloor, uWall, uGlow, uDeep, uText; uniform float uJit, uDist, uSm, uEdgeOn, uPow, uBeam, uTail, uNose; uniform vec4 uDig, uDigAt;
    float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    // lamps smeared by a soft window: densest in the middle, and perfectly even once it is as wide as the gap between two lamps
    float cdf(float t) { t = clamp(t, -1.0, 1.0); return 0.5 + 0.5 * t + sin(3.14159265 * t) * 0.15915494; }
    float soft(float x, float w, float s, float b) { float B = clamp(2.0 * b, 0.002, s), d = x - s * floor(x / s + 0.5), c = 0.0; for (int i = -1; i <= 1; i++) { float q = d + float(i) * s; c += cdf((q + w) / B) - cdf((q - w) / B); } return c; }
    // fine marks on a surface, drawn out into streaks by the speed
    float streaks(float x, float y, float px) { float s = 0.0; for (int i = 0; i < 2; i++) { float w = i == 0 ? 0.030 : 0.105, k = floor(y / w), h = h12(vec2(k, 3.0 + float(i) * 7.0)), g = h12(vec2(k, 23.0)), show = 1.0 - smoothstep(0.30, 0.90, px / w); s += (h - 0.5) * show * (i == 0 ? 0.55 : 0.45) * smoothstep(0.02, 1.6, uSm) + (soft(x + h * 71.0, 0.2 + 0.5 * g, 7.0 + 9.0 * h, uSm + 0.7) - (0.4 + g) / (7.0 + 9.0 * h)) * show * 0.5 * (0.12 + 0.88 * smoothstep(0.05, 1.0, uSm)); } return s; }
    float line(float x, float c, float h, float px) { return clamp(h / max(px, h), 0.0, 1.0) * smoothstep(max(h, px) + px, max(h, px) - px, abs(x - c)); }
    float number(vec2 p, float px) { p -= uDigAt.xy; float H = uDigAt.z, w = H * ${(330 / 420).toFixed(4)}, x = p.x / w + 0.5 * uDig.w, i = floor(x), y = p.y / H; if (x < 0.0 || x >= uDig.w || y < 0.0 || y > 1.0) return 0.0; float d = i < 0.5 ? uDig.x : i < 1.5 ? uDig.y : uDig.z; return textureLod(uDigT, vec2((d + fract(x)) / 10.0, y), max(0.0, log2(px / H * 420.0))).r; }
    vec3 wall(vec3 p, float px, float nums) {
      float y = p.y - uPlane, on = (1.0 - smoothstep(uEdgeOn - 4.0, uEdgeOn, p.x)) * uPow, b = uSm + px, far = exp(-abs(p.x) * 0.016);
      vec3 c = mix(uDeep * 0.30, uWall * 0.34, exp(-(y - 1.7) * (y - 1.7) * 0.13)) * (0.18 + 0.82 * far); c *= 1.0 + 0.75 * streaks(p.x - uDist, y, fwidth(y));
      c += uGlow * 0.30 * soft(p.x - uDist, 0.9, ${GAP}.0, b + 1.6) * 2.2 * far * smoothstep(5.2, 2.0, y); // light the lamps throw on the wall
      c *= 1.0 - 0.5 * clamp(soft(p.x - uDist + 2.25, 0.014, 4.5, b), 0.0, 1.0); c *= 1.0 - 0.35 * line(y, 3.55, 0.010, fwidth(y));
      if (nums > 0.0) { float t = number(p.xy, px); c = mix(c, uText * 0.86, t * nums * uDigAt.w); }
      float slot = clamp(soft(p.x - uDist, 0.055, ${GAP}.0, b), 0.0, 1.0) * smoothstep(0.30, 0.36, y) * smoothstep(4.36, 4.30, y);
      c += (uGlow + 0.25) * slot * 7.0; c += (uGlow + 0.18) * 2.4 * (line(y, 0.16, 0.022, fwidth(y)) + line(y, 4.62, 0.030, fwidth(y))) * (0.35 + 0.65 * far);
      return c * on + uDeep * 0.012; }
    void main() {
      vec3 n = normalize(vN), v = normalize(cameraPosition - vWp), c; float px = fwidth(vWp.x) * 0.7, on = (1.0 - smoothstep(uEdgeOn - 4.0, uEdgeOn, vWp.x)) * uPow;
      if (n.y > 0.5) {
        if (uMir < 0.0) discard;
        float pz = fwidth(vWp.z), far = exp(-abs(vWp.x) * 0.02); vec3 dif = uFloor * (0.035 + studioSoft(vWp, vec3(0.0, 1.0, 0.0)) * 0.42) * far * on; float b = uSm + px, go = smoothstep(0.05, 1.0, uSm);
        // rough asphalt drawn out into streaks
        float s = 0.0; for (int i = 0; i < 2; i++) { float w = i == 0 ? 0.05 : 0.19, k = floor(vWp.z / w), h = h12(vec2(k, 5.0 + float(i) * 9.0)), h2 = h12(vec2(k, 11.0)), L = 0.25 + 1.1 * h, G = 5.0 + 8.0 * h2; s += (soft(vWp.x - uDist + h * 57.0, L, G, uSm + 0.7) - 2.0 * L / G) * (1.0 - smoothstep(0.35, 1.1, pz / w)) * (i == 0 ? 0.9 : 0.6) * (0.10 + 0.90 * go); s += (h - 0.5) * 0.5 * smoothstep(0.05, 2.0, uSm) * (1.0 - smoothstep(0.35, 1.1, pz / w)); }
        dif *= max(0.1, 1.0 + s); float paint = line(vWp.z, -2.75, 0.06, pz) + line(vWp.z, 3.05, 0.06, pz); dif = mix(dif, vec3(0.34) * on * far + dif, clamp(paint, 0.0, 1.0) * clamp(bars(vWp.x - uDist, 1.7, ${GAP}.0, b), 0.0, 1.0));
        // headlamps ahead of the car, red behind it
        float ah = -vWp.x - uNose, bh = vWp.x - uNose; if (uBeam > 0.0 && ah > 0.0) { float w = 0.42 + ah * 0.15; for (int q = -1; q <= 1; q += 2) { float z = (vWp.z - float(q) * 0.66) / w; dif += vec3(1.0, 0.97, 0.92) * uBeam * 0.55 * exp(-z * z) * smoothstep(0.35, 3.0, ah) * exp(-ah * 0.085) * (1.0 + 0.5 * s); } } dif += vec3(1.0, 0.03, 0.01) * uTail * 0.42 * smoothstep(-0.7, 1.1, bh) * exp(-max(bh, 0.0) * 0.8 - vWp.z * vWp.z * 0.5);
        vec4 q = uRm * vec4(vWp.x, uPlane, vWp.z, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; float dist = distance(cameraPosition, vWp), ha = textureLod(uRefl, uv, 3.0).a, blur = clamp(ha * 0.036 + 0.004, 0.0, 0.13) / dist * 3.4; vec3 m = vec3(0.0); float ang = h12(gl_FragCoord.xy + uJit) * 6.283, lod = log2(max(1.0, blur / uRs.y * 0.42));
        for (int i = 0; i < TAPS; i++) { float f = (float(i) + 0.5) / float(TAPS), a = ang + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a) * 1.7) * sqrt(f) * blur * vec2(uRs.x / uRs.y, 1.0); m += min(textureLod(uRefl, uv + o, lod).rgb, vec3(3.0)); } m /= float(TAPS);
        float F = 0.08 + 0.80 * pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0); c = mix(dif, m, F);
      } else if (n.y < -0.5) { float far = exp(-abs(vWp.x) * 0.014); c = uDeep * 0.16 * on * far + ((uGlow + 0.30) * 5.5 * clamp(soft(vWp.x - uDist, 0.11, ${GAP}.0, uSm + px), 0.0, 1.0) * line(vWp.z, 0.0, 3.2, fwidth(vWp.z)) + (uGlow + 0.18) * 2.2 * (line(vWp.z, -3.9, 0.03, fwidth(vWp.z)) + line(vWp.z, 5.2, 0.03, fwidth(vWp.z)))) * on * (0.25 + 0.75 * far); }
      else if (abs(n.x) < 0.5) c = wall(vWp, px, n.z > 0.5 ? 1.0 : 0.0);
      // far away the tunnel dissolves into lit haze
      float hz = abs(n.x) > 0.5 ? 1.0 : 1.0 - exp(-vWp.x * vWp.x * 0.00021); c = mix(c, (uWall * 0.30 + uGlow * 0.42) * uPow * (vWp.x < 0.0 ? smoothstep(-120.0, -60.0, uEdgeOn) : smoothstep(30.0, 140.0, uEdgeOn)), hz);
      gl_FragColor = vec4(min(c, vec3(6.0)), 1.0); ${MIRROR}
    }` });
  const t = new THREE.Mesh(g, m); t.frustumCulled = false; t.renderOrder = 3; t.visible = false; S.scene.add(t); return { t, u };
}

// Where the camera stands. The nose points to the left (-x); eye and look are metres from the middle of the car.
export const CAMS = { side: 'Side', front: 'Front', wheel: 'Wheel', back: 'Behind' };
const camera = (k, a, car) => { const t = a < 1.05, h = car.info, L = h.L / 4750, x = h.hubF[0] / 1000 + car.off, w = h.W / 2000; switch (k) {
  case 'front': return { eye: [-7.3, 0.52, 2.45], look: [-0.2, 0.70, 0.15], hw: (t ? 1.75 : 2.75) * L, sh: t ? [-0.07, -0.15] : [-0.13, 0.04] };
  case 'wheel': return { eye: [x - 1.7, 0.50, w + 2.7], look: [x + 0.12, h.rF / 1000 + 0.10, w - 0.1], hw: t ? 0.80 : 1.15, sh: [0, t ? -0.16 : 0.05] };
  case 'back': return { eye: [8.0, 1.30, 1.95], look: [-1.2, 0.78, 0.05], hw: (t ? 1.95 : 3.3) * L, sh: t ? [0.07, -0.15] : [0, 0.04] };
  default: return { eye: [-2.7, 0.98, 8.4], look: [0, t ? 0.62 : 0.74, 0], hw: t ? 2.75 * L : Math.max(3.6, 3.75 * L), sh: [0, t ? -0.06 : 0.03] }; } };

export async function makeDrive(S) {
  const tex = await digits(), T = tunnel(S, tex), u = T.u, D = { on: false, v: 0, a: 0, dist: 0, gas: 0, brake: 0, throttle: 0, run: null, t100: 0, t200: 0, best: 0, clock: 0, cam: 'side', from: null, k: 1, pitch: 0, dip: 0, heat: 0, edge: -FAR, shake: 0, pow: 1, mesh: T.t }, paces = {};
  D.pace = d => paces[d.id] ||= fitPace(d.pace);
  D.reset = () => { Object.assign(D, { v: 0, a: 0, gas: 0, brake: 0, throttle: 0, run: null, t100: 0, t200: 0, clock: 0, pitch: 0, dip: 0, heat: 0, topped: false }); };
  // one step of the drive. Runs in real time up to 200 km/h; from there the last stretch to top speed goes by up to 2.5 times faster
  D.step = (dt, d) => {
    const P = D.pace(d), v0 = D.v; D.throttle = damp(D.throttle, D.gas && !D.brake ? 1 : 0, D.gas ? 14 : 6, dt);
    if (D.gas && !D.brake) {
      if (v0 < 0.15 && !D.run) { D.run = true; D.clock = 0; D.t100 = D.t200 = 0; }
      const h = dt * mix(1, 2.5, ss(200 / KMH, 240 / KMH, v0)), n = 4; for (let i = 0; i < n; i++) D.v += P.f(Math.max(D.v, 0.02)) * h / n; if (D.v > P.vm * 0.992) D.v = P.vm; D.a = damp(D.a, (D.v - v0) / dt, 12, dt);
      if (D.run) { const at = m => D.clock + dt * (m - v0) / Math.max(1e-6, D.v - v0); if (!D.t100 && D.v >= 100 / KMH) D.t100 = at(100 / KMH); if (!D.t200 && D.v >= 200 / KMH) D.t200 = at(200 / KMH); D.clock += dt; } D.topped = D.v >= P.vm;
    } else { const b = D.brake ? 10.5 : 1.1 + 0.00055 * v0 * v0; D.v = Math.max(0, v0 - b * dt); D.a = damp(D.a, D.v > 0 ? -b : 0, 12, dt); D.topped = false; if (v0 > 0.5) D.run = false; if (D.v === 0) D.run = null; if (D.brake) D.heat = Math.min(1, D.heat + v0 * dt * 0.010); }
    D.heat *= Math.exp(-dt * (0.16 + D.v * 0.004)); D.dist += D.v * dt; D.pitch = damp(D.pitch, clamp(D.a, -11, 12) * 0.0011, 5, dt); D.dip = damp(D.dip, clamp(Math.abs(D.a), 0, 11) * 0.0007, 5, dt);
  };
  D.pose = (a, car, calm) => { const now = camera(D.cam, a, car), s = calm ? 0 : clamp(D.v / 80), q = (x, y, k) => x.map((v, i) => mix(v, y[i], k)); let p = now; if (D.k < 1 && D.from) { const f = D.from, k = D.k; p = { eye: q(f.eye, now.eye, k), look: q(f.look, now.look, k), hw: Math.exp(mix(Math.log(f.hw), Math.log(now.hw), k)), sh: q(f.sh, now.sh, k) }; const r = Math.hypot(p.eye[0], p.eye[2]), r2 = mix(Math.hypot(f.eye[0], f.eye[2]), Math.hypot(now.eye[0], now.eye[2]), k); if (r > 0.1) { p.eye[0] *= r2 / r; p.eye[2] = Math.min(p.eye[2] * r2 / r, ZN - 1.2); } } else p = { eye: [...now.eye], look: [...now.look], hw: now.hw, sh: [...now.sh] }; D.last = { eye: [...p.eye], look: [...p.look], hw: p.hw, sh: [...p.sh] };
    const g = calm ? 0 : clamp(D.a / 12, -1, 1), sh = D.cam === 'wheel' ? 0.35 : 1; p.hw *= 1 + 0.13 * s * sh; p.look[0] += (0.34 * g + 0.10 * s) * sh; p.eye[0] += (0.34 * g + 0.10 * s) * sh; const n = s * s * 0.010 * sh, t = D.shake; p.look[1] += n * (Math.sin(t * 31.7) + Math.sin(t * 47.3 + 1)); p.look[0] += n * Math.sin(t * 39.1 + 2); p.eye[1] += n * 0.5 * Math.sin(t * 27.9); return { yaw: 0, ...p }; };
  D.view = k => { if (k === D.cam) return false; D.from = D.last; D.cam = k; D.k = 0; return true; };
  // hand this frame's values to the shaders
  D.show = (dt, car, y, calm) => {
    D.shake += dt; const way = calm ? 0 : D.dist, sm = calm ? 0.004 : smear(D.v), w = GAP * Math.floor(way / GAP), // with less motion the tunnel stands still and only the numbers run
      C = S.cam, z = C.position.z; T.t.position.y = y; u.uDist.value = way % 5850; u.uSm.value = sm; u.uEdgeOn.value = D.edge; u.uPow.value = D.pow; u.uTail.value = D.brake ? 0.9 : 0.35; u.uNose.value = car.info.L / 2000; const n = Math.round(D.v * KMH), s = String(n), dg = u.uDig.value; dg.set(+s[0], +(s[1] || 0), +(s[2] || 0), s.length); const L = D.last || { eye: [0, 0, 8], look: [0, 0, 0] }, k = Math.max(0, L.eye[2]) < 4 ? 0 : 1; D.nums = damp(D.nums ?? 1, D.cam === 'side' ? 1 : 0, 6, dt); u.uDigAt.value.set(L.look[0] + (L.look[0] - L.eye[0]) * -ZF / Math.max(3, L.eye[2]), y + 1.22, 2.62, D.nums);
    U.uCeil.value.set(TOP, 0.17, GAP, -(way - w)); U.uCeilN.value.set(1, 0); U.uCeilR.value.set(3.6, -FAR, D.edge, sm); U.uBand.value.set(0.2, 4.5, 7.4, 3.4 * D.pow * clamp((D.edge + 40) / 60)); U.uPost.value.set(-(way - w), 0.16, GAP, sm); U.uPostK.value = 0.86; U.uGap.value = 0.8; U.uCeilC.value.setScalar(11 * D.pow);
  };
  D.tunnel = (on, car) => { T.t.visible = on; D.on = on; if (!on) { U.uCeil.value.set(TOP, 0.15, 2.1, 0); U.uCeilN.value.set(0, 1); U.uPostK.value = 0; U.uCeilC.value.setScalar(5.8); U.uBand.value.set(1.3, 2.9, 8.5, 0); } };
  D.lights = [0.45, 0.35, 0.0, 0.55, 0.6]; D.u = u; return D;
}
