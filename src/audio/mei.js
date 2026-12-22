// Mei's sentence, and the ring's hum, which is the same sentence: time at the heart of the ring had almost stopped,
// so it has been coming out for over an hour, far too low to be words. Pure functions, like synth.js.
import { RNG } from '../core/rng.js';

const TAU = Math.PI * 2;
// what each sound is made of: three formants (Hz), how voiced, how much breath, and whether the mouth is closed
const PHONES = {
  EH: [640, 2150, 2900, 1, 0], AA: [860, 1230, 2800, 1, 0], AH: [700, 1420, 2750, 0.9, 0], IY: [320, 2700, 3250, 0.9, 0], ER: [510, 1500, 1850, 0.95, 0], OW: [480, 950, 2700, 1, 0], UW: [370, 900, 2650, 0.9, 0],
  N: [270, 1500, 2600, 0.42, 0], M: [260, 1000, 2300, 0.42, 0], DH: [300, 1350, 2600, 0.45, 0.10], B: [240, 850, 2300, 0.14, 0], D: [260, 1700, 2650, 0.22, 0.02], K: [350, 2300, 2900, 0, 0], KH: [350, 2500, 3000, 0.1, 0.55], TH: [350, 1400, 2700, 0.1, 0.18],
};
// "...anybody on the other key?" [sound, seconds, pitch at its start]
const LINE = [['EH', 0.13, 212], ['N', 0.06, 218], ['IY', 0.08, 220], ['B', 0.05, 214], ['AA', 0.13, 222], ['D', 0.03, 214], ['IY', 0.11, 208], ['AA', 0.13, 200], ['N', 0.07, 198], ['DH', 0.04, 194], ['AH', 0.06, 194], ['AH', 0.12, 206], ['DH', 0.05, 208], ['ER', 0.14, 202], ['K', 0.06, 206], ['KH', 0.045, 210], ['IY', 0.34, 232]];
export const LINE_SECONDS = LINE.reduce((s, l) => s + l[1], 0);
const BEFORE = ['M', 'OW', 'N', 'AH', 'M', 'AA', 'N', 'EH', 'M', 'UW', 'AA', 'N'];

/** A voice at normal speed. list: [sound, seconds, pitch]. Every loop is one sample of a throat, a mouth and lips. */
export function speech(sr, list, seed = 3) {
  const rng = new RNG(seed), total = list.reduce((s, l) => s + l[1], 0), n = Math.floor(total * sr), d = new Float32Array(n), starts = []; let at = 0; for (const l of list) { starts.push(at); at += l[1]; }
  const v = (i) => PHONES[list[Math.max(0, Math.min(list.length - 1, i))][0]], z = [0, 0, 0, 0, 0, 0, 0, 0], F = [0, 0, 0], W = [75, 105, 160, 260]; let k = 0, ph = 0, g1 = 0, voiced = 0, air = 0, coef = [], shimmer = 1;
  for (let i = 0; i < n; i++) {
    const t = i / sr; while (k < list.length - 1 && t >= starts[k + 1]) k++; const len = list[k][1], u = (t - starts[k]) / len, glide = Math.min(0.045, len * 0.5), a = v(k), into = Math.min(1, (t - starts[k]) / glide), left = Math.min(1, (starts[k] + len - t) / glide), m = 0.5 + 0.5 * into, l = 0.5 + 0.5 * left;
    const at3 = (q) => (a[q] * m + v(k - 1)[q] * (1 - m)) * l + v(k + 1)[q] * (1 - l);
    if (i % 24 === 0) { for (let q = 0; q < 3; q++) F[q] = at3(q); coef = [...F, 3900].map((f, q) => { const r = Math.exp(-Math.PI * W[q] / sr), c = -r * r, b = 2 * r * Math.cos(TAU * f / sr); return [1 - b - c, b, c]; }); }
    voiced += (a[3] - voiced) * 0.004; air += (a[4] - air) * 0.008; const p0 = list[k][2], p1 = list[k + 1]?.[2] ?? p0 * 1.10, pitch = (p0 + (p1 - p0) * u) * (1 + 0.010 * Math.sin(TAU * 5.3 * t) * Math.min(1, u * 2));
    ph += pitch / sr; if (ph >= 1) { ph -= 1; shimmer = 1 + rng.range(-0.05, 0.05); } const open = 0.62, pulse = ph < open ? Math.sin(Math.PI * (ph / open) ** 1.4) ** 2 : 0, source = (pulse - g1) * 14 * shimmer; g1 = pulse; // the folds open slowly and snap shut
    let x = source * voiced + (rng.next() * 2 - 1) * (air * 0.5 + 0.018 * voiced * pulse); for (let q = 0; q < 4; q++) { const [A, B, C] = coef[q], y = A * x + B * z[q * 2] + C * z[q * 2 + 1]; z[q * 2 + 1] = z[q * 2]; z[q * 2] = y; x = y; } d[i] = x;
  }
  let m = 0; for (const s of d) m = Math.max(m, Math.abs(s)); for (let i = 0; i < n; i++) d[i] /= m || 1; return d;
}

/** Speed of the sentence, t seconds after the keys turn: a sixth of normal, held, then up to normal over `climb` seconds. */
export const SLOW = 0.17;
export const speed = (t, hold = 2, climb = 12) => (t < hold ? SLOW : t >= hold + climb ? 1 : SLOW * (1 / SLOW) ** (((t - hold) / climb) ** 1.25));

/** The hum of the ring becoming her voice. The words begin exactly when time is back to normal. */
export function humToVoice(sr, hold = 2, climb = 12) {
  let need = 0; const N0 = Math.floor((hold + climb) * sr); for (let i = 0; i < N0; i++) need += speed(i / sr, hold, climb) / sr;
  const rng = new RNG(8), list = []; let at = 0, k = 0; while (at < need - 1e-6) { const s = Math.min(need - at, rng.range(0.16, 0.34) * (BEFORE[k % BEFORE.length].length === 1 ? 0.6 : 1.15)); list.push([BEFORE[k % BEFORE.length], Math.max(s, 0.02), 206 + 10 * Math.sin(k * 1.7)]); at += Math.max(s, 0.02); k++; }
  const src = speech(sr, [...list, ...LINE]), out = new Float32Array(N0 + Math.floor((LINE_SECONDS + 0.1) * sr)); let p = 0, e = 0.02;
  for (let i = 0; i < out.length; i++) { const t = i / sr, j = Math.floor(p), f = p - j, x = j + 1 < src.length ? src[j] * (1 - f) + src[j + 1] * f : 0; e += (x * x - e) * (t < hold + climb ? 0.00006 : 0.00002); out[i] = x / Math.sqrt(e + 0.004); p += speed(t, hold, climb); } // kept at an even loudness
  let m = 0; for (const s of out) m = Math.max(m, Math.abs(s)); const fade = Math.floor(sr * 0.08); for (let i = 0; i < out.length; i++) out[i] = out[i] / m * Math.min(1, i / fade, (out.length - i) / fade); return out;
}
