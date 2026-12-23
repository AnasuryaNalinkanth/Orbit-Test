// Sculpts the crew member: smooth blended shapes (signed distances) -> mesh -> bone weights.
// Original work, no scans or downloaded models. Usage: node tools/make-body.mjs [--only suit]
// -> public/models/body.bin (station clothes) and suit.bin (spacesuit)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Noise3 } from '../src/core/noise.js';
import { drape } from './cloth.mjs';
import { BONES, BONE_INDEX, HAND, FINGERS, HAND_REST, handToModel, joint } from '../src/scene/skeleton.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nz = new Noise3(4242), N = (x, y, z) => nz.noise(x, y, z);
const { min, max, abs, hypot, sin, cos, exp, sqrt } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const gauss = (d, w) => exp(-(d * d) / (w * w));
/** Position along a segment (0..1) and distance from it. */
function seg(x, y, z, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return [t, hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t)];
}
const cone = (x, y, z, a, b, ra, rb) => { const [t, d] = seg(x, y, z, a, b); return d - mix(ra, rb, t); };
const ball = (x, y, z, c, r) => hypot(x - c[0], y - c[1], z - c[2]) - r;
const egg = (x, y, z, c, r) => { const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2], k = hypot(px, py, pz); return k < 1e-6 ? -min(...r) : (k * (k - 1)) / hypot(px / r[0], py / r[1], pz / r[2]); };
const rbox = (x, y, z, c, h, r) => { const a = abs(x - c[0]) - h[0] + r, b = abs(y - c[1]) - h[1] + r, d = abs(z - c[2]) - h[2] + r; return hypot(max(a, 0), max(b, 0), max(d, 0)) + min(max(a, b, d), 0) - r; };
/** Smooth curve through [x, value] knots. */
const curve = (ks) => (x) => { let i = 0; while (i < ks.length - 2 && x > ks[i + 1][0]) i++; const t = clamp((x - ks[i][0]) / (ks[i + 1][0] - ks[i][0])); return mix(ks[i][1], ks[i + 1][1], t * t * (3 - 2 * t)); };

// ---------------------------------------------------------------- hand and arm, in the hand's own frame
const fingerSegs = Object.fromEntries(FINGERS.map((f) => {
  const h = HAND[f], l = hypot(...h.dir), d = h.dir.map((v) => v / l), pts = [h.base];
  for (const k of h.len) { const q = pts[pts.length - 1]; pts.push(q.map((v, i) => v + d[i] * k)); }
  pts[3] = pts[3].map((v, i) => v - d[i] * h.r[3]); // the tip's roundness counts towards its length
  // the finger's own up and side directions
  const up = [0, 1, 0], k = d[1], u = up.map((v, i) => v - d[i] * k), ul = hypot(...u), U = f === 'thumb' ? norm3([-0.75, 0.62, 0.42].map((v, i) => v)) : u.map((v) => v / ul);
  const du = U[0] * d[0] + U[1] * d[1] + U[2] * d[2], V = norm3(U.map((v, i) => v - d[i] * du));
  return [f, { pts, r: h.r, d, up: V, side: cross3(d, V) }];
}));
function norm3(a) { const l = hypot(...a); return a.map((v) => v / l); }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
const WRISTS = { index: [-0.015, 0.002, -0.004], middle: [-0.005, 0.004, -0.004], ring: [0.006, 0.003, -0.004], pinky: [0.015, 0.0, -0.004] };
const armR = curve([[-0.02, 0.0265], [0.02, 0.0262], [0.06, 0.029], [0.13, 0.039], [0.19, 0.0445], [0.26, 0.0425], [0.33, 0.046], [0.45, 0.054]]);
const armFlat = curve([[0.0, 0.70], [0.06, 0.78], [0.16, 0.95], [0.3, 1.0]]);

function handSdf(x, y, z, detail = true) {
  let palm = 1e9;
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const b = HAND[f].base, w = WRISTS[f];
    palm = smin(palm, cone(x, y, z, w, [b[0], b[1] - 0.001, b[2]], 0.0125, 0.0105), 0.012);
    palm = smin(palm, cone(x, y, z, [w[0], -0.008, -0.02], [b[0], -0.0085, b[2] + 0.012], 0.0095, 0.0088), 0.012);
    palm = smin(palm, ball(x, y, z, [b[0], b[1] + 0.0022, b[2]], 0.0098), 0.007); // knuckle
  }
  palm = smin(palm, cone(x, y, z, [-0.011, -0.011, -0.012], [-0.034, -0.015, -0.050], 0.0145, 0.0125), 0.014); // ball of the thumb
  palm = smin(palm, cone(x, y, z, [0.017, -0.009, -0.010], [0.031, -0.0095, -0.058], 0.012, 0.0095), 0.012);
  if (z > -0.05) {
    const r = armR(z), fl = armFlat(z), e = (hypot(x, y / fl) - r) * fl;
    let arm = smax(e, -0.025 - z, 0.02);
    arm = smin(arm, ball(x, y, z, [0.0205, 0.0085, 0.014], 0.0085), 0.012); // wrist bone
    palm = smin(palm, arm, 0.022);
  }
  let d = palm, best = 1e9;
  for (const f of FINGERS) {
    const s = fingerSegs[f];
    let q = 1e9;
    for (let i = 0; i < 3; i++) q = smin(q, cone(x, y, z, s.pts[i], s.pts[i + 1], s.r[i], s.r[i + 1]), 0.0025);

    { const p = s.pts[0], a = (x - p[0]) * s.d[0] + (y - p[1]) * s.d[1] + (z - p[2]) * s.d[2], L = HAND[f].len, up = (x - p[0]) * s.up[0] + (y - p[1]) * s.up[1] + (z - p[2]) * s.up[2]; q -= 0.00038 * (gauss(a - L[0], 0.0065) + 0.8 * gauss(a - L[0] - L[1], 0.005)) - 0.0005 * (gauss(a - L[0] * 0.55, 0.010) + 0.6 * gauss(a - L[0] - L[1] * 0.5, 0.006)) - 0.0010 * step(0, -0.004, up) * (gauss(a - L[0] * 0.55, 0.009) + gauss(a - L[0] - L[1] * 0.5, 0.006) + gauss(a - L[0] - L[1] - L[2] * 0.5, 0.006)); } // knuckles wide, bones between them slim, soft pads underneath
    best = min(best, smin(palm, q, f === 'thumb' ? 0.018 : 0.0095));
  }
  d = min(d, best);
  if (!detail || d > 0.006 || d < -0.006) return d;
  return d - relief(x, y, z).h;
}
/** Fine surface shape and colour: tendons, veins, creases, nails. */
function relief(x, y, z) {
  let h = 0; const c = [1, 1, 1], tint = (r, g, b, a) => { c[0] *= mix(1, r, a); c[1] *= mix(1, g, a); c[2] *= mix(1, b, a); };
  const back = step(-0.004, 0.006, y), palmSide = 1 - back;
  for (const f of ['index', 'middle', 'ring', 'pinky']) { // tendons fan out over the back of the hand
    const [t, d] = seg(x, 0, z, [WRISTS[f][0] * 0.5, 0, 0.0], [HAND[f].base[0], 0, HAND[f].base[2]]);
    h += 0.0012 * gauss(d, 0.0024) * back * sin(Math.PI * clamp(t * 0.9 + 0.08));
  }
  if (z > -0.085) { // veins: thin wandering ridges
    const v = N(x * 48 + 1.1 * N(x * 24, 2, z * 18), 3.1, z * 11), ridge = gauss(v, 0.07) * step(0.002, 0.012, y) * step(0.1, 0.45, N(x * 24, 8.2, z * 16) + 0.45);
    h += 0.00065 * ridge; tint(0.88, 0.95, 1.0, ridge * 0.45);
  }
  let nail = 0;
  for (const f of FINGERS) {
    const s = fingerSegs[f];
    for (let i = 0; i < 3; i++) {
      const p = s.pts[i], rel = [x - p[0], y - p[1], z - p[2]], a = rel[0] * s.d[0] + rel[1] * s.d[1] + rel[2] * s.d[2], u = rel[0] * s.up[0] + rel[1] * s.up[1] + rel[2] * s.up[2], w = rel[0] * s.side[0] + rel[1] * s.side[1] + rel[2] * s.side[2];
      const near = 1 - step(s.r[i] * 1.3, s.r[i] * 1.9, hypot(u, w));
      if (near <= 0) continue;
      if (i > 0) { // skin folds at the two finger joints
        const top = step(-0.001, 0.005, u), wr = gauss(a, 0.0055) * near;
        h -= wr * top * 0.00022 * (0.5 + 0.5 * sin(a * 2300 + 2.5 * N(w * 200, a * 160, i * 7 + x * 40))); tint(0.98, 0.84, 0.82, wr * top * 0.45);
        const crease = (gauss(a, 0.0009) + 0.7 * gauss(a - 0.0032, 0.0008)) * (1 - top) * near; h -= crease * 0.0003; tint(0.78, 0.64, 0.62, crease * 0.5);
      } else if (f !== 'thumb') { const k = gauss(a, 0.009) * step(0.0, 0.006, u) * near; tint(1.0, 0.86, 0.84, k * 0.5); h -= k * 0.00014 * (0.5 + 0.5 * sin(a * 1900 + 3 * N(w * 160, a * 90, 3))); const cr = gauss(a - 0.021, 0.001) * step(0.001, 0.004, -u) * near; h -= cr * 0.0005; tint(0.78, 0.64, 0.62, cr * 0.5); }
      if (i === 2) {
        const L = HAND[f].len[2], r = s.r[2], fw = r * 0.80, along = (a - L * 0.34) / (L * 0.66), lat = w / fw;
        tint(1.02, 0.80, 0.78, step(0.35, 0.95, a / L) * 0.45 * near); // rosy fingertips
        if (u > 0 && along > -0.12) {
          const edge = max(abs(lat) - 1, -along * 1.4, along - 1.0) + 0.16 * max(0, abs(lat) - 0.6) * (along < 0.3 ? 2.5 : 0), on = 1 - step(-0.05, 0.03, edge), rim = gauss(edge - 0.05, 0.07);
          h += on * 0.00045 - rim * 0.0004; nail = max(nail, on);
          tint(1.16, 1.0, 0.98, on); tint(1.12, 1.16, 1.2, on * step(0.86, 0.93, along)); tint(1.1, 1.08, 1.08, on * (1 - step(0.10, 0.2, along)) * 0.7); // free edge and moon
          tint(0.88, 0.7, 0.68, rim * 0.3);
        }
      }
    }
  }
  if (z < -0.005 && z > -0.1 && y < 0) { // lines of the palm
    const l1 = z + 0.071 - 7 * (x + 0.012) ** 2 + 0.1 * x, l2 = z + 0.056 + 0.32 * x - 5 * (x - 0.01) ** 2, l3 = hypot(x + 0.046, (z + 0.030) * 0.8) - 0.036;
    const inX = step(-0.034, -0.026, x) * (1 - step(0.034, 0.042, x));
    for (const [l, m] of [[l1, step(-0.022, -0.012, x)], [l2, 1 - step(0.018, 0.03, x)], [l3, 1]]) { const g = gauss(l, 0.0011) * inX * m * palmSide; h -= g * 0.0006; tint(0.8, 0.67, 0.65, g * 0.45); }
  }
  for (const k of [0.004, 0.009]) { const g = gauss(z - k - 6 * x * x, 0.0009) * palmSide; h -= g * 0.0003; tint(0.8, 0.68, 0.66, g * 0.5); } // wrist creases
  tint(1.10, 0.98, 0.96, palmSide * (1 - step(-0.01, 0.05, z)) * 0.8); // the palm is paler
  const m = 1 + 0.055 * N(x * 90, y * 90, z * 90) + 0.05 * N(x * 26, y * 26, z * 26 + 7); tint(m, m * (1 + 0.03 * N(x * 40, 9, z * 40)), m, 1);
  h += 0.00012 * N(x * 420, y * 420, z * 420);
  return { h, c, nail };
}

