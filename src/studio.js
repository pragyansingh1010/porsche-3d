// The light studio. Every reflection on the cars comes from these formulas instead of a picture,
// so lights stay sharp, keep the right perspective and can move while you scroll or drive.
// What a car sees: the floor (dark under itself), a horizon of light around it, rows of light tubes on the ceiling, and five soft boxes.
import * as THREE from 'three';

export const PANELS = 5, CARSN = 6; // 0-2 light the car, 3-4 are rim lights from behind
const v3 = n => Array.from({ length: n }, () => new THREE.Vector3()), v4 = n => Array.from({ length: n }, () => new THREE.Vector4());
export const U = {
  uC: { value: v3(PANELS) }, uPn: { value: v4(PANELS) }, uPu: { value: v4(PANELS) }, uPv: { value: v4(PANELS) }, uPs: { value: v3(PANELS) }, uLt: { value: v3(PANELS) },
  uFl: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uTop: { value: new THREE.Color() },
  uCeil: { value: new THREE.Vector4(5.2, 0.15, 2.1, 0) }, uCeilR: { value: new THREE.Vector4(7, -4.6, 3.6, 0) }, uCeilN: { value: new THREE.Vector2(0, 1) }, uCeilC: { value: new THREE.Color(5.8, 5.8, 5.8) },
  uBand: { value: new THREE.Vector4(1.3, 2.9, 8.5, 4.6) }, uPost: { value: new THREE.Vector4(0, 0.3, 3, 0) }, uPostK: { value: 0 }, uGap: { value: 0.35 }, uSoft: { value: new THREE.Vector3(0.06, 0.08, 0.22) },
  uMir: { value: 1 }, uPlane: { value: 0 }, uTime: { value: 0 },
};
export const NOCAR = () => ({ uBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uHalf: { value: new THREE.Vector2(-9, -9) }, uScan: { value: -99 } });
const vn = new THREE.Vector3(), vu = new THREE.Vector3(), vv = new THREE.Vector3(), vc = new THREE.Vector3(), qc = new THREE.Color();
// the soft boxes are the same for every material, so a shader program gets them once and then again only when one has moved
let moved = 0; const LISTS = new Set(['uC', 'uPn', 'uPu', 'uPv', 'uPs', 'uLt']), known = new WeakSet();
export const spare = programs => { let n = 0; for (const p of programs) if (!known.has(p) && p.isReady()) { if (++n > 3) break; /* asking a program for its inputs takes a moment */ known.add(p); for (const u of p.getUniforms().seq) if (LISTS.has(u.id)) { const send = u.setValue; let at = -1; u.setValue = (gl, v, t) => { if (at === moved) return; at = moved; send.call(u, gl, v, t); }; } } };
export const setPanel = (i, c, u, v, col, k) => { moved++; vc.set(...c); vu.set(...u); vv.set(...v); const lu = vu.length(), lv = vv.length(); vn.crossVectors(vu, vv).normalize(); vu.divideScalar(lu * lu); vv.divideScalar(lv * lv); U.uC.value[i].copy(vc); U.uPn.value[i].set(vn.x, vn.y, vn.z, vn.dot(vc)); U.uPu.value[i].set(vu.x, vu.y, vu.z, vu.dot(vc)); U.uPv.value[i].set(vv.x, vv.y, vv.z, vv.dot(vc)); U.uPs.value[i].set(1 / lu, 1 / lv, 4 * lu * lv); qc.set(col); U.uLt.value[i].set(qc.r * k, qc.g * k, qc.b * k); };

