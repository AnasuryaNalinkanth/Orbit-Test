// Sound recipes: pure functions that return samples (Float32Array, peak 1), so tests and tools can run
// them without a browser. Nothing is recorded; every sound is computed here from a seed.
import { RNG } from '../core/rng.js';

const TAU = Math.PI * 2;
const make = (sr, s) => new Float32Array(Math.max(1, Math.floor(sr * s)));
const peak = (d, to = 1) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= to / m; return d; };
const mix = (d, s, g = 1, at = 0) => { const n = Math.min(s.length, d.length - at); for (let i = 0; i < n; i++) d[at + i] += s[i] * g; return d; };
const noise = (rng, n) => { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = rng.next() * 2 - 1; return d; };

/** Second-order filter, in place. type: low | high | band. */
function filter(d, sr, type, f, q = 0.7) {
  const w = TAU * Math.min(f, sr * 0.45) / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
  const [b0, b1, b2] = type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i], y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / n; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  return d;
}

// How things ring when struck: mode ratios, ring time, how much of the hit is a dry tick, base pitch at size 1
const MATERIALS = {
  metal: { ratios: [1, 1.51, 2.76, 3.9, 5.4, 8.93], ring: 0.32, tick: 0.35, f: 620, tickF: 4200 },
  plastic: { ratios: [1, 1.83, 2.9, 4.4], ring: 0.035, tick: 0.7, f: 780, tickF: 2600 },
  fabric: { ratios: [1, 1.6], ring: 0.03, tick: 1.6, f: 130, tickF: 420 },
  glass: { ratios: [1, 2.32, 4.25, 6.63], ring: 0.24, tick: 0.25, f: 2100, tickF: 7000 },
  hull: { ratios: [1, 1.42, 2.1, 3.3, 4.7], ring: 0.7, tick: 0.12, f: 74, tickF: 500 }, // the big, dull structure behind everything
};
export const materials = Object.keys(MATERIALS);

/** Something hits something. size: 1 is hand-sized; larger is deeper and rings longer. */
export function strike(sr, material, { size = 1, seed = 1 } = {}) {
  const m = MATERIALS[material], rng = new RNG(seed), ring = m.ring * Math.sqrt(size), d = make(sr, Math.min(1.8, ring * 5 + 0.06));
  m.ratios.forEach((r, k) => {
    const f = (m.f / size) * r * rng.range(0.96, 1.04), a = rng.range(0.5, 1) / (1 + k * 0.7), t = ring / (1 + k * 0.6), ph = rng.range(0, TAU);
    const f2 = f * (1 + rng.range(0.0015, 0.006)); if (f2 < sr * 0.45) for (const [w, g, tau] of [[f, 0.465, t], [f2, 0.285, t], [f, 0.155, t * 0.22], [f2, 0.095, t * 0.22]]) { // a point going round a circle and in: far cheaper than a sine each time
      const fall = Math.exp(-1 / (sr * tau)), c = Math.cos(TAU * w / sr) * fall, q = Math.sin(TAU * w / sr) * fall, n = Math.min(d.length, Math.ceil(sr * tau * 7.5)), up = sr * 0.0005; let x = Math.sin(ph) * a * g, y = Math.cos(ph) * a * g;
      for (let i = 0; i < n; i++) { d[i] += i < up ? x * i / up : x; const z = x * c + y * q; y = y * c - x * q; x = z; }
    }
  });
  const tick = filter(noise(rng, Math.floor(sr * 0.05)), sr, 'low', m.tickF * rng.range(0.85, 1.15)), tl = material === 'fabric' ? 0.018 : 0.004;
  for (let i = 0; i < tick.length; i++) tick[i] *= Math.exp(-i / sr / tl); mix(d, peak(tick), m.tick * 1.5);
  return fade(peak(d), sr);
}
const fade = (d, sr, s = 0.01) => { const n = Math.min(d.length, Math.floor(sr * s)); for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n; return d; };
/** Several hits in a row: [[time, material, size, gain], ...]. */
function sequence(sr, seed, hits) {
  const parts = hits.map(([t, m, size, g], i) => ({ at: Math.floor(t * sr), g, s: strike(sr, m, { size, seed: seed * 31 + i }) })), d = new Float32Array(Math.max(...parts.map((p) => p.at + p.s.length)));
  for (const p of parts) mix(d, p.s, p.g, p.at); return peak(d);
}

/** Named hand and machine sounds. Every seed gives a slightly different take. */
export const TAKES = {
  grab: (sr, s) => sequence(sr, s, [[0, 'fabric', 0.8, 1], [0.012, 'metal', 1.7, 0.35]]),
  release: (sr, s) => sequence(sr, s, [[0, 'fabric', 0.6, 1], [0.02, 'metal', 1.4, 0.08]]),
  hands: (sr, s) => sequence(sr, s, [[0, 'fabric', 0.7, 1], [0.03, 'fabric', 0.5, 0.5]]),
  bump: (sr, s) => sequence(sr, s, [[0, 'fabric', 1.5, 1], [0.004, 'hull', 1, 0.7]]),
  click: (sr, s) => sequence(sr, s, [[0, 'plastic', 0.55, 0.7], [0.045 + (s % 5) * 0.004, 'plastic', 0.4, 1]]),
  latch: (sr, s) => sequence(sr, s, [[0, 'metal', 0.9, 0.5], [0.09, 'metal', 1.6, 1], [0.1, 'hull', 0.8, 0.4]]),
  hook: (sr, s) => sequence(sr, s, [[0, 'metal', 0.5, 0.7], [0.07, 'metal', 0.65, 1]]),
  bolt: (sr, s) => sequence(sr, s, Array.from({ length: 13 }, (_, i) => [i * 0.15 + (i % 3) * 0.006, 'metal', 0.5, i % 4 ? 0.7 : 1])),
  hatch: (sr, s) => sequence(sr, s, [...Array.from({ length: 9 }, (_, i) => [i * 0.13, 'metal', 1.3, 0.35]), [1.35, 'metal', 2.6, 0.8], [1.37, 'hull', 1.2, 1]]),
  drawer: (sr, s) => slide(sr, s),
  servo: (sr, s) => { const d = make(sr, 0.3); for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.sin(Math.PI * Math.min(1, t / 0.3)); d[i] = e * (Math.sin(TAU * (205 + 9 * s % 14) * t + 2.2 * Math.sin(TAU * 41 * t)) + 0.3 * Math.sin(TAU * 1640 * t)); } return peak(d); },
  creak: (sr, s) => { // stick and slip: a burst of tiny hits whose rate slides, ringing in the hull
    const rng = new RNG(s), len = rng.range(0.5, 1.4), d = make(sr, len + 0.6); let t = 0; const r0 = rng.range(30, 90), r1 = r0 * rng.range(0.4, 1.8);
    while (t < len) { mix(d, strike(sr, 'hull', { size: rng.range(0.3, 0.36), seed: s * 7 + (t * 50 | 0) }), rng.range(0.3, 1) * Math.sin(Math.PI * t / len), Math.floor(t * sr)); t += rng.range(0.8, 1.25) / (r0 + (r1 - r0) * (t / len)); }
    return fade(peak(filter(d, sr, 'band', rng.range(260, 420), 0.8)), sr, 0.2);
  },
  tick: (sr, s) => sequence(sr, s, [[0, 'hull', 0.24, 1], [0, 'metal', 2.2, 0.25]]),
};
function slide(sr, seed) { const rng = new RNG(seed), d = filter(noise(rng, Math.floor(sr * 0.5)), sr, 'band', 700, 0.7); for (let i = 0; i < d.length; i++) d[i] *= Math.sin(Math.PI * i / d.length) ** 0.6; peak(d, 0.6); const e = strike(sr, 'metal', { size: 1.6, seed }), out = new Float32Array(d.length + e.length); mix(out, d); mix(out, e, 0.8, d.length - 400); return peak(out); }