// ---------------------------------------------------------------- clothes and feet, in model space (x >= 0 is mirrored)
const J = joint, sh = J('upperR'), el = J('foreR');
const along = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const sleeveEnd = along(sh, el, 0.66);
const torsoA = curve([[-0.95, 0.202], [-0.86, 0.196], [-0.78, 0.172], [-0.68, 0.150], [-0.48, 0.170], [-0.36, 0.166], [-0.27, 0.10], [-0.22, 0.062]]);
const torsoB = curve([[-0.95, 0.142], [-0.86, 0.137], [-0.78, 0.122], [-0.68, 0.108], [-0.48, 0.126], [-0.36, 0.112], [-0.27, 0.078], [-0.22, 0.060]]);
// a fold is a soft ridge with a tighter valley beside it; a, b, c stretch the pattern so folds run across the slack
const ridges = (p, a, b, c) => { const w = 0.5 * N(p[0] * 5, p[1] * 5, p[2] * 5 + 9), v = N(p[0] * a + w, p[1] * b + 2 * w, p[2] * c + w); return clamp(1 - 4.2 * abs(v), -1, 1); };
const slack = (p, f) => clamp(1 + 1.7 * N(p[0] * f + 3, p[1] * f * 0.8, p[2] * f), 0.15, 2.2); // loose here, tight there
const folds = (x, y, z, amp) => amp * (N(x * 7, y * 13, z * 7) + 0.55 * N(x * 15 + 5, y * 27, z * 15) + 0.25 * N(x * 44, y * 52, z * 44));
/** The collar is thin, so it is its own part on a finer grid: a standing band and a leaf folded over it. */
function collarSdf(X, y, z) {
  const x = abs(X), ry = hypot(x, (z - 0.092) * 0.95), front = max(0, 0.034 - z), gap = 0.007 + 0.42 * front, wave = 0.0012 * N(X * 30, y * 20, z * 30);
  const stand = max(abs(ry - 0.0615) - 0.0016, y + 0.186, -0.236 - y, z < 0.07 ? 0.004 - x : -1);
  const leaf = max(abs(ry - 0.0665 - wave - 0.50 * max(0, -0.190 - y)) - 0.0017, y + 0.186 - 0.004 * cos(z * 20), -0.240 - 0.020 * step(0.03, -0.02, z) - y, z < 0.07 ? gap - x : -1);
  return smin(smin(stand, leaf, 0.002), max(abs(ry - 0.064) - 0.0045, abs(y + 0.1865) - 0.0016, z < 0.07 ? gap - x : -1), 0.003);
}
function collarCol(X, y, z) { const k = 1 + 0.05 * N(X * 30, y * 30, z * 30), x = abs(X), e = -0.240 - 0.020 * step(0.03, -0.02, z) - y; return [k, k, k].map((v) => v * (1 - 0.3 * gauss(e + 0.0055, 0.0008))); }
const shoulderSeam = (x, y, z) => ((x - sh[0]) - (y - sh[1])) * Math.SQRT1_2 - 0.012; // distance from the armhole, along the arm
function shirtSdf(X, y, z) {
  const x = abs(X);
  const a = torsoA(y), b = torsoB(y), cz = 0.108 - 0.012 * step(-0.6, -0.3, y);
  let d = (hypot(x / a, (z - cz) / b) - 1) * min(a, b) * 0.92;
  d = smax(d, y + 0.222, 0.012); d = max(d, -0.915 - y + 0.010 * sin(X * 20));
  d = smin(d, cone(x, y, z, [0.05, -0.262, 0.09], sh, 0.052, 0.060), 0.05);
  const [t, r] = seg(x, y, z, sh, sleeveEnd);
  const cut = ((x - sleeveEnd[0]) - (y - sleeveEnd[1])) * Math.SQRT1_2; // flat end of the sleeve
  let sl = max(r - mix(0.062, 0.070, t) - 0.002 * step(0.86, 0.9, t), cut);
  d = smin(d, sl, 0.035);
  if (x > 0.15) d -= 0.0012 * step(0.15, 0.165, x) * gauss(shoulderSeam(x, y, z), 0.0035); // the armhole seam stands up slightly
  // openings: sleeve, neck and hem are hollow
  d = max(d, -max(cone(x, y, z, along(sh, el, 0.48), along(sh, el, 0.8), 0.055, 0.062), -cut - 0.045));
  d = max(d, -(hypot(x, (z - 0.092) * 0.95) - 0.060 - max(0, y + 0.235) * 0.3));
  d = max(d, -max((hypot(x / (a - 0.008), (z - cz) / (b - 0.008)) - 1) * b, y + 0.865));
  // the button strip
  const placket = max(abs(X) - 0.0145, y + 0.235, -0.385 - y, z - 0.09); if (placket < 0.004) d -= 0.0026 * (1 - step(-0.002, 0.001, placket));
  for (const by of [-0.268, -0.312, -0.356]) if (z < 0.05) d -= 0.0026 * (1 - step(0.0048, 0.0066, hypot(X, y - by)));
  return d;
}
/** Sewn or stiff places: inside faces, collar, button strip, hems. */
function shirtPin([X, y, z]) {
  const x = abs(X), [t, r] = seg(x, y, z, sh, sleeveEnd), a = torsoA(y), b = torsoB(y), cz = 0.108 - 0.012 * step(-0.6, -0.3, y);
  const inSleeve = x > 0.19 && t > 0.35 && r < mix(0.062, 0.070, t) - 0.004, inBody = x < 0.17 && y < -0.86 && hypot(x / a, (z - cz) / b) < 0.975;
  return max(inSleeve || inBody ? 1 : 0, step(-0.262, -0.250, y) * (hypot(x, z - 0.092) < 0.09 ? 1 : 0), abs(X) < 0.017 && y > -0.39 && z < 0.06 ? 1 : 0, x > 0.19 && r < 0.09 ? 0.8 * step(0.86, 0.94, t) : 0, 0.7 * step(-0.885, -0.90, y), 0.6 * gauss(shoulderSeam(x, y, z), 0.005) * (x > 0.15 && y > -0.5 ? 1 : 0));
}
function shirtCol(X, y, z) {
  const x = abs(X), k = 1 + 0.05 * N(X * 30, y * 30, z * 30), c = [k, k, k];
  if (z < 0.05) for (const by of [-0.268, -0.312, -0.356]) if (hypot(X, y - by) < 0.0056) return [3.6, 3.5, 3.3];
  const [t, rs] = seg(x, y, z, sh, sleeveEnd);
  if (x > 0.19 && rs < 0.09 && t > 0.88 && t < 0.905) return c.map((v) => v * 0.6); // hem stitching
  if (y < -0.888 && y > -0.892) return c.map((v) => v * 0.6);
  const s = shoulderSeam(x, y, z); if (x > 0.15 && y > -0.5 && abs(abs(s) - 0.006) < 0.0011) return c.map((v) => v * 0.72);
  return c;
}
const hip = J('thighR'), knee = J('shinR'), ank = J('footR');
const legR = curve([[-1.72, 0.056], [-1.62, 0.060], [-1.45, 0.070], [-1.285, 0.066], [-1.1, 0.080], [-0.92, 0.094]]);
function trouserSdf(X, y, z) {
  const x = abs(X), lx = y > -1.285 ? mix(knee[0], hip[0], step(-1.285, -0.86, y)) : mix(ank[0], knee[0], step(-1.69, -1.285, y)), lz = y > -1.285 ? mix(knee[2], hip[2], step(-1.285, -0.86, y)) : mix(ank[2], knee[2], step(-1.69, -1.285, y));
  let leg = hypot(x - lx, (z - lz) * 0.96) - legR(y); leg = max(leg, -1.662 - y, y + 0.86);
  let p = (hypot(x / 0.158, (z - 0.105) / 0.112) - 1) * 0.112 * 0.92; p = smax(p, -0.955 - y, 0.05); p = max(p, y + 0.80);
  let d = smin(leg, p, 0.035);
  d -= 0.0010 * gauss(z - lz, 0.004) * (x > lx ? 1 : 0); // side seam
  d = smin(d, rbox(x, y, z, [lx + legR(-1.1) - 0.004, -1.105, 0.10], [0.016, 0.082, 0.062], 0.008), 0.004); // cargo pocket and flap
  d = smin(d, rbox(x, y, z, [lx + legR(-1.1) - 0.0005, -1.045, 0.10], [0.016, 0.024, 0.065], 0.006), 0.002);
  d = max(d, -max(hypot(x - lx, z - lz) - 0.052, y + 1.61));
  if (y > -0.845) d -= 0.0022; // belt
  return d;
}
const legX = (y) => (y > -1.285 ? mix(knee[0], hip[0], step(-1.285, -0.86, y)) : mix(ank[0], knee[0], step(-1.69, -1.285, y)));
function trouserPin([X, y, z]) {
  const x = abs(X), lx = legX(y), pocket = x > lx + legR(-1.1) - 0.010 && y > -1.192 && y < -1.018 && abs(z - 0.10) < 0.068;
  return max(y > -0.85 ? 1 : 0, y < -1.605 && hypot(x - lx, z - 0.112) < 0.0535 ? 1 : 0, 0.75 * step(-1.648, -1.655, y), pocket ? 0.75 : 0, 0.5 * gauss(z - 0.1, 0.005) * (x > lx + 0.03 ? 1 : 0), z < 0.08 && min(abs(y + 1.0), abs(y + 1.17)) < 0.015 && abs(x - lx) < 0.044 ? 0.8 : 0);
}
/** Velcro strips sewn across the thighs: thin, crisp pieces on their own fine grid. */
const strip = (x, y, vy) => { const a = max(abs(x - legX(y)) - 0.036, 0), b = max(abs(y - vy) - 0.0085, 0); return hypot(a, b) - 0.005; };
const stripSdf = (vy) => (X, y, z) => { const x = abs(X), e = strip(x, y, vy); return smax(abs(trouserSdf(X, y, z) - 0.0012) - 0.0015 - 0.0002 * N(X * 700, y * 700, z * 700), max(e, z - 0.08), 0.0012); };
const stripCol = (vy) => (X, y, z) => { const e = strip(abs(X), y, vy), fuzz = 1 + 0.12 * N(X * 500, y * 500, z * 500), st = gauss(e + 0.0026, 0.0005) * step(0.35, 0.6, 0.5 + 0.5 * sin((abs(X) + y) * 2100)); return [1.18, 1.18, 1.16].map((v) => v * fuzz * (1 - 0.45 * st)); };
function trouserCol(X, y, z) {
  const x = abs(X), k = 1 + 0.06 * N(X * 26, y * 26, z * 26), lx = y > -1.285 ? mix(knee[0], hip[0], step(-1.285, -0.86, y)) : 0.1;
  if (y > -0.845) return [0.35, 0.33, 0.32];
  const s = max(gauss(y + 1.647, 0.0012), x > lx + 0.05 && y > -1.2 && y < -1.01 ? gauss(abs(z - 0.10) - 0.056, 0.0012) : 0);
  return [k, k, k].map((v) => v * (1 - 0.4 * s));
}
function footSdf(X, y, z) {
  const x = abs(X);
  let d = cone(x, y, z, [0.1, -1.50, 0.105], [0.10, -1.70, 0.118], 0.047, 0.039);
  d = smin(d, ball(x, y, z, [0.10, -1.735, 0.138], 0.034), 0.03);
  d = smin(d, egg(x, y, z, [0.102, -1.735, 0.055], [0.036, 0.038, 0.085]), 0.03);
  d = smin(d, egg(x, y, z, [0.107, -1.752, -0.030], [0.044, 0.026, 0.065]), 0.03);
  d = smin(d, egg(x, y, z, [0.099, -1.752, -0.078], [0.022, 0.0215, 0.026]), 0.014);
  d = smax(d, -1.772 - y, 0.01);
  d = max(d, y + 1.52);
  return d - 0.0010 * abs(sin(Math.atan2(z - 0.112, x - 0.1) * 22)) * step(-1.68, -1.60, y);
}
const footCol = (X, y, z) => { const k = 1 + 0.06 * N(X * 60, y * 60, z * 60), toe = z < -0.062 || (z > 0.142 && y < -1.71) ? 0.6 : 1; return [k * toe, k * toe, k * toe]; };
const HEAD_DROP = 0.045; // eyes sit this far below the model origin
function headSdf(X, y, z) {
  const x = abs(X);
  let d = egg(x, y, z, [0, 0.030, 0.095], [0.0765, 0.102, 0.098]);
  d = smin(d, egg(x, y, z, [0, -0.035, 0.050], [0.060, 0.072, 0.064]), 0.03);
  d = smin(d, egg(x, y, z, [0, -0.082, 0.026], [0.030, 0.022, 0.028]), 0.028); // chin
  d = smin(d, egg(x, y, z, [0.036, -0.022, 0.016], [0.022, 0.018, 0.018]), 0.02); // cheekbone
  d = smin(d, egg(x, y, z, [0.024, 0.024, 0.012], [0.028, 0.009, 0.014]), 0.014); // brow
  d = smax(d, -egg(x, y, z, [0.031, 0.002, -0.006], [0.019, 0.0125, 0.014]), 0.012); // eye socket
  d = smin(d, egg(x, y, z, [0.031, 0.001, 0.0165], [0.0145, 0.0105, 0.0135]), 0.004); // closed lids
  d = smin(d, cone(x, y, z, [0, 0.004, 0.000], [0, -0.030, -0.016], 0.0065, 0.0092), 0.012); // nose
  d = smin(d, ball(x, y, z, [0.0095, -0.033, -0.003], 0.0072), 0.008);
  d = smin(d, egg(x, y, z, [0, -0.0555, 0.0005], [0.023, 0.0055, 0.010]), 0.006); d = smin(d, egg(x, y, z, [0, -0.0655, 0.0015], [0.019, 0.0062, 0.010]), 0.006); // lips
  let ear = egg(x, y, z, [0.079, -0.006, 0.100], [0.0085, 0.031, 0.019]); ear = smax(ear, -egg(x, y, z, [0.088, -0.004, 0.096], [0.007, 0.020, 0.0105]), 0.004); d = smin(d, ear, 0.008);
  d = smin(d, cone(x, y, z, [0, -0.24, 0.105], [0, -0.06, 0.092], 0.058, 0.055), 0.03);
  d = max(d, -0.27 - y);
  return d - hairMask(X, y, z) * (0.008 + 0.0022 * N(X * 60, y * 32, z * 60) + 0.0014 * N(X * 150, y * 60, z * 150));
}
const hairMask = (X, y, z) => { const x = abs(X), line = 0.052 + 0.02 * step(0.02, 0.06, x) - (z - 0.03) * 1.25, side = step(0, 0.012, y - max(line, -0.075)); return side * step(0.012, 0.03, z + max(0, y - 0.07)) * (1 - step(0.006, 0.0, hypot((y + 0.006) / 0.034, (z - 0.1) / 0.022) * 0.03 - 0.03) * (x > 0.06 ? 1 : 0)); };
function headCol(X, y, z) {
  const x = abs(X), c = [1, 1, 1], tint = (r, g, b, a) => { c[0] *= mix(1, r, a); c[1] *= mix(1, g, a); c[2] *= mix(1, b, a); };
  tint(1.0, 0.80, 0.78, gauss(hypot(x - 0.04, y + 0.03), 0.02) * 0.4 + gauss(hypot(x, y + 0.028), 0.014) * 0.4);
  tint(0.86, 0.55, 0.54, (1 - step(0.8, 1.1, hypot(x / 0.024, (y + 0.0605) / 0.0105))) * (z < 0.012 ? 0.8 : 0)); tint(0.45, 0.3, 0.3, gauss(y + 0.0605 - x * x * 3, 0.0012) * (x < 0.024 && z < 0.012 ? 0.8 : 0));
  tint(0.22, 0.19, 0.18, gauss((y - 0.0275 + (x - 0.03) ** 2 * 7) / 0.0045, 1) * step(0.010, 0.014, x) * (1 - step(0.046, 0.054, x)) * (z < 0.03 ? 0.85 : 0)); // eyebrows
  tint(0.25, 0.2, 0.2, gauss(y + 0.0068 - (x - 0.031) ** 2 * 14, 0.0013) * (abs(x - 0.031) < 0.0145 && z < 0.015 ? 0.9 : 0)); // lashes
  const m = 1 + 0.05 * N(X * 60, y * 60, z * 60); tint(m, m, m, 1);
  const hm = hairMask(X, y, z), g = 0.10 + 0.05 * N(X * 160, y * 50, z * 160); return [mix(c[0], g, hm), mix(c[1], g * 0.86, hm), mix(c[2], g * 0.78, hm)];
}

