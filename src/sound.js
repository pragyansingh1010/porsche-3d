// The sound of the drive, made by the page itself. Nothing here is a recording of a real car.
// Combustion engines: one waveform per engine cycle, with the pulses that fit the number of cylinders. Electric cars: a rising hum with a fine whine on top.
import { clamp, mix, ss } from './motion.js';

const KIND = {
  flat6: { red: 7500, idle: 850, w: n => n % 6 === 0 ? 1 : n % 3 === 0 ? 0.62 : n % 2 === 0 ? 0.12 : 0.05, low: 0.95, tops: [64, 110, 160, 214, 268, 330] },
  v8: { red: 6800, idle: 700, w: n => n % 8 === 0 ? 1 : n % 4 === 0 ? 0.75 : n % 2 === 0 ? 0.34 : 0.10, low: 0.85, tops: [58, 98, 142, 194, 252, 345] },
  flat4: { red: 7500, idle: 850, w: n => n % 4 === 0 ? 1 : n % 2 === 0 ? 0.55 : 0.10, low: 0.9, tops: [66, 112, 164, 218, 262, 310] },
};
const N = 72;

// `given` is an offline context: then S.at holds the time, and the sound can be worked out into a file (tools/tape.js)
export function makeSound(given) {
  const now = () => given ? S.at : c.currentTime; let c = null, g = null, kind = '', quiet = false, on = false; const S = { on: () => !quiet, ok: () => !!(window.AudioContext || window.webkitAudioContext) };
  const gain = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, filt = (type, f, q, to, db = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = db; n.connect(to); return n; };
  const noise = sec => { const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; } const n = c.createBufferSource(); n.buffer = b; n.loop = true; return n; };
  function build() {
    const A = window.AudioContext || window.webkitAudioContext; c = given || new A(); const lim = c.createDynamicsCompressor(); lim.threshold.value = -16; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.2; lim.connect(gain(0.68, c.destination)); const out = gain(0, lim);
    // the tunnel answers: a short echo made of fading noise
    const L = Math.floor(c.sampleRate * 1.3), ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let y = 0, s = 11 + k * 31; for (let i = 0; i < L; i++) { s = (s * 16807) % 2147483647; const t = i / L; y += ((s / 1073741823.5 - 1) - y) * mix(0.55, 0.10, t); d[i] = y * Math.exp(-5.2 * t) * (i < 900 ? i / 900 : 1); } }
    const rev = c.createConvolver(); rev.buffer = ir; rev.connect(gain(0.55, out)); const bus = gain(1, out); bus.connect(rev);
    const wn = noise(2.5), wind = gain(0, bus), wf = filt('lowpass', 500, 0.3, wind); wn.connect(wf); const road = gain(0, bus), rf = filt('bandpass', 140, 0.8, road); wn.connect(rf); wn.start(); // an engine never runs perfectly even: slow noise moves its pitch a little
    const jit = c.createGain(); jit.gain.value = 260; const jn = noise(3.1), jf = c.createBiquadFilter(); jf.type = 'lowpass'; jf.frequency.value = 9; jn.connect(jf); jf.connect(jit); jn.start(); g = { jit, out, bus, wn, wind, wf, road, rf };
  }
  function voice(k) {
    if (kind === k) return; for (const n of g.live || []) { try { n.stop(given ? S.at : 0); } catch { /* already silent */ } } g.voice?.disconnect(); kind = k; const v = g.voice = gain(1, g.bus), live = g.live = [];
    if (k === 'ev') {
      const lp = g.lp = filt('lowpass', 500, 1.1, v); g.hum = gain(0, lp); g.o = [[1, 'triangle', 0.55, 0], [1, 'sawtooth', 0.30, 7], [1, 'sawtooth', 0.30, -6], [3, 'triangle', 0.42, 3], [4, 'triangle', 0.50, -3], [6, 'triangle', 0.30, 2]].map(([m, type, a, d]) => { const o = c.createOscillator(); o.type = type; o.detune.value = d; o.connect(gain(a, g.hum)); o.start(); live.push(o); o.m = m; return o; }); g.whineG = gain(0, v); g.whine = [1, 1.5, 2.02].map((m, i) => { const o = c.createOscillator(); o.type = 'sine'; o.connect(gain([0.5, 0.22, 0.16][i], g.whineG)); o.start(); live.push(o); o.m = m; return o; });
    } else {
      const K = KIND[k], re = new Float32Array(N), im = new Float32Array(N); for (let n = 1; n < N; n++) { const a = K.w(n) * Math.pow(n, -K.low), ph = n * n * 0.37 + n; re[n] = a * Math.cos(ph); im[n] = a * Math.sin(ph); } const wave = c.createPeriodicWave(re, im);
      const lp = g.lp = filt('lowpass', 700, 0.7, v), p1 = filt('peaking', 135, 1.1, lp, 6), p2 = filt('peaking', 460, 1.3, p1, 5), p3 = filt('peaking', 1500, 1.0, p2, 3), sh = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(2.6 * x) * 0.8; } sh.curve = cv; sh.oversample = '2x'; sh.connect(p3); g.pre = gain(0, sh); g.o = [0, 5, -7].map((d, i) => { const o = c.createOscillator(); o.setPeriodicWave(wave); o.detune.value = d; g.jit.connect(o.detune); o.connect(gain(i ? 0.13 : 0.8, g.pre)); o.start(); live.push(o); return o; });
      const air = noise(1.7), af = g.af = filt('bandpass', 900, 0.9, g.air = gain(0, v)); air.connect(af); air.start(); live.push(air); // air rushing in
    }
  }
  // everything the first press of the pedal needs, made while the picture is dark. Silent. Only after a click, or the browser complains
  S.tune = k => { if (!S.ok() || on || !(c || navigator.userActivation?.hasBeenActive)) return; if (!c) build(); voice(k); c.suspend?.(); };
  // call this from a click or key press: browsers allow sound only then
  S.start = k => { if (!S.ok()) return; if (!c) build(); if (!given) c.resume?.(); voice(k); on = true; S.gear = 0; S.rpm = 0; S.cut = 0; g.out.gain.cancelScheduledValues(now()); g.out.gain.setTargetAtTime(quiet ? 0 : 0.5, now(), 0.25); };
  S.stop = () => { on = false; if (c) { g.out.gain.setTargetAtTime(0, now(), 0.18); clearTimeout(S.off); if (!given) S.off = setTimeout(() => { if (!on) c.suspend?.(); }, 1400); } };
  S.mute = q => { quiet = q; if (c && on) g.out.gain.setTargetAtTime(q ? 0 : 0.5, now(), 0.08); };
  S.hold = q => { if (!c || !on) return; q ? c.suspend?.() : c.resume?.(); }; // the page went to the background
  S.set = (dt, { v, gas, dist }) => {
    if (!c || !on || (!given && c.state !== 'running')) return; const t = now(), q = 0.03, to = (p, x, s = q) => p.setTargetAtTime(x, t, s), k = clamp(v / 85), pass = 1 + 0.10 * k * Math.sin(dist / 9 * 6.2832);
    to(g.wind.gain, 0.30 * k * k * pass, 0.08); to(g.wf.frequency, 350 + 2600 * k, 0.1); to(g.road.gain, 0.22 * Math.sqrt(k) * k, 0.08); to(g.rf.frequency, 110 + 130 * k, 0.1);
    if (kind === 'ev') { const f = 55 * Math.pow(2, v / 31), load = 0.35 + 0.65 * gas; for (const o of g.o) to(o.frequency, f * o.m); to(g.hum.gain, (0.06 + 0.86 * load * ss(0, 6, v + gas * 3)) * mix(1, 0.72, k)); to(g.lp.frequency, 420 + 1500 * k + 1700 * gas * ss(-6, 30, v)); for (const o of g.whine) to(o.frequency, (300 + 34 * v) * o.m); to(g.whineG.gain, 0.085 * ss(2, 30, v) * (0.45 + 0.55 * gas)); return; }
    const K = KIND[kind], T = K.tops, km = v * 3.6; let n = S.gear; if (km > T[n] * 0.985 && gas > 0.5 && n < T.length - 1) { n++; S.cut = 0.10; } else while (n > 0 && km < T[n - 1] * (gas > 0.5 ? 0.80 : 0.62)) { n--; if (gas < 0.5) S.blip = 0.12; } S.gear = n; S.cut = Math.max(0, S.cut - dt); S.blip = Math.max(0, (S.blip || 0) - dt);
    const locked = km / T[n] * K.red * 0.97, want = Math.max(K.idle + (n === 0 ? gas * 3600 * (1 - ss(20, 60, km)) : 0), locked) + (S.blip > 0 ? 500 : 0); S.rpm += (want - S.rpm) * (1 - Math.exp(-dt * (S.cut > 0 ? 26 : 16))); const r = clamp(S.rpm / K.red), power = S.cut > 0 ? 0.25 : gas;
    for (const o of g.o) to(o.frequency, S.rpm / 120, 0.02); to(g.pre.gain, 0.30 + 0.62 * power * (0.4 + 0.6 * r) + 0.12 * r, 0.025); to(g.lp.frequency, 380 + 900 * r + 5200 * power * r, 0.03); to(g.voice.gain, 0.42 + 0.50 * power + 0.10 * r, 0.03); to(g.af.frequency, 500 + 1900 * r); to(g.air.gain, 0.10 * power * r * r); };
  return S;
}
export const voiceOf = d => d.sound || 'ev';