/** Air rushing through a valve. */
export function rush(sr, seconds, seed = 1) {
  const rng = new RNG(seed), d = filter(noise(rng, Math.floor(sr * seconds)), sr, 'band', 900, 0.5), e = filter(noise(rng, d.length), sr, 'high', 3500);
  for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (d[i] * 1.4 + e[i] * 0.25) * Math.min(1, i / (sr * 0.15)) * (1 - t) ** 1.2; } return peak(d);
}

/** One breath inside a helmet. Breathing out is lower and shorter than breathing in. */
export function breath(sr, out, seconds, seed = 1) {
  const rng = new RNG(seed), n = noise(rng, Math.floor(sr * seconds)), d = filter(n.slice(), sr, 'band', out ? 620 : 1150, 1.1), e = filter(n, sr, 'band', out ? 1700 : 2900, 2);
  for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (d[i] + e[i] * 0.45) * (out ? Math.min(1, t * 9) * (1 - t) ** 1.6 : Math.sin(Math.PI * t ** 0.75) ** 1.4); } return peak(d);
}

/** One heartbeat as you hear your own: two dull thumps. The overtones carry it on small speakers. */
export function heartbeat(sr) {
  const d = make(sr, 0.5); for (const [at, f, g, len] of [[0, 58, 1, 0.075], [0.19, 72, 0.62, 0.055]]) for (let i = 0; i < 0.3 * sr; i++) { const t = i / sr, e = Math.min(1, t / 0.008) * Math.exp(-t / len), w = TAU * f * t * (1 + 0.25 * Math.exp(-t / 0.03)); d[Math.floor(at * sr) + i] += g * e * (Math.sin(w) + 0.45 * Math.sin(2 * w) + 0.22 * Math.sin(3 * w)); } return peak(d, 0.9);
}

/** A voice without words, over a radio: syllables follow the text, so a longer line sounds longer. */
export function murmur(sr, text, { pitch = 115, seed = 1 } = {}) {
  const rng = new RNG(seed), words = text.toLowerCase().match(/[a-z0-9']+|[.,?!]/g) ?? ['a'], syl = [];
  for (const w of words) { if (/[.,?!]/.test(w)) { syl.push(null); continue; } const k = Math.max(1, (w.match(/[aeiouy]+/g) ?? []).length); for (let i = 0; i < k; i++) syl.push({ last: i === k - 1 }); }
  const F = [[320, 1900], [500, 1500], [700, 1200], [450, 900], [380, 1300]], parts = []; let total = 0;
  for (const s of syl) { const len = s ? rng.range(0.11, 0.2) : 0.28; parts.push({ s, len, at: total, f: rng.pick(F), p: pitch * rng.range(0.9, 1.15) }); total += len + (s?.last ? 0.035 : 0); }
  const d = make(sr, total + 0.1);
  for (const { s, len, at, f, p } of parts) {
    if (!s) continue; const v = make(sr, len); let ph = 0;
    for (let i = 0; i < v.length; i++) { const t = i / v.length; ph += (p * (1 - 0.12 * (at / total) - 0.06 * t)) / sr; v[i] = (1 - 2 * (ph % 1)) + (rng.next() * 2 - 1) * 0.25; }
    const a = filter(v.slice(), sr, 'band', f[0], 5), b = filter(v, sr, 'band', f[1], 7);
    for (let i = 0; i < a.length; i++) a[i] = (a[i] + b[i] * 0.7) * Math.sin(Math.PI * i / a.length) ** 0.7; mix(d, a, 1, Math.floor(at * sr));
  }
  filter(filter(d, sr, 'high', 420), sr, 'low', 2900); peak(d); const hiss = filter(noise(rng, d.length), sr, 'band', 1800, 0.6);
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 2.6) + hiss[i] * 0.07; return fade(peak(d), sr, 0.05);
}

// What each module sounds like: air (level, darkness), fan tones, and its own machine
const VOICES = {
  destiny: { air: 0.5, low: 900, fans: [[92, 0.1], [184, 0.05], [1240, 0.012]], pumps: [[4.3, 95, 0.4], [2.9, 140, 0.25]], level: 1 },
  unity: { air: 0.6, low: 620, fans: [[78, 0.11], [157, 0.04]], ticks: [1.7, 'plastic', 0.5, 0.05], level: 0.75 },
  harmony: { air: 0.7, low: 260, fans: [[70, 0.06]], swell: 0.35, level: 0.42 },
  tranquility: { air: 0.5, low: 1500, fans: [[110, 0.16], [221, 0.09], [331, 0.05], [2180, 0.01]], pumps: [[1.1, 60, 0.5]], ticks: [0.31, 'metal', 0.8, 0.07], gurgle: 0.12, level: 1.25 },
  quest: { air: 0.45, low: 1150, fans: [[95, 0.05], [243, 0.06], [488, 0.035]], ticks: [2.6, 'metal', 1.6, 0.06], level: 0.7 },
  crewlock: { air: 0.35, low: 420, fans: [[60, 0.05], [163, 0.06], [489, 0.015]], level: 0.45 },
  cupola: { air: 0.5, low: 330, fans: [[40, 0.05]], ticks: [3.9, 'glass', 1.5, 0.012], level: 0.2 },
  suit: { air: 0.5, low: 2400, fans: [[410, 0.06], [822, 0.02], [55, 0.04]], pumps: [[1.6, 190, 0.12]], level: 0.5 },
};
/** Seamless background loop for a module (or the suit). */
export function voice(sr, id, seconds = 6, seed = 5) {
  const V = VOICES[id] ?? VOICES.unity, rng = new RNG(seed), n = Math.floor(sr * seconds), x = Math.floor(sr * 0.5), long = noise(rng, n + x);
  filter(filter(long, sr, 'low', V.low, 0.6), sr, 'high', 45); peak(long); const d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const w = i < x ? i / x : 1; d[i] = V.air * (long[i] * Math.sqrt(w) + (i < x ? long[n + i] * Math.sqrt(1 - w) : 0)); } // the end folds into the start
  const whole = (f) => Math.max(1, Math.round(f * seconds)) / seconds; // whole cycles, so tones close on themselves
  for (const [f, g] of V.fans) { const w = whole(f), b = whole(0.7), ph = rng.range(0, TAU); for (let i = 0; i < n; i++) { const t = i / sr; d[i] += g * Math.sin(TAU * w * t + ph) * (1 + 0.15 * Math.sin(TAU * b * t)); } }
  for (const [rate, f, g] of V.pumps ?? []) { const r = whole(rate); for (let i = 0; i < n; i++) { const t = (i / sr * r) % 1; d[i] += g * 0.35 * Math.sin(TAU * f * t / r) * Math.exp(-t / r * 26) * Math.min(1, t / r * 200); } }
  const wrap = (s, at, g) => { for (let i = 0; i < s.length; i++) d[(at + i) % n] += s[i] * g; };
  if (V.ticks) { const [every, m, size, g] = V.ticks, k = Math.round(seconds / every); for (let i = 0; i < k; i++) wrap(strike(sr, m, { size, seed: seed + i }), Math.floor(((i + rng.range(0, 0.25)) / k) * n), g * rng.range(0.5, 1)); }
  if (V.gurgle) for (let i = 0; i < seconds * 5; i++) { const f = rng.range(240, 620), l = Math.floor(sr * rng.range(0.03, 0.08)), s = new Float32Array(l); for (let j = 0; j < l; j++) s[j] = Math.sin(TAU * f * (1 + j / l * 0.7) * j / sr) * Math.sin(Math.PI * j / l); wrap(s, rng.int(0, n - 1), V.gurgle * rng.range(0.2, 1)); }
  if (V.swell) for (let i = 0; i < n; i++) d[i] *= 1 - V.swell * (0.5 + 0.5 * Math.cos(TAU * i / n));
  let e = 0; for (const v of d) e += v * v; const g = 0.1 * V.level / Math.sqrt(e / n); for (let i = 0; i < n; i++) d[i] *= g; // loudness set by average power, not peak
  return d;
}
export const voices = Object.keys(VOICES);