// ---------------------------------------------------------------- Mei: her own head. Eyes closed, face at rest. Hair is separate (src/story/mei.js)
function meiSdf(X, y, z) {
  const x = abs(X), e = X > 0 ? 1 : -1;
  let d = egg(x, y, z, [0, 0.034, 0.097], [0.0745, 0.094, 0.092]);
  d = smin(d, egg(x, y, z, [0, 0.030, 0.045], [0.060, 0.062, 0.050]), 0.03); // forehead
  d = smin(d, egg(x, y, z, [0, -0.034, 0.048], [0.056, 0.060, 0.050]), 0.028);
  d = smin(d, cone(x, y, z, [0.052, -0.046, 0.088], [0.012, -0.083, 0.024], 0.014, 0.0125), 0.024); // jaw
  d = smin(d, egg(x, y, z, [0, -0.083, 0.0215], [0.0175, 0.0135, 0.0150]), 0.018); // chin
  d = smin(d, egg(x, y, z, [0.0405, -0.020, 0.0225], [0.0205, 0.0145, 0.0165]), 0.018); // cheekbone
  d = smin(d, egg(x, y, z, [0.029, -0.044, 0.022], [0.020, 0.022, 0.018]), 0.02); // cheek
  d = smin(d, egg(x, y, z, [0.028, 0.0225, 0.0115], [0.026, 0.0075, 0.0105]), 0.016); // brow, soft
  d = smax(d, -egg(x, y, z, [0.0315, 0.0045, -0.0045], [0.0175, 0.0105, 0.0105]), 0.013); // socket
  d = smin(d, egg(x, y, z, [0.0318, 0.0005, 0.0165], [0.0150, 0.0105, 0.0128]), 0.005); // the eye under its lid
  { const lid = 0.0068 + 0.05 * (x - 0.0318) ** 2 / 0.0151, crease = abs(y - lid + (x - 0.0318) * 0.05); d += 0.0007 * gauss(crease, 0.0011) * step(0.017, 0.021, x) * (1 - step(0.042, 0.047, x)) * (1 - step(0.018, 0.026, z)); } // single fold
  { const seam = -0.0052 + 9.5 * (x - 0.0318) ** 2; d += 0.0010 * gauss(y - seam, 0.0007) * step(0.0165, 0.0185, x) * (1 - step(0.0455, 0.0475, x)) * (1 - step(0.02, 0.03, z)); } // where the lids meet
  d = smin(d, cone(x, y, z, [0, 0.012, 0.0075], [0, -0.024, -0.0075], 0.0062, 0.0074), 0.013); // nose: low bridge
  d = smin(d, ball(x, y, z, [0, -0.0262, -0.0080], 0.0082), 0.009); d = smin(d, egg(x, y, z, [0.0112, -0.0290, 0.0010], [0.0066, 0.0060, 0.0082]), 0.0055); // tip, wings
  d = smax(d, -egg(x, y, z, [0.0056, -0.0352, -0.0030], [0.0027, 0.0034, 0.0048]), 0.0022); // nostrils
  d = smax(d, -cone(x, y, z, [0, -0.0385, -0.0068], [0, -0.0480, -0.0060], 0.0020, 0.0027), 0.005); // groove above the lip
  const up = -0.0515 - 1.1 * max(0, x - 0.004) ** 1.55 * 6 + 0.0011 * gauss(x - 0.0045, 0.003); // upper lip's edge
  d = smin(d, egg(x, y, z, [0, -0.0538, 0.0015], [0.0212, 0.0046, 0.0092]), 0.0045); d = smin(d, egg(x, y, z, [0, -0.0632, 0.0022], [0.0175, 0.0060, 0.0092]), 0.0045);
  d += 0.0013 * gauss(y + 0.0583 - 5 * x * x, 0.0008) * (1 - step(0.021, 0.0245, x)) * (1 - step(0.012, 0.02, z)); // lips just closed
  d = smax(d, -egg(x, y, z, [0, -0.0735, -0.0055], [0.016, 0.0036, 0.0045]), 0.007); void up;
  let ear = egg(x, y, z, [0.0755, -0.006, 0.098], [0.0066, 0.0295, 0.0172]); ear = smax(ear, -egg(x, y, z, [0.0815, -0.002, 0.0955], [0.0052, 0.0195, 0.0098]), 0.003); ear = smin(ear, cone(x, y, z, [0.0775, -0.014, 0.0885], [0.0775, 0.004, 0.0865], 0.0022, 0.0018), 0.003); ear = smin(ear, egg(x, y, z, [0.0735, -0.034, 0.0935], [0.0042, 0.0075, 0.0070]), 0.005); d = smin(d, ear, 0.006);
  d = smin(d, cone(x, y, z, [0, -0.24, 0.105], [0, -0.06, 0.095], 0.049, 0.0465), 0.032); // neck, with its two cords
  d = smin(d, cone(x, y, z, [0.047, -0.030, 0.108], [0.012, -0.220, 0.062], 0.007, 0.006), 0.022);
  return d - 0.00016 * N(X * 140, y * 140, z * 140) - 0.0005 * N(X * 22 + e, y * 22, z * 22);
}
const meiHair = (X, y, z) => { const x = abs(X), line = 0.066 - 6 * x * x + 0.004 * N(X * 90, 3, 1) - max(0, z - 0.035) * (x > 0.045 ? 2.1 : 0.2), behind = step(0.112, 0.124, z); return max(step(-0.004, 0.006, y - line) * step(0.004, 0.02, z), behind * step(-0.092, -0.078, y + 0.003 * N(X * 120, 1, 5))) * (x > 0.066 && hypot((y + 0.006) / 0.036, (z - 0.097) / 0.022) < 1 ? 0 : 1); };
function meiCol(X, y, z) {
  const x = abs(X), c = [1.02, 1.03, 1.02], tint = (r, g, b, a) => { c[0] *= mix(1, r, a); c[1] *= mix(1, g, a); c[2] *= mix(1, b, a); };
  tint(0.93, 0.84, 0.86, gauss(hypot(x - 0.0318, y - 0.001), 0.014) * 0.45); tint(0.95, 0.80, 0.78, gauss(hypot(x, y + 0.029), 0.012) * 0.35 + gauss(hypot(x - 0.078, y + 0.006), 0.03) * (z > 0.07 ? 0.5 : 0));
  const lip = (1 - step(0.75, 1.1, hypot(x / 0.0225, (y + 0.0585) / 0.0100))) * (1 - step(0.010, 0.016, z)); tint(0.72, 0.52, 0.55, lip * 0.8); tint(0.4, 0.3, 0.32, gauss(y + 0.0583 - 5 * x * x, 0.0010) * (x < 0.0225 && z < 0.014 ? 0.75 : 0));
  { const t = (x - 0.014) / 0.034, mid = 0.0235 + 0.0052 * t - 0.0070 * t * t, w = 0.0030 * (1 - 0.6 * t), hair = 0.55 + 0.45 * N(X * 700, y * 260, z * 300); tint(0.13, 0.12, 0.12, gauss((y - mid) / w, 1) * step(0, 0.10, t) * (1 - step(0.85, 1.05, t)) * (z < 0.04 ? 0.85 * clamp(hair + 0.25) : 0)); }
  tint(0.12, 0.1, 0.1, gauss(y + 0.0058 - 9.5 * (x - 0.0318) ** 2, 0.0010) * (abs(x - 0.0318) < 0.0148 && z < 0.026 ? 0.95 : 0)); // lashes
  const m = 1 + 0.035 * N(X * 60, y * 60, z * 60); tint(m, m, m, 1); const h = meiHair(X, y, z); return c.map((v) => mix(v, 0.028, h));
}