export const GLSL = /* glsl */`
uniform vec4 uPn[${PANELS}], uPu[${PANELS}], uPv[${PANELS}]; uniform vec3 uC[${PANELS}], uPs[${PANELS}], uLt[${PANELS}];
uniform vec3 uFl, uHi, uTop, uCeilC, uSoft; uniform float uMir, uPlane, uPostK, uGap; uniform vec3 uKey; // uKey: lights, rims, room
uniform vec4 uCeil, uCeilR, uBand, uPost, uBox; uniform vec2 uCeilN, uHalf;
// share of a blurred window covered by bars of half width w, one every s metres
float bars(float x, float w, float s, float b) { b = max(b, 1e-3); vec2 e = (x + vec2(-b, b)) / s, f = floor(e) * 2.0 * w + clamp(fract(e) * s - 0.5 * s + w, 0.0, 2.0 * w); return (f.y - f.x) / (2.0 * b); }
// the floor gets little light under and right beside the car
float shade(vec2 q, float b) { vec2 e = q - uBox.xy; e = vec2(uBox.z * e.x - uBox.w * e.y, uBox.w * e.x + uBox.z * e.y); vec2 a = abs(e) - uHalf; return mix(0.05, 1.0, smoothstep(-0.30 - b, 1.35 + b, length(max(a, 0.0)) + min(max(a.x, a.y), 0.0))); }
vec3 room(vec3 p, vec3 d, float r, float bl) {
  // the wall of light: a cylinder around the platform
  float R = uBand.z, A = max(dot(d.xz, d.xz), 1e-4), B = dot(p.xz, d.xz), t = (-B + sqrt(max(B * B + A * (R * R - dot(p.xz, p.xz)), 0.0))) / A; vec3 h = p + d * min(t, 60.0); float y = h.y - uPlane, s = h.z / R, b = 0.10 + bl * min(t, 60.0);
  float back = smoothstep(0.30, -0.70, s);
  vec3 c = mix(uHi, uTop, smoothstep(0.8, 7.5, y)) * mix(0.42, 1.15, back) * uKey.z * mix(0.42, 1.0, smoothstep(-0.2 - b, 1.1 + b, y));
  float m = smoothstep(uBand.x - b, uBand.x + b, y) * (1.0 - smoothstep(uBand.y - b - 1.6, uBand.y + b, y)) * mix(uGap, 1.0, smoothstep(0.985 + 0.4 * r, 0.76 - 0.4 * r, s)) * smoothstep(-0.80 - 0.4 * r, -0.12, s);
  if (uPostK > 0.0) m *= mix(1.0, bars(h.x + uPost.x, uPost.y, uPost.z, b + uPost.w) * 1.6, uPostK);
  c += uBand.w * uKey.x * m * mix(1.0, 0.62, smoothstep(uBand.x, uBand.y, y));
  // the floor
  float k = 0.012 + 0.75 * r; if (d.y < k) { float f = (uPlane - p.y) / min(d.y, -0.015); vec2 q = p.xz + d.xz * f; vec3 fl = uFl * uKey.z * shade(q, bl * f) * mix(0.30, 1.0, exp(-dot(q, q) * 0.012)); c = mix(fl, c, smoothstep(-k, k, d.y)); }
  return c;
}
vec3 studio(vec3 p, vec3 d, float r) {
  float bl = 0.012 + 0.10 * r + 1.9 * r * r + 0.75 * length(fwidth(d)); vec3 c = room(p, d, r, bl); // on tight curves one pixel sees a wide part of the room: blur instead of flicker
  if (d.y > 0.03) { float t = (uPlane + uCeil.x - p.y) / d.y, b = bl * t; vec2 q = p.xz + d.xz * t; float n = dot(q, uCeilN), l = dot(q, vec2(-uCeilN.y, uCeilN.x));
    c += uCeilC * uKey.x * bars(n + uCeil.w, uCeil.y, uCeil.z, b + uCeilR.w) * (1.0 - smoothstep(uCeilR.x - b - 0.2, uCeilR.x + b + 0.2, abs(l))) * smoothstep(uCeilR.y - b, uCeilR.y + b, n) * (1.0 - smoothstep(uCeilR.z - b, uCeilR.z + b, n)) * smoothstep(0.03, 0.10, d.y) * mix(1.0, exp(-n * n * 0.0012), uPostK); }
  for (int i = 0; i < ${PANELS}; i++) {
    vec3 n = uPn[i].xyz; float dn = dot(d, n), t = (uPn[i].w - dot(p, n)) / (abs(dn) < 1e-5 ? 1e-5 : dn); if (t <= 0.0) continue;
    vec3 h = p + d * t; float x = abs(dot(h, uPu[i].xyz) - uPu[i].w), y = abs(dot(h, uPv[i].xyz) - uPv[i].w), s = bl * t, a = s * uPs[i].x, b = s * uPs[i].y; if (x > 1.0 + a || y > 1.0 + b) continue;
    float m = (1.0 - smoothstep(1.0 - a, 1.0 + a, x)) * (1.0 - smoothstep(1.0 - b, 1.0 + b, y)) / ((1.0 + 0.55 * a * a) * (1.0 + 0.55 * b * b)), g = 1.0 - 0.62 * smoothstep(0.0, 1.0, x) - 0.25 * smoothstep(0.1, 1.0, y);
    c += uLt[i] * (i < 3 ? uKey.x : uKey.y) * m * mix(g, 0.7, clamp(r * 2.0, 0.0, 1.0));
  }
  return c;
}
vec3 studioSoft(vec3 p, vec3 n) {
  vec3 c = mix(uFl * 0.75 * mix(1.0, shade(p.xz + n.xz * 0.5, 0.4), smoothstep(1.6, 0.2, p.y - uPlane)), (uHi + uTop) * 0.5, n.y * 0.5 + 0.5) * uKey.z;
  c += (uCeilC * uSoft.x * (0.42 + 0.58 * n.y) * step(-0.72, n.y) + uBand.w * uSoft.y * (1.0 - 0.55 * n.y * n.y) * (0.72 + 0.28 * n.z)) * uKey.x;
  for (int i = 0; i < ${PANELS}; i++) {
    vec3 l = uC[i] - p; float d2 = dot(l, l), A = uPs[i].z; l *= inversesqrt(d2);
    c += uLt[i] * uSoft.z * (i < 3 ? uKey.x : uKey.y) * A * (max(dot(n, l) + 0.22, 0.0) / 1.22) * (0.35 + 0.65 * abs(dot(l, uPn[i].xyz))) / (3.1416 * d2 + A);
  }
  return c;
}
#ifdef LITE
// slower chips read soft reflections from a small picture of the room, drawn once per frame for every car (see EnvMap)
uniform sampler2D uEnv; uniform float uEnvI;
vec3 envAt(vec3 d, float k) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 q = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0); return texture2D(uEnv, (vec2(k, uEnvI) + 0.5 + q * ${(0.5 * 30 / 32).toFixed(5)}) / vec2(2.0, ${CARSN}.0)).rgb; }
#endif
`;

