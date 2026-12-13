import { describe, it, expect } from 'vitest';
import { RNG, hash32 } from '../src/core/rng.js';
import { Noise3 } from '../src/core/noise.js';

describe('seeded randomness', () => {
  it('is deterministic per seed', () => {
    const a = new RNG(42), b = new RNG(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it('differs between seeds and stays in [0,1)', () => {
    const a = new RNG(1), b = new RNG(2);
    let same = 0;
    for (let i = 0; i < 1000; i++) { const x = a.next(); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); if (x === b.next()) same++; }
    expect(same).toBe(0);
  });
  it('forks independent streams', () => {
    const r = new RNG(7); const f1 = r.fork('a'), f2 = r.fork('b');
    expect(f1.next()).not.toBe(f2.next());
  });
  it('hash is stable', () => { expect(hash32('iss')).toBe(hash32('iss')); expect(hash32('iss')).not.toBe(hash32('isS')); });
  it('noise is deterministic and bounded', () => {
    const n1 = new Noise3(5), n2 = new Noise3(5);
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37, y = i * 0.11, z = i * 0.53;
      const v = n1.fbm(x, y, z, 5);
      expect(v).toBe(n2.fbm(x, y, z, 5));
      expect(Math.abs(v)).toBeLessThan(1.2);
    }
  });
});