// ---------------------------------------------------------------- Ines: older than Mei, strong jaw, broad nose, full mouth, close-cropped hair. Eyes closed.
function inesSdf(X, y, z) {
  const x = abs(X), e = X > 0 ? 1 : -1;
  let d = egg(x, y, z, [0, 0.036, 0.099], [0.0735, 0.096, 0.095]);
  d = smin(d, egg(x, y, z, [0, 0.036, 0.044], [0.058, 0.060, 0.048]), 0.03); // forehead, high and round
  d = smin(d, egg(x, y, z, [0, -0.036, 0.046], [0.055, 0.062, 0.050]), 0.028);
  d = smin(d, cone(x, y, z, [0.054, -0.050, 0.086], [0.015, -0.088, 0.024], 0.0145, 0.0135), 0.022); // jaw
  d = smin(d, egg(x, y, z, [0, -0.088, 0.0190], [0.0200, 0.0140, 0.0155]), 0.017); // chin
  d = smin(d, egg(x, y, z, [0.0430, -0.0165, 0.0220], [0.0200, 0.0140, 0.0165]), 0.015); // cheekbone, high
  d = smin(d, egg(x, y, z, [0.029, -0.046, 0.0225], [0.019, 0.022, 0.017]), 0.02);
  d = smin(d, egg(x, y, z, [0.028, 0.0235, 0.0085], [0.027, 0.0080, 0.0110]), 0.014); // brow
  d = smax(d, -egg(x, y, z, [0.0320, 0.0040, -0.0060], [0.0180, 0.0115, 0.0110]), 0.012); // socket
  d = smin(d, egg(x, y, z, [0.0322, 0.0000, 0.0168], [0.0152, 0.0112, 0.0130]), 0.005); // the eye under its lid
  { const lid = 0.0085 + 3.0 * (x - 0.0318) ** 2 * -1, crease = abs(y - lid); d += 0.0011 * gauss(crease, 0.0010) * step(0.017, 0.021, x) * (1 - step(0.043, 0.048, x)) * (1 - step(0.018, 0.026, z)); }
  { const seam = -0.0058 + 9.5 * (x - 0.0322) ** 2; d += 0.0010 * gauss(y - seam, 0.0007) * step(0.0165, 0.0185, x) * (1 - step(0.0458, 0.0478, x)) * (1 - step(0.02, 0.03, z)); }
  d = smin(d, cone(x, y, z, [0, 0.013, 0.0065], [0, -0.024, -0.0075], 0.0075, 0.0088), 0.012); // nose: broad, low
  d = smin(d, egg(x, y, z, [0, -0.0265, -0.0070], [0.0100, 0.0084, 0.0086]), 0.008); d = smin(d, egg(x, y, z, [0.0145, -0.0295, 0.0015], [0.0078, 0.0068, 0.0088]), 0.0055);
  d = smax(d, -egg(x, y, z, [0.0074, -0.0362, -0.0025], [0.0037, 0.0035, 0.0052]), 0.0022); // nostrils
  d = smax(d, -cone(x, y, z, [0, -0.0395, -0.0062], [0, -0.0480, -0.0062], 0.0024, 0.0032), 0.005);
  d = smin(d, egg(x, y, z, [0, -0.0535, -0.0004], [0.0238, 0.0062, 0.0102]), 0.0045); d = smin(d, egg(x, y, z, [0, -0.0655, 0.0002], [0.0205, 0.0078, 0.0106]), 0.0045); // full lips
  d += 0.0014 * gauss(y + 0.0592 - 5 * x * x, 0.0008) * (1 - step(0.0235, 0.027, x)) * (1 - step(0.012, 0.02, z));
  d = smax(d, -egg(x, y, z, [0, -0.0775, -0.0060], [0.017, 0.0034, 0.0045]), 0.007);
  d += 0.0008 * gauss(hypot((x - 0.0270) * 0.8, 0) + abs(y + 0.045) * 0.25, 0.003) * (z < 0.03 ? 1 : 0); // the line from nose to mouth
  let ear = egg(x, y, z, [0.0750, -0.006, 0.099], [0.0066, 0.0290, 0.0172]); ear = smax(ear, -egg(x, y, z, [0.0810, -0.002, 0.0965], [0.0052, 0.0190, 0.0098]), 0.003); ear = smin(ear, cone(x, y, z, [0.0770, -0.014, 0.0895], [0.0770, 0.004, 0.0875], 0.0022, 0.0018), 0.003); ear = smin(ear, egg(x, y, z, [0.0732, -0.033, 0.0945], [0.0044, 0.0072, 0.0070]), 0.005); d = smin(d, ear, 0.006);
  d = smin(d, cone(x, y, z, [0, -0.24, 0.105], [0, -0.06, 0.095], 0.052, 0.049), 0.032); d = smin(d, cone(x, y, z, [0.049, -0.030, 0.108], [0.012, -0.220, 0.060], 0.008, 0.0065), 0.022); // neck
  const h = inesHair(X, y, z); d -= h * (0.0042 + 0.0011 * N(X * 420, y * 420, z * 420) + 0.0006 * N(X * 900, y * 900, z * 900)); // a centimetre of tight curls
  return d - 0.00016 * N(X * 140, y * 140, z * 140) - 0.0005 * N(X * 22 + e, y * 22, z * 22);
}
const inesHair = (X, y, z) => { const x = abs(X), line = max(-0.040 + 0.6 * max(0, 0.125 - z), 0.073 - 5.5 * x * x + 0.0025 * N(X * 120, 7, 2) - max(0, z - 0.030) * (x > 0.045 ? 2.0 : 0.2)), behind = step(0.114, 0.124, z); return max(step(-0.003, 0.005, y - line) * step(0.004, 0.02, z), behind * step(-0.064, -0.050, y + 0.003 * N(X * 120, 1, 9))) * (x > 0.066 && hypot((y + 0.006) / 0.036, (z - 0.098) / 0.022) < 1 ? 0 : 1); };
function inesCol(X, y, z) {
  const x = abs(X), c = [1, 1, 1], tint = (r, g, b, a) => { c[0] *= mix(1, r, a); c[1] *= mix(1, g, a); c[2] *= mix(1, b, a); };
  tint(0.80, 0.74, 0.74, gauss(hypot(x - 0.0320, y - 0.002), 0.014) * 0.55); tint(1.12, 1.06, 1.02, gauss(hypot(x - 0.040, y + 0.024), 0.018) * 0.5 + gauss(hypot(x, y - 0.045), 0.03) * 0.35 * (z < 0.05 ? 1 : 0));
  const lip = (1 - step(0.75, 1.1, hypot(x / 0.0255, (y + 0.0600) / 0.0130))) * (1 - step(0.010, 0.016, z)); tint(0.86, 0.60, 0.62, lip * 0.75); tint(1.25, 1.05, 1.05, lip * step(-0.062, -0.068, y) * 0.5); tint(0.4, 0.32, 0.34, gauss(y + 0.0592 - 5 * x * x, 0.0010) * (x < 0.0245 && z < 0.014 ? 0.75 : 0));
  { const t = (x - 0.013) / 0.036, mid = 0.0255 + 0.0065 * t - 0.0085 * t * t, w = 0.0032 * (1 - 0.55 * t), hair = 0.55 + 0.45 * N(X * 700, y * 260, z * 300); tint(0.16, 0.15, 0.15, gauss((y - mid) / w, 1) * step(0, 0.10, t) * (1 - step(0.85, 1.05, t)) * (z < 0.04 ? 0.85 * clamp(hair + 0.25) : 0)); }
  tint(0.12, 0.1, 0.1, gauss(y + 0.0064 - 9.5 * (x - 0.0322) ** 2, 0.0011) * (abs(x - 0.0322) < 0.015 && z < 0.026 ? 0.95 : 0));
  const m = 1 + 0.045 * N(X * 60, y * 60, z * 60); tint(m, m, m, 1); const h = inesHair(X, y, z), g = 0.05 * (0.75 + 0.6 * N(X * 420, y * 420, z * 420)), grey = step(0.55, 0.9, N(X * 260, y * 260, z * 260 + 40)) * (x > 0.045 && z < 0.09 ? 0.16 : 0.03); return c.map((v) => mix(v, g + grey, h)); // a little grey at the temples
}

