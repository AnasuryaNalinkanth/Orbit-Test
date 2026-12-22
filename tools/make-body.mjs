// Sculpts the crew member: smooth blended shapes (signed distances) -> mesh -> bone weights.
// Original work, no scans or downloaded models. Usage: node tools/make-body.mjs [--only suit]
// -> public/models/body.bin (station clothes) and suit.bin (spacesuit)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Noise3 } from '../src/core/noise.js';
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
    h += 0.0008 * gauss(d, 0.0026) * back * sin(Math.PI * clamp(t * 0.9 + 0.08));
  }
  if (z > -0.085) { // veins: thin wandering ridges
    const v = N(x * 48 + 1.1 * N(x * 24, 2, z * 18), 3.1, z * 11), ridge = gauss(v, 0.07) * step(0.002, 0.012, y) * step(0.1, 0.45, N(x * 24, 8.2, z * 16) + 0.45);
    h += 0.00038 * ridge; tint(0.88, 0.95, 1.0, ridge * 0.45);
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
        const crease = (gauss(a, 0.0009) + 0.7 * gauss(a - 0.0032, 0.0008)) * (1 - top) * near; h -= crease * 0.00045; tint(0.78, 0.64, 0.62, crease * 0.5);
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
  for (const k of [0.004, 0.009]) { const g = gauss(z - k - 6 * x * x, 0.0009) * palmSide; h -= g * 0.0007; tint(0.8, 0.68, 0.66, g * 0.5); } // wrist creases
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
const folds = (x, y, z, amp) => amp * (N(x * 7, y * 13, z * 7) + 0.55 * N(x * 15 + 5, y * 27, z * 15) + 0.25 * N(x * 44, y * 52, z * 44));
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
  d -= folds(X, y, z, 0.0042) + 0.004 * sin(y * 58 + 5 * N(X * 6, y * 4, z * 6) + 12 * x) * gauss(y + 0.72, 0.11) + 0.003 * sin((x + y) * 95 + 4 * N(X * 9, y * 9, z * 9)) * gauss(hypot(x - 0.16, y + 0.34), 0.07);
  // openings: sleeve, neck and hem are hollow
  d = max(d, -max(cone(x, y, z, along(sh, el, 0.48), along(sh, el, 0.8), 0.055, 0.062), -cut - 0.045));
  d = max(d, -(hypot(x, (z - 0.092) * 0.95) - 0.060 - max(0, y + 0.235) * 0.3));
  d = max(d, -max((hypot(x / (a - 0.008), (z - cz) / (b - 0.008)) - 1) * b, y + 0.865));
  // collar: a turned-down band with a gap in front, then the button strip
  const ry = hypot(x, (z - 0.092) * 0.95), front = max(0, 0.034 - z), gap = 0.010 + 0.38 * front;
  const stand = abs(ry - 0.064 - 0.55 * max(0, -0.193 - y)) - 0.0036, col = max(stand, y + 0.190 - 0.006 * cos(z * 20), -0.243 - 0.018 * step(0.03, -0.02, z) - y, z < 0.07 ? gap - x : -1);
  d = min(d, col);
  const placket = max(abs(X) - 0.0145, y + 0.235, -0.385 - y, z - 0.09); if (placket < 0.004) d -= 0.0026 * (1 - step(-0.002, 0.001, placket));
  for (const by of [-0.268, -0.312, -0.356]) if (z < 0.05) d -= 0.0026 * (1 - step(0.0048, 0.0066, hypot(X, y - by)));
  return d;
}
function shirtCol(X, y, z) {
  const x = abs(X), k = 1 + 0.05 * N(X * 30, y * 30, z * 30), c = [k, k, k];
  if (z < 0.05) for (const by of [-0.268, -0.312, -0.356]) if (hypot(X, y - by) < 0.0056) return [3.6, 3.5, 3.3];
  const [t] = seg(x, y, z, sh, sleeveEnd);
  if (t > 0.88 && t < 0.905) return c.map((v) => v * 0.6); // hem stitching
  if (y < -0.888 && y > -0.892) return c.map((v) => v * 0.6);
  return c;
}
const hip = J('thighR'), knee = J('shinR'), ank = J('footR');
const legR = curve([[-1.72, 0.056], [-1.62, 0.060], [-1.45, 0.070], [-1.285, 0.066], [-1.1, 0.080], [-0.92, 0.094]]);
function trouserSdf(X, y, z) {
  const x = abs(X), lx = y > -1.285 ? mix(knee[0], hip[0], step(-1.285, -0.86, y)) : mix(ank[0], knee[0], step(-1.69, -1.285, y)), lz = y > -1.285 ? mix(knee[2], hip[2], step(-1.285, -0.86, y)) : mix(ank[2], knee[2], step(-1.69, -1.285, y));
  let leg = hypot(x - lx, (z - lz) * 0.96) - legR(y); leg = max(leg, -1.662 - y, y + 0.86);
  let p = (hypot(x / 0.158, (z - 0.105) / 0.112) - 1) * 0.112 * 0.92; p = smax(p, -0.955 - y, 0.05); p = max(p, y + 0.80);
  let d = smin(leg, p, 0.035);
  const kneeFold = 0.0055 * sin(y * 150 + 4 * N(X * 9, y * 6, z * 9)) * gauss(y + 1.285, 0.055) * step(0.05, 0.14, z), crotch = 0.005 * sin((x * 0.8 + y) * 90 + 3 * N(X * 8, y * 8, z * 8)) * gauss(hypot(x, y + 0.93), 0.09), hem = 0.005 * sin(y * 120 + 5 * N(X * 8, y * 3, z * 8)) * gauss(y + 1.6, 0.05);
  d -= folds(X, y, z, 0.0046) + kneeFold + crotch + hem;
  d = smin(d, rbox(x, y, z, [lx + legR(-1.1) - 0.004, -1.105, 0.10], [0.016, 0.082, 0.062], 0.008), 0.004); // cargo pocket and flap
  d = smin(d, rbox(x, y, z, [lx + legR(-1.1) - 0.0005, -1.045, 0.10], [0.016, 0.024, 0.065], 0.006), 0.002);
  for (const vy of [-1.0, -1.17]) if (z < 0.08) d -= 0.0022 * (1 - step(-0.001, 0.0015, max(abs(y - vy) - 0.013, abs(x - lx) - 0.042))); // velcro strips across the thighs
  d = max(d, -max(hypot(x - lx, z - lz) - 0.052, y + 1.61));
  if (y > -0.845) d -= 0.0022; // belt
  return d;
}
function trouserCol(X, y, z) {
  const x = abs(X), k = 1 + 0.06 * N(X * 26, y * 26, z * 26), lx = y > -1.285 ? mix(knee[0], hip[0], step(-1.285, -0.86, y)) : 0.1;
  if (y > -0.845) return [0.35, 0.33, 0.32];
  if (z < 0.08) for (const vy of [-1.0, -1.17]) if (max(abs(y - vy) - 0.0135, abs(x - lx) - 0.0425) < 0) return [1.75, 1.8, 1.9];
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
  return d - 0.0012 * sin(X * 700) * step(-1.68, -1.62, y) - folds(X, y, z, 0.0016) - 0.002 * sin(y * 190 + z * 90) * gauss(hypot(y + 1.70, z - 0.075), 0.03);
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
function part(name, grid, sdf, col, allow, { eps = 0.002, toModel = null, mirror = false, extra = null, rigid = null } = {}) {
  const t0 = Date.now(), m = mesh(sdf, ...grid), pos = [], nor = [], color = [], bi = [], bw = [], idx = m.tri.slice(), aux = [];
  for (const p of m.pos) {
    for (let i = 0; i < 2; i++) { const g = grad(sdf, p, eps), d = sdf(...p); for (let k = 0; k < 3; k++) p[k] -= g[k] * clamp(d, -0.002, 0.002); }
    const g = grad(sdf, p, eps), q = toModel ? toModel(p) : p, n = toModel ? toModel(g, true) : g;
    pos.push(...q); nor.push(...n); color.push(...col(...p)); aux.push(extra ? extra(...p) : 0);
    const solid = rigid?.(q); // hard equipment follows one bone
    for (const [i, v] of solid ? [[BONE_INDEX[solid], 1], [0, 0], [0, 0], [0, 0]] : weights(q, allow)) { bi.push(i); bw.push(v); }
  }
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
if (want('shirt')) part('shirt', [range(-0.385, 0.385, 0.0052), range(-0.94, -0.17, 0.0052), range(-0.045, 0.255, 0.0052)], shirtSdf, shirtCol, (n) => /^(pelvis|spine|chest|clav|upper)/.test(n));
if (want('trousers')) part('trousers', [range(-0.235, 0.235, 0.0056), range(-1.69, -0.78, 0.0056), range(-0.03, 0.235, 0.0056)], trouserSdf, trouserCol, (n) => /^(pelvis|thigh|shin)/.test(n));
if (want('socks')) part('socks', [range(-0.17, 0.17, 0.004), range(-1.79, -1.50, 0.004), range(-0.12, 0.19, 0.004)], footSdf, footCol, (n) => /^(shin|foot|toe)/.test(n));
if (want('head')) part('head', [range(-0.105, 0.105, 0.0026), range(-0.285, 0.11, 0.0026), range(-0.045, 0.21, 0.0026)], (x, y, z) => max(headSdf(x, y + HEAD_DROP, z), -0.27 - y), (x, y, z) => headCol(x, y + HEAD_DROP, z), (n) => /^(neck|head|chest)$/.test(n), { eps: 0.0012, extra: (x, y, z) => hairMask(x, y + HEAD_DROP, z) });

// ---------------------------------------------------------------- the spacesuit (its own file, same skeleton)
const wrS = J('handR'), cuffAt = along(el, wrS, 0.53); // the sleeve ends where the glove's metal ring starts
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
  // arms: shoulder bearing, pleated upper arm, elbow, forearm
  const [t, r] = seg(x, y, z, sh, el), [t2, r2] = seg(x, y, z, el, cuffAt);
  let arm = r - mix(0.098, 0.080, t) - 0.007 * pleat(t, 6) * step(0.25, 0.35, t);
  arm = smin(arm, r2 - mix(0.080, 0.064, t2) - 0.006 * pleat(t2, 5) * (1 - step(0.55, 0.65, t2)), 0.02);
  arm = max(arm, ((x - cuffAt[0]) - (y - cuffAt[1])) * Math.SQRT1_2);
  arm = smin(arm, ball(x, y, z, along(sh, el, 0.02), 0.108), 0.03); arm -= 0.007 * gauss(t - 0.27, 0.025);
  d = smin(d, arm, 0.028);
  const [lx, lz] = legLine(y), sole = -1.775;
  let leg = hypot(x - lx, (z - lz) * 0.97) - suitLeg(y) - 0.006 * pleat((y + 1.6) / 0.7, 8) * step(-1.62, -1.5, y); leg = max(leg, y + 0.86, -1.70 - y);
  d = smin(d, leg, 0.035); d -= folds(X, y, z, 0.0026);
  // boots with a stiff sole
  let boot = footSdf(X, y, z) - 0.020; boot = smin(boot, cone(x, y, z, [0.105, -1.74, 0.13], [0.112, -1.745, -0.07], 0.052, 0.050), 0.02); boot = max(boot, sole - y); boot = max(boot, y + 1.56);
  boot = min(boot, max(rbox(x, y, z, [0.108, sole + 0.004, 0.03], [0.054, 0.014, 0.145], 0.012), -1));
  d = min(d, smax(boot, y + 1.565, 0.01));
  // backpack and chest controls
  d = min(d, rbox(X, y, z, [0, -0.44, 0.375], [0.272, 0.375, 0.135], 0.035) - 0.003 * (1 - step(0, 0.002, abs(abs(X) - 0.19) - 0.002)));
  let box = rbox(X, y, z, DCM, [0.135, 0.085, 0.062], 0.010);
  box = min(box, rbox(X, y, z, [0, -0.37, -0.07], [0.115, 0.03, 0.05], 0.01));
  for (const [kx, kz, kr] of [[-0.10, -0.125, 0.017], [-0.055, -0.13, 0.012], [0.062, -0.13, 0.012], [0.102, -0.125, 0.017]]) box = min(box, max(hypot(X - kx, z - kz) - kr - 0.0016 * sin(Math.atan2(z - kz, X - kx) * 12), abs(y + 0.337) - 0.014)); // knobs on the top edge, where the wearer can see them
  box = max(box, -rbox(X, y, z, [0.003, -0.345, -0.142], [0.032, 0.0035, 0.016], 0.002)); // recessed display
  box = min(box, cone(X, y, z, [0.125, -0.46, -0.12], [0.17, -0.52, -0.02], 0.014, 0.014));
  return min(d, box);
}
function suitCol(X, y, z) {
  const x = abs(X), k = 1 + 0.025 * N(X * 22, y * 22, z * 22) - 0.05 * clamp(N(X * 5, y * 4, z * 5)), w = [k, k, k];
  if (rbox(X, y, z, DCM, [0.137, 0.094, 0.064], 0.01) < 0.004 || (y > -0.365 && y < -0.318 && z < -0.105 && x < 0.13)) {
    if (abs(X - 0.003) < 0.033 && abs(z + 0.142) < 0.017 && y > -0.36) return [0.10, 0.5, 0.34]; // display glass
    for (const [kx, kz, kr, c] of [[-0.10, -0.125, 0.021, [0.10, 0.10, 0.11]], [-0.055, -0.13, 0.016, [0.9, 0.12, 0.08]], [0.062, -0.13, 0.016, [0.10, 0.10, 0.11]], [0.102, -0.125, 0.021, [0.95, 0.72, 0.1]]]) if (y > -0.349 && hypot(X - kx, z - kz) < kr) return c;
    if (y > -0.352 && abs(z + 0.158) < 0.0016 && x < 0.12) return [0.15, 0.15, 0.15]; // printed scale
    return [0.62, 0.63, 0.65];
  }
  const [t, r] = seg(x, y, z, sh, el); if (abs(t - 0.60) < 0.05 && r < 0.12 && r > 0.05) return [0.72 * k, 0.09, 0.07]; // red stripe: the lead spacewalker
  if (y < -1.12 && y > -1.17) return [0.72 * k, 0.09, 0.07];
  if (y < -1.757) return [0.34, 0.35, 0.37];
  return w;
}
const suitMetal = (X, y, z) => max(gauss(y + 0.725, 0.012), gauss(y + 0.200, 0.012)) > 0.45 && z < 0.25 && abs(X) < 0.24 ? 1 : 0;
const GLOVE = 0.0030;
const cuff = curve([[0.0, 0.034], [0.03, 0.040], [0.075, 0.053], [0.092, 0.058]]);
function glovePalm(x, y, z) {
  let d = 1e9;
  for (const f of ['index', 'middle', 'ring', 'pinky']) { const b = HAND[f].base, w = WRISTS[f]; d = smin(d, cone(x, y, z, w, [b[0], b[1] - 0.002, b[2] + 0.004], 0.0195, 0.0160), 0.014); }
  d = smin(d, cone(x, y, z, [-0.011, -0.011, -0.012], [-0.034, -0.015, -0.050], 0.0185, 0.0165), 0.016); d = smin(d, cone(x, y, z, [0.017, -0.009, -0.010], [0.031, -0.0095, -0.058], 0.016, 0.0135), 0.014);
  const r = hypot(x, y); let g = max(r - cuff(z) - 0.0028 * pleat((z + 0.01) / 0.08, 4) * (1 - step(0.066, 0.074, z)), -0.03 - z, z - 0.094);
  d = smin(d, g, 0.018); d = min(d, max(abs(r - 0.060) - 0.0065, abs(z - 0.103) - 0.0125)); // metal wrist ring
  d = min(d, max(r - 0.056, abs(z - 0.108) - 0.018)); d = min(d, rbox(x, y, z, [0, 0.068, 0.103], [0.016, 0.006, 0.010], 0.003)); // latch
  const bar = rbox(x, y, z, [0.004, -0.0285 - 0.01 * abs(x), -0.066], [0.034, 0.003, 0.0075], 0.003); d = smin(d, bar, 0.003); // palm bar
  d += 0.0004 * sin(x * 800) * sin(z * 800) * step(-0.006, -0.014, y) * (1 - step(-0.02, 0, z));
  return d - 0.0009 * N(x * 70, y * 70, z * 70);
}
const gloveFinger = (f) => (x, y, z) => {
  const s = fingerSegs[f]; let q = 1e9;
  for (let i = 0; i < 3; i++) q = smin(q, cone(x, y, z, s.pts[i], s.pts[i + 1], s.r[i] + GLOVE, s.r[i + 1] + GLOVE + (i === 2 ? 0.0006 : 0)), 0.003);
  const p = s.pts[0], a = (x - p[0]) * s.d[0] + (y - p[1]) * s.d[1] + (z - p[2]) * s.d[2], u = (x - p[0]) * s.up[0] + (y - p[1]) * s.up[1] + (z - p[2]) * s.up[2], L = HAND[f].len;
  for (const j of [L[0], L[0] + L[1]]) q += 0.0013 * sin((a - j) * 1350) * gauss(a - j, 0.0085) * step(-0.004, 0.004, u); // knuckle pleats
  return q - 0.0005 * N(x * 120, y * 120, z * 120) - 0.0007 * gauss(a - L[0] - L[1] - 0.004, 0.0015); // edge of the rubber tip
};
const gloveCol = (f) => (x, y, z) => {
  const k = 1 + 0.03 * N(x * 90, y * 90, z * 90), rub = [0.36 * k, 0.40 * k, 0.45 * k], cl = [k, k, 0.985 * k];
  if (!f) { if (z > 0.088) return [0.95, 0.96, 1]; const m = step(-0.004, -0.010, y) * (1 - step(-0.006, 0.004, z)); return cl.map((v, i) => mix(v, rub[i], m)); }
  const s = fingerSegs[f], p = s.pts[0], a = (x - p[0]) * s.d[0] + (y - p[1]) * s.d[1] + (z - p[2]) * s.d[2], u = (x - p[0]) * s.up[0] + (y - p[1]) * s.up[1] + (z - p[2]) * s.up[2], L = HAND[f].len, m = max(step(-0.0005, -0.0035, u), step(L[0] + L[1] + 0.002, L[0] + L[1] + 0.004, a));
  return cl.map((v, i) => mix(v, rub[i], m));
};
if (want('suit')) {
  part('suit', [range(-0.47, 0.47, 0.0065), range(-1.80, -0.17, 0.0065), range(-0.20, 0.53, 0.0065)], suitSdf, suitCol, (n) => /^(pelvis|spine|chest|clav|upper|fore|twist|thigh|shin|foot|toe)/.test(n), { eps: 0.0025, extra: suitMetal, rigid: (p) => (rbox(p[0], p[1], p[2], DCM, [0.16, 0.13, 0.09], 0.01) < 0 || p[2] > 0.27) && p[1] > -0.85 ? 'chest' : null });
  const gl = { eps: 0.0008, mirror: true, toModel: (p, dir) => (dir ? [0, 1, 2].map((i) => HAND_REST.x[i] * p[0] + HAND_REST.y[i] * p[1] + HAND_REST.z[i] * p[2]) : handToModel(p, W0)) };
  part('gloves', [range(-0.078, 0.078, 0.0019), range(-0.078, 0.078, 0.0019), range(-0.125, 0.130, 0.0019)], glovePalm, gloveCol(null), (n) => /^(twist|hand|index0|middle0|ring0|pinky0|thumb0)/.test(n) && !n.endsWith('L'), { ...gl, extra: (x, y, z) => (z > 0.0885 ? 1 : 0)  });
  for (const f of FINGERS) {
    const P = fingerSegs[f].pts, lo = [0, 1, 2].map((k) => min(...P.map((q) => q[k])) - 0.022), hi = [0, 1, 2].map((k) => max(...P.map((q) => q[k])) + 0.022);
    part('gloves', [0, 1, 2].map((k) => range(lo[k], hi[k], 0.0014)), gloveFinger(f), gloveCol(f), (n) => (n.startsWith(f) || n === 'handR') && !n.endsWith('L'), gl);
  }
  part('helmet', [range(-0.19, 0.19, 0.012), range(-0.24, 0.17, 0.012), range(-0.12, 0.28, 0.012)], (x, y, z) => ball(x, y, z, [0, -0.045, 0.08], 0.165), () => [1, 1, 1], (n) => n === 'chest');
}

// ---------------------------------------------------------------- pack
for (let i = parts.length - 1; i > 0; i--) { // pieces with the same name become one part
  const a = parts.find((p) => p.name === parts[i].name), b = parts[i]; if (a === b) continue;
  const n = a.pos.length / 3; for (const k of ['pos', 'nor', 'color', 'bi', 'bw', 'aux']) a[k] = a[k].concat(b[k]); a.idx = a.idx.concat(b.idx.map((v) => v + n)); parts.splice(i, 1);
}
const packAll = parts.slice(), file = (n) => (['suit', 'gloves', 'helmet'].includes(n) ? 'suit' : 'body');
for (const out of ['body', 'suit']) { const list = packAll.filter((p) => file(p.name) === out); if (list.length) writePack(list, out); }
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
