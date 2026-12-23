// Detailed parts for the outside of the station, shaped after photographs of real hardware (docs/MODELLING-NOTES.md):
// blanket-wrapped equipment, handrails, truss joints and the docked crew vehicle. All geometry is original.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit } from './kit.js';

const at = (x = 0, y = 0, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w);
}
/** A crumpled sheet laid flat again: straight creases in chance directions with flat facets between them, stronger in some places. */
function folded(x, y, z, seed) {
  let h = 0; const r = (i, j) => hash(seed + 1.5, i, j) * 2 - 1;
  for (let i = 0; i < 9; i++) {
    const f = 1.1 * 1.32 ** i, a = r(i, 1), b = r(i, 2), c = r(i, 3), l = Math.hypot(a, b, c) || 1, t = (a * x + b * y + c * z) / l * f + r(i, 4) * 9, w = noise(x * 1.7 + i * 5.1, y * 1.7, z * 1.7 - i * 3.3);
    h += Math.abs(2 * (t - Math.floor(t)) - 1) * 0.034 / f * Math.max(0, w * 1.9 - 0.45);
  }
  return h;
}

/** A box wrapped in a thermal blanket: rounded, slack between its fasteners, creased, with sewn seams. */
export function blanketBox(size, seed = 0, step = 0.022) {
  const h = size.map((s) => s / 2), r = Math.min(0.045, ...h.map((v) => v * 0.45)), seg = size.map((s) => Math.max(4, Math.min(90, Math.round(s / step))));
  const g = new THREE.BoxGeometry(...size, ...seg), p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal, v = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const f = Math.abs(n.getX(i)) > 0.5 ? 0 : Math.abs(n.getY(i)) > 0.5 ? 1 : 2, a = (f + 1) % 3, b = (f + 2) % 3, c = v.toArray();
    q.set(...c.map((t, k) => THREE.MathUtils.clamp(t, -h[k] + r, h[k] - r))); d.copy(v).sub(q); if (d.lengthSq() > 1e-10) d.setLength(1); else d.set(0, 0, 0).setComponent(f, Math.sign(c[f]));
    // height above the box: slack between fasteners, straight creases, pulled tight at the edges. Fades to one
    // shared value at the edges, so neighbouring faces meet without a gap
    const fa = c[a] / h[a], fb = c[b] / h[b], edge = Math.min(1, Math.min(1 - Math.abs(fa), 1 - Math.abs(fb)) * 5), x = c[0] + seed * 3.7, y = c[1] + seed * 1.3, z = c[2] - seed * 2.1;
    const cells = [Math.max(1, Math.round(size[a] / 0.42)), Math.max(1, Math.round(size[b] / 0.42))], ca = (fa * 0.5 + 0.5) * cells[0], cb = (fb * 0.5 + 0.5) * cells[1];
    const belly = Math.abs(Math.sin(ca * Math.PI)) * Math.abs(Math.sin(cb * Math.PI));
    const k = 0.010 * belly + folded(x, y, z, seed);
    v.copy(q).addScaledVector(d, r + k * edge + 0.004 * (1 - edge)); p.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, uv.getX(i) * size[a === 0 || b === 0 ? 0 : 2], uv.getY(i) * size[f === 1 ? 2 : 1]);
  }
  g.computeVertexNormals(); return g;
}