// ---------------------------------------------------------------- Tomas: fifties, long narrow face, straight nose, deep-set eyes, short beard, thin hair gone back at the temples. Eyes closed.
function tomasSdf(X, y, z) {
  const x = abs(X), e = X > 0 ? 1 : -1;
  let d = egg(x, y, z, [0, 0.040, 0.101], [0.0725, 0.096, 0.098]);
  d = smin(d, egg(x, y, z, [0, 0.044, 0.044], [0.055, 0.058, 0.047]), 0.03); // forehead, tall
  d = smin(d, egg(x, y, z, [0, -0.040, 0.046], [0.050, 0.066, 0.049]), 0.028);
  d = smin(d, cone(x, y, z, [0.054, -0.052, 0.088], [0.0165, -0.098, 0.022], 0.0135, 0.0130), 0.020); // jaw, long
  d = smin(d, egg(x, y, z, [0, -0.0985, 0.0175], [0.0190, 0.0135, 0.0150]), 0.016); // chin
  d = smin(d, egg(x, y, z, [0.0425, -0.0170, 0.0225], [0.0180, 0.0115, 0.0155]), 0.014); // cheekbone, with the cheek hollow under it
  d = smin(d, egg(x, y, z, [0.027, -0.050, 0.0245], [0.016, 0.022, 0.0165]), 0.02);
  d = smin(d, egg(x, y, z, [0.0265, 0.0215, 0.0050], [0.0270, 0.0075, 0.0105]), 0.013); // brow, heavy
  d = smax(d, -egg(x, y, z, [0.0315, 0.0025, -0.0050], [0.0175, 0.0120, 0.0145]), 0.011); // socket, deep
  d = smin(d, egg(x, y, z, [0.0315, -0.0008, 0.0185], [0.0148, 0.0108, 0.0126]), 0.0045); // the eye under its lid
  { const lid = 0.0078 - 3.2 * (x - 0.0312) ** 2; d += 0.0012 * gauss(y - lid, 0.0010) * step(0.016, 0.020, x) * (1 - step(0.043, 0.048, x)) * (1 - step(0.020, 0.028, z)); }
  { const seam = -0.0062 + 9.0 * (x - 0.0316) ** 2; d += 0.0010 * gauss(y - seam, 0.0007) * step(0.0160, 0.0180, x) * (1 - step(0.0452, 0.0472, x)) * (1 - step(0.022, 0.032, z)); }
  { const bag = -0.0150 + 6.0 * (x - 0.030) ** 2; d += 0.0006 * gauss(y - bag, 0.0013) * step(0.016, 0.022, x) * (1 - step(0.042, 0.050, x)) * (1 - step(0.024, 0.034, z)); }
  d = smin(d, cone(x, y, z, [0, 0.0145, 0.0030], [0, -0.028, -0.0140], 0.0060, 0.0068), 0.010); // nose: long, straight, narrow
  d = smin(d, egg(x, y, z, [0, -0.0310, -0.0140], [0.0080, 0.0076, 0.0082]), 0.007); d = smin(d, egg(x, y, z, [0.0112, -0.0335, -0.0015], [0.0060, 0.0062, 0.0090]), 0.005);
  d = smax(d, -egg(x, y, z, [0.0058, -0.0398, -0.0060], [0.0030, 0.0034, 0.0058]), 0.002); // nostrils
  d = smax(d, -cone(x, y, z, [0, -0.0430, -0.0035], [0, -0.0525, -0.0040], 0.0020, 0.0028), 0.005);
  d = smin(d, egg(x, y, z, [0, -0.0585, 0.0040], [0.0225, 0.0040, 0.0085]), 0.004); d = smin(d, egg(x, y, z, [0, -0.0680, 0.0042], [0.0190, 0.0052, 0.0088]), 0.004); // thin lips
  d += 0.0015 * gauss(y + 0.0628 - 4 * x * x, 0.0008) * (1 - step(0.0225, 0.026, x)) * (1 - step(0.014, 0.022, z));
  d = smax(d, -egg(x, y, z, [0, -0.0800, -0.0035], [0.017, 0.0036, 0.0045]), 0.007);
  if (z < 0.05) { // the lines of fifty years
    d += 0.0013 * gauss(hypot(x - 0.0165 - 0.34 * (-0.036 - y), 0), 0.0026) * step(-0.066, -0.056, y) * (1 - step(-0.038, -0.030, y));
    for (const k of [0.046, 0.0565, 0.067]) d += 0.0005 * gauss(y - k - 0.0022 * sin(X * 70 + k * 300) + 3 * x * x, 0.0011) * (1 - step(0.030, 0.044, x));
    d += 0.0006 * gauss(x - 0.0048 - 0.0006 * e, 0.0009) * step(0.013, 0.018, y) * (1 - step(0.028, 0.036, y)); }
  if (x > 0.044 && x < 0.066) for (const a of [-0.42, 0, 0.42]) d += 0.00055 * gauss((y + 0.001) - (x - 0.046) * a, 0.0008) * step(0.046, 0.050, x) * (1 - step(0.058, 0.066, x)); // at the corners of the eyes
  let ear = egg(x, y, z, [0.0745, -0.008, 0.101], [0.0066, 0.0315, 0.0180]); ear = smax(ear, -egg(x, y, z, [0.0806, -0.003, 0.0985], [0.0052, 0.0205, 0.0104]), 0.003); ear = smin(ear, cone(x, y, z, [0.0765, -0.016, 0.0910], [0.0765, 0.004, 0.0890], 0.0022, 0.0018), 0.003); ear = smin(ear, egg(x, y, z, [0.0728, -0.037, 0.0960], [0.0046, 0.0085, 0.0074]), 0.005); d = smin(d, ear, 0.006);
  d = smin(d, cone(x, y, z, [0, -0.24, 0.107], [0, -0.06, 0.098], 0.057, 0.053), 0.030); d = smin(d, cone(x, y, z, [0.051, -0.032, 0.110], [0.013, -0.222, 0.060], 0.0085, 0.007), 0.022); d = smin(d, egg(x, y, z, [0, -0.140, 0.0475], [0.010, 0.013, 0.010]), 0.014); // neck, Adam's apple
  const h = tomasHair(X, y, z), b = tomasBeard(X, y, z), lay = N(X * 260 + y * 30, y * 34, z * 60), fine = N(X * 760, y * 130, z * 220);
  d -= h * (0.0046 + 0.0014 * lay + 0.0007 * fine) + b * (0.0026 + 0.0010 * N(X * 420, y * 170, z * 300) + 0.0007 * N(X * 900, y * 420, z * 700));
  return d - 0.00018 * N(X * 140, y * 140, z * 140) - 0.0005 * N(X * 22 + e, y * 22, z * 22);
}
const tomasHair = (X, y, z) => { const x = abs(X), line = max(-0.030 + 0.6 * max(0, 0.125 - z), 0.090 - 3.0 * x * x - 0.016 * gauss(x, 0.017) + 0.0030 * N(X * 150, 7, 2) - max(0, z - 0.038) * (x > 0.045 ? 1.9 : 0.35)), behind = step(0.116, 0.126, z); return max(step(-0.004, 0.007, y - line) * step(0.010, 0.026, z), behind * step(-0.072, -0.056, y + 0.003 * N(X * 120, 1, 9))) * (x > 0.066 && hypot((y + 0.008) / 0.039, (z - 0.100) / 0.023) < 1 ? 0 : 1); };
const tomasBeard = (X, y, z) => { const x = abs(X), top = mix(-0.0455, -0.018, step(0.030, 0.064, x)) + 0.002 * N(X * 170, y * 60, 3), lips = 1 - (1 - step(0.80, 1.12, hypot(x / 0.0235, (y + 0.0635) / 0.0100))) * (z < 0.022 ? 1 : 0), under = step(-0.142, -0.118, y + 0.25 * (z - 0.05)); return (1 - step(top - 0.004, top + 0.003, y)) * lips * under * (1 - step(0.082, 0.094, z)) * (x < 0.0045 && y > -0.052 ? 0.35 : 1); };
function tomasCol(X, y, z) {
  const x = abs(X), c = [1, 1, 1], tint = (r, g, b, a) => { c[0] *= mix(1, r, a); c[1] *= mix(1, g, a); c[2] *= mix(1, b, a); };
  tint(0.84, 0.72, 0.74, gauss(hypot(x - 0.0315, y + 0.001), 0.014) * 0.65); tint(1.05, 0.90, 0.88, gauss(hypot(x - 0.038, y + 0.024), 0.017) * 0.5 + gauss(hypot(x, y + 0.030), 0.012) * 0.5 * (z < 0.01 ? 1 : 0)); // weathered cheeks and nose
  const lip = (1 - step(0.75, 1.1, hypot(x / 0.0240, (y + 0.0635) / 0.0096))) * (1 - step(0.012, 0.019, z)); tint(0.90, 0.66, 0.66, lip * 0.75); tint(0.42, 0.32, 0.33, gauss(y + 0.0628 - 4 * x * x, 0.0010) * (x < 0.0235 && z < 0.016 ? 0.75 : 0));
  { const t = (x - 0.012) / 0.037, mid = 0.0225 + 0.0050 * t - 0.0070 * t * t, w = 0.0036 * (1 - 0.45 * t), hair = 0.55 + 0.45 * N(X * 700, y * 260, z * 300); tint(0.52, 0.45, 0.37, gauss((y - mid) / w, 1) * step(0, 0.10, t) * (1 - step(0.88, 1.08, t)) * (z < 0.04 ? 0.8 * clamp(hair + 0.25) : 0)); }
  tint(0.34, 0.27, 0.24, gauss(y + 0.0068 - 9.0 * (x - 0.0316) ** 2, 0.0010) * (abs(x - 0.0316) < 0.0145 && z < 0.028 ? 0.9 : 0));
  const m = 1 + 0.05 * N(X * 60, y * 60, z * 60); tint(m, m, m, 1); const spots = step(0.55, 0.72, N(X * 170 + 5, y * 170, z * 170)) * (y > 0.02 ? 0.35 : 0.12); tint(0.78, 0.66, 0.58, spots);
  const h = tomasHair(X, y, z), b = tomasBeard(X, y, z), streak = 0.5 + 0.5 * N(X * 420, y * 60, z * 90), sand = [0.40, 0.335, 0.25], grey = [0.52, 0.505, 0.48], hc = sand.map((v, i) => mix(v, grey[i], clamp(streak * (x > 0.04 ? 1.25 : 0.7))) * (0.72 + 0.45 * (0.5 + 0.5 * N(X * 760, y * 130, z * 220)))), bc = sand.map((v, i) => mix(v * 0.92, grey[i] * 1.12, clamp(0.35 + 0.8 * gauss(x, 0.022) * (y < -0.07 ? 1 : 0.3) + 0.4 * (streak - 0.5)))); // greyest on the chin
  return c.map((v, i) => mix(mix(v, hc[i], h), bc[i] * (0.70 + 0.5 * (0.5 + 0.5 * N(X * 900, y * 420, z * 700))), b * 0.88));
}

// ---------------------------------------------------------------- meshing (surface nets on a grid with free spacing)
function mesh(sdf, xs, ys, zs) {
  const nx = xs.length, ny = ys.length, nzz = zs.length, V = new Float32Array(nx * ny * nzz);
  for (let k = 0, i = 0; k < nzz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++) V[i++] = sdf(xs[l], ys[j], zs[k]);
  const id = new Int32Array(V.length).fill(-1), pos = [], tri = [], at = (x, y, z) => (z * ny + y) * nx + x;
  for (let k = 0; k < nzz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let l = 0; l < nx - 1; l++) {
    let n = 0, sx = 0, sy = 0, sz = 0, m = 0; const v = [];
    for (let q = 0; q < 8; q++) { v[q] = V[at(l + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) { if (a & bit) continue; const b = a | bit; if ((v[a] < 0) === (v[b] < 0)) continue; const t = v[a] / (v[a] - v[b]); sx += (a & 1) + (bit === 1 ? t : 0); sy += ((a >> 1) & 1) + (bit === 2 ? t : 0); sz += (a >> 2) + (bit === 4 ? t : 0); n++; }
    const p = [xs[l] + (xs[l + 1] - xs[l]) * sx / n, ys[j] + (ys[j + 1] - ys[j]) * sy / n, zs[k] + (zs[k + 1] - zs[k]) * sz / n];
    id[at(l, j, k)] = pos.length; pos.push(p);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? tri.push(a, c, b, a, d, c) : tri.push(a, b, c, a, c, d); };
  for (let k = 1; k < nzz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let l = 1; l < nx - 1; l++) {
    const s = V[at(l, j, k)] < 0;
    if (s !== V[at(l + 1, j, k)] < 0) quad(id[at(l, j - 1, k - 1)], id[at(l, j, k - 1)], id[at(l, j, k)], id[at(l, j - 1, k)], !s);
    if (s !== V[at(l, j + 1, k)] < 0) quad(id[at(l - 1, j, k - 1)], id[at(l - 1, j, k)], id[at(l, j, k)], id[at(l, j, k - 1)], !s);
    if (s !== V[at(l, j, k + 1)] < 0) quad(id[at(l - 1, j - 1, k)], id[at(l, j - 1, k)], id[at(l, j, k)], id[at(l - 1, j, k)], !s);
  }
  return { pos, tri };
}
const range = (a, b, h) => { const n = Math.ceil((b - a) / h), o = []; for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; };
const grad = (sdf, p, e) => { const g = [0, 1, 2].map((k) => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return sdf(...a) - sdf(...b); }), l = hypot(...g) || 1; return g.map((v) => v / l); };

// ---------------------------------------------------------------- bone weights: closeness to each bone's segment
const SEGS = [];
const link = (name, a, b, r) => SEGS.push({ i: BONE_INDEX[name], a, b, r });
link('pelvis', [0, -0.90, 0.10], [0, -0.74, 0.105], 0.10); link('spine', J('spine'), J('chest'), 0.10); link('chest', J('chest'), [0, -0.27, 0.10], 0.10); link('neck', J('neck'), J('head'), 0.045); link('head', J('head'), [0, 0.035, 0.09], 0.07);
for (const s of ['R', 'L']) {
  const e = s === 'R' ? 1 : -1, wr = J('hand' + s);
  link('clav' + s, J('clav' + s), along(J('clav' + s), J('upper' + s), 0.7), 0.05); link('upper' + s, along(J('upper' + s), J('fore' + s), 0.12), J('fore' + s), 0.045);
  link('fore' + s, J('fore' + s), along(J('fore' + s), wr, 0.42), 0.035); link('twist' + s, along(J('fore' + s), wr, 0.58), wr, 0.026);
  const mir = (p) => [p[0] * e, p[1], p[2]], W = J('handR');
  for (const f of ['index', 'middle', 'ring', 'pinky']) link('hand' + s, mir(handToModel([HAND[f].base[0] * 0.4, 0, -0.006], W)), mir(handToModel(HAND[f].base.map((v, k) => (k === 2 ? v + 0.012 : v)), W)), 0.011);
  for (const f of FINGERS) for (let k = 0; k < 3; k++) link(f + k + s, J(f + k + s), k < 2 ? J(f + (k + 1) + s) : mir(handToModel(fingerSegs[f].pts[3], W)), HAND[f].r[k]);
  link('thigh' + s, J('thigh' + s), J('shin' + s), 0.075); link('shin' + s, J('shin' + s), J('foot' + s), 0.05); link('foot' + s, J('foot' + s), along(J('foot' + s), J('toe' + s), 0.8), 0.035); link('toe' + s, J('toe' + s), [0.108 * e, -1.755, -0.09], 0.025);
}
function weights(p, allow) {
  const w = new Map();
  for (const s of SEGS) { if (!allow(BONES[s.i].name)) continue; const d = max(0.0012, seg(...p, s.a, s.b)[1] - s.r * 0.55), v = d ** -5; if (v > (w.get(s.i) ?? 0)) w.set(s.i, v); }
  const l = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), t = l.reduce((a, q) => a + q[1], 0); while (l.length < 4) l.push([0, 0]);
  return l.map(([i, v]) => [i, v / t]);
}

