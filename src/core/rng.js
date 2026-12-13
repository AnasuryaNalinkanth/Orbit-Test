// Seeded random numbers and hashing. Every procedural system in the project
// derives its randomness from here so that geometry, textures and bakes are
// reproducible bit-for-bit from a seed.

/** 32-bit string/number hash (FNV-1a then avalanche). */
export function hash32(input) {
  let h = 0x811c9dc5;
  const s = String(input);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Mulberry32-based generator with helpers. */
export class RNG {
  constructor(seed = 1) {
    this.state = (typeof seed === 'number' ? seed : hash32(seed)) >>> 0;
    if (this.state === 0) this.state = 0x9e3779b9;
  }
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  /** Approximately normal (Irwin-Hall, 4 terms). */
  gauss(mean = 0, sd = 1) {
    const s = this.next() + this.next() + this.next() + this.next() - 2;
    return mean + sd * s * 1.7320508;
  }
  /** Fork a child generator so sub-systems don't perturb each other's sequences. */
  fork(label) { return new RNG(hash32(`${this.state}:${label}`)); }
}