/** Room echo. */
export function room(sr, seconds, damp, seed = 3) {
  const rng = new RNG(seed), d = make(sr, seconds); let lp = 0;
  for (let i = 0; i < d.length; i++) { lp += (rng.next() * 2 - 1 - lp) * (1 - damp * 0.8); const u = i / d.length; d[i] = lp * (1 - u) ** (2.5 + damp * 3) * Math.min(1, i / 40); } let soft = 0; for (let i = 0; i < d.length; i++) { const u = i / d.length; soft += (d[i] - soft) * (1 - 0.85 * u * (0.5 + damp * 0.5)); d[i] = soft; }
  for (let k = 0; k < 9; k++) { const at = Math.floor(sr * (0.0035 + 0.0042 * k * rng.range(0.7, 1.4)) * (0.5 + seconds)), g = (k % 2 ? -1 : 1) * 1.5 * (1 - damp * 0.6) * 0.78 ** k; for (let i = 0; i < 14 && at + i < d.length; i++) d[at + i] += g * Math.exp(-i / (2 + damp * 5)) * (1 - Math.exp(-1 / (2 + damp * 5))); } return d;
}

/** One round of an alarm, made to loop. Each has its own pitch and pace, so they can be told apart with eyes closed. */
export function alarm(sr, id) {
  const [period, pulses, f, len, bright] = { power: [2.4, 1, 208, 1.15, 0.5], air: [1.11, 2, 587, 0.17, 0.35], orbit: [0.5, 1, 1245, 0.13, 0.2] }[id], d = make(sr, period);
  for (let p = 0; p < pulses; p++) { const at = Math.floor(p * 0.27 * sr); for (let i = 0; i < len * sr; i++) { const t = i / sr, e = Math.min(1, t / 0.012) * Math.min(1, (len - t) / 0.03), w = TAU * f * (id === 'power' ? 1 - 0.05 * t / len : 1) * t; d[at + i] += e * (Math.sin(w) + bright * Math.sin(2 * w) + bright * 0.6 * Math.sin(3 * w)); } }
  return peak(d, 0.9);
}
/** Nadia's call: two warm, cheerful notes. Always exactly the same. */
export function call(sr) {
  const d = make(sr, 2.6);
  for (const [at, f] of [[0, 659.25], [0.24, 987.77]]) for (const [m, g, t] of [[1, 1, 0.75], [2, 0.28, 0.4], [3.01, 0.1, 0.18], [0.5, 0.18, 0.6]]) for (let i = Math.floor(at * sr); i < d.length; i++) { const s = i / sr - at; d[i] += g * Math.sin(TAU * f * m * s) * Math.min(1, s / 0.006) * Math.exp(-s / t); }
  return fade(peak(d), sr, 0.3);
}
/** A call with nobody on it: a faint, clean hush, as wide as a phone line. Loops: its end is folded over its start. */
export function openLine(sr, seconds = 6) {
  const n = Math.floor(sr * seconds), x = Math.floor(sr * 0.5), s = filter(noise(new RNG(83), n + x), sr, 'band', 1500, 0.5), d = make(sr, seconds);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / x); d[i] = s[i] * Math.sqrt(k) + (i < x ? s[n + i] * Math.sqrt(1 - k) : 0); } return peak(d, 0.6);
}
/** Three kinds of nothing on a radio: a wide roar, a thin hiss that swells, and slow crackle over a whistle. No voice in any of them. Loops. */
export function radioStatic(sr, kind, seconds = 7) {
  const rng = new RNG(200 + kind), n = Math.floor(sr * seconds), x = Math.floor(sr * 0.4), s = filter(noise(rng, n + x), sr, 'band', [1100, 2900, 1700][kind - 1], [0.4, 1.2, 0.8][kind - 1]), d = make(sr, seconds);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / x), t = i / sr, w = TAU * t / seconds, g = kind === 1 ? 0.9 + 0.1 * Math.sin(5 * w) : kind === 2 ? 0.45 + 0.4 * Math.sin(2 * w) * Math.sin(3 * w) : 0.28; d[i] = g * (s[i] * Math.sqrt(k) + (i < x ? s[n + i] * Math.sqrt(1 - k) : 0)) + (kind === 3 ? 0.05 * Math.sin(TAU * 910 * t + 2.2 * Math.sin(3 * w)) : 0); }
  if (kind === 3) for (let c = 0; c < 120; c++) { const at = Math.floor(rng.next() * (n - 900)), g = 0.3 + rng.next(); for (let i = 0; i < 800; i++) d[at + i] += g * 0.5 * (rng.next() * 2 - 1) * Math.exp(-i / 90); }
  return peak(d, 0.6);
}
/** An empty room, recorded badly: tape hiss, one fan, and something dripping. Loops. */
export function tapeRoom(sr, seconds = 11) {
  const rng = new RNG(97), n = Math.floor(sr * seconds), x = Math.floor(sr * 0.5), hiss = filter(noise(rng, n + x), sr, 'band', 2300, 0.4), air = filter(noise(rng, n + x), sr, 'band', 640, 1.1), d = make(sr, seconds);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / x), f = (j) => 0.10 * hiss[j] + 0.22 * air[j], t = i / sr; d[i] = f(i) * Math.sqrt(k) + (i < x ? f(n + i) * Math.sqrt(1 - k) : 0) + 0.035 * (Math.sin(TAU * 236 * t) + 0.5 * Math.sin(TAU * 473 * t)) * (0.8 + 0.2 * Math.sin(TAU * 2 / 11 * 9 * t)); }
  for (const [at, f0, g] of [[1.7, 1150, 1], [4.55, 1240, 0.8], [7.2, 1110, 1], [9.9, 1290, 0.6]]) { const s = Math.floor(at * sr); for (let i = 0; i < sr * 0.22 && s + i < n; i++) { const t = i / sr; d[s + i] += g * 0.42 * Math.sin(TAU * (f0 * t + 1900 * t * t)) * Math.exp(-t / 0.028) * Math.min(1, t * 900); } }
  return peak(d, 0.6);
}
/** Something live and torn: a faint, steady sizzle with small spits in it. Loops: its end is folded over its start. */
export function sizzle(sr, seconds = 5) {
  const rng = new RNG(91), n = Math.floor(sr * seconds), x = Math.floor(sr * 0.4), hiss = filter(noise(rng, n + x), sr, 'band', 6200, 0.8), s = make(sr, seconds + 0.4), d = make(sr, seconds);
  for (let i = 0; i < s.length && i < hiss.length; i++) s[i] = hiss[i] * 0.10;
  for (let t = 0; t < seconds; t += rng.range(0.008, 0.07)) { const i0 = Math.floor(t * sr), g = rng.next() ** 3, f = rng.range(2500, 9000), len = rng.range(0.001, 0.006); for (let i = 0; i < len * 6 * sr && i0 + i < s.length; i++) s[i0 + i] += g * Math.exp(-i / sr / len) * Math.sin(TAU * f * i / sr) * 0.5; }
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / x); d[i] = s[i] * Math.sqrt(k) + (i < x ? (s[n + i] ?? 0) * Math.sqrt(1 - k) : 0); } return peak(d, 0.7);
}
/** Gas far below freezing against cloth and skin: a sharp hiss that dies away. */
export function sear(sr) {
  const d = make(sr, 0.9), a = filter(noise(new RNG(93), d.length), sr, 'band', 4300, 0.7), b = filter(noise(new RNG(94), d.length), sr, 'band', 1300, 0.9);
  for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.min(1, t / 0.006) * (a[i] * Math.exp(-t / 0.2) + 0.6 * b[i] * Math.exp(-t / 0.07)); } return fade(peak(d, 0.9), sr, 0.1);
}
/** The cracked tank letting go: a hiss that rises for a second, 1.7 s of hard rushing gas, and a tail. */
export function jet(sr) {
  const n = noise(new RNG(95), Math.floor(sr * 3.3)), thin = filter(n, sr, 'band', 5200, 0.9), body = filter(noise(new RNG(96), n.length), sr, 'band', 1500, 0.45), low = filter(noise(new RNG(97), n.length), sr, 'low', 240, 0.7), d = make(sr, 3.3);
  for (let i = 0; i < d.length; i++) { const t = i / sr, w = Math.min(1, t) ** 2.2, on = t < 1 ? 0 : Math.min(1, (t - 1) / 0.03) * (t < 2.7 ? 1 : Math.exp(-(t - 2.7) / 0.16)), flutter = 0.82 + 0.18 * Math.sin(TAU * 23 * t + 3 * Math.sin(TAU * 5.1 * t)); d[i] = 0.24 * w * thin[i] * (t < 1 ? 1 : Math.exp(-(t - 1) / 0.1)) + on * flutter * (0.55 * thin[i] + body[i] + 0.7 * low[i]); }
  return fade(peak(d, 0.95), sr, 0.2);
}
/** Two cooling pumps under the floor, a steady double thump over a motor. Loops. */
export function pumps(sr, seconds = 4) {
  const d = make(sr, seconds), knock = noise(new RNG(98), Math.floor(sr * 0.1)); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = 0.10 * (Math.sin(TAU * 98 * t) + 0.5 * Math.sin(TAU * 196 * t + 1)) * (0.8 + 0.2 * Math.sin(TAU * 1.25 * t)); }
  for (let k = 0; k < seconds * 2.5; k++) { const i0 = Math.floor((k * 0.4 + (k % 2 ? -0.09 : 0)) * sr), g = k % 2 ? 0.6 : 1; for (let i = 0; i < 0.2 * sr; i++) { const t = i / sr; d[(i0 + i) % d.length] += g * Math.min(1, t / 0.004) * (Math.exp(-t / 0.05) * Math.sin(TAU * (62 + 40 * Math.exp(-t / 0.02)) * t) + 0.10 * (knock[i] ?? 0) * Math.exp(-t / 0.012)); } } return peak(d, 0.8);
}
/** Gas forced through a crack too small for it: a hiss with a whistle in it. Loops. */
export function scream(sr, seconds = 4) {
  const n = Math.floor(sr * seconds), x = Math.floor(sr * 0.4), a = filter(noise(new RNG(99), n + x), sr, 'band', 2300, 5), b = filter(noise(new RNG(101), n + x), sr, 'band', 4100, 0.8), d = make(sr, seconds);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / x), t = i / sr, q = (j) => a[j] * 0.9 + 0.35 * b[j]; d[i] = q(i) * Math.sqrt(k) + (i < x ? q(n + i) * Math.sqrt(1 - k) : 0) + 0.10 * Math.sin(TAU * 1870 * t + 2.4 * Math.sin(TAU * 1.5 * t)) + 0.05 * Math.sin(TAU * 2810 * t + 3.1 * Math.sin(TAU * 2.25 * t)); } return peak(d, 0.75);
}
/** One tick of a clock: f is how small it is. */
export function clockTick(sr, f, len) {
  const d = make(sr, 0.12), n = noise(new RNG(Math.round(f)), d.length); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.exp(-t / len) * (0.6 * Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 1.83 * t)) + 0.5 * n[i] * Math.exp(-t / 0.0012); } return peak(d, 0.8);
}
/** The Meridian ring: a very low note, felt more than heard. Loops. */
export function ringNote(sr, seconds = 8) {
  const d = make(sr, seconds); for (const [f, g, b] of [[36, 1, 0.125], [54, 0.45, 0.25], [72.25, 0.3, 0.375], [108, 0.1, 0.5]]) { const ph = f * 1.3; for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] += g * Math.sin(TAU * f * t + ph) * (0.75 + 0.25 * Math.sin(TAU * b * t + ph)); } } return peak(d);
}
/** A blade through webbing, take n: 1 a rasp, 2 a rip, 3 a snap. */
export function strap(sr, n) {
  const rng = new RNG(70 + n), len = [0.42, 0.5, 0.35][n - 1], d = make(sr, len + 0.15);
  for (let t = 0; t < len; t += rng.range(0.006, 0.016) * (n === 2 ? 0.6 : 1)) { const s = filter(noise(rng, Math.floor(sr * 0.012)), sr, 'band', rng.range(900, 2600) * (n === 2 ? 1.4 : 1), 1.2); for (let i = 0; i < s.length; i++) s[i] *= Math.exp(-i / sr / 0.003); mix(d, s, rng.range(0.4, 1) * Math.sin(Math.PI * Math.min(1, t / len + 0.08)) ** 0.6, Math.floor(t * sr)); }
  peak(d, n === 3 ? 0.5 : 0.9); if (n === 3) mix(d, strike(sr, 'fabric', { size: 0.35, seed: 8 }), 1, Math.floor(0.2 * sr)); return fade(peak(d), sr);
}

