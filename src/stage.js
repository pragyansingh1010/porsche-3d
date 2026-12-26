// The building: an upper floor for the hero, a showroom below, and a lift between them.
// Also owns the camera, floor mirror, bloom and the finishing pass.
import * as THREE from 'three';
import { U, GLSL, setPanel, MIRROR, NOCAR, EnvMap, lite, spare } from './studio.js';

export const LOW = -6.6, SLAB = 0.86, LIFT = 3.02, EDGE = 5.2;
const HF = THREE.HalfFloatType, tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag, ...extra });

const hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; }, JIT = Array.from({ length: 16 }, (_, i) => [hal(i + 1, 2), hal(i + 1, 3)]);
// How many samples per pixel this chip can draw in a format, 0 if it cannot draw it at all. Phones differ here.
function depthOf(gl, name) { const f = gl.createFramebuffer(), t = gl.createTexture(), k = gl[name]; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, k, 4, 4); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE, n = ok ? Math.max(1, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, k, gl.SAMPLES) || [])) : 0; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); while (gl.getError()); return n; }
const FR = new THREE.Frustum(), PV = new THREE.Matrix4(), BALL = new THREE.Sphere();
export class Stage {
  constructor(canvas, { ratio = Math.min(2, window.devicePixelRatio || 1), samples = 4, keep = false, compact = true } = {}) {
    this.compact = compact;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: keep });
    { const gl = r.getContext(); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); this.can = { small: compact ? depthOf(gl, 'R11F_G11F_B10F') : 0, half: depthOf(gl, 'RGBA16F') }; r.resetState(); }
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
    this.samples = samples; this.ratio = ratio; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; /* render() does it, once for the mirror and the picture */ this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120); this.mir = new THREE.PerspectiveCamera(); this.mir.matrixAutoUpdate = false; this.mir.matrixWorldAutoUpdate = false; this.cam.layers.enable(1); // layer 1: parts too small to be seen in the mirror of the floor
   
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.lift = 0; this.base = new THREE.Color(); this.expo = 1; this.bloom = 0.5; this.mirror = true; this.shift = [0, 0];
    this.room = { floor: new THREE.Color('#444'), wall: new THREE.Color('#555'), glow: new THREE.Color('#888'), deep: new THREE.Color('#111'), text: new THREE.Color('#aaa') };
    this.blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.blank.needsUpdate = true; this.build(); this.size(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  }
  size(w, h) {
    this.w = w; this.h = h; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); const W = Math.round(w * this.ratio), H = Math.round(h * this.ratio); this.W = W; this.H = H;
    for (const t of [this.main, this.refl, ...(this.mips || []), ...(this.hist || [])]) t?.dispose?.();
    const { small: sm, half } = this.can, wide = { type: half ? HF : THREE.UnsignedByteType }, small = sm ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : wide, most = Math.max(1, sm || half || 4), ms = n => Math.min(n, most) > 1 ? Math.min(n, most) : 0;
    this.main = new THREE.WebGLRenderTarget(W, H, { ...small, samples: ms(this.samples), depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.refl = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { ...wide, samples: this.compact ? 0 : ms(Math.min(4, this.samples)), depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.hist = this.samples ? null : [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { ...small, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })); this.still = 0; this.fresh = false;
    this.kind = small; this.mips = []; let a = W, b = H; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...small, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })); }
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.F.uRefl.value = this.refl.texture; this.F.uRs.value.set(1 / this.refl.width, 1 / this.refl.height);
  }
  build() {
    const col = k => ({ value: this.room[k] });
    this.F = { ...U, ...NOCAR(), uKey: { value: new THREE.Vector3(1, 0.25, 1) }, uRefl: { value: null }, uRs: { value: new THREE.Vector2() }, uRm: { value: new THREE.Matrix4() }, uFloor: col('floor'), uWall: col('wall'), uGlow: col('glow'), uDeep: col('deep'), uText: col('text'), uZones: { value: this.zones() }, uEdge: { value: 0.497 }, uJit: { value: 0 } };
    const room = (lvl, zb) => ({ ...this.F, uLvl: { value: lvl }, uHole: { value: 0 }, uMirK: { value: 1 }, uNames: { value: null }, uPos: { value: 0 }, uGp: { value: new THREE.Vector4(0, lvl + 1.7, 5.2, 3.0) }, uLit: { value: 1 }, uZb: { value: zb }, uNm: { value: new THREE.Vector4(10.8, 2.84, 0.5, 90) }, uCount: { value: 1 }, uTk: { value: 1 }, uLine: { value: 0 }, uTrack: { value: new THREE.Vector3(0, 0, 0) }, uEdge: this.F.uEdge });
    // back wall with a soft cove, floor in front
    const shell = (lvl, zb, top, uni, edge = EDGE) => {
      const R = 2.4, prof = [[edge, 0]]; prof.push([zb + R, 0]); for (let i = 1; i <= 16; i++) { const a = i / 16 * Math.PI / 2; prof.push([zb + R - R * Math.sin(a), R - R * Math.cos(a)]); } prof.push([zb, top]);
      const P = [], N = [], I = [], X = 26; prof.forEach(([z, y], i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy); for (const x of [-X, X]) { P.push(x, lvl + y, z); N.push(0, i < 2 ? 1 : -dz / l, i < 2 ? 0 : dy / l); } if (i) { const q = 2 * i; I.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return new THREE.Mesh(g, this.roomMat(uni));
    };
    this.upU = room(0, -7.2); this.loU = room(LOW, -13.5); this.up = shell(0, -7.2, 14, this.upU); this.lo = shell(LOW, -13.5, -LOW - SLAB, this.loU, 15); this.upU.uHole.value = this.loU.uHole.value = LIFT + 0.012; this.loTall = shell(LOW, -13.5, 26, this.loU, 15); this.loTall.visible = false; this.scene.add(this.up, this.lo, this.loTall);
    // lift platform
    this.dU = { ...room(0, -7.2), uHole: { value: -1 }, uLine: { value: 1 } }; const g = new THREE.CircleGeometry(LIFT, 128); g.rotateX(-Math.PI / 2); this.disc = new THREE.Mesh(g, this.roomMat(this.dU)); this.scene.add(this.disc);
    this.shaftK = { value: 1 }; this.back = 1; const darkM = k => new THREE.ShaderMaterial({ uniforms: { ...this.F, uK: k }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vWp, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWp = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `${GLSL} varying vec3 vWp, vN; uniform vec3 uDeep; uniform float uK; void main() { vec3 n = normalize(vN); vec3 v = normalize(vWp - cameraPosition); if (dot(n, v) > 0.0) n = -n; vec3 c = uDeep * 0.55 + uDeep * studioSoft(vWp, n) * 1.4 + studio(vWp, reflect(v, n), 0.35) * 0.05; gl_FragColor = vec4(c * uK, 1.0); }` }), dark = darkM({ value: 1 });
    const ring = new THREE.CylinderGeometry(LIFT, LIFT, 0.16, 128, 1, true); this.rim = new THREE.Mesh(ring, dark); this.scene.add(this.rim); this.glowM = new THREE.MeshBasicMaterial({ color: '#fff' }); const gl = new THREE.CylinderGeometry(LIFT + 0.004, LIFT + 0.004, 0.02, 128, 1, true); this.ringL = new THREE.Mesh(gl, this.glowM); this.scene.add(this.ringL);
    this.post = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 8, 48, 1, true), dark); this.post2 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 3, 48, 1, true), dark); this.scene.add(this.post, this.post2);
    // slab between the floors, seen as a cut-away
    const sg = new THREE.PlaneGeometry(52, SLAB, 1, 1); this.slabU = { ...this.F, uMap: { value: null }, uW: { value: 9 }, uTa: { value: 1 } }; this.slab = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: this.slabU, vertexShader: 'varying vec3 vWp; varying vec2 vUv; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWp = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `uniform sampler2D uMap; uniform vec3 uDeep, uText, uGlow; uniform float uW, uTa; varying vec3 vWp; varying vec2 vUv; void main() { vec3 c = uDeep * mix(0.42, 0.8, vUv.y) * exp(-vWp.x * vWp.x * 0.010); c += uGlow * 0.55 * (smoothstep(0.985, 0.995, vUv.y)); vec2 q = vec2(vWp.x / uW + 0.5, vUv.y); if (q.x > 0.0 && q.x < 1.0) { float a = texture2D(uMap, q).a; c = mix(c, uText, a * 0.95 * uTa); } gl_FragColor = vec4(c, 1.0); }` })); this.slab.position.set(0, -SLAB / 2, EDGE); this.scene.add(this.slab);
    const cg = new THREE.PlaneGeometry(52, 20); cg.rotateX(Math.PI / 2); this.ceilU = { ...this.F, uHole: { value: LIFT + 0.02 }, uOn: { value: 0 }, uK: this.shaftK }; this.ceil = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: this.ceilU, side: THREE.DoubleSide, vertexShader: 'varying vec3 vWp; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `uniform vec3 uDeep, uWall; uniform vec4 uCeil; uniform float uHole, uOn, uK; varying vec3 vWp; void main() { float r = length(vWp.xz); if (r < uHole) discard; vec3 c = uDeep * 0.6 * uK * exp(-dot(vWp.xz, vWp.xz) * 0.006); float a = abs(fract((vWp.z + uCeil.w) / uCeil.z) - 0.5) * uCeil.z; float bar = smoothstep(uCeil.y + 0.012, uCeil.y, a) * step(vWp.z, 3.6) * step(-10.5, vWp.z) * smoothstep(uHole + 0.25, uHole + 0.3, r); c += vec3(1.0, 0.96, 0.92) * bar * 2.6 * uOn; gl_FragColor = vec4(c, 1.0); }` })); this.ceil.position.set(0, -SLAB, EDGE - 10); this.scene.add(this.ceil);
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(LIFT + 0.02, LIFT + 0.02, SLAB, 128, 1, true), darkM(this.shaftK)); this.shaft.position.y = -SLAB / 2; this.scene.add(this.shaft);
    [this.up, this.lo, this.loTall, this.disc, this.slab, this.ceil, this.shaft].forEach(o => { o.renderOrder = 3; }); // cars first, so the room is not drawn where a car hides it
    this.noMirror = [this.disc, this.rim, this.ringL, this.post, this.post2, this.slab, this.ceil, this.shaft];
    // finishing
    // without multisampling, neighbouring frames are shifted by part of a pixel and blended: many samples over time instead of many at once
    this.pMix = pass('varying vec2 vUv; uniform sampler2D t, p; uniform vec2 px; uniform float k, cl; vec3 tm(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); } void main() { vec3 c = tm(texture2D(t, vUv).rgb); if (k < 0.999) { vec3 h = tm(texture2D(p, vUv).rgb); if (cl > 0.0) { vec3 lo = c, hi = c; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; vec3 s = tm(texture2D(t, vUv + vec2(x, y) * px).rgb); lo = min(lo, s); hi = max(hi, s); } h = mix(h, clamp(h, lo, hi), cl); } c = mix(h, c, k); } gl_FragColor = vec4(c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b))), 1.0); }', { t: { value: null }, p: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 }, cl: { value: 0 } });
    this.pDown = pass('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float knee; void main() { vec3 c = vec3(0.0); float w = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 s = texture2D(t, vUv + vec2(x, y) * px * 1.2).rgb; float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); if (knee > 0.0) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(knee, knee * 2.6, l); k /= 1.0 + l * 0.35; } c += s * k; w += k; } gl_FragColor = vec4(c / w, 1.0); }', { t: { value: null }, px: { value: new THREE.Vector2() }, knee: { value: 0 } });
    this.pUp = pass('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = texture2D(t, vUv).rgb * 4.0; c += (texture2D(t, vUv + vec2(px.x, 0.0)).rgb + texture2D(t, vUv - vec2(px.x, 0.0)).rgb + texture2D(t, vUv + vec2(0.0, px.y)).rgb + texture2D(t, vUv - vec2(0.0, px.y)).rgb) * 2.0; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 16.0 * k, 1.0); }', { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.pOut = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t, b; uniform float bloom, expo, seed, fade, soft; uniform vec2 res;
      vec3 neutral(vec3 c) { float s = 0.76, d = 0.15; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float q = 1.0 - s; float n = 1.0 - q * q / (p + q - s); c *= n / p; float g = 1.0 - 1.0 / (d * (p - n) + 1.0); return mix(c, vec3(n), g); }
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ya(vec2 u) { vec3 s = texture2D(t, u).rgb; float l = dot(s, vec3(0.35, 0.55, 0.10)) * expo; return sqrt(l / (0.6 + l)); }
      // light edge smoothing for slower graphics chips, in place of multisampling
      vec3 smoothed(vec2 u) { vec2 p = 1.0 / res; float m = ya(u), a = ya(u + p * vec2(-1.0, 1.0)), b_ = ya(u + p), c = ya(u - p), d = ya(u + p * vec2(1.0, -1.0)); float lo = min(m, min(min(a, b_), min(c, d))), hi = max(m, max(max(a, b_), max(c, d))); vec3 mid = texture2D(t, u).rgb; if (hi - lo < max(0.035, hi * 0.09)) return mid;
        vec2 dir = vec2(-((a + b_) - (c + d)), (a + c) - (b_ + d)); float red = max((a + b_ + c + d) * 0.03125, 0.0078125); dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * p; vec3 A = 0.5 * (min(texture2D(t, u + dir * -0.16667).rgb, vec3(4.0)) + min(texture2D(t, u + dir * 0.16667).rgb, vec3(4.0))), B = A * 0.5 + 0.25 * (min(texture2D(t, u + dir * -0.5).rgb, vec3(4.0)) + min(texture2D(t, u + dir * 0.5).rgb, vec3(4.0))); float lb = dot(B, vec3(0.35, 0.55, 0.10)) * expo; lb = sqrt(lb / (0.6 + lb)); return lb < lo || lb > hi ? A : B; }
      void main() { vec3 c = texture2D(t, vUv).rgb; if (soft > 0.0) c = mix(c, smoothed(vUv), soft); c += texture2D(b, vUv).rgb * bloom; vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42; c = neutral(c * expo * fade); c = max(c, 0.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.10); float n = h(gl_FragCoord.xy + seed * 61.7) + h(gl_FragCoord.xy + 19.3 + seed * 17.1) - 1.0; c += n * mix(0.012, 0.006, l); gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, b: { value: null }, bloom: { value: 0.5 }, expo: { value: 1 }, seed: { value: 0 }, fade: { value: 1 }, soft: { value: 0 }, res: { value: new THREE.Vector2() } });
  }
  // one column per car: floor, wall, glow, deep, text
  zones(n = 6) { const t = this.zt = new THREE.DataTexture(new Float32Array(n * 5 * 4).fill(1), n, 5, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }
  setZone(i, z) { const d = this.zt.image.data, n = this.zt.image.width; ['floor', 'wall', 'glow', 'deep', 'text'].forEach((k, r) => { const o = 4 * (r * n + i); d[o] = z[k].r; d[o + 1] = z[k].g; d[o + 2] = z[k].b; if (!r) d[o + 3] = z.amb; }); this.zt.needsUpdate = true; }
  roomMat(u) {
    return new THREE.ShaderMaterial({ uniforms: u, defines: { TAPS: lite.on ? 6 : 12 }, vertexShader: 'varying vec3 vWp, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWp = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: /* glsl */`${GLSL}
      varying vec3 vWp, vN; uniform sampler2D uRefl, uNames; uniform vec2 uRs; uniform mat4 uRm; uniform sampler2D uZones; uniform vec3 uTrack; uniform float uJit, uEdge, uLvl, uHole, uMirK, uPos, uLit, uZb, uCount, uTk, uLine; uniform vec4 uGp, uNm;
      float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 zn(float k, int r) { return texelFetch(uZones, ivec2(int(mod(k + 60.0, uCount)), r), 0).rgb; }
      // every car owns a stretch of wall and floor in its own colour
      vec3 zone(float x, int r) { float s = (x - uGp.x) / uNm.w + uPos, k = floor(s + 0.5), f = s - k, w = 0.5 * smoothstep(uEdge, 0.5, abs(f)); return mix(zn(k, r), zn(k + sign(f), r), w); }
      vec3 wallAt(vec3 p, float nk) {
        vec3 uWall = zone(p.x, 1), uGlow = zone(p.x, 2), uDeep = zone(p.x, 3), uText = zone(p.x, 4);
        vec2 g = (p.xy - uGp.xy) / uGp.zw; float a = exp(-dot(g, g)); float up = (p.y - uLvl);
        vec3 c = mix(uDeep, uWall, exp(-abs(p.x - uGp.x) * 0.10) * (0.35 + 0.65 * exp(-up * 0.22))); c = mix(c, uGlow, a * 0.62);
        // names printed on the wall, spaced out so they travel with the cars
        float s = (p.x - uGp.x) / uNm.w + uPos, k = floor(s + 0.5), x = (s - k) * uNm.w / uNm.x + 0.5, y = (up - uNm.z) / uNm.y;
        if (x > 0.0 && x < 1.0 && y > -${TAIL} && y < 1.0) { float row = mod(k + 60.0, uCount); float t = texture2D(uNames, vec2(x, 1.0 - (row + (1.0 - y) / ${(1 + TAIL).toFixed(3)}) / uCount)).r; c = mix(c, uText * (0.55 + 0.6 * a) , t * uTk * nk * (1.0 - smoothstep(0.62, 0.96, abs(k - uPos)))); }
        return c * uLit; }
      void main() {
        vec3 n = normalize(vN); float r = length(vWp.xz); if (uMir < 0.0 && (n.y > 0.9995 || vWp.y < uPlane - 0.001)) discard;
        if (n.y > 0.999 && r < uHole) discard;
        vec3 v = normalize(cameraPosition - vWp); vec3 c;
        float flat_ = smoothstep(0.90, 1.0, n.y), away = smoothstep(uZb + 6.4, uZb + 1.0, vWp.z);
        c = wallAt(vWp, 1.0);
        if (flat_ > 0.0 && uMir > 0.0) {
          float sa = (vWp.x - uGp.x) / uNm.w + uPos, amb = texelFetch(uZones, ivec2(int(mod(floor(sa + 0.5) + 60.0, uCount)), 0), 0).a; vec3 dif = zone(vWp.x, 0) * (amb + studioSoft(vWp, vec3(0.0, 1.0, 0.0)) * 0.95 * (1.0 - 0.45 * smoothstep(0.3, 0.6, amb))) * uLit * exp(-vWp.x * vWp.x * mix(0.004, 0.0008, smoothstep(0.3, 0.6, amb)));
          vec4 q = uRm * vec4(vWp.x, uPlane, vWp.z, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; float dist = distance(cameraPosition, vWp);
          float ha = textureLod(uRefl, uv, 3.0).a; float blur = clamp(ha * 0.030 + 0.0015, 0.0, 0.09) / dist * 3.2; vec3 m = vec3(0.0); float ang = h12(gl_FragCoord.xy + uJit) * 6.283, w = 0.0; float lod = log2(max(1.0, blur / uRs.y * 0.42));
          for (int i = 0; i < TAPS; i++) { float f = (float(i) + 0.5) / float(TAPS), a = ang + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * sqrt(f) * blur * vec2(uRs.x / uRs.y, 1.0); m += min(textureLod(uRefl, uv + o, lod).rgb, vec3(3.0)); w += 1.0; } m /= w;
          float co = clamp(v.y, 0.0, 1.0), F = 0.10 + 0.82 * pow(1.0 - co, 4.0);
          vec3 fl = mix(dif, m, F * uMirK) ; if (uMirK < 1.0) fl = mix(mix(dif, wallAt(vec3(vWp.x * 0.7, uLvl + 0.8, uZb), 0.0), F * 0.8), fl, uMirK);
          c = mix(fl, c, away * 0.0 + (1.0 - flat_));
          if (uTrack.z > 0.0) { vec2 e = vec2(vWp.x / uTrack.x, (vWp.z + uTrack.y) / uTrack.y); float g = 2.0 * length(vec2(e.x / uTrack.x, e.y / uTrack.y)), q2 = abs(dot(e, e) - 1.0) / max(g, 1e-4), fw = fwidth(q2) + 1e-4; c *= 1.0 - 0.34 * uTrack.z * smoothstep(0.012 + fw, 0.012, q2) * clamp(0.05 / fw, 0.0, 1.0); }
          if (uLine > 0.0) { float e = ${LIFT.toFixed(3)} - r, wl = max(0.012, fwidth(r) * 1.6); c *= 1.0 - 0.75 * clamp(0.020 / wl, 0.0, 1.0) * smoothstep(wl, wl * 0.33, e); }
        }
        gl_FragColor = vec4(c, 1.0); ${MIRROR}
      }` });
  }
  // on tall screens the finished showroom has no ceiling: the wall simply runs up
  hide(on) { this.gone = on; const all = [this.up, this.lo, this.loTall, this.disc, this.slab, this.ceil, this.shaft, this.rim, this.ringL, this.post, this.post2]; all.forEach(o => { o.visible = !on; }); if (!on) this.tall(this.high); this.cam.far = on ? 320 : 120; } // the drive has a room of its own
  tall(on) { this.high = on; if (this.gone) return; this.lo.visible = !on; this.loTall.visible = on; this.up.visible = this.slab.visible = this.ceil.visible = this.shaft.visible = !on; }
  // panels follow the platform the car stands on
  lights(list) { list.forEach((p, i) => { setPanel(i, [p.c[0], p.c[1] + this.lift, p.c[2]], p.u, p.v, p.col || '#fff', p.k); }); }
  setLift(y) { this.lift = y; const d = this.disc; d.position.y = y; this.rim.position.y = y - 0.081; this.ringL.position.y = y - 0.10; this.post.position.y = y - 4.16; this.post2.position.y = y - 5.6; const up = 1 - THREE.MathUtils.smoothstep(Math.abs(y), 0.0, 0.25), lo = 1 - THREE.MathUtils.smoothstep(Math.abs(y - LOW), 0.0, 0.35); this.upU.uMirK.value = up; this.loU.uMirK.value = lo; this.dU.uGp.value.y = y + 1.7; this.dU.uLvl.value = y; const z = THREE.MathUtils.lerp(-7.2, -13.5, THREE.MathUtils.clamp(y / LOW, 0, 1)); this.dU.uZb.value = z; }
  // every shader program at once: the browser spreads them over the processor, and the page stays alive meanwhile
  async ready(o = this.scene) {
    const r = this.r, was = r.getRenderTarget(), flat = (...m) => { const g = new THREE.Group(); for (const q of m) g.add(new THREE.Mesh(this.quad.geometry, q)); return g; }, all = [];
    try { r.setRenderTarget(this.main); all.push(r.compileAsync(o, this.cam, this.scene)); if (o === this.scene) { all.push(r.compileAsync(flat(this.pDown, this.pUp, this.pMix), this.qc)); r.setRenderTarget(null); all.push(r.compileAsync(flat(this.pOut), this.qc)); } } catch { /* then it happens while drawing */ }
    r.setRenderTarget(was); await Promise.race([Promise.all(all).catch(() => {}), new Promise(d => setTimeout(d, 20000))]);
  }
  // the small picture of the surroundings that the lighter mode uses, made ready before it is needed
  near() { this.env ||= new EnvMap(this.kind); const r = this.r; r.setRenderTarget(this.env.t); r.compile(new THREE.Mesh(this.quad.geometry, this.env.m), this.qc); r.setRenderTarget(null); }
  render(time = 0) {
    const r = this.r, c = this.cam, S = this.scene; r.info.reset(); spare(r.info.programs); c.updateMatrixWorld(); U.uTime.value = time; U.uPlane.value = this.lift; const P = c.projectionMatrix.elements;
    // move: how far things travelled since the last frame, in pixels
    const mv = this.move = Math.max(this.moved || 0, (this.move || 0) * 0.7 - 0.01), n = this.n = ((this.n || 0) + 1) % 16; this.still = mv < 0.02 ? this.still + 1 : 0; const j = this.hist ? JIT[n] : [0, 0]; this.F.uJit.value = this.hist ? n * 7.31 : 0;
    P[8] = this.shift[0] + j[0] * 2 / this.W; P[9] = this.shift[1] + j[1] * 2 / this.H; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    // cars beside the picture cost nothing. The ball round a car is wide enough for its mirror image too
    const away = []; if (this.cars && !this.all) { FR.setFromProjectionMatrix(PV.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); for (const { root: o } of this.cars()) if (o.visible) { BALL.center.copy(o.position); BALL.radius = 3.4; if (!FR.intersectsSphere(BALL)) { o.visible = false; away.push(o); } } } S.updateMatrixWorld();
    const R = this.room, k = this.roomK ?? 1; const am = (o, c, m) => { const l = (c.r * 0.3 + c.g * 0.6 + c.b * 0.1) * 0.42; o.value.setRGB((c.r * 0.58 + l) * m, (c.g * 0.58 + l) * m, (c.b * 0.58 + l) * m); }; am(U.uFl, R.floor, 0.62 * k); am(U.uHi, R.wall, 1.0 * k); am(U.uTop, R.deep, 0.9 * k);
    if (lite.on && this.cars) { this.env ||= new EnvMap(this.kind); this.envU.value = this.env.t.texture; this.env.draw(r, this.qs, this.qc, this.quad, this.cars()); }
    if (this.mirror && c.position.y > this.lift + 0.02) {
      const m = this.mir, a = c.matrixWorld.elements, h = this.lift; m.matrixWorld.set(a[0], -a[4], a[8], a[12], -a[1], a[5], -a[9], 2 * h - a[13], a[2], -a[6], a[10], a[14], 0, 0, 0, 1); m.matrixWorldInverse.copy(m.matrixWorld).invert(); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrix.elements[9] *= -1; m.projectionMatrixInverse.copy(m.projectionMatrix).invert(); m.near = c.near; m.far = c.far; this.F.uRm.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
      const vis = this.noMirror.map(o => o.visible); this.noMirror.forEach(o => { o.visible = false; }); U.uMir.value = -1; this.F.uRefl.value = this.blank; this.onMirror?.(true); r.setRenderTarget(this.refl); r.setClearColor(this.base.copy(R.wall).lerp(R.glow, 0.4).multiplyScalar(this.back), 1); r.clear(); r.render(S, m); this.onMirror?.(false); this.F.uRefl.value = this.refl.texture; U.uMir.value = 1; this.noMirror.forEach((o, i) => { o.visible = vis[i]; });
    }
    r.setRenderTarget(this.main); r.setClearColor(0x000000, 1); r.clear(); r.render(S, c); for (const o of away) o.visible = true;
    const q = (m, t) => { this.quad.material = m; r.setRenderTarget(t); r.render(this.qs, this.qc); };
    let pic = this.main; if (this.hist) { const u = this.pMix.uniforms, [to, from] = this.hist; u.t.value = this.main.texture; u.p.value = from.texture; u.px.value.set(1 / this.W, 1 / this.H); u.k.value = this.fresh ? (this.still ? 1 / Math.min(16, this.still + 5) : Math.min(0.6, 0.12 + 0.42 * mv)) : 1; u.cl.value = this.still > 1 ? 0 : 1; q(this.pMix, to); this.hist = [from, to]; pic = to; this.fresh = true; }
    P[8] = this.shift[0]; P[9] = this.shift[1]; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    let src = pic; this.mips.forEach((t, i) => { const u = this.pDown.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.knee.value = i ? 0 : 0.95; q(this.pDown, t); src = t; });
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.pUp.uniforms, s = this.mips[i]; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.k.value = 0.86; q(this.pUp, this.mips[i - 1]); }
    const o = this.pOut.uniforms; o.t.value = pic.texture; o.b.value = this.mips[0].texture; o.bloom.value = this.bloom * 0.32; o.expo.value = this.expo; o.seed.value = Math.floor(time * 24) % 97; o.fade.value = this.fade ?? 1; o.res.value.set(this.W, this.H); o.soft.value = this.hist ? Math.min(0.85, Math.max(0, mv - 0.06) * 2.2) : 0; q(this.pOut, null);
  }
}

// Model names for the wall: one height for all, short names as wide as the typeface goes, long ones narrower so they fit.
export const NAME = 3.8, TAIL = 0.34; // width of a name panel for a height of 1, and the room under it for the tail of a y
export async function nameAtlas(names, { family = 'Archivo Variable', weight = 800, rowH = 640, most = 16384 } = {}) {
  if (Math.ceil(rowH * (1 + TAIL)) * names.length > most) rowH = Math.floor(most / names.length / (1 + TAIL) - 1); const rowW = Math.round(rowH * NAME), full = Math.ceil(rowH * (1 + TAIL)), c = document.createElement('canvas'); c.width = rowW; c.height = full * names.length; const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); const st = ['ultra-condensed', 'extra-condensed', 'condensed', 'semi-condensed', 'normal', 'semi-expanded', 'expanded']; await Promise.all(st.map(s => document.fonts.load(`${s} ${weight} 100px "${family}"`, 'Panamera 911'))).catch(() => {});
  names.forEach((n, i) => { const H = rowH * 0.955, max = rowW * 0.985; let best = null; for (const s of st) { x.font = `${s} ${weight} 400px "${family}"`; const m = x.measureText(n), k = H / x.measureText('H').actualBoundingBoxAscent, w = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * k; if (!best || w <= max) best = { s, k, w, m }; }
    const sx = Math.min(1, max / best.w); x.save(); x.font = `${best.s} ${weight} 400px "${family}"`; x.beginPath(); x.rect(0, full * i, rowW, full); x.clip(); x.translate((rowW - best.w * sx) / 2, full * i + (rowH + H) / 2); x.scale(best.k * sx, best.k); x.fillStyle = '#fff'; x.fillText(n, best.m.actualBoundingBoxLeft, 0); x.restore(); });
  const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

// The words painted on the edge of the floor slab.
export async function slabText(text, { family = 'Archivo Variable', w = 9, h = SLAB } = {}) {
  const W = 2600, H = Math.round(W * h / w), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); await document.fonts.load(`expanded 700 100px "${family}"`, text).catch(() => {});
  x.font = `expanded 700 ${Math.round(H * 0.62)}px "${family}"`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; const m = x.measureText(text); x.fillText(text, W / 2, H / 2 + m.actualBoundingBoxAscent / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
