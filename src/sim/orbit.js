// Orbital and astronomical model. Pure functions, no rendering dependencies,
// shared by the main thread, the environment worker, the offline tests and
// the trailer capture (which runs it synchronously for determinism).
//
// Frames
//   ECI   : Earth-centred inertial, equatorial J2000-ish (x -> vernal equinox, z -> north pole), km.
//   ECEF  : Earth-fixed, x -> (lat 0, lon 0), z -> north pole, km.
//   BODY  : station body frame used by the renderer, metres for the station:
//           +X along-track (velocity), +Y zenith (away from Earth), +Z = X × Y.
//           The station flies a local-vertical/local-horizontal attitude, so
//           Earth is always "below" (-Y) and turns once per orbit around Z.

export const EARTH_RADIUS_KM = 6371.0;
export const MU_EARTH = 398600.4418;           // km^3/s^2
export const J2 = 1.08263e-3;
export const DEG = Math.PI / 180;
export const SUN_ANGULAR_RADIUS = 0.2666 * DEG;
export const MOON_RADIUS_KM = 1737.4;

export const DEFAULT_ORBIT = Object.freeze({
  altitudeKm: 418,
  inclinationDeg: 51.64,
});

/** Julian date from a Unix time in milliseconds. */
export function julianDate(ms) { return ms / 86400000 + 2440587.5; }

/** Greenwich mean sidereal time, radians. */
export function gmst(jd) {
  const d = jd - 2451545.0;
  const deg = 280.46061837 + 360.98564736629 * d;
  return wrap2pi(deg * DEG);
}

/** Unit vector toward the Sun in ECI (low-precision almanac formula, ~0.01°). */
export function sunDirectionECI(jd) {
  const n = jd - 2451545.0;
  const L = (280.460 + 0.9856474 * n) * DEG;
  const g = (357.528 + 0.9856003 * n) * DEG;
  const lambda = L + (1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG;
  const eps = (23.439 - 0.0000004 * n) * DEG;
  return [Math.cos(lambda), Math.cos(eps) * Math.sin(lambda), Math.sin(eps) * Math.sin(lambda)];
}

/** Moon position in ECI, km (low-precision series, ~0.3°). */
export function moonPositionECI(jd) {
  const T = (jd - 2451545.0) / 36525;
  const s = (a, b) => Math.sin((a + b * T) * DEG);
  const c = (a, b) => Math.cos((a + b * T) * DEG);
  const lon = (218.32 + 481267.881 * T
    + 6.29 * s(134.9, 477198.85) - 1.27 * s(259.2, -413335.38)
    + 0.66 * s(235.7, 890534.23) + 0.21 * s(269.9, 954397.70)
    - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.6, 966404.05)) * DEG;
  const lat = (5.13 * s(93.3, 483202.03) + 0.28 * s(228.2, 960400.87)
    - 0.28 * s(318.3, 6003.18) - 0.17 * s(217.6, -407332.20)) * DEG;
  const par = (0.9508 + 0.0518 * c(134.9, 477198.85) + 0.0095 * c(259.2, -413335.38)
    + 0.0078 * c(235.7, 890534.23) + 0.0028 * c(269.9, 954397.70)) * DEG;
  const dist = EARTH_RADIUS_KM / Math.sin(par);
  const eps = 23.439 * DEG;
  const x = Math.cos(lat) * Math.cos(lon);
  const y = Math.cos(lat) * Math.sin(lon);
  const z = Math.sin(lat);
  return [dist * x, dist * (Math.cos(eps) * y - Math.sin(eps) * z), dist * (Math.sin(eps) * y + Math.cos(eps) * z)];
}

/** Circular-orbit period, seconds. */
export function orbitalPeriod(altitudeKm) {
  const a = EARTH_RADIUS_KM + altitudeKm;
  return 2 * Math.PI * Math.sqrt(a * a * a / MU_EARTH);
}

/** Nodal regression rate from J2, rad/s (negative for prograde orbits). */
export function raanRate(altitudeKm, inclinationDeg) {
  const a = EARTH_RADIUS_KM + altitudeKm;
  const n = Math.sqrt(MU_EARTH / (a * a * a));
  return -1.5 * n * J2 * (EARTH_RADIUS_KM / a) ** 2 * Math.cos(inclinationDeg * DEG);
}

/**
 * Station orbital state at simulation time t (s since epoch).
 * elements = { altitudeKm, inclinationDeg, raan0 (rad), u0 (rad), epochMs }
 * heightKm, if given, is how high it is drawn; its pace and its track stay those of altitudeKm.
 */
export function stationState(t, el) {
  const a = EARTH_RADIUS_KM + el.altitudeKm;
  const n = Math.sqrt(MU_EARTH / (a * a * a));
  const i = el.inclinationDeg * DEG;
  const raan = el.raan0 + raanRate(el.altitudeKm, el.inclinationDeg) * t;
  const u = el.u0 + n * t;
  const cO = Math.cos(raan), sO = Math.sin(raan), cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(i), si = Math.sin(i);
  const R = EARTH_RADIUS_KM + (el.heightKm ?? el.altitudeKm), r = [R * (cO * cu - sO * su * ci), R * (sO * cu + cO * su * ci), R * su * si];
  const vs = a * n;
  const v = [vs * (-cO * su - sO * cu * ci), vs * (-sO * su + cO * cu * ci), vs * cu * si];
  const jd = julianDate(el.epochMs + t * 1000);
  return { t, jd, r, v, raan, u, speed: vs, altitudeKm: el.heightKm ?? el.altitudeKm, period: 2 * Math.PI / n };
}