// ---------------------------------------------------------------- build all parts
const parts = [], only = process.argv[2] === '--only' ? process.argv[3].split(',') : null;
function part(name, grid, sdf, col, allow, { eps = 0.002, toModel = null, mirror = false, extra = null, rigid = null, cloth = null, skin = null } = {}) {
  const t0 = Date.now(), m = mesh(sdf, ...grid), pos = [], nor = [], color = [], bi = [], bw = [], aux = [];
  const settle = (q) => { const p = q.slice(); for (let i = 0; i < 2; i++) { const g = grad(sdf, p, eps), d = sdf(...p); for (let k = 0; k < 3; k++) p[k] -= g[k] * clamp(d, -0.002, 0.002); } return p; };
  m.pos = m.pos.map(settle);
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), c = cloth && drape(m, { settle, normal: (p) => grad(sdf, p, eps), rand, pin: () => 0, lo: () => 0.001, hi: () => 0.004, ...cloth }), idx = (c ?? m).tri.slice();
  (c ? c.base : m.pos).forEach((p, i) => { // colour and weights come from the smooth shape, position and shading from the folds
    const sewn = c && cloth.pin?.(...[p]) > 0.5, g = c && !sewn ? c.nor[i] : grad(sdf, p, eps), at = c ? c.pos[i] : p, q = toModel ? toModel(p) : p, n = toModel ? toModel(g, true) : g, ao = c ? 1 - 0.38 * clamp(c.deep[i] * 1.6) + 0.05 * clamp(-c.deep[i] * 1.6) : 1;
    pos.push(...(toModel ? toModel(at) : at)); nor.push(...n); color.push(...col(...p).map((v) => v * ao)); aux.push(extra ? extra(...p) : 0);
    const own = skin?.(...p), solid = rigid?.(q); // hard equipment follows one bone
    const w = own ? own.map(([b, v]) => [BONE_INDEX[b], v]) : solid ? [[BONE_INDEX[solid], 1]] : weights(q, allow); while (w.length < 4) w.push([0, 0]); w.sort((a, b) => b[1] - a[1]);
    for (const [k, v] of w) { bi.push(k); bw.push(v); }
  });
  if (mirror) {
    const n = pos.length / 3, swap = (i) => { const b = BONES[i].name; return BONE_INDEX[b.endsWith('R') ? b.slice(0, -1) + 'L' : b]; };
    for (let i = 0; i < n; i++) { pos.push(-pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor.push(-nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); for (let k = 0; k < 3; k++) color.push(color[i * 3 + k]); aux.push(aux[i]); for (let k = 0; k < 4; k++) { bi.push(swap(bi[i * 4 + k])); bw.push(bw[i * 4 + k]); } }
    for (let i = 0, l = idx.length; i < l; i += 3) idx.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n);
  }
  parts.push({ name, pos, nor, color, bi, bw, idx, aux });
  console.log(name, pos.length / 3, 'vertices', idx.length / 3, 'triangles', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
}
const want = (n) => !only || only.includes(n);
const W0 = J('handR');
if (want('skin')) {
  const zs = [...range(-0.196, -0.01, 0.0014)]; for (let z = -0.01, h = 0.0014; z < 0.40;) { h = min(0.007, h * 1.07); z += h; zs.push(z); }
  part('skin', [range(-0.098, 0.062, 0.0014), range(-0.062, 0.062, 0.0014), zs], (x, y, z) => max(handSdf(x, y, z), z - 0.39), (x, y, z) => relief(x, y, z).c, (n) => /^(upper|fore|twist|hand|index|middle|ring|pinky|thumb)/.test(n) && !n.endsWith('L'), {
    eps: 0.0007, mirror: true, extra: (x, y, z) => relief(x, y, z).nail,
    toModel: (p, dir) => (dir ? [0, 1, 2].map((i) => HAND_REST.x[i] * p[0] + HAND_REST.y[i] * p[1] + HAND_REST.z[i] * p[2]) : handToModel(p, W0)),
  });
}
if (want('shirt')) part('shirt', [range(-0.385, 0.385, 0.0052), range(-0.94, -0.17, 0.0052), range(-0.045, 0.255, 0.0052)], shirtSdf, shirtCol, (n) => /^(pelvis|spine|chest|clav|upper)/.test(n), { cloth: {
  pin: shirtPin, lo: () => 0.0015, hi: (p) => 0.0115 - 0.005 * gauss(p[1] + 0.34, 0.09), bend: 0.85, broad: 6, steps: [200, 50], levels: 1, seed: (p) => (abs(p[0]) > 0.2 ? ridges([p[0] + p[1], p[0] - p[1], p[2]], 6, 13, 7) : ridges(p, 7, 17, 7)),
  grow: (p) => { const m = slack(p, 6); return { all: 0.022 * m, along: (abs(p[0]) > 0.2 ? 0.05 : 0.02 + 0.07 * gauss(p[1] + 0.74, 0.10)) * m, axis: abs(p[0]) > 0.2 ? [Math.sign(p[0]) * Math.SQRT1_2, -Math.SQRT1_2, 0] : norm3([0.5 * Math.sign(p[0]), 1, 0]) }; } } });
if (want('shirt')) part('shirt', [range(-0.108, 0.108, 0.0021), range(-0.266, -0.178, 0.0021), range(-0.012, 0.178, 0.0021)], collarSdf, collarCol, (n) => /^(chest|neck|clav)/.test(n), { eps: 0.0008 });
if (want('trousers')) part('trousers', [range(-0.235, 0.235, 0.0056), range(-1.69, -0.78, 0.0056), range(-0.03, 0.235, 0.0056)], trouserSdf, trouserCol, (n) => /^(pelvis|thigh|shin)/.test(n), { cloth: {
  pin: trouserPin, lo: () => 0.002, hi: (p) => mix(0.013 + 0.004 * gauss(p[1] + 1.29, 0.1), 0.002, step(-0.99, -0.93, p[1])), bend: 0.85, broad: 6, steps: [200, 50], levels: 1, seed: (p) => ridges(p, 8, 16, 8),
  grow: (p) => { const m = slack(p, 5); return { all: 0.024 * m, along: (0.030 + 0.10 * gauss(p[1] + 1.285, 0.07) * (p[2] > 0.09 ? 1.3 : 0.5) + 0.035 * gauss(p[1] + 0.95, 0.05) + 0.06 * gauss(p[1] + 1.62, 0.045)) * m, axis: norm3([0.35 * sin(p[1] * 9), 1, 0.35 * cos(p[1] * 7)]) }; } } });
if (want('trousers')) for (const vy of [-1.0, -1.17]) part('trousers', [range(0.04, 0.156, 0.0012), range(vy - 0.018, vy + 0.018, 0.0012), range(-0.012, 0.085, 0.0012)], stripSdf(vy), stripCol(vy), (n) => /^(pelvis|thigh|shin)/.test(n), { eps: 0.0006, mirror: true });
if (want('socks')) part('socks', [range(-0.17, 0.17, 0.004), range(-1.79, -1.50, 0.004), range(-0.12, 0.19, 0.004)], footSdf, footCol, (n) => /^(shin|foot|toe)/.test(n), { cloth: { pin: (p) => (p[1] > -1.53 ? 1 : 0), lo: () => 0.0008, hi: () => 0.0042, bend: 0.6, broad: 1, steps: [180, 40], levels: 1, grow: (p) => ({ all: 0.006, along: 0.015 + 0.09 * gauss(hypot(p[1] + 1.70, p[2] - 0.075), 0.035) + 0.05 * step(-1.68, -1.6, p[1]), axis: [0, 1, 0] }) } });
if (want('head')) part('head', [range(-0.105, 0.105, 0.0026), range(-0.285, 0.11, 0.0026), range(-0.045, 0.21, 0.0026)], (x, y, z) => max(headSdf(x, y + HEAD_DROP, z), -0.27 - y), (x, y, z) => headCol(x, y + HEAD_DROP, z), (n) => /^(neck|head|chest)$/.test(n), { eps: 0.0012, extra: (x, y, z) => hairMask(x, y + HEAD_DROP, z) });

if (want('mei')) { const zs = range(-0.03, 0.05, 0.0013); for (let z = 0.05, h = 0.0013; z < 0.205;) { h = min(0.0028, h * 1.05); z += h; zs.push(z); }
  part('mei', [range(-0.092, 0.092, 0.0014), [...range(-0.285, -0.10, 0.003), ...range(-0.0986, 0.045, 0.0014).slice(0), ...range(0.0478, 0.142, 0.0028)], zs], (x, y, z) => max(meiSdf(x, y + HEAD_DROP, z), -0.255 - y), (x, y, z) => meiCol(x, y + HEAD_DROP, z), (n) => /^(neck|head|chest)$/.test(n), { eps: 0.0007, extra: (x, y, z) => meiHair(x, y + HEAD_DROP, z) }); }
if (want('ines')) { const zs = range(-0.03, 0.05, 0.0013); for (let z = 0.05, h = 0.0013; z < 0.21;) { h = min(0.0022, h * 1.05); z += h; zs.push(z); }
  part('ines', [range(-0.094, 0.094, 0.0014), [...range(-0.285, -0.10, 0.003), ...range(-0.0986, 0.045, 0.0014), ...range(0.0472, 0.148, 0.0022)], zs], (x, y, z) => max(inesSdf(x, y + HEAD_DROP, z), -0.255 - y), (x, y, z) => inesCol(x, y + HEAD_DROP, z), (n) => /^(neck|head|chest)$/.test(n), { eps: 0.0007, extra: (x, y, z) => inesHair(x, y + HEAD_DROP, z) }); }

if (want('tomas')) { const zs = range(-0.034, 0.05, 0.0013); for (let z = 0.05, h = 0.0013; z < 0.215;) { h = min(0.0022, h * 1.05); z += h; zs.push(z); }
  part('tomas', [range(-0.094, 0.094, 0.0014), [...range(-0.285, -0.11, 0.003), ...range(-0.1086, 0.045, 0.0014), ...range(0.0472, 0.152, 0.0022)], zs], (x, y, z) => max(tomasSdf(x, y + HEAD_DROP, z), -0.255 - y), (x, y, z) => tomasCol(x, y + HEAD_DROP, z), (n) => /^(neck|head|chest)$/.test(n), { eps: 0.0007, extra: (x, y, z) => max(tomasHair(x, y + HEAD_DROP, z), 0.8 * tomasBeard(x, y + HEAD_DROP, z)) }); }