/** Equipment on the truss: blanket, bare base plate with bolts, a printed label, fasteners, a grab rail and cables. */
export function equipment(kit, P, c, s, seed, near) {
  kit.push(at(...c)); kit.add(blanketBox(s, seed, near ? 0.022 : 0.09), P.blanket);
  if (near) {
    const [x, y, z] = s.map((v) => v / 2), rnd = (i) => hash(seed, i, 7);
    kit.box([0, -y - 0.012, 0], [s[0] + 0.06, 0.03, s[2] + 0.06], P.metal);
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const m of [0, 0.5]) { const px = a * (x + 0.012), pz = b * (z - 0.06 - m * (s[2] * 0.5)); kit.cyl([px, -y + 0.003, pz], [px, -y + 0.017, pz], 0.011, P.metal, 6); }
    for (const side of [-1, 1]) { // the two long faces
      const X = side * (x + 0.012), n = Math.max(2, Math.round(s[2] / 0.42));
      for (let i = 0; i <= n; i++) for (const yy of [-0.8, 0.8]) { const pz = (-1 + 2 * i / n) * (z - 0.05); kit.cyl([X - side * 0.006, y * yy, pz], [X + side * 0.004, y * yy, pz], 0.013, P.rail, 14, null, 0.009); }
      kit.box([X + side * 0.012, y * 0.25, (rnd(1) - 0.5) * z], [0.002, 0.10, 0.20], P.white); kit.box([X + side * 0.0135, y * 0.25 + 0.015, (rnd(1) - 0.5) * z], [0.001, 0.016, 0.15], P.darkMetal); kit.box([X + side * 0.0135, y * 0.25 - 0.018, (rnd(1) - 0.5) * z - 0.02], [0.001, 0.010, 0.10], P.darkMetal);
      for (let i = 0; i < 3; i++) { const pz = (rnd(i + 3) - 0.5) * s[2] * 0.6; kit.cyl([X - side * 0.02, -y * 0.55, pz], [X + side * 0.045, -y * 0.55, pz], 0.022, P.metal, 20); kit.tube([[X + side * 0.04, -y * 0.55, pz], [X + side * 0.10, -y * 0.62, pz + 0.02], [X + side * 0.07, -y - 0.02, pz + 0.06], [X - side * 0.05, -y - 0.10, pz + 0.10]], 0.011, P.white, null, 10); }
    }
    kit.push(at(0, y + 0.02, 0)); handrail(kit, P, Math.min(0.62, s[2] * 0.6)); kit.pop();
  }
  kit.pop();
}

// ---------------------------------------------------------------- handrails
/** The grip: a flattened oval bar one unit long on Z, wide side facing out (Y). */
export function railBar() {
  const s = new THREE.Shape(), w = 0.0175, t = 0.0095; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, x = w * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7, y = t * Math.sin(a); s[i ? 'lineTo' : 'moveTo'](x, y); }
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 1, steps: 1 }).translate(0, 0, -0.5);
}
/** One end fitting: clamp round the bar, tapered post with a tether slot, base plate, two bolts. Origin at the bar's centre, mounting surface `out` below. */
export function railFoot(out) {
  const L = [], add = (g, x, y, z) => L.push((g.index ? g.toNonIndexed() : g).applyMatrix4(at(x, y, z)));
  add(new RoundedBoxGeometry(0.044, 0.028, 0.034, 3, 0.006), 0, 0, 0);
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.009, out - 0.012, 0.030, 2, 0.003), s * 0.0145, -out / 2, 0); // two cheeks leave a slot for a tether hook
  add(new RoundedBoxGeometry(0.062, 0.009, 0.044, 2, 0.003), 0, -out + 0.0045, 0);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.0058, 0.0058, 0.006, 6), s * 0.0245, -out + 0.012, 0);
  for (const g of L) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries(L);
}
/** A post one unit long on Y, and the clamp plate at its foot, for rails with no hull straight under them. */
export function railPost() { return new THREE.CylinderGeometry(0.0125, 0.0125, 1, 14).translate(0, 0.5, 0); }
export function railPad() { return mergeGeometries([new RoundedBoxGeometry(0.075, 0.016, 0.06, 2, 0.005), new RoundedBoxGeometry(0.04, 0.034, 0.04, 2, 0.006).translate(0, 0.018, 0)]); }
function handrail(kit, P, len, out = 0.075) {
  kit.add(railBar(), P.rail, at(0, out, 0).multiply(new THREE.Matrix4().makeScale(1, 1, len))); for (const s of [-1, 1]) kit.add(railFoot(out), P.rail, at(0, out, s * (len / 2 - 0.03)));
}