/** Rotation matrix (row-major 3x3, columns = body axes in ECI). */
export function bodyBasis(state) {
  const Y = norm(state.r);
  const X = norm(state.v);
  const Z = cross(X, Y);
  // m[row][col]: column 0 = X, 1 = Y, 2 = Z
  return [
    [X[0], Y[0], Z[0]],
    [X[1], Y[1], Z[1]],
    [X[2], Y[2], Z[2]],
  ];
}

/** ECI vector -> body frame. */
export function eciToBody(m, v) {
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
}

/** ECEF -> ECI rotation for a given sidereal angle: rotate about z by +theta. */
export function ecefToEci(theta, v) {
  const c = Math.cos(theta), s = Math.sin(theta);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}

/** Geodetic (spherical) latitude/longitude of the sub-station point, degrees. */
export function subPoint(state) {
  const th = gmst(state.jd);
  const c = Math.cos(-th), s = Math.sin(-th);
  const x = c * state.r[0] - s * state.r[1];
  const y = s * state.r[0] + c * state.r[1];
  const z = state.r[2];
  const rr = Math.hypot(x, y, z);
  return { lat: Math.asin(z / rr) / DEG, lon: Math.atan2(y, x) / DEG };
}

/**
 * Direct-sunlight factor and colour seen at the station, including the
 * Earth's shadow, the finite solar disk and reddening of light that grazes
 * the atmosphere at orbital sunrise/sunset. Returns {visible, color:[r,g,b], tangentAltKm}.
 */
export function sunlightAtStation(state, sunEci) {
  const rr = Math.hypot(...state.r);
  const toEarth = scale(state.r, -1 / rr);
  const cosA = dot(sunEci, toEarth);
  if (cosA <= 0) return { visible: 1, color: [1, 1, 1], tangentAltKm: Infinity };
  const d = rr * Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const tangentAltKm = d - EARTH_RADIUS_KM;
  // The solar disk spans ~0.53°; at the limb distance that's ~ (dist to limb)*angle in tangent altitude.
  const limbDist = Math.sqrt(Math.max(rr * rr - EARTH_RADIUS_KM * EARTH_RADIUS_KM, 1));
  const diskSpanKm = limbDist * SUN_ANGULAR_RADIUS;
  // The lower ~12 km of the atmosphere is effectively opaque at grazing incidence (clouds, aerosol).
  const visible = smooth(-diskSpanKm, diskSpanKm, tangentAltKm - 12);
  // Grazing optical depth: airmass ~ sqrt(2πR/H) * exp(-h/H)
  const h = Math.max(tangentAltKm, 0);
  const airmassR = Math.sqrt(2 * Math.PI * EARTH_RADIUS_KM / 8.0) * Math.exp(-h / 8.0);
  const airmassA = Math.sqrt(2 * Math.PI * EARTH_RADIUS_KM / 1.2) * Math.exp(-h / 1.2);
  const tauR = [0.058, 0.135, 0.31];   // vertical Rayleigh optical depth at ~ 650/550/450 nm
  const tauO = [0.004, 0.032, 0.002];  // ozone Chappuis band (absorbs green/orange)
  const tauA = 0.03;                   // background aerosol
  const color = tauR.map((tr, k) => Math.exp(-(tr * airmassR + tauO[k] * airmassR * 0.8 + tauA * airmassA)));
  return { visible, color, tangentAltKm };
}

/** Find initial orbital phase so that the scene opens just after orbital sunrise. */
export function chooseOpeningElements(epochMs, opts = {}) {
  const altitudeKm = opts.altitudeKm ?? DEFAULT_ORBIT.altitudeKm;
  const inclinationDeg = opts.inclinationDeg ?? DEFAULT_ORBIT.inclinationDeg;
  const sunElevationDeg = opts.sunElevationDeg ?? 6; // sun above the station's local horizontal
  const target = opts.target ?? { lat: 30, lon: 32 };   // over the Nile delta / eastern Mediterranean
  let best = null;
  for (let raanDeg = 0; raanDeg < 360; raanDeg += 1) {
    for (let uDeg = 0; uDeg < 360; uDeg += 0.5) {
      const el = { altitudeKm, inclinationDeg, raan0: raanDeg * DEG, u0: uDeg * DEG, epochMs };
      const st = stationState(0, el);
      const sun = sunDirectionECI(st.jd);
      const up = norm(st.r);
      const elev = Math.asin(dot(sun, up)) / DEG;
      // Sunrise means the sun is rising: it is ahead of the station along the velocity.
      const ahead = dot(sun, norm(st.v));
      if (ahead <= 0 || Math.abs(elev - sunElevationDeg) > 1.5) continue;
      const sp = subPoint(st);
      const dLon = ((sp.lon - target.lon + 540) % 360) - 180;
      const score = (sp.lat - target.lat) ** 2 + (dLon * Math.cos(target.lat * DEG)) ** 2 + (elev - sunElevationDeg) ** 2 * 4;
      if (!best || score < best.score) best = { score, el };
    }
  }
  return best.el;
}

// --- small vector helpers -------------------------------------------------
export function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
export function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function wrap2pi(x) { const t = x % (2 * Math.PI); return t < 0 ? t + 2 * Math.PI : t; }