// ---------------------------------------------------------------- the spacesuit (its own file, same skeleton)
const wrS = J('handR'), cuffAt = along(el, wrS, 0.62); // the sleeve ends inside the glove's gauntlet
const suitA = curve([[-0.98, 0.19], [-0.86, 0.205], [-0.74, 0.200], [-0.70, 0.205], [-0.5, 0.232], [-0.34, 0.228], [-0.25, 0.165], [-0.19, 0.138]]);
const suitB = curve([[-0.98, 0.165], [-0.86, 0.175], [-0.74, 0.165], [-0.5, 0.182], [-0.34, 0.172], [-0.25, 0.145], [-0.19, 0.138]]);
const suitLeg = curve([[-1.75, 0.082], [-1.62, 0.082], [-1.45, 0.090], [-1.285, 0.088], [-1.1, 0.102], [-0.92, 0.116]]);
const pleat = (t, n) => { const q = (t * n) % 1; return abs(sin(Math.PI * q)); };
const DCM = [0, -0.43, -0.120];
const legLine = (y) => (y > -1.285 ? [mix(knee[0] + 0.012, hip[0] + 0.012, step(-1.285, -0.86, y)), mix(knee[2], hip[2], step(-1.285, -0.86, y))] : [mix(ank[0] + 0.012, knee[0] + 0.012, step(-1.69, -1.285, y)), mix(ank[2], knee[2], step(-1.69, -1.285, y))]);
function suitSdf(X, y, z) {
  const x = abs(X), a = suitA(y), b = suitB(y), cz = 0.105;
  let d = (hypot(x / a, (z - cz) / b) - 1) * min(a, b) * 0.95; d = smax(d, y + 0.185, 0.02); d = smax(d, -0.985 - y, 0.05);
  d -= 0.010 * gauss(y + 0.725, 0.014); // waist ring
  d -= 0.012 * gauss(y + 0.200, 0.012); // neck ring
  d += 0.006 * (1 - pleat((y + 0.95) / 0.2, 5)) * step(-0.75, -0.77, y);
  d = smin(d, max(cone(x, y, z, along(sh, el, -0.1), along(sh, el, 0.3), 0.112, 0.094), seg(x, y, z, sh, el)[0] - 0.29), 0.03); // socket for the arm bearing
  const [lx, lz] = legLine(y), sole = -1.775;
  let leg = hypot(x - lx, (z - lz) * 0.97) - suitLeg(y) - 0.006 * pleat((y + 1.6) / 0.7, 8) * step(-1.62, -1.5, y); leg = max(leg, y + 0.86, -1.70 - y);
  d = smin(d, leg, 0.035); d -= folds(X, y, z, 0.0026);
  // boots with a stiff sole
  let boot = footSdf(X, y, z) - 0.020; boot = smin(boot, cone(x, y, z, [0.105, -1.74, 0.13], [0.112, -1.745, -0.07], 0.052, 0.050), 0.02); boot = max(boot, sole - y); boot = max(boot, y + 1.56);
  boot = min(boot, max(rbox(x, y, z, [0.108, sole + 0.004, 0.03], [0.054, 0.014, 0.145], 0.012), -1));
  d = min(d, smax(boot, y + 1.565, 0.01));
  // backpack and chest controls
  d = min(d, rbox(X, y, z, [0, -0.44, 0.375], [0.272, 0.375, 0.135], 0.035) - 0.003 * (1 - step(0, 0.002, abs(abs(X) - 0.19) - 0.002)));
  return d;
}
function chestCover(X, y, z) {
  let d = rbox(X, y, z, [0, -0.445, -0.115], [0.137, 0.085, 0.064], 0.012);
  d = min(d, rbox(X, y, z, [-0.036, -0.40, -0.122], [0.041, 0.0625, 0.053], 0.009)); // taller block on the wearer's left
  d = smin(d, max(hypot(X + 0.1065, z + 0.115) - 0.0285, y + 0.3855, -0.50 - y), 0.006); // sleeve round the pressure gauge
  d = max(d, -max(hypot(X + 0.1065, z + 0.115) - 0.0245, -0.392 - y));
  return max(d, -rbox(X, y, z, [0.070, -0.355, -0.1215], [0.0565, 0.012, 0.0475], 0.002));
}
function coverCol(X, y, z) {
  const k = 1 + 0.02 * N(X * 40, y * 40, z * 40), st = max(gauss(abs(X - 0.004) - 0.0035, 0.0006) * (z < -0.17 ? 1 : 0), gauss(y + 0.374, 0.0006) * (0.5 + 0.5 * sin((X + z) * 2400)), gauss(y + 0.52, 0.0006));
  if (z < -0.172 && y < -0.40 && y > -0.50 && X < -0.01 && X > -0.085 && ((X + 0.2) % 0.024) < 0.013) return [0.80 * k, 0.79 * k, 0.74 * k]; // velcro strips on the front
  return [k, k, 0.985 * k].map((v, i) => v * (1 - st * [0.25, 0.32, 0.45][i]));
}
function suitCol(X, y, z) {
  const x = abs(X), k = 1 + 0.025 * N(X * 22, y * 22, z * 22) - 0.05 * clamp(N(X * 5, y * 4, z * 5)), w = [k, k, k];
  if (y < -1.12 && y > -1.17) return [0.72 * k, 0.09, 0.07];
  if (y < -1.757) return [0.34, 0.35, 0.37];
  return w;
}
const suitMetal = (X, y, z) => max(gauss(y + 0.725, 0.012), gauss(y + 0.200, 0.012)) > 0.45 && z < 0.25 && abs(X) < 0.24 ? 1 : 0;
// the arm: sewn in sections, a bearing below the shoulder, slack fabric at the elbow, ending inside the glove
const ARM_AXIS = norm3(el.map((v, i) => v - sh[i]));
function suitArm(x, y, z) {
  const [t, r] = seg(x, y, z, sh, el), [t2, r2] = seg(x, y, z, el, cuffAt);
  let d = smin(r - mix(0.099, 0.087, t), r2 - mix(0.087, 0.0625, step(0, 1, t2)), 0.012);
  d -= 0.0035 * gauss(t - 0.30, 0.022) + 0.0016 * (gauss(t - 0.72, 0.012) + gauss(t2 - 0.30, 0.012));
  return smax(d, ((x - cuffAt[0]) - (y - cuffAt[1])) * Math.SQRT1_2, 0.004);
}
const armAt = (p) => { const [t] = seg(...p, sh, el), [t2] = seg(...p, el, cuffAt); return t < 1 ? t : 1 + t2; };
const ARM_SEAMS = [0.30, 0.72, 1.30]; // where the sections are sewn together
const armSeam = (p) => max(...ARM_SEAMS.map((k) => gauss(armAt(p) - k, 0.012)));
function armCol(x, y, z) {
  const t = armAt([x, y, z]), k = 1 + 0.02 * N(x * 22, y * 22, z * 22) - 0.04 * clamp(N(x * 6, y * 5, z * 6)), c = [k, k, 0.985 * k];
  if (abs(t - 0.51) < 0.075) return [0.60 * k, 0.045, 0.04]; // red band: the lead spacewalker
  const st = max(...ARM_SEAMS.map((q) => gauss(abs(t - q) - 0.022, 0.0035))); // double stitching beside each seam
  return c.map((v, i) => v * (1 - st * [0.12, 0.16, 0.26][i]));
}