// three.js asks these two chunks for its surroundings: answer with the studio.
THREE.ShaderChunk.envmap_physical_pars_fragment = /* glsl */`
${GLSL}
varying vec3 vWp;
#ifdef TURNED
varying vec3 vRad;
#endif
vec3 getIBLIrradiance(const in vec3 normal) {
  vec3 n = transformNormalByInverseViewMatrix(normal, viewMatrix);
#ifdef LITE
  return PI * envAt(n, 0.0);
#else
  return PI * studioSoft(vWp, n);
#endif
}
vec3 getIBLRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  vec3 c = vec3(0.0);
#ifdef TURNED
  // metal turned on a lathe: tiny grooves run round the centre and pull every light into a fan
  vec3 q = normalize(vRad + vec3(1e-6));
#ifdef LITE
  for (int i = -1; i <= 1; i++) c += envAt(transformDirectionByInverseViewMatrix(reflect(-viewDir, normalize(normal + q * float(i) * 1.6 * TURNED)), viewMatrix), 1.0); c *= 0.3333;
#else
  for (int i = -2; i <= 2; i++) c += studio(vWp, transformDirectionByInverseViewMatrix(reflect(-viewDir, normalize(normal + q * float(i) * TURNED)), viewMatrix), roughness); c *= 0.2;
#endif
#else
  vec3 r = reflect(-viewDir, normal); r = transformDirectionByInverseViewMatrix(normalize(mix(r, normal, roughness * roughness * roughness)), viewMatrix);
#ifdef LITE
  if (roughness > 0.23) c = envAt(r, 1.0); else
#endif
  c = studio(vWp, r, roughness);
#endif
  return c;
}`;
THREE.ShaderChunk.lights_fragment_maps = /* glsl */`
#if defined( RE_IndirectDiffuse )
  irradiance += getIBLIrradiance( geometryNormal );
#endif
#if defined( RE_IndirectSpecular )
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
  #endif
#endif`;