/** Slow, sparse music: soft tones that swell in and out of a wide open chord. */
export function pad(sr, notes, seconds = 26, seed = 9) {
  const rng = new RNG(seed), d = make(sr, seconds);
  notes.forEach((f, k) => {
    const a = seconds * (0.04 + 0.1 * k), b = seconds * rng.range(0.82, 0.98), i0 = Math.floor(a * sr), i1 = Math.floor(b * sr);
    for (const [m, g] of [[1, 1], [1.003, 0.8], [2, 0.16], [3.001, 0.05]]) { const w = TAU * f * m / sr, ph = rng.range(0, TAU); for (let i = i0; i < i1; i++) d[i] += g * Math.sin(w * i + ph) * Math.sin(Math.PI * (i - i0) / (i1 - i0)) ** 2 / (1 + k * 0.35); }
  });
  return peak(d);
}

/** One layer of the tension music. Every tone fits a whole number of times into the loop, so there is no seam and the layers stay together. */
export function tension(sr, layer, seconds = 24) {
  const d = make(sr, seconds), n = d.length, fit = (f) => Math.round(f * seconds) / seconds;
  const tone = (f, g, swells, at, shake = 0) => { const turn = (w, a) => ({ s: Math.sin(a), c: Math.cos(a), ds: Math.sin(w), dc: Math.cos(w) }), A = turn(TAU * fit(f) / sr, at * 7), S = turn(TAU * swells / n, at), Q = turn(TAU * fit(shake) / sr, at), step = (o) => { const s = o.s * o.dc + o.c * o.ds; o.c = o.c * o.dc - o.s * o.ds; o.s = s; }; // turning a point round a circle: far cheaper than a sine each time
    for (let i = 0; i < n; i++) { const v = 0.5 + 0.5 * S.s; d[i] += g * A.s * v * Math.sqrt(Math.max(0, v)) * (shake ? 0.72 + 0.28 * Q.s : 1); step(A); step(S); if (shake) step(Q); } };
  if (layer === 'drone') { for (const [f, g, s, a] of [[55, 1, 1, 0], [55.21, 0.9, 2, 2], [82.4, 0.5, 1, 4], [110, 0.35, 3, 1], [110.33, 0.3, 2, 5], [164.8, 0.10, 3, 3]]) tone(f, g, s, a); for (let i = 0; i < n; i++) d[i] = Math.tanh(1.1 * d[i]); }
  if (layer === 'strings') for (const [f, s, a] of [[110, 2, 0], [116.54, 3, 2.1], [164.81, 2, 4], [174.61, 3, 5.2]]) for (let h = 1; h <= 7; h++) { tone(f * h, 0.6 / h ** 1.35, s, a); tone(f * h * 1.0035, 0.5 / h ** 1.35, s, a + 0.4); }
  if (layer === 'edge') for (const [f, s, a, q] of [[659.26, 2, 0, 7.5], [698.46, 3, 2, 8.25], [932.33, 2, 4, 6.75], [1318.5, 3, 1, 9]]) { tone(f, 1, s, a, q); tone(f * 1.002, 0.7, s, a + 0.5, q); }
  if (layer === 'pulse') { // 80 beats a minute: two blows and an answer in every four
    const beat = 0.75, thud = noise(new RNG(181), Math.floor(sr * 0.5)); filter(thud, sr, 'low', 260, 0.8);
    for (let b = 0; b < seconds / beat; b++) { const g = [1, 0, 0.62, 0.34][b % 4]; if (!g) continue; const i0 = Math.floor(b * beat * sr); let ph = 0; for (let i = 0; i < sr * 0.7; i++) { const t = i / sr; ph += (52 + 58 * Math.exp(-t / 0.035)) / sr; d[(i0 + i) % n] += g * Math.min(1, t / 0.006) * (Math.sin(TAU * ph) * Math.exp(-t / 0.17) + 0.22 * Math.sin(2 * TAU * ph) * Math.exp(-t / 0.10) + 0.8 * (thud[i] ?? 0) * Math.exp(-t / 0.05)) * Math.min(1, (0.7 - t) / 0.1); } }
  }
  return peak(d, 0.9);
}

