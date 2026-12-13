// Deterministic gradient noise (3D) and fBm helpers used by the offline
// texture pipeline. The GLSL side has its own equivalent in render/glsl.js.

import { RNG } from './rng.js';

export class Noise3 {
  constructor(seed = 1) {
    const rng = new RNG(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  // Improved-Perlin style gradient noise in [-1,1] (approximately).
  noise(x, y, z) {
    const P = this.perm;
    let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    x -= X; y -= Y; z -= Z;
    X &= 255; Y &= 255; Z &= 255;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z;
    const B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
    const g = Noise3.grad;
    return lerp(w,
      lerp(v, lerp(u, g(P[AA], x, y, z), g(P[BA], x - 1, y, z)),
              lerp(u, g(P[AB], x, y - 1, z), g(P[BB], x - 1, y - 1, z))),
      lerp(v, lerp(u, g(P[AA + 1], x, y, z - 1), g(P[BA + 1], x - 1, y, z - 1)),
              lerp(u, g(P[AB + 1], x, y - 1, z - 1), g(P[BB + 1], x - 1, y - 1, z - 1))));
  }
  static grad(hash, x, y, z) {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }
  fbm(x, y, z, octaves = 5, lacunarity = 2.0, gain = 0.5) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < octaves; i++) {
      s += a * this.noise(x * f, y * f, z * f);
      n += a; a *= gain; f *= lacunarity;
    }
    return s / n;
  }
  ridged(x, y, z, octaves = 5) {
    let a = 0.5, f = 1, s = 0, prev = 1;
    for (let i = 0; i < octaves; i++) {
      let n = 1 - Math.abs(this.noise(x * f, y * f, z * f));
      n *= n; s += n * a * prev; prev = n; a *= 0.5; f *= 2.0;
    }
    return s;
  }
  /** Tileable 2D noise on a torus mapped into 4D-ish via two circles (period 1). */
  tile2(u, v, freq, octaves = 4) {
    // map (u,v) on unit torus to 3D using a cheap embedding; seamless in u and v
    const TAU = Math.PI * 2;
    let s = 0, a = 1, n = 0, f = freq;
    for (let i = 0; i < octaves; i++) {
      const r = f / TAU;
      const x = Math.cos(u * TAU) * r, y = Math.sin(u * TAU) * r;
      const z = Math.cos(v * TAU) * r + 17.3 * i, w = Math.sin(v * TAU) * r;
      s += a * (this.noise(x, y, z + w * 0.7071) * 0.5 + this.noise(y + 31.1, w, x * 0.7071 + z) * 0.5);
      n += a; a *= 0.5; f *= 2;
    }
    return s / n;
  }
}

export function lerp(t, a, b) { return a + t * (b - a); }
export function clamp(x, a = 0, b = 1) { return x < a ? a : x > b ? b : x; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