// The small picture of the room: one row per car, left the light that falls on a surface, right a soft reflection (roughness 0.42).
export const lite = { on: false };
export class EnvMap {
  constructor(type) {
    this.t = new THREE.WebGLRenderTarget(64, 32 * CARSN, { ...type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.at = Array.from({ length: CARSN }, () => new THREE.Vector3(0, -50, 0)); this.key = Array.from({ length: CARSN }, () => new THREE.Vector3(1, 1, 1)); this.box = Array.from({ length: CARSN }, () => new THREE.Vector4(0, 0, 1, 0)); this.half = Array.from({ length: CARSN }, () => new THREE.Vector2(2, 0.8));
    this.m = new THREE.ShaderMaterial({ uniforms: { ...U, uAt: { value: this.at }, uKeyA: { value: this.key }, uBoxA: { value: this.box }, uHalfA: { value: this.half } }, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform vec3 uAt[${CARSN}], uKeyA[${CARSN}]; uniform vec4 uBoxA[${CARSN}]; uniform vec2 uHalfA[${CARSN}];\n${GLSL.replace('uniform vec3 uKey;', 'vec3 uKey;').replace('uPost, uBox;', 'uPost; vec4 uBox;').replace('uCeilN, uHalf;', 'uCeilN; vec2 uHalf;').replace('+ 0.75 * length(fwidth(d))', '')}
      void main() { ivec2 c = ivec2(gl_FragCoord.xy) / 32; vec2 q = (mod(gl_FragCoord.xy, 32.0) - 16.0) / 15.0; if (abs(q.x) > 1.0) q = vec2(sign(q.x) * 2.0 - q.x, -q.y); if (abs(q.y) > 1.0) q = vec2(-q.x, sign(q.y) * 2.0 - q.y); vec3 d = vec3(q.x, 1.0 - abs(q.x) - abs(q.y), q.y); if (d.y < 0.0) d.xz = (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0); d = normalize(d);
        uKey = uKeyA[c.y]; uBox = uBoxA[c.y]; uHalf = uHalfA[c.y]; vec3 p = uAt[c.y]; if (p.y < -40.0) { gl_FragColor = vec4(0.0); return; } gl_FragColor = vec4(c.x == 0 ? studioSoft(p, d) : studio(p + d * vec3(1.2, 0.3, 0.8), d, 0.42), 1.0); }` });
  }
  // cars: the ones on show
  draw(r, scene, cam, quad, cars) { for (let i = 0; i < CARSN; i++) this.at[i].y = -50; for (const c of cars) { const i = c.envI.value; if (!c.root.visible) continue; this.at[i].set(c.box.x, c.root.position.y + 0.62, c.box.y); this.key[i].copy(c.key); this.box[i].copy(c.box); this.half[i].copy(c.half); } quad.material = this.m; r.setRenderTarget(this.t); r.render(scene, cam); }
}

const NOISE = /* glsl */`
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec2 cell(vec3 x) { vec3 i = floor(x), f = fract(x); float a = 9.0, b = 9.0; for (int q = 0; q < 27; q++) { vec3 g = vec3(q % 3, (q / 3) % 3, q / 9) - 1.0; vec3 o = vec3(h13(i + g), h13(i + g + 17.1), h13(i + g + 41.7)); vec3 r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(vec2(a, b)); }
`;
// height of a mirrored point goes into alpha, so the floor knows how much to blur it
export const MIRROR = 'if (uMir < 0.0) gl_FragColor.a = max(vWp.y - uPlane, 0.0);';

export const SCAN = 'if ((vWp.x - uBox.x) * uBox.z - (vWp.z - uBox.y) * uBox.w < uScan) discard;';

// Add baked light, world position and surface texture to a physical material.
export function dress(mat, { grain = '', pre = '', light = '', body = '', cab = false, vary = '', vert = '', turned = 0, tint = '', solid = false, cut = '', after = '' } = {}) {
  if (lite.on) mat.defines.LITE = ''; if (cab) pre += 'uniform float uCab; uniform vec2 uDash; uniform vec3 uAmbC;'; if (turned) { mat.defines.TURNED = turned.toFixed(3); vert += 'vRad = normalMatrix * vec3(position.xy, 0.0);'; }
  if (!solid) pre += 'uniform float uScan;';
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.u || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLight; varying float vLight; varying vec3 vWp; varying vec3 vOp;' + (turned ? ' varying vec3 vRad;' : '') + (vary && ` attribute float aEdge; ${vary}`)).replace('#include <project_vertex>', '#include <project_vertex>\n' + vert + '\nvLight = aLight; vOp = position;\n#ifdef USE_INSTANCING\nvWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vLight; varying vec3 vOp; ${vary}\n${NOISE}\n${pre}`)
      .replace('#include <clipping_planes_fragment>', (solid ? '' : SCAN) + cut)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${tint}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${grain}`)
      .replace('#include <aomap_fragment>', `
        float li = clamp(vLight, 0.0, 1.0); ${light} li = li * li * (1.6 - 0.6 * li);
        reflectedLight.indirectDiffuse *= li; ${cab ? `{ vec3 wn = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix), wv = transformDirectionByInverseViewMatrix(geometryViewDir, viewMatrix); mat2 cr = mat2(uBox.z, uBox.w, -uBox.w, uBox.z); vec3 cn = vec3(cr * wn.xz, wn.y).xzy, cv = vec3(cr * wv.xz, wv.y).xzy;
          vec3 l1 = vec3(-0.58, 0.81, 0.0), l2 = vec3(0.30, 0.50, 0.81), l3 = vec3(0.30, 0.50, -0.81); float o = 0.16 + 0.84 * vLight, w1 = clamp(dot(cn, l1) * 0.62 + 0.38, 0.0, 1.0), w2 = clamp(dot(vec3(cn.xy, abs(cn.z)), l2) * 0.6 + 0.4, 0.0, 1.0), e = 1.0 / max(material.roughness * material.roughness * material.roughness * material.roughness, 0.012);
          float h1 = pow(clamp(dot(cn, normalize(l1 + cv)), 0.0, 1.0), e), h2 = pow(clamp(dot(cn, normalize(l2 + cv)), 0.0, 1.0), e) + pow(clamp(dot(cn, normalize(l3 + cv)), 0.0, 1.0), e);
          reflectedLight.indirectDiffuse += material.diffuseColor * uCab * o * (vec3(1.0, 0.98, 0.95) * w1 * w1 * 1.5 + vec3(1.0, 0.93, 0.86) * w2 * 0.55 + 0.10);
          reflectedLight.indirectSpecular += uCab * vLight * vLight * (0.030 + 0.42 * metalnessFactor * material.specularColorBlended) * min(e * 0.12 + 0.5, 3.2) * (h1 * 1.1 + h2 * 0.7);
          reflectedLight.indirectDiffuse += uAmbC * (0.06 + material.diffuseColor) * exp(-abs(vOp.y - uDash.y) * 13.0) * smoothstep(0.0, 0.006, uDash.y - vOp.y) * smoothstep(uDash.x + 0.06, uDash.x, vOp.x); }` : ''}
        float nv = saturate(dot(geometryNormal, geometryViewDir)); float so = clamp(pow(nv + li, exp2(-10.0 * material.roughness - 1.0)) - 1.0 + li, 0.0, 1.0); so = mix(so, li, 0.35);
        reflectedLight.indirectSpecular *= so;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= mix(1.0, so, 0.92);
        #endif`)
      .replace('#include <opaque_fragment>', `${body}\noutgoingLight = min(outgoingLight, vec3(6.0));\n#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${MIRROR}\n${after}`);
  };
  mat.customProgramCacheKey = () => grain + pre + light + body + cab + vary + turned + tint + solid + cut + after; return mat;
}
// bends the surface by the slope of a height given in millimetres, without any extra geometry
const BUMP = h => `vec3 bx = dFdx(-vViewPosition), by = dFdy(-vViewPosition), b1 = cross(by, normal), b2 = cross(normal, bx); float bd = dot(bx, b1); vec3 bg = sign(bd) * (dFdx(${h}) * b1 + dFdy(${h}) * b2) / max(abs(bd), 1e-9) * 0.001;`;
export const GRAIN = {
  // spokes: a rounded edge, and on some designs a milled pocket. uSpT holds how deep inside a spoke each spot lies (mm). uProf: edge radius, where the pocket starts, its depth, sectors
  spoke: `{ float r = length(vOp.xy) * 1000.0, px = length(fwidth(vOp)) * 1000.0; vec2 uv = vec2((atan(vOp.y, vOp.x) - 1.5707963) * uProf.w / 6.2831853 + 0.5, (r - 18.0) / 244.0), e = 0.9 / vec2(6.2831853 / uProf.w * max(r, 20.0), 244.0); if (uv.y > 0.0) {
    float s = texture2D(uSpT, uv).r, ga = texture2D(uSpT, uv + vec2(e.x, 0.0)).r - texture2D(uSpT, uv - vec2(e.x, 0.0)).r, gr = texture2D(uSpT, uv + vec2(0.0, e.y)).r - texture2D(uSpT, uv - vec2(0.0, e.y)).r; vec2 d = vOp.xy * 1000.0 / r, g = (d * gr + vec2(-d.y, d.x) * ga) / 1.8;
    float q = clamp(1.0 - s / uProf.x, 0.0, 0.93), dh = q / sqrt(1.0 - q * q); if (uProf.z > 0.0) { float k = clamp((s - uProf.y) / 3.0, 0.0, 1.0); dh -= uProf.z * 6.0 * k * (1.0 - k) / 3.0; } normal = normalize(normal - (normalize(vTx) * g.x + normalize(vTy) * g.y) * dh * (1.0 - smoothstep(2.5, 9.0, px))); } }`,
  // tyres: raised letters and ribs on the side, cut blocks on the tread. uTy: outer radius, rim radius, half width, row of its size in the picture
  tyre: `float tyD = 1.0, still = 1.0 - uGone; { float r = length(vOp.xy), a = atan(vOp.y, vOp.x), k = (r - uTy.y) / (uTy.x - uTy.y), px = length(fwidth(vOp)), ht = 0.0; if (k < 0.84) { float y = (k - 0.36) / 0.26; if (y > 0.0 && y < 1.0) { float u = fract(-a * vFlip / 3.14159265); float t = textureLod(uTyT, vec2(u, (uTy.w + 1.0 - y) / 12.0), max(0.0, log2(px * 4300.0))).r; t *= still; ht += t * 0.5; tyD += t * 0.55 * smoothstep(0.004, 0.001, px); } ht += 0.35 * smoothstep(0.35, 0.0, abs(fract(k * 34.0) - 0.5)) * smoothstep(0.66, 0.70, k) * smoothstep(0.86, 0.80, k); }
    else { float z = vOp.z / uTy.z, c = a * uTy.x, w = abs(z), slant = w > 0.62 ? 0.0 : 0.9; float f = fract((c + sign(z) * slant * abs(vOp.z)) / (w > 0.62 ? 0.036 : 0.052)), e = abs(f - 0.5) * (w > 0.62 ? 0.036 : 0.052), g = smoothstep(0.0026 + px, 0.0012, e) * step(0.24, w); float f2 = fract((c - slant * vOp.z) / 0.013), e2 = abs(f2 - 0.5) * 0.013, g2 = smoothstep(0.0005 + px, 0.0002, e2) * smoothstep(0.003, 0.0008, px) * step(0.64, w); g = max(g, g2 * 0.7); g *= smoothstep(uTy.x - 0.0135, uTy.x - 0.009, r); g = mix(0.22, g, still); tyD *= 1.0 - 0.86 * g; ht -= g * 1.2 * still; }
    ${BUMP('ht')} normal = normalize(normal - bg * smoothstep(0.003, 0.0006, px)); }`,
  // tiny metal flakes that show up close and fade with distance
  flake: `{ float px = length(fwidth(vOp)); float k = smoothstep(0.0011, 0.00015, px) * uFlake; if (k > 0.0) { vec3 q = floor(vOp * 2600.0); vec3 o = vec3(h13(q), h13(q + 7.7), h13(q + 13.3)) - 0.5; normal = normalize(normal + o * 0.42 * k); } }`,
  leather: `{ float px = length(fwidth(vOp)); float k = smoothstep(0.0016, 0.0002, px); if (k > 0.0) { vec3 q = vOp * 460.0; vec2 c = cell(q); float h = smoothstep(0.02, 0.32, c.y - c.x); vec3 g = vec3(dFdx(h), dFdy(h), 0.0); vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition); vec3 r1 = cross(vy, normal), r2 = cross(normal, vx); float det = dot(vx, r1); normal = normalize(normal - sign(det) * (g.x * r1 + g.y * r2) / max(abs(det), 1e-9) * 0.00042 * k); } }`,
  cloth: `{ float px = length(fwidth(vOp)); float k = smoothstep(0.003, 0.0004, px); vec3 q = floor(vOp * 900.0); normal = normalize(normal + (vec3(h13(q), h13(q + 5.0), h13(q + 9.0)) - 0.5) * 0.8 * k); }`,
  brushed: `{ float px = length(fwidth(vOp)); float k = smoothstep(0.003, 0.0003, px); float a = h13(floor(vec3(vOp.x * 60.0, vOp.y * 3200.0, vOp.z * 3200.0 + vOp.y * 900.0))) - 0.5; normal = normalize(normal + vec3(0.0, a, a) * 0.10 * k); }`,
};