// ---- the first pass
/** The structure humming in thin air: low, slightly rough, beating against itself. Loops. */
export function passHum(sr, seconds = 6) {
  const d = make(sr, seconds); for (const [n, g] of [[270, 1], [273, 0.7], [540, 0.4], [813, 0.22], [1353, 0.1]]) { const f = n / seconds; for (let i = 0; i < d.length; i++) d[i] += g * Math.sin(TAU * f * i / sr + n); } // whole cycles, so the loop has no seam
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 0.9); return peak(d, 0.8);
}
/** Air tearing past outside, heard through the wall. Loops. */
export function passAir(sr, seconds = 7) {
  const x = 0.6, n = Math.floor(sr * (seconds + x)), a = filter(noise(new RNG(131), n), sr, 'low', 210, 0.8), b = filter(noise(new RNG(132), n), sr, 'band', 520, 0.6), d = make(sr, seconds), m = Math.floor(sr * x);
  for (let i = 0; i < n; i++) { const t = i / sr, slow = 0.7 + 0.3 * Math.sin(TAU * 0.71 * t) * Math.sin(TAU * 0.29 * t + 1); a[i] = (a[i] + 0.16 * b[i]) * slow; }
  for (let i = 0; i < d.length; i++) d[i] = i < m ? a[i] * Math.sqrt(i / m) + a[i + d.length] * Math.sqrt(1 - i / m) : a[i]; return peak(d, 0.85);
}
/** Burning air on the hull: a deep, uneven roar with a tearing edge. Loops. */
export function fireRoar(sr, seconds = 8) {
  const x = 0.8, n = Math.floor(sr * (seconds + x)), a = filter(noise(new RNG(161), n), sr, 'low', 95, 0.9), b = filter(noise(new RNG(162), n), sr, 'low', 420, 0.7), c = filter(noise(new RNG(163), n), sr, 'band', 1300, 0.5), d = make(sr, seconds), m = Math.floor(sr * x); let g = 0.5, to = 0.5; const rng = new RNG(164);
  for (let i = 0; i < n; i++) { if (i % 1400 === 0) to = rng.range(0.25, 1); g += (to - g) * 0.0009; const t = i / sr; a[i] = Math.tanh(2.2 * a[i] * (0.8 + 0.2 * Math.sin(TAU * 7.3 * t + 2 * g))) + 0.55 * b[i] * (0.5 + g) + 0.12 * c[i] * g * g; }
  for (let i = 0; i < d.length; i++) d[i] = i < m ? a[i] * Math.sqrt(i / m) + a[i + d.length] * Math.sqrt(1 - i / m) : a[i]; return peak(d, 0.9);
}
/** The first wind in the game: slow gusts through trees, soft and wide, with a faint whistle at the hatch. Loops. */
export function wind(sr, seconds = 11) {
  const x = 1.2, n = Math.floor(sr * (seconds + x)), a = filter(noise(new RNG(171), n), sr, 'band', 330, 0.45), b = filter(noise(new RNG(172), n), sr, 'band', 2300, 0.4), c = filter(noise(new RNG(173), n), sr, 'band', 640, 9), d = make(sr, seconds), m = Math.floor(sr * x);
  for (let i = 0; i < n; i++) { const t = i / sr, g = 0.5 + 0.28 * Math.sin(TAU * t / 5.5 + 1) + 0.17 * Math.sin(TAU * t / 2.1) + 0.05 * Math.sin(TAU * t * 1.3); a[i] = a[i] * (0.35 + 0.65 * g) + 0.26 * b[i] * g * g + 0.10 * c[i] * g ** 3; }
  for (let i = 0; i < d.length; i++) d[i] = i < m ? a[i] * Math.sqrt(i / m) + a[i + d.length] * Math.sqrt(1 - i / m) : a[i]; return peak(d, 0.8);
}
/** Clips, lids and panels chattering against what holds them. Loops. */
export function buzz(sr, seconds = 4) {
  const rng = new RNG(137), d = make(sr, seconds); for (const [f, tone, g] of [[43, 2900, 0.6], [57, 4300, 0.35], [31, 1500, 0.8]]) for (let t = 0; t < seconds - 0.03; t += 1 / f * rng.range(0.9, 1.1)) { const i0 = Math.floor(t * sr), a = g * rng.range(0.3, 1) * (0.55 + 0.45 * Math.sin(TAU * t * 2 / seconds * Math.round(f / 12))); for (let i = 0; i < 0.02 * sr; i++) d[i0 + i] += a * Math.sin(TAU * tone * i / sr) * Math.exp(-i / sr / 0.0028); } return peak(d, 0.7);
}
/** Metal under load, running down the length of the station: stick and slip through a long, dull structure. */
export function groan(sr, n) {
  const rng = new RNG(140 + n), len = [3.4, 4.0, 4.6][n - 1], d = make(sr, len), f0 = [68, 57, 49][n - 1]; let ph = 0, wob = 0;
  for (let i = 0; i < d.length; i++) { const t = i / sr, u = t / len; if (i % 900 === 0) wob = rng.range(-1, 1); const f = f0 * (1 + 0.55 * Math.sin(Math.PI * u) ** 2 + 0.05 * Math.sin(TAU * 3.1 * t)) + wob * 1.3; ph += f / sr; const saw = 2 * (ph % 1) - 1, slip = Math.max(0, Math.sin(TAU * 7.3 * t + 3 * Math.sin(TAU * 0.6 * t))) ** 3; d[i] = saw * (0.35 + 0.65 * slip) * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.8; }
  const out = make(sr, len); for (const [f, q, g] of [[96, 5, 1], [171, 9, 0.75], [287, 12, 0.5], [463, 14, 0.28], [790, 16, 0.12]]) mix(out, filter(d.slice(), sr, 'band', f * (1 - 0.06 * n), q), g); return fade(peak(out, 0.95), sr, 0.3);
}
/** The solar wing going: one blow through every wall at once, then metal tearing and a long shudder. */
export function wingOff(sr) {
  const d = make(sr, 5.5), rng = new RNG(151), low = filter(noise(rng, d.length), sr, 'low', 120, 0.8), mid = filter(noise(rng, d.length), sr, 'band', 700, 0.7); let ph = 0;
  for (let i = 0; i < d.length; i++) { const t = i / sr, f = 29 + 62 * Math.exp(-t / 0.07); ph += f / sr; d[i] = Math.min(1, t / 0.002) * (1.5 * Math.sin(TAU * ph) * Math.exp(-t / 0.75) + 1.1 * low[i] * Math.exp(-t / 0.9) + 0.8 * mid[i] * Math.exp(-t / 0.10) + 0.22 * mid[i] * Math.exp(-(((t - 0.55) / 0.3) ** 2)) * (0.5 + 0.5 * Math.sin(TAU * 23 * t))); d[i] = Math.tanh(1.5 * d[i]); }
  mix(d, strike(sr, 'hull', { size: 2.4, seed: 12 }), 0.7, Math.floor(0.03 * sr)); return fade(peak(d, 1), sr, 1);
}
/** The explosion finishing on the far side of a shut hatch: one enormous blow, then air hissing out until there is none. */
export function blastDoor(sr) {
  const d = make(sr, 9), rng = new RNG(171), low = filter(noise(rng, d.length), sr, 'low', 95, 0.9), hiss = filter(noise(rng, d.length), sr, 'band', 2300, 0.5); let ph = 0;
  for (let i = 0; i < d.length; i++) { const t = i / sr, f = 26 + 70 * Math.exp(-t / 0.06); ph += f / sr; const out = Math.max(0, 1 - Math.max(0, t - 0.5) / 7.6); d[i] = Math.tanh(1.7 * Math.min(1, t / 0.0015) * (1.6 * Math.sin(TAU * ph) * Math.exp(-t / 0.6) + 1.3 * low[i] * Math.exp(-t / 1.1))) + 0.20 * hiss[i] * Math.min(1, t / 0.3) * out ** 1.6 * (0.85 + 0.15 * Math.sin(TAU * 5.1 * t)); }
  mix(d, strike(sr, 'hull', { size: 1.8, seed: 21 }), 0.8, 0); for (let k = 0; k < 9; k++) mix(d, strike(sr, 'metal', { size: rng.range(0.7, 2), seed: 30 + k }), rng.range(0.06, 0.22), Math.floor(rng.range(0.05, 1.3) * sr)); return fade(peak(d, 1), sr, 0.6);
}
/** Twelve small motors turning hooks, each starting a moment after the last, until one of them has to push against something. */
export function hooks(sr) {
  const d = make(sr, 5.4), rng = new RNG(77); for (let k = 0; k < 12; k++) { const at = 0.45 + k * 0.27, bad = k === 6, len = bad ? 5.4 - at : 0.62, f0 = rng.range(150, 185); let ph = 0; for (let i = Math.floor(at * sr), n = 0; i < d.length && n < len * sr; i++, n++) { const t = n / sr, strain = bad ? Math.max(0, t - 0.5) : 0, f = f0 * Math.min(1, t / 0.12) * (1 - 0.42 * Math.min(1, strain / 2.6)); ph += f / sr; const e = Math.min(1, t / 0.04) * Math.min(1, (len - t) / 0.08); d[i] += e * (bad ? 0.24 : 0.16) * (Math.sin(TAU * ph) + 0.5 * Math.sin(TAU * ph * 3) + 0.35 * Math.sin(TAU * ph * 7) * (0.7 + 0.3 * Math.sin(TAU * 31 * t))); } if (!bad) mix(d, strike(sr, 'metal', { size: 0.8, seed: 60 + k }), 0.5, Math.floor((at + 0.6) * sr)); }
  return fade(peak(filter(d, sr, 'low', 2600), 0.9), sr, 0.03);
}
/** Everything loose on board meeting a wall at once, as a small microphone heard it. */
export function crash(sr) {
  const d = make(sr, 2.6), rng = new RNG(91), kinds = ['metal', 'plastic', 'hull', 'metal', 'glass']; for (let k = 0; k < 60; k++) mix(d, strike(sr, kinds[k % kinds.length], { size: rng.range(0.3, 1.9), seed: 200 + k }), rng.range(0.15, 0.9), Math.floor(rng.next() ** 2.2 * 1.3 * sr));
  const n = filter(noise(rng, d.length), sr, 'band', 700, 0.5); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.tanh(3.2 * (d[i] + 0.8 * n[i] * Math.exp(-t / 0.22))); } filter(filter(d, sr, 'high', 380), sr, 'low', 3400); return fade(peak(d), sr, 0.4);
}