// ---------------------------------------------------------------- truss joints
/** A machined node: a chamfered block with sockets towards its struts and bolt heads. */
export function trussNode() {
  const L = [], add = (g, m) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); L.push(g); };
  add(new RoundedBoxGeometry(0.21, 0.21, 0.26, 2, 0.022), at());
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.086, 0.094, 0.10, 28), at(0, 0, s * 0.17).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 * -s)));
  for (const [ax, rot] of [[0, 'z'], [1, null]]) for (const s of [-1, 1]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const p = [0, 0, b * 0.095]; p[ax] = s * 0.108; p[1 - ax] = a * 0.075; add(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 6), at(...p).multiply(rot ? new THREE.Matrix4().makeRotationZ(Math.PI / 2) : new THREE.Matrix4()));
  }
  return mergeGeometries(L);
}

// ---------------------------------------------------------------- docked crew vehicle
const smooth = (pts, n) => new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(n);
/** Surface of revolution about X from [x, radius] points; textures keep their size in metres. */
function turned(kit, mat, pts, seg = 96, a0 = 0, a = Math.PI * 2) {
  const g = new THREE.LatheGeometry(pts.map(([x, r]) => new THREE.Vector2(r, x)), seg, a0, a), uv = g.attributes.uv, len = pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0), r = Math.max(...pts.map((p) => p[1]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * a * r, uv.getY(i) * len);
  return kit.add(g, mat, new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
}
/** The pod's side hatch: where its opening sits on the hull, and the line it swings about. */
export const SIDE_X = 14.78, HINGE = { p: [14.78, 1.405, -0.335], a: [0.918, 0.397, 0] };
/** A shell of revolution about x with four-sided openings: { x, a: its middle, hx, hz: half its length along x and round the hull }. */
function openShell(profile, seg, holes) {
  const PI2 = Math.PI * 2, R = (x) => { for (let i = 1; i < profile.length; i++) if (profile[i][0] >= x) { const [a, b] = [profile[i - 1], profile[i]], t = (x - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t; } return profile.at(-1)[1]; }, xs = profile.map((p) => p[0]), as = Array.from({ length: seg + 1 }, (_, i) => -Math.PI + i / seg * PI2);
  for (const h of holes) { h.d = h.hz / R(h.x); xs.push(h.x - h.hx, h.x + h.hx); as.push(h.a - h.d, h.a + h.d); } xs.sort((a, b) => a - b); as.sort((a, b) => a - b);
  const pos = [], nor = [], uv = [], idx = [], W = as.length; for (const x of xs) for (const a of as) { const r = R(x), m = (R(x + 0.01) - R(x - 0.01)) / 0.02, l = Math.hypot(1, m); pos.push(x, Math.cos(a) * r, Math.sin(a) * r); nor.push(-m / l, Math.cos(a) / l, Math.sin(a) / l); uv.push(a * 1.955, x); }
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < W - 1; j++) { const x = (xs[i] + xs[i + 1]) / 2, a = (as[j] + as[j + 1]) / 2; if (holes.some((h) => Math.abs(x - h.x) < h.hx && Math.abs(a - h.a) < h.d)) continue; const p = i * W + j; idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** Returns { dock: what stays on the station, pod: the capsule and its trunk, hatch: its side hatch, in the pod's own place }. */
export function buildVehicle(P, x0) {
  let k = new Kit(); const dock = k, PI = Math.PI, ring = (x, r, t, mat, seg = 96) => k.torus([x, 0, 0], r, t, mat, [1, 0, 0], null, seg);
  const polar = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r];
  // adapter: ribbed cone with a crowded skirt of cables, boxes and hooks
  turned(k, P.metal, [[x0 - 0.012, 0.74], [x0 - 0.012, 1.10], [x0 + 0.004, 1.12]]); turned(k, P.hull, [[x0, 1.12], [x0 + 0.10, 1.12], [x0 + 0.16, 1.07], [x0 + 1.30, 0.80], [x0 + 1.42, 0.80]]);
  for (const t of [0.35, 0.65, 0.95, 1.2]) ring(x0 + t, 1.11 - (t - 0.1) * 0.235, 0.014, P.metal);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2 + 0.13, w = hash(i, 2, 5);
    k.push(new THREE.Matrix4().makeRotationX(a)); k.box([x0 + 0.38 + w * 0.5, 1.07 - w * 0.10, 0], [0.16 + w * 0.12, 0.10, 0.15], i % 3 ? P.white : P.darkMetal);
    k.tube([[x0 + 0.12, 1.13, 0.10], [x0 + 0.5, 1.09, 0.17], [x0 + 0.85, 0.98 + w * 0.05, 0.10], [x0 + 1.38, 0.86, 0.13]], 0.013 + 0.006 * w, i % 2 ? P.white : P.darkMetal, null, 10); k.pop();
  }
  // docking system: two rings, latches, petals
  turned(k, P.metal, [[x0 + 1.40, 0.80], [x0 + 1.46, 0.86], [x0 + 1.60, 0.86], [x0 + 1.64, 0.80], [x0 + 1.645, 0.56]]); const pod = k = new Kit(); turned(k, P.metal, [[x0 + 1.655, 0.56], [x0 + 1.66, 0.80], [x0 + 1.72, 0.80], [x0 + 1.76, 0.85], [x0 + 1.90, 0.85], [x0 + 1.98, 0.80]]);
  for (let i = 0; i < 24; i++) { k.push(new THREE.Matrix4().makeRotationX(i / 24 * PI * 2)); k.box([x0 + 1.68, 0.825, 0], [0.14, 0.035, 0.055], i % 2 ? P.darkMetal : P.metal); k.pop(); }
  // capsule: smooth shell from the docking collar to a rolled shoulder above the heat shield
  const S = x0 + 1.94;
  const profile = smooth([[S, 0.82], [S + 0.10, 0.93], [S + 0.42, 1.12], [S + 1.05, 1.42], [S + 1.75, 1.72], [S + 2.25, 1.905], [S + 2.45, 1.955], [S + 2.56, 1.955]], 60).map((p) => [p.x, p.y]);
  k.add(openShell(profile, 128, [{ x: SIDE_X, a: 0, hx: 0.35, hz: 0.33 }, ...[-1, 1].map((s) => ({ x: S + 1.16, a: s * Math.PI / 2, hx: 0.195, hz: 0.17 }))]), P.paint);
  const rad = (x) => { for (let i = 1; i < profile.length; i++) if (profile[i][0] >= x) { const [a, b] = [profile[i - 1], profile[i]], t = (x - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t; } return 1.955; };
  for (const x of [S + 0.42, S + 1.62]) ring(x, rad(x) - 0.004, 0.0065, P.darkMetal, 128);           // panel joints
  turned(k, P.darkMetal, [[S + 2.56, 1.955], [S + 2.58, 1.972], [S + 2.70, 1.972], [S + 2.78, 1.90], [S + 2.80, 1.6]], 128); // heat shield edge
  // four engine fairings that swell out of the shell, each with two nozzles in a dark recess
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2, g = new THREE.SphereGeometry(1, 56, 36), q = g.attributes.position, uv = g.attributes.uv;
    for (let j = 0; j < q.count; j++) { const u = q.getX(j), x = S + 1.40 + u * 1.02, w = 0.30 * (0.72 + 0.28 * u); q.setXYZ(j, x, rad(Math.min(S + 2.5, x)) - 0.05 + Math.max(-0.4, q.getY(j)) * 0.21 * (0.75 + 0.25 * u), q.getZ(j) * w * 1.25); uv.setXY(j, uv.getX(j) * 1.4, uv.getY(j) * 2); }
    g.computeVertexNormals(); k.push(new THREE.Matrix4().makeRotationX(a)); k.add(g, P.paint);
    for (const s of [-1, 1]) { // nozzle bells tilted outwards
      const X = S + 2.02, Y = rad(X) + 0.105, m = at(X, Y, s * 0.155).multiply(new THREE.Matrix4().makeRotationZ(-0.95)), bell = [[0.030, -0.05], [0.034, -0.02], [0.052, 0.02], [0.066, 0.045], [0.071, 0.050], [0.066, 0.046], [0.044, 0.010], [0.018, -0.03], [0, -0.035]];
      k.add(new THREE.CylinderGeometry(0.094, 0.094, 0.05, 40), P.darkMetal, m); k.add(new THREE.LatheGeometry(bell.map((b) => new THREE.Vector2(...b)), 36), P.metal, m.clone().multiply(at(0, 0.015, 0)));
    }
    k.pop();
  }
  // side hatch with its window, between two fairings, and two more windows
  const onShell = (x, a) => { const n = new THREE.Vector3((rad(x - 0.05) - rad(x + 0.05)) / 0.1, 1, 0).normalize(), t = new THREE.Vector3(n.y, -n.x, 0); return new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeBasis(t, n, new THREE.Vector3(0, 0, 1)).setPosition(x, rad(x), 0)); };
  const plate = (hx, hz, r, d) => { const s = new THREE.Shape(); s.absarc(hx - r, hz - r, r, 0, PI / 2); s.absarc(-hx + r, hz - r, r, PI / 2, PI); s.absarc(-hx + r, -hz + r, r, PI, PI * 1.5); s.absarc(hx - r, -hz + r, r, PI * 1.5, PI * 2); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 14 }).rotateX(-PI / 2); };
  const windowAt = (x, a) => { k.push(onShell(x, a)); k.add(plate(0.135, 0.105, 0.05, 0.012), P.metal, at(0, -0.006, 0)); k.add(plate(0.108, 0.078, 0.036, 0.004), P.glass, at(0, 0.012, 0)); k.pop(); };
  // two rails beside the hatch to hold on by
  for (const a of [0.40, -0.42]) { const p = (x, l) => { const r = rad(x) + l; return [x, Math.cos(a) * r, Math.sin(a) * r]; }; k.tube([p(S + 0.60, 0.0), p(S + 0.62, 0.05), p(S + 0.68, 0.075), p(S + 1.0, 0.078), p(S + 1.34, 0.075), p(S + 1.40, 0.05), p(S + 1.42, 0.0)], 0.0155, P.rail, null, 24); for (const x of [S + 0.60, S + 1.42]) { k.push(onShell(x, a)); k.add(plate(0.05, 0.032, 0.012, 0.010), P.rail, at(0, 0.0, 0)); for (const u of [-1, 1]) k.cyl([u * 0.034, 0.008, 0], [u * 0.034, 0.016, 0], 0.006, P.metal, 6); k.pop(); } }
  const hatch = k = new Kit(); k.push(onShell(SIDE_X, 0)); k.add(plate(0.40, 0.355, 0.12, 0.010), P.darkMetal, at(0, -0.012, 0)); k.add(plate(0.40, 0.350, 0.11, 0.016), P.paint, at(0, -0.006, 0)); k.box([-0.24, 0.030, 0], [0.05, 0.03, 0.18], P.metal); k.add(plate(0.09, 0.09, 0.045, 0.004), P.glass, at(0.12, 0.020, 0)); k.pop(); k = pod;
  // the two side windows are real openings: a deep metal frame, and glass that is dark from outside and clear from within
  for (const a of [PI / 2, -PI / 2]) { const s = plate(0.250, 0.225, 0.07, 0.014).parameters.shapes, hole = new THREE.Path(), hx = 0.188, hz = 0.164, r = 0.055; hole.absarc(hx - r, hz - r, r, 0, PI / 2); hole.absarc(-hx + r, hz - r, r, PI / 2, PI); hole.absarc(-hx + r, -hz + r, r, PI, PI * 1.5); hole.absarc(hx - r, -hz + r, r, PI * 1.5, PI * 2); s.holes.push(hole); k.push(onShell(S + 1.16, a)); k.add(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 14 }).rotateX(-PI / 2), P.metal, at(0, -0.044, 0)); k.add(new THREE.PlaneGeometry(0.40, 0.35).rotateX(-PI / 2), P.glass, at(0, -0.012, 0)); for (let i = 0; i < 14; i++) { const u = i / 14 * PI * 2, c = Math.cos(u), q = Math.sin(u), m = Math.max(Math.abs(c) / 0.222, Math.abs(q) / 0.197); k.cyl([c / m, 0.012, q / m], [c / m, 0.020, q / m], 0.0065, P.metal, 6); } k.pop(); }
  windowAt(S + 0.95, PI);
  // small thrusters round the nose
  for (let i = 0; i < 8; i++) { k.push(onShell(S + 0.28, i / 8 * PI * 2 + PI / 8)); k.add(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 28), P.darkMetal); k.add(new THREE.LatheGeometry([[0.022, 0], [0.028, 0.014], [0.024, 0.014], [0.012, 0.002], [0, 0]].map((b) => new THREE.Vector2(...b)), 24), P.metal, at(0, 0.004, 0)); k.pop(); }
  // nose cover, hinged open to the side; it and the trunk are left behind before the way down
  const shed = k = new Kit();
  k.push(new THREE.Matrix4().makeRotationX(PI * 0.75).multiply(at(S + 0.10, 0.98, 0)).multiply(new THREE.Matrix4().makeRotationZ(-0.35)));
  { const dome = smooth([[0.0, 0.50], [0.28, 0.44], [0.55, 0.30], [0.74, 0.12], [0.80, 0.001]].map(([r, y]) => [r, y]), 24); k.add(new THREE.LatheGeometry(dome.reverse(), 72), P.paint, at(-0.30, 0.78, 0).multiply(new THREE.Matrix4().makeRotationZ(-PI / 2)).multiply(at(0, -0.1, 0)));
    k.cyl([0, 0, -0.10], [0, 0, 0.10], 0.035, P.metal, 24); k.box([-0.10, 0.10, 0], [0.20, 0.05, 0.12], P.metal, [0, 0, -0.8]); } k.pop();
  // trunk: half solar cells, half white radiator, seams, fins and the umbilical fairing
  const T0 = S + 2.80, T1 = T0 + 2.45;
  turned(k, P.paint, [[T0, 1.6], [T0 + 0.01, 1.90], [T0 + 0.06, 1.935], [T1 - 0.05, 1.935], [T1, 1.90], [T1, 1.82], [T1 - 0.4, 1.80]], 96);
  turned(k, P.solar, [[T0 + 0.16, 1.944], [T1 - 0.12, 1.944]], 72, PI * 0.02, PI * 0.96);
  for (let i = 0; i <= 8; i++) { const a = PI * 0.02 + i / 8 * PI * 0.96; k.push(new THREE.Matrix4().makeRotationX(0)); k.cyl([T0 + 0.14, Math.sin(a) * 1.947, Math.cos(a) * -1.947], [T1 - 0.10, Math.sin(a) * 1.947, Math.cos(a) * -1.947], 0.008, P.metal, 8); k.pop(); }
  for (let i = 0; i < 4; i++) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.75, 0.42); s.lineTo(1.0, 0.42); s.lineTo(1.0, 0); s.closePath(); k.push(new THREE.Matrix4().makeRotationX(PI / 4 + i * PI / 2)); k.add(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 }), P.paint, at(T1 - 1.02, 1.92, -0.018)); k.pop(); }
  k.push(new THREE.Matrix4().makeRotationX(PI * 1.12)); k.add(new RoundedBoxGeometry(0.62, 0.12, 0.26, 4, 0.05), P.paint, at(S + 2.74, 1.98, 0)); k.pop();
  return { dock: dock.build('vehicle-dock'), pod: pod.build('vehicle'), hatch: hatch.build('vehicle-hatch'), shed: shed.build('vehicle-shed') };
}
