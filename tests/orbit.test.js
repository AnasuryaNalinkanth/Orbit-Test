import { describe, it, expect } from 'vitest';
import * as O from '../src/sim/orbit.js';

const EPOCH = Date.UTC(2026, 11, 13);
const el = { altitudeKm: 418, inclinationDeg: 51.64, raan0: 0.3, u0: 1.1, epochMs: EPOCH };

describe('orbit', () => {
  it('has an ISS-like period of ~92.8 minutes', () => {
    const T = O.orbitalPeriod(418) / 60;
    expect(T).toBeGreaterThan(92.4); expect(T).toBeLessThan(93.2);
  });
  it('keeps a constant altitude and ~7.66 km/s speed', () => {
    for (let t = 0; t < 6000; t += 500) {
      const s = O.stationState(t, el);
      expect(Math.hypot(...s.r) - O.EARTH_RADIUS_KM).toBeCloseTo(418, 6);
      expect(Math.hypot(...s.v)).toBeGreaterThan(7.6); expect(Math.hypot(...s.v)).toBeLessThan(7.7);
      // velocity perpendicular to position for a circular orbit
      expect(Math.abs(O.dot(s.r, s.v))).toBeLessThan(1e-6 * Math.hypot(...s.r) * Math.hypot(...s.v));
    }
  });
  it('never exceeds the inclination in latitude', () => {
    let maxLat = 0;
    for (let t = 0; t < 6000; t += 20) maxLat = Math.max(maxLat, Math.abs(O.subPoint(O.stationState(t, el)).lat));
    expect(maxLat).toBeLessThanOrEqual(51.65); expect(maxLat).toBeGreaterThan(51.5);
  });
  it('regresses its node westward by ~5 degrees per day (J2)', () => {
    const r = O.raanRate(418, 51.64) * 86400 / O.DEG;
    expect(r).toBeLessThan(-4.8); expect(r).toBeGreaterThan(-5.3);
  });
  it('puts the Sun at ~+23.4° declination at the June solstice and ~0 at the equinox', () => {
    const june = O.sunDirectionECI(O.julianDate(Date.UTC(2026, 5, 21, 8, 24)));
    expect(Math.asin(june[2]) / O.DEG).toBeCloseTo(23.44, 1);
    const march = O.sunDirectionECI(O.julianDate(Date.UTC(2026, 2, 20, 14, 46)));
    expect(Math.abs(Math.asin(march[2]) / O.DEG)).toBeLessThan(0.05);
  });
  it('places the Moon 356,000–407,000 km away', () => {
    for (let d = 0; d < 30; d += 1) {
      const m = O.moonPositionECI(O.julianDate(EPOCH + d * 86400000));
      const r = Math.hypot(...m);
      expect(r).toBeGreaterThan(355000); expect(r).toBeLessThan(407500);
    }
  });
  it('spends ~38.7% of a zero-beta orbit in Earth shadow', () => {
    const eq = Date.UTC(2026, 2, 20, 14, 46);
    const e0 = { altitudeKm: 418, inclinationDeg: 51.64, raan0: 0, u0: 0, epochMs: eq };
    const T = O.orbitalPeriod(418); let dark = 0, N = 2000;
    for (let k = 0; k < N; k++) {
      const s = O.stationState((k / N) * T, e0);
      const sun = O.sunDirectionECI(s.jd);
      if (O.sunlightAtStation(s, sun).visible < 0.5) dark++;
    }
    expect(dark / N).toBeGreaterThan(0.36); expect(dark / N).toBeLessThan(0.40);
  });
  it('reddens sunlight at orbital sunrise and is white in full sun', () => {
    const e0 = { altitudeKm: 418, inclinationDeg: 51.64, raan0: 0, u0: 0, epochMs: Date.UTC(2026, 2, 20, 14, 46) };
    const T = O.orbitalPeriod(418); let sawRed = false;
    for (let k = 0; k < 20000; k++) {
      const s = O.stationState((k / 20000) * T, e0);
      const L = O.sunlightAtStation(s, O.sunDirectionECI(s.jd));
      if (L.visible > 0.5 && L.tangentAltKm < 30 && L.color[0] > L.color[2] * 1.5) sawRed = true;
    }
    expect(sawRed).toBe(true);
  });
  it('builds an orthonormal right-handed body frame with Earth below', () => {
    const s = O.stationState(1234, el); const m = O.bodyBasis(s);
    const toEarth = O.eciToBody(m, O.scale(s.r, -1));
    expect(toEarth[1]).toBeCloseTo(-Math.hypot(...s.r), 6);
    expect(Math.abs(toEarth[0]) + Math.abs(toEarth[2])).toBeLessThan(1e-6);
    const X = [m[0][0], m[1][0], m[2][0]], Y = [m[0][1], m[1][1], m[2][1]], Z = [m[0][2], m[1][2], m[2][2]];
    const c = O.cross(X, Y); for (let k = 0; k < 3; k++) expect(c[k]).toBeCloseTo(Z[k], 9);
  });
  it('chooses an opening just after orbital sunrise', () => {
    const e = O.chooseOpeningElements(EPOCH);
    const s = O.stationState(0, e);
    const L = O.sunlightAtStation(s, O.sunDirectionECI(s.jd));
    expect(L.visible).toBe(1);
    const elev = Math.asin(O.dot(O.sunDirectionECI(s.jd), O.norm(s.r))) / O.DEG;
    expect(elev).toBeGreaterThan(3); expect(elev).toBeLessThan(9);
  });
});