// ---- gloves, after the real ones: a white cloth back wrapped in tucks, ribbed blue-grey rubber on the palm side,
// smooth rubber fingertips, a gathered elastic band at the wrist and a loose gauntlet that covers the join
const GLOVE = 0.0036, RUBBER = [0.47, 0.55, 0.63], CREAM = [0.80, 0.74, 0.60];
const rib = (t) => 0.5 + 0.5 * sin(t * 2 * Math.PI / 0.0034); // a rib every 3.4 mm
/** Rubber on the palm: how much, how high, and whether we are on a cloth seam between pads. */
function palmPad(x, y, z) {
  const side = step(-0.004, -0.0085, y) * step(-0.014, -0.022, z); if (side <= 0) return { on: 0, h: 0, seam: 0 };
  const th = hypot(x + 0.040, (z + 0.036) * 0.92), strip = z + 0.067 + 0.10 * x; // the ball of the thumb; the bar under the fingers
  const seam = max(gauss(th - 0.034, 0.0013), gauss(th - 0.019, 0.0011), th > 0.034 ? gauss(strip, 0.0013) : 0, gauss(side - 0.5, 0.22));
  const r = th < 0.019 ? rib(x * 0.8 + z * 0.6) : th < 0.034 ? rib(x * 0.55 + z * 0.83) : strip < 0 ? rib(z + 0.1 * x) : rib(z * 0.86 + x * 0.5);
  return { on: side * (1 - seam), h: side * (0.0010 - 0.0012 * seam + 0.0006 * r * (1 - seam)), seam: seam * side };
}
const bandR = (z) => 0.0385 + 0.0025 * abs(sin((z - 0.004) / 0.040 * 3 * Math.PI)); // three gathered rows
function gloveHand(x, y, z) {
  let d = 1e9;
  for (const f of ['index', 'middle', 'ring', 'pinky']) { const b = HAND[f].base, w = WRISTS[f]; d = smin(d, cone(x, y, z, w, [b[0], b[1] - 0.002, b[2] + 0.004], 0.0205, 0.0165), 0.014); }
  d = smin(d, cone(x, y, z, [-0.011, -0.011, -0.012], [-0.034, -0.015, -0.050], 0.0195, 0.0172), 0.016); d = smin(d, cone(x, y, z, [0.017, -0.009, -0.010], [0.031, -0.0095, -0.058], 0.017, 0.0142), 0.014);
  const th = Math.atan2(y, x), r = hypot(x, y * 1.06), g = sin(th * 34 + 2.2 * N(th * 2.5, z * 60, 1) + 3 * floor3((z - 0.004) / 0.0133));
  d = smin(d, max(hypot(x, y * 1.12) - mix(0.030, 0.038, step(-0.03, 0.004, z)), abs(z + 0.012) - 0.02), 0.012);
  const row = abs(sin((z - 0.004) / 0.040 * 3 * Math.PI));
  d = smin(d, smax(r - bandR(z) - 0.0011 * g * row, abs(z - 0.024) - 0.021, 0.004), 0.003);
  const strap = max(abs(z + 0.012 - 0.35 * x) - 0.0055, abs(hypot(x, y * 1.12) - 0.036) - 0.0045, -y - 0.002); d = smin(d, strap, 0.002); // the strap across the back
  return d - palmPad(x, y, z).h;
}
function floor3(v) { return Math.floor(clamp(v, 0, 2.99)); }
function gauntlet(x, y, z) {
  const r = hypot(x, y), R = z < 0.085 ? mix(0.041, 0.0715, step(0.028, 0.085, z)) : mix(0.0715, 0.0735, step(0.085, 0.15, z));
  let d = smax(r - R - 0.0011 * gauss(z - 0.146, 0.004), abs(z - 0.094) - 0.058, 0.004);
  return d;
}
const gauntletSeam = (x, y, z) => max(gauss(z - 0.090, 0.0016), z > 0.088 ? gauss(abs(Math.atan2(y, x) - 1.9) * 0.07, 0.0016) : 0);
function gauntletCol(x, y, z) {
  const k = 1 + 0.025 * N(x * 40, y * 40, z * 40), r = hypot(x, y); if (z > 0.149 && r < 0.069) return [0.25, 0.25, 0.25]; // shade between cuff and sleeve
  const ang = Math.atan2(y, x), dash = 0.5 + 0.5 * sin((z > 0.088 && abs(abs(ang - 1.9) * 0.07 - 0.0035) < 0.001 ? z * 2400 : ang * 170));
  const st = max(gauss(abs(z - 0.090) - 0.0035, 0.0006), gauss(z - 0.140, 0.0006), z > 0.09 ? gauss(abs(ang - 1.9) * 0.07 - 0.0035, 0.0006) : 0) * step(0.3, 0.6, dash);
  return [k, k, 0.985 * k].map((v, i) => v * (1 - st * [0.30, 0.38, 0.55][i]) * (1 - 0.10 * gauntletSeam(x, y, z)));
}
/** Where we are on a finger: distance along it, towards the back (up) or the palm. */
const onFinger = (f, x, y, z) => { const s = fingerSegs[f], p = s.pts[0]; return [(x - p[0]) * s.d[0] + (y - p[1]) * s.d[1] + (z - p[2]) * s.d[2], (x - p[0]) * s.up[0] + (y - p[1]) * s.up[1] + (z - p[2]) * s.up[2]]; };
function fingerPad(f, x, y, z) {
  const [a, u] = onFinger(f, x, y, z), L = HAND[f].len, j1 = L[0], j2 = L[0] + L[1], tip = step(-0.0008, 0.0008, a - j2 - 0.003 - 0.35 * u), side = step(-0.0012, -0.0052, u);
  const seam = max(gauss(a - j1, 0.0013), gauss(a - 0.010, 0.0013), gauss(side - 0.5, 0.22) * (1 - tip), gauss(a - j2 - 0.002 - 0.35 * u, 0.0010));
  const on = max(tip, side * step(0.009, 0.011, a)) * (1 - seam);
  return { on, tip, seam: seam * max(side, tip, gauss(a - j2 - 0.002 - 0.35 * u, 0.0010)), h: tip * 0.0011 + (1 - tip) * on * (0.0007 + 0.0006 * rib(a)) };
}
const gloveFinger = (f) => (x, y, z) => {
  const s = fingerSegs[f]; let q = 1e9;
  for (let i = 0; i < 3; i++) q = smin(q, cone(x, y, z, s.pts[i], s.pts[i + 1], s.r[i] + GLOVE, s.r[i + 1] + GLOVE + (i === 2 ? 0.0008 : 0)), 0.003);
  return q - fingerPad(f, x, y, z).h;
};
const gloveCol = (f) => (x, y, z) => {
  const k = 1 + 0.03 * N(x * 90, y * 90, z * 90), p = f ? fingerPad(f, x, y, z) : palmPad(x, y, z), wear = 1 - 0.18 * clamp(N(x * 60 + 3, y * 60, z * 60) * 1.6) * p.on;
  let c = [k, k, 0.985 * k]; const g = !f && z > 0.002 ? 1 : 0; if (g) c = c.map((v) => v * 0.97);
  if (f) { const [a, u] = onFinger(f, x, y, z); const w = u > 0 ? gauss(((a * 1000 + 2 * N(x * 90, y * 90, 5)) % 8.5) - 4, 0.45) : 0; c = c.map((v) => v * (1 - 0.10 * w)); } // edges of the wrapped cloth
  return c.map((v, i) => mix(mix(v, CREAM[i] * k, p.seam), RUBBER[i] * k * wear, p.on));
};
if (want('suit')) {
  const hard = (p) => max(p[2] > 0.262 ? 1 : 0, p[1] < -1.70 ? 1 : 0, gauss(p[1] + 0.725, 0.014), step(-0.215, -0.205, p[1]), gauss(p[1] + 1.44, 0.008), gauss(p[1] + 1.145, 0.010));
  part('suit', [range(-0.47, 0.47, 0.0095), range(-1.80, -0.17, 0.0095), range(-0.20, 0.53, 0.0095)], suitSdf, suitCol, (n) => /^(pelvis|spine|chest|clav|thigh|shin|foot|toe)/.test(n), { eps: 0.0025, extra: suitMetal, rigid: (p) => (p[2] > 0.27 && p[1] > -0.85 ? 'chest' : null), cloth: {
    pin: (p) => step(0.3, 0.7, hard(p)), lo: () => 0.003, hi: (p) => (p[1] > -0.72 ? 0.005 : 0.009), bend: 0.6, steps: [260, 50], levels: 1,
    grow: (p) => ({ all: 0.010, along: p[1] > -0.72 ? 0.012 : 0.025 + 0.08 * gauss(p[1] + 1.285, 0.07) + 0.05 * gauss(p[1] + 0.87, 0.06), axis: [0, 1, 0] }) } });
  part('suit', [range(-0.150, 0.146, 0.0052), range(-0.54, -0.325, 0.0052), range(-0.19, -0.04, 0.0052)], chestCover, coverCol, () => true, { eps: 0.0008, skin: () => [['chest', 1]], cloth: { pin: (p) => (p[1] > -0.372 && p[0] > 0.008 ? 1 : 0), lo: () => 0.0010, hi: () => 0.0016, bend: 0.8, steps: [120, 40], levels: 1, grow: () => ({ all: 0.006 }) } });
  part('suit', [range(0.06, 0.66, 0.0105), range(-0.76, -0.10, 0.0105), range(-0.05, 0.22, 0.0105)], suitArm, armCol, (n) => /^(clav|upper|fore)R/.test(n), { eps: 0.0025, mirror: true, cloth: {
    pin: (p) => step(0.35, 0.75, armSeam(p)) , lo: () => 0.0022, hi: (p) => 0.0060 + 0.005 * gauss(armAt(p) - 1, 0.25), bend: 0.6, steps: [300, 40, 12], levels: 2,
    grow: (p) => ({ all: 0.016, along: 0.030 + 0.075 * gauss(armAt(p) - 1, 0.20), axis: ARM_AXIS }) } });
  const twistOnly = (x, y, z) => (z > -0.012 ? [['handR', 1 - step(-0.004, 0.040, z)], ['twistR', step(-0.004, 0.040, z)]] : null); // the glove rolls with the hand; the sleeve does not
  const gl = { eps: 0.0008, mirror: true, toModel: (p, dir) => (dir ? [0, 1, 2].map((i) => HAND_REST.x[i] * p[0] + HAND_REST.y[i] * p[1] + HAND_REST.z[i] * p[2]) : handToModel(p, W0)) };
  const rubber = (pad) => (x, y, z) => pad(x, y, z).on * 0.5; // 0.5 marks rubber, 1 bare metal
  part('gloves', [range(-0.062, 0.062, 0.00125), range(-0.056, 0.056, 0.00125), range(-0.120, 0.050, 0.00125)], gloveHand, gloveCol(null), (n) => /^(hand|index0|middle0|ring0|pinky0|thumb0)/.test(n) && !n.endsWith('L'), { ...gl, extra: rubber(palmPad), skin: twistOnly, cloth: {
    pin: (p) => (p[2] > -0.006 ? 1 : max(step(0, 0.3, palmPad(...p).on), step(0, 0.3, palmPad(...p).seam))), lo: () => 0.0006, hi: () => 0.0013, bend: 0.95, steps: [240], levels: 0, seed: (p) => N(p[0] * 45, p[1] * 45, p[2] * 130 + 0.8 * p[0] * 60), grow: () => ({ all: 0.002, along: 0.013, axis: [0, 0, 1] }) } });
  part('gloves', [range(-0.084, 0.084, 0.0042), range(-0.084, 0.084, 0.0042), range(0.030, 0.158, 0.0042)], gauntlet, gauntletCol, () => true, { ...gl, eps: 0.0012, skin: () => [['twistR', 1]], cloth: {
    pin: (p) => max(step(0.044, 0.038, p[2]), step(0.141, 0.144, p[2])), lo: () => 0.0030, hi: () => 0.0075, bend: 0.4, steps: [240, 80], levels: 1, grow: () => ({ all: 0.045, along: 0.05, axis: [0, 0, 1] }) } });
  for (const f of FINGERS) {
    const P = fingerSegs[f].pts, lo = [0, 1, 2].map((k) => min(...P.map((q) => q[k])) - 0.024), hi = [0, 1, 2].map((k) => max(...P.map((q) => q[k])) + 0.024), pad = (x, y, z) => fingerPad(f, x, y, z);
    part('gloves', [0, 1, 2].map((k) => range(lo[k], hi[k], 0.00115)), gloveFinger(f), gloveCol(f), (n) => (n.startsWith(f) || n === 'handR') && !n.endsWith('L'), { ...gl, extra: rubber(pad), cloth: {
      pin: (p) => { const q = pad(...p); return step(0, 0.3, max(q.on, q.seam)); }, lo: () => 0.0005, hi: (p) => { const [a] = onFinger(f, ...p), L = HAND[f].len; return 0.0006 + 0.0007 * max(gauss(a - L[0], 0.007), gauss(a - L[0] - L[1], 0.006)); }, bend: 0.95, steps: [220], levels: 0, seed: (p) => { const [a, u] = onFinger(f, ...p); return sin((a + 0.12 * u) * 2 * Math.PI / 0.0068 + 1.2 * N(p[0] * 70, p[1] * 70, p[2] * 70)); }, grow: (p) => { const [a] = onFinger(f, ...p), L = HAND[f].len; return { all: 0.001, along: 0.010 + 0.035 * max(gauss(a - L[0], 0.007), gauss(a - L[0] - L[1], 0.006)), axis: fingerSegs[f].d }; } } });
  }
  part('helmet', [range(-0.19, 0.19, 0.012), range(-0.24, 0.17, 0.012), range(-0.12, 0.28, 0.012)], (x, y, z) => ball(x, y, z, [0, -0.045, 0.08], 0.165), () => [1, 1, 1], (n) => n === 'chest');
}

// ---------------------------------------------------------------- pack
for (let i = parts.length - 1; i > 0; i--) { // pieces with the same name become one part
  const a = parts.find((p) => p.name === parts[i].name), b = parts[i]; if (a === b) continue;
  const n = a.pos.length / 3; for (const k of ['pos', 'nor', 'color', 'bi', 'bw', 'aux']) a[k] = a[k].concat(b[k]); a.idx = a.idx.concat(b.idx.map((v) => v + n)); parts.splice(i, 1);
}
const packAll = parts.slice(), file = (n) => (['suit', 'gloves', 'helmet'].includes(n) ? 'suit' : ['mei', 'ines', 'tomas'].includes(n) ? 'crew' : 'body');
for (const out of ['body', 'suit', 'crew']) { const list = packAll.filter((p) => file(p.name) === out); if (list.length) writePack(list, out); }
function writePack(parts, name) {
const head = { parts: [] }, bufs = []; let off = 0;
const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4, o = off; bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return o; };
for (const p of parts) {
  const n = p.pos.length / 3, w = new Uint8Array(n * 4), c = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 1; k < 4; k++) s += w[i * 4 + k] = Math.round(p.bw[i * 4 + k] * 255); w[i * 4] = 255 - s; for (let k = 0; k < 3; k++) c[i * 4 + k] = clamp(Math.round(sqrt(max(0, p.color[i * 3 + k]) / 4) * 255), 0, 255); c[i * 4 + 3] = Math.round(clamp(p.aux[i]) * 255); }
  head.parts.push({ name: p.name, vertices: n, indices: p.idx.length, position: put(Float32Array.from(p.pos)), normal: put(Int16Array.from(p.nor.flatMap((v, i) => (i % 3 === 2 ? [Math.round(v * 32767), 0] : [Math.round(v * 32767)])))), color: put(c), skinIndex: put(Uint8Array.from(p.bi)), skinWeight: put(w), index: put(Uint32Array.from(p.idx)) });
}
const json = Buffer.from(JSON.stringify(head)), hp = (4 - ((json.length + 4) % 4)) % 4, len = Buffer.alloc(4); len.writeUInt32LE(json.length + hp);
const out = path.join(ROOT, 'public', 'models', name + '.bin'); fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([len, json, Buffer.alloc(hp, 32), ...bufs]));
console.log('wrote', out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
}