// ---- gas, up close
/** Loops of escaping gas: thin (a crack, steady), spit (close detail: turbulence tearing at the ear), whistle (a small round hole), frost (ice ticking as metal cools). */
export function gas(sr, kind, seconds = 5) {
  const rng = new RNG({ thin: 301, spit: 303, whistle: 305, frost: 307 }[kind]), n = Math.floor(sr * seconds), x = Math.floor(sr * 0.5), m = n + x, d = new Float32Array(m), white = () => noise(rng, m);
  const wander = (rate, lo, hi) => { let v = (lo + hi) / 2, to = v; const every = Math.floor(sr / rate), k = 4 / every; return (i) => { if (i % every === 0) to = rng.range(lo, hi); v += (to - v) * k; return v; }; };
  if (kind === 'thin') { const a = filter(white(), sr, 'band', 5400, 0.7), b = filter(white(), sr, 'band', 2100, 0.8), w = wander(9, 0.75, 1); for (let i = 0; i < m; i++) d[i] = (a[i] + 0.35 * b[i]) * w(i); }
  if (kind === 'spit') { const a = filter(white(), sr, 'high', 4200), b = filter(white(), sr, 'band', 900, 0.6), w = wander(38, 0.15, 1), s = wander(6, 0.4, 1); for (let i = 0; i < m; i++) { const g = w(i); d[i] = a[i] * g * g + 0.75 * b[i] * s(i) * (0.4 + 0.6 * g); } }
  if (kind === 'whistle') { const a = filter(white(), sr, 'band', 2650, 22), b = filter(white(), sr, 'band', 3970, 26), c = filter(white(), sr, 'band', 5200, 0.8), w = wander(3, 0.45, 1); for (let i = 0; i < m; i++) d[i] = 2.4 * a[i] * w(i) + 1.1 * b[i] + 0.55 * c[i]; }
  if (kind === 'frost') { const a = filter(white(), sr, 'band', 3400, 0.6), w = wander(2, 0.3, 1); for (let i = 0; i < m; i++) d[i] = 0.16 * a[i] * w(i); for (let t = 0.05; t < seconds; t += 0.02 + 0.5 * rng.next() ** 3) { const i0 = Math.floor(t * sr), f = rng.range(2600, 7800), g = 0.15 + rng.next() ** 3, l = rng.range(0.002, 0.009); for (let i = 0; i < l * 7 * sr && i0 + i < m; i++) d[i0 + i] += g * Math.exp(-i / sr / l) * (Math.sin(TAU * f * i / sr) + 0.5 * Math.sin(TAU * f * 1.63 * i / sr)); } }
  const o = new Float32Array(n); for (let i = 0; i < n; i++) { const k = Math.min(1, i / x); o[i] = d[i] * Math.sqrt(k) + (i < x ? d[n + i] * Math.sqrt(1 - k) : 0); } return peak(o, 0.8);
}

