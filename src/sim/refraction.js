// How the Earth's air bends the light of the Sun and Moon as they set, seen from orbit. Bending grows
// towards the ground, so the lower edge is lifted more than the upper one and the disc looks squashed.
import { EARTH_RADIUS_KM } from './orbit.js';

const GROUND_BEND = 0.0204, SCALE_KM = 7.6; // 70 arcminutes for a ray that grazes the sea; the air thins e-fold every 7.6 km

/** Bend (radians) of a ray whose lowest point is h km up. */
export const bend = (h) => GROUND_BEND * Math.exp(-Math.max(h, 0) / SCALE_KM);

/** True elevation (radians, negative below the horizontal) -> apparent elevation, for an observer r km from the Earth's centre. */
export function apparentElevation(e, r) {
  if (e >= 0) return e;
  const lowest = (a) => r * Math.cos(a) - EARTH_RADIUS_KM, limb = -Math.acos(EARTH_RADIUS_KM / r);
  if (lowest(e) > 90) return e;
  if (e <= limb - GROUND_BEND) return e; // fully behind the Earth
  let lo = limb, hi = 0; // the ray seen at angle a came from a - bend: find a
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (m - bend(lowest(m)) < e) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Lift of the centre (radians) and vertical squash (0..1] of a disc of angular radius s at true elevation e. */
export function setting(e, s, r) {
  const top = apparentElevation(e + s, r), bottom = apparentElevation(e - s, r);
  if (bottom === e - s && top !== e + s) return { lift: apparentElevation(e, r) - e, squash: 0.2 }; // lower edge already gone
  return { lift: (top + bottom) / 2 - e, squash: Math.min(1, Math.max(0.2, (top - bottom) / (2 * s))) };
}
