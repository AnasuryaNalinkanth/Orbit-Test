import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as O from '../src/sim/orbit.js';
import { apparentElevation, setting, bend } from '../src/sim/refraction.js';

const b = fs.readFileSync('public/sky/stars.bin'), S = new Float32Array(b.buffer, b.byteOffset, b.length / 4), stars = [];
for (let i = 0; i < S.length; i += 4) stars.push({ ra: S[i], dec: S[i + 1], mag: S[i + 2], bv: S[i + 3] });
const unit = (ra, dec) => [Math.cos(dec * O.DEG) * Math.cos(ra * O.DEG), Math.cos(dec * O.DEG) * Math.sin(ra * O.DEG), Math.sin(dec * O.DEG)];

describe('sky', () => {
  it('has the well-known stars where they belong', () => { // J2000 positions and magnitudes
    for (const [name, ra, dec, mag] of [['Sirius', 101.287, -16.716, -1.46], ['Vega', 279.235, 38.784, 0.03], ['Betelgeuse', 88.793, 7.407, 0.5], ['Polaris', 37.95, 89.264, 2.02], ['Acrux', 186.65, -63.099, 1.33], ['Errai', 354.837, 77.632, 3.21]]) {
      const u = unit(ra, dec), hit = stars.filter((s) => O.dot(unit(s.ra, s.dec), u) > Math.cos(0.02 * O.DEG)).sort((x, y) => x.mag - y.mag)[0];
      expect(hit, name).toBeTruthy(); expect(Math.abs(hit.mag - mag), name).toBeLessThan(0.15);
    }
  });
  it('covers the whole sky down to magnitude 6', () => { expect(stars.filter((s) => s.mag < 6).length).toBeGreaterThan(5000); });
  it('puts the Moon within half a degree of a published position', () => { // Meeus, Astronomical Algorithms, example 47.a
    const lon = 133.162655 * O.DEG, lat = -3.229126 * O.DEG, eps = 23.44 * O.DEG, m = O.moonPositionECI(2448724.5);
    const u = [Math.cos(lat) * Math.cos(lon), Math.cos(eps) * Math.cos(lat) * Math.sin(lon) - Math.sin(eps) * Math.sin(lat), Math.sin(eps) * Math.cos(lat) * Math.sin(lon) + Math.cos(eps) * Math.sin(lat)];
    expect(Math.acos(O.dot(O.norm(m), u)) / O.DEG).toBeLessThan(0.5); expect(Math.abs(Math.hypot(...m) - 368409.7)).toBeLessThan(1500);
  });
  it('gives a full Moon and a new Moon on eclipse days', () => {
    const angle = (ms) => Math.acos(O.dot(O.norm(O.moonPositionECI(O.julianDate(ms))), O.sunDirectionECI(O.julianDate(ms)))) / O.DEG;
    expect(angle(Date.UTC(2025, 2, 14, 6, 59))).toBeGreaterThan(178); // total lunar eclipse
    expect(angle(Date.UTC(2024, 3, 8, 18, 17))).toBeLessThan(1.5);    // total solar eclipse
  });
  it('lifts and flattens a setting disc, and leaves a high one alone', () => {
    const r = O.EARTH_RADIUS_KM + 418, limb = -Math.acos(O.EARTH_RADIUS_KM / r), s = O.SUN_ANGULAR_RADIUS;
    expect(setting(0.2, s, r).lift).toBeCloseTo(0, 12); expect(setting(0.2, s, r).squash).toBeCloseTo(1, 9);
    let last = 1; for (const up of [0.03, 0.02, 0.014, 0.01, 0.006]) { const q = setting(limb + up, s, r); expect(q.squash).toBeLessThanOrEqual(last + 1e-6); expect(q.lift).toBeGreaterThanOrEqual(0); last = q.squash; }
    expect(last).toBeLessThan(0.7);
    const a = apparentElevation(limb + 0.01, r); expect(a - bend(r * Math.cos(a) - O.EARTH_RADIUS_KM)).toBeCloseTo(limb + 0.01, 8);
  });
});