// ---- what his hands do: cloth, skin or rubber first, then the thing itself
/** Cloth moving: a few overlapping strokes. */
function rustle(sr, seed, len, f = 2300, strokes = 3) { const rng = new RNG(seed * 13 + 5), d = make(sr, len + 0.04); for (let k = 0; k < strokes; k++) { const l = len * rng.range(0.35, 0.7), at = rng.range(0, len - l), s = filter(noise(rng, Math.floor(sr * l)), sr, 'band', f * rng.range(0.6, 1.5), 0.7); let g = 0.5; for (let i = 0; i < s.length; i++) { if (i % 160 === 0) g += (rng.range(0.1, 1) - g) * 0.5; s[i] *= g * Math.sin(Math.PI * i / s.length) ** 1.4; } mix(d, s, rng.range(0.5, 1), Math.floor(at * sr)); } return fade(peak(d), sr); }
/** Something rubbed along a surface; stick makes it stutter. */
function rub(sr, seed, len, f, { q = 1, stick = 0, rise = 0 } = {}) { const rng = new RNG(seed * 17 + 3), n = Math.floor(sr * len), a = filter(noise(rng, n), sr, 'band', f, q), b = filter(noise(rng, n), sr, 'band', f * 2.6, q), d = make(sr, len + 0.03); let ph = 0; for (let i = 0; i < n; i++) { const t = i / n; ph += (34 + 60 * t * (1 + rise)) / sr; d[i] = (a[i] * (1 - t * rise) + b[i] * (0.3 + rise * t)) * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7 * (1 - stick + stick * Math.max(0, Math.sin(TAU * ph)) ** 3); } return fade(peak(d), sr); }
/** Several finished sounds, each at its own time: [[seconds, samples, gain], ...]. */
function layer(sr, parts) { const d = new Float32Array(Math.max(...parts.map(([t, s]) => Math.floor(t * sr) + s.length))); for (const [t, s, g] of parts) mix(d, s, g, Math.floor(t * sr)); return fade(peak(d), sr); }
const hit = (sr, m, size, seed) => strike(sr, m, { size, seed });
Object.assign(TAKES, {
  cloth: (sr, s) => rustle(sr, s, 0.34 + 0.05 * s, 2100),
  skin: (sr, s) => layer(sr, [[0, hit(sr, 'fabric', 0.55, s), 1], [0.006, rub(sr, s, 0.09, 1500), 0.35]]),
  slide: (sr, s) => layer(sr, [[0, rub(sr, s, 0.42 + 0.06 * s, 1250, { q: 0.8 }), 1], [0.03, rub(sr, s + 9, 0.3, 3600), 0.25]]),
  shove: (sr, s) => layer(sr, [[0, rustle(sr, s, 0.4, 1500), 0.6], [0.05, hit(sr, 'fabric', 1.2, s), 0.9], [0.055, hit(sr, 'hull', 0.8, s), 0.35], [0.12, rub(sr, s, 0.55, 520, { q: 0.5 }), 0.22]]),
  pick: (sr, s) => layer(sr, [[0, rustle(sr, s, 0.16, 2600, 2), 0.5], [0.05, hit(sr, 'fabric', 0.5, s), 0.9]]),
  toss: (sr, s) => layer(sr, [[0, rustle(sr, s, 0.26, 1900), 1], [0.08, rub(sr, s, 0.24, 700, { q: 0.6, rise: 0.5 }), 0.7]]),
  blip: (sr, s) => { const d = make(sr, 0.5), f = 1180 * 2 ** (((s * 2) % 5) / 48); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.min(1, t / 0.0008) * (Math.sin(TAU * (f + 900 * Math.exp(-t / 0.012)) * t) * Math.exp(-t / 0.05) + 0.4 * Math.sin(TAU * f * 1.51 * t) * Math.exp(-t / 0.09)); } return fade(peak(d), sr); }, // a drop of water, caught
  button: (sr, s) => layer(sr, [[0, hit(sr, 'plastic', 0.9, s), 0.5], [0.004, hit(sr, 'fabric', 0.4, s), 0.4], [0.075 + 0.006 * (s % 3), hit(sr, 'plastic', 0.6, s + 7), 0.9]]),
  toggle: (sr, s) => layer(sr, [[0, rub(sr, s, 0.03, 3000), 0.25], [0.028, hit(sr, 'metal', 0.35, s), 0.8], [0.032, hit(sr, 'plastic', 1.3, s), 1], [0.040, hit(sr, 'hull', 0.35, s), 0.3]]),
  key: (sr, s) => layer(sr, [...Array.from({ length: 5 }, (_, i) => [0.045 * i + 0.004 * ((i * s) % 3), hit(sr, 'metal', 0.28, s + i), 0.3 + 0.08 * i]), [0.27, hit(sr, 'metal', 0.6, s + 9), 1], [0.275, hit(sr, 'hull', 0.4, s), 0.4]]),
  turnkey: (sr, s) => layer(sr, [[0, rub(sr, s, 0.16, 1700, { stick: 0.7 }), 0.4], [0.15, hit(sr, 'metal', 1.1, s), 0.8], [0.156, hit(sr, 'hull', 0.7, s), 1], [0.30, hit(sr, 'metal', 0.5, s + 3), 0.35]]),
  buckle: (sr, s) => layer(sr, [[0, rustle(sr, s, 0.2, 2800, 2), 0.35], [0.16, hit(sr, 'metal', 0.42, s), 0.7], [0.19, hit(sr, 'plastic', 0.7, s), 1], [0.194, hit(sr, 'fabric', 0.8, s), 0.5]]),
  webbing: (sr, s) => layer(sr, [[0, rub(sr, s, 0.5, 1900, { stick: 0.85, rise: 0.4 }), 1], [0.02, rustle(sr, s, 0.48, 1200), 0.35], [0.5, hit(sr, 'fabric', 0.9, s), 0.8], [0.51, hit(sr, 'plastic', 0.8, s), 0.45]]),
  rubber: (sr, s) => { const n = Math.floor(sr * 0.6), d = make(sr, 0.62), rng = new RNG(s * 5 + 2); let ph = 0; for (let i = 0; i < n; i++) { const t = i / n; ph += (105 + 85 * Math.sin(Math.PI * t) + 10 * rng.next()) / sr; d[i] = ((ph % 1) < 0.16 ? 1 : -0.18) * Math.sin(Math.PI * t) ** 2; } filter(d, sr, 'band', 760, 1.1); return layer(sr, [[0, peak(d), 0.6], [0.05, rustle(sr, s, 0.45, 900), 0.7], [0.5, hit(sr, 'fabric', 0.7, s), 0.9]]); },
  wheel: (sr, s) => layer(sr, [[0, rub(sr, s, 0.8, 620, { q: 5, stick: 0.6 }), 0.9], ...Array.from({ length: 5 }, (_, i) => [0.08 + i * 0.14, hit(sr, 'metal', 0.5 + 0.1 * (i % 2), s + i), 0.22]), [0.8, hit(sr, 'hull', 0.5, s), 0.7]]),
  grind: (sr, s) => layer(sr, [[0, rub(sr, s, 0.16, 480, { q: 2.5, stick: 0.8 }), 1], [0.10, hit(sr, 'metal', 0.9, s), 0.55], [0.104, hit(sr, 'hull', 0.6, s), 0.7]]),
  pry: (sr, s) => layer(sr, [[0, rub(sr, s, 0.45, 850, { q: 4, stick: 0.9, rise: 0.6 }), 0.8], [0.45, hit(sr, 'metal', 1.8, s), 1], [0.46, hit(sr, 'hull', 0.9, s), 0.9], [0.62, hit(sr, 'metal', 1.2, s + 4), 0.3]]),
  thud: (sr, s) => layer(sr, [[0, hit(sr, 'hull', 1.3, s), 1], [0.002, hit(sr, 'plastic', 2.4, s), 0.5], [0.09, hit(sr, 'metal', 1.5, s), 0.18], [0.13, hit(sr, 'hull', 0.9, s + 5), 0.3]]),
  relay: (sr, s) => layer(sr, [[0, hit(sr, 'metal', 0.6, s), 0.5], [0.003, hit(sr, 'hull', 0.6, s), 1], [0.05, hit(sr, 'metal', 0.45, s + 2), 0.3]]), // the ring takes the power, somewhere behind a panel
  lamp: (sr, s) => { const rng = new RNG(s * 11), d = make(sr, 1.4); for (const at of [0, 0.45, 1.24]) { const i0 = Math.floor(at * sr), g = rng.range(0.6, 1); for (let i = 0; i < 0.14 * sr && i0 + i < d.length; i++) { const t = i / sr; d[i0 + i] += g * (Math.exp(-t / 0.004) * (rng.next() * 2 - 1) + 0.5 * Math.exp(-t / 0.03) * Math.sin(TAU * 3150 * t) + 0.25 * Math.sign(Math.sin(TAU * 100 * t)) * Math.exp(-t / 0.05)); } } return fade(peak(d), sr); }, // timed with the three blinks in dread.js
  done: (sr, s) => { const d = make(sr, 0.5); for (const [at, f] of [[0, 1046.5], [0.07, 1568]]) for (let i = Math.floor(at * sr); i < d.length; i++) { const t = i / sr - at; d[i] += Math.min(1, t / 0.004) * Math.exp(-t / 0.09) * (Math.sin(TAU * f * t) + 0.15 * Math.sin(TAU * f * 2 * t + s * 0)); } return fade(peak(d), sr, 0.1); },
});
