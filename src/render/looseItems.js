// The small things that float about in the station and can be picked up, made to be seen in the hand: real sizes, real
// parts. How each one is held is worked out from these shapes by tools/make-grasps.mjs, so run that after a change here.
import * as THREE from 'three';

const C = (r, g, b) => new THREE.Color(r, g, b), BLACK = C(0.022, 0.022, 0.025), INK = C(0.06, 0.06, 0.075), PAPER = C(0.8, 0.79, 0.74), GREY = C(0.3, 0.31, 0.33), TAU = Math.PI * 2;

/** Turned about Y: points are [radius, y], closed at both ends if they reach the axis. */
function lathe(k, points, mat, col = null, seg = 56) { const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.computeVertexNormals(); k.add(g, mat, null, col); }
/** A slab with round corners, w by h, lying in XY, d thick, with softened edges. */
function slab(k, c, [w, h, d], r, mat, col = null, bevel = Math.min(0.0012, d * 0.3)) {
  const s = new THREE.Shape(), x = w / 2 - bevel, y = h / 2 - bevel; r = Math.min(r, x, y); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 }); g.translate(c[0], c[1], c[2] - d / 2 + bevel); k.add(g, mat, null, col);
}
/** A filled bag: flat welded edges all round, belly in the middle, creases running in from the corners. */
function pouch(k, w, h, t, mat, col, seed = 1) {
  const N = 40, M = 52, pos = [], uv = [], idx = [], bump = (u, v) => { const x = 1 - Math.abs(u), y = 1 - Math.abs(v), e = Math.min(1, x * 5) * Math.min(1, y * 5), b = (1 - u ** 4) * (1 - v ** 4); return e * (t / 2) * (0.25 + 0.75 * b) * (1 + 0.10 * Math.sin(u * 5 + seed) * Math.sin(v * 6 + seed * 2)) + e * 0.0006 * Math.sin((u * 21 + v * 9) + seed) * (1 - b * 0.5); };
  for (const s of [1, -1]) for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, v = j / M * 2 - 1; pos.push(u * w / 2 * (1 - 0.015 * (1 - v * v)), v * h / 2, s * (0.0005 + bump(u, v))); uv.push(u * w / 2, v * h / 2); }
  const n = (N + 1) * (M + 1); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b + 1, a, b + 1, b, n + a, n + b + 1, n + a + 1, n + a, n + b, n + b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, mat, null, col);
  return (x, y) => 0.0005 + bump(x / (w / 2), y / (h / 2)); // height of the belly, for labels
}
/** Lines of print: small dark bars following a surface height z(x, y). */
function print(k, P, x, y, rows, w, z, step = 0.0075, col = INK) { for (let i = 0; i < rows; i++) { const l = w * [1, 0.86, 0.94, 0.6][i % 4], yy = y - i * step, n = Math.ceil(l / 0.01); for (let j = 0; j < n; j++) { const xx = x + (j + 0.5) * l / n; k.box([xx, yy, z(xx, yy) + 0.0003], [l / n * (j % 3 === 2 ? 0.55 : 0.9), 0.0016, 0.0004], P.plastic, null, col); } } }
/** A label laid over a curved surface. */
function label(k, P, x0, y0, w, h, z, col, lift = 0.0002) { const N = 14, pos = [], idx = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = x0 + (i / N - 0.5) * w, y = y0 + (j / N - 0.5) * h; pos.push(x, y, z(x, y) + lift); if (i < N && j < N) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, P.plastic, null, col); }

export const LOOSE = {
  // a retractable pen: tip at -Y, clip at the top
  pen: { r: 0.07, m: 0.012, make: (k, P) => {
    const blue = C(0.03, 0.07, 0.3); lathe(k, [[0, -0.0725], [0.0005, -0.0722], [0.0008, -0.070], [0.0011, -0.0695], [0.0026, -0.064], [0.0040, -0.058], [0.0047, -0.052]], P.metal, null, 32); lathe(k, [[0.0047, -0.052], [0.0056, -0.050], [0.0057, -0.046]], P.plastic, BLACK, 32);
    lathe(k, Array.from({ length: 30 }, (_, i) => [0.0057 + (i % 3 === 1 ? 0.0003 : 0), -0.046 + i * 0.001]), P.rubber, null, 32); lathe(k, [[0.0052, -0.016], [0.0052, 0.024]], P.plastic, blue, 32); lathe(k, [[0.0055, 0.024], [0.0055, 0.027]], P.metal, null, 32); lathe(k, [[0.0052, 0.027], [0.0052, 0.060], [0.0044, 0.063], [0, 0.0635]], P.plastic, blue, 32); lathe(k, [[0.0024, 0.063], [0.0024, 0.0705], [0.0018, 0.0715], [0, 0.0718]], P.metal, null, 24);
    k.box([0, 0.0615, 0.0062], [0.0036, 0.003, 0.004], P.metal); k.box([0, 0.043, 0.0079], [0.0036, 0.038, 0.0009], P.metal); k.sphere([0, 0.0255, 0.0073], 0.0014, P.metal, null, 12);
  } },
  // grey cloth tape on its cardboard core
  'tape roll': { r: 0.055, m: 0.12, make: (k, P) => {
    const R = 0.052, W = 0.048, c = C(0.36, 0.37, 0.39); lathe(k, [[0.0385, -W / 2], [R - 0.0008, -W / 2], [R, -W / 2 + 0.0008], [R, W / 2 - 0.0008], [R - 0.0008, W / 2], [0.0385, W / 2]], P.fabric, c, 96);
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) k.torus([0, s * (W / 2 + 0.0001), 0], 0.0400 + i * 0.0018, 0.00028, P.plastic, [0, 1, 0], c.clone().multiplyScalar(0.7), 72);
    lathe(k, [[0.0385, W / 2 + 0.0004], [0.0385, -W / 2 - 0.0004], [0.0368, -W / 2 - 0.0004], [0.0368, W / 2 + 0.0004], [0.0385, W / 2 + 0.0004]], P.fabric, C(0.42, 0.3, 0.18), 72); k.push(new THREE.Matrix4().makeRotationY(0.6)); k.box([0, 0, R + 0.0006], [0.022, W * 0.98, 0.0009], P.fabric, [0, 0.12, 0], c); k.pop();
  } },
  // a small torch: beam towards +Y
  flashlight: { r: 0.09, m: 0.16, make: (k, P) => {
    lathe(k, [[0, -0.078], [0.0125, -0.078], [0.0142, -0.0765], [0.0142, -0.066], [0.0136, -0.0655], [0.0136, -0.0635], [0.0142, -0.063], [0.0142, -0.052]], P.anodised, C(0.03, 0.03, 0.034)); const knurl = []; for (let i = 0; i <= 44; i++) knurl.push([0.0142 + (i % 2 ? 0.00035 : -0.0001), -0.052 + i * 0.0015]); lathe(k, knurl, P.anodised, C(0.03, 0.03, 0.034), 72);
    lathe(k, [[0.0142, 0.014], [0.0142, 0.026], [0.0152, 0.030], [0.0188, 0.040], [0.0196, 0.044], [0.0196, 0.0615], [0.0188, 0.0628], [0.0172, 0.0628], [0.0168, 0.060], [0.0168, 0.056]], P.anodised, C(0.03, 0.03, 0.034)); lathe(k, [[0.0168, 0.0575], [0, 0.0578]], P.glassDark, null, 40); lathe(k, [[0.0165, 0.057], [0.010, 0.050], [0.003, 0.046]], P.metal, null, 40);
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.cyl([Math.cos(a) * 0.0193, 0.046, Math.sin(a) * 0.0193], [Math.cos(a) * 0.0193, 0.058, Math.sin(a) * 0.0193], 0.0011, P.anodised, 8, C(0.05, 0.05, 0.055)); }
    k.cyl([0, 0.020, 0.0135], [0, 0.020, 0.0158], 0.0055, P.rubber, 24); k.torus([0, 0.020, 0.0146], 0.0062, 0.0007, P.metal, [0, 0, 1], null, 28); k.torus([0, -0.081, 0], 0.0045, 0.0008, P.metal, [1, 0, 0], null, 24); k.box([0, -0.02, 0.0143], [0.011, 0.026, 0.0006], P.plastic, null, PAPER);
  } },
  'drink pouch': { r: 0.08, m: 0.2, make: (k, P) => {
    const z = pouch(k, 0.092, 0.135, 0.030, P.plastic, C(0.58, 0.59, 0.6), 2); label(k, P, 0, -0.008, 0.062, 0.066, z, PAPER); label(k, P, 0, 0.018, 0.062, 0.012, z, C(0.75, 0.33, 0.04), 0.0004); print(k, P, -0.027, 0.004, 5, 0.052, (x, y) => z(x, y) + 0.0003);
    k.box([0, 0.066, 0], [0.09, 0.012, 0.002], P.plastic, null, C(0.5, 0.51, 0.52)); lathe(k, [[0.0075, 0.066], [0.0075, 0.078], [0.0095, 0.078], [0.0095, 0.082], [0.006, 0.083], [0.006, 0.092]], P.plastic, C(0.78, 0.78, 0.76), 32); k.tube([[0, 0.09, 0], [0, 0.112, 0], [0.004, 0.126, 0.002], [0.014, 0.142, 0.004]], 0.0032, P.plastic, C(0.7, 0.72, 0.74), 12); k.box([0.0, 0.102, 0], [0.013, 0.009, 0.010], P.plastic, null, C(0.6, 0.05, 0.03));
  } },
  // cue cards on two rings, in clear covers
  checklist: { r: 0.12, m: 0.14, make: (k, P) => {
    slab(k, [0, 0, -0.0045], [0.14, 0.2, 0.0016], 0.006, P.plastic, C(0.03, 0.09, 0.26)); for (let i = 0; i < 7; i++) slab(k, [0.0004 * Math.sin(i * 4), 0.0005 * Math.cos(i * 3), -0.0034 + i * 0.001], [0.136, 0.196, 0.0008], 0.005, P.plastic, PAPER, 0.0002); const z = () => 0.0032;
    k.box([0, 0.072, 0.0033], [0.116, 0.012, 0.0004], P.plastic, null, C(0.03, 0.09, 0.26)); print(k, P, -0.056, 0.055, 14, 0.1, z, 0.0085); for (let i = 0; i < 14; i += 2) k.box([0.054, 0.055 - i * 0.0085, 0.0033], [0.006, 0.006, 0.0004], P.plastic, null, INK); for (const x of [-0.045, 0.045]) k.torus([x, 0.099, 0], 0.0085, 0.0011, P.metal, [1, 0, 0], null, 40);
  } },
  // open jaw at +Y, ring at -Y, one forged piece
  wrench: { r: 0.09, m: 0.14, make: (k, P) => {
    const s = new THREE.Shape(), J = 0.076; s.moveTo(-0.0065, -0.068); s.quadraticCurveTo(-0.0045, 0, -0.0068, 0.052); s.quadraticCurveTo(-0.018, 0.060, -0.0175, J); s.quadraticCurveTo(-0.017, 0.092, -0.0095, 0.0975); s.lineTo(-0.0062, 0.0935); s.lineTo(-0.0062, 0.079); s.quadraticCurveTo(0, 0.0725, 0.0062, 0.077); s.lineTo(0.0062, 0.0915); s.lineTo(0.0115, 0.094); s.quadraticCurveTo(0.0185, 0.088, 0.0175, J - 0.002); s.quadraticCurveTo(0.017, 0.060, 0.0068, 0.052); s.quadraticCurveTo(0.0045, 0, 0.0065, -0.068); s.closePath();
    const o = { depth: 0.0042, bevelEnabled: true, bevelSize: 0.0011, bevelThickness: 0.0009, bevelSegments: 3, curveSegments: 16 }, g = new THREE.ExtrudeGeometry(s, o); g.translate(0, 0, -0.0021); k.add(g, P.metal);
    const r = new THREE.Shape(); r.absarc(0, 0, 0.0112, 0, TAU); const h = new THREE.Path(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, q = 0.0068 + (i % 2 ? 0 : 0.0008); i ? h.lineTo(Math.cos(a) * q, Math.sin(a) * q) : h.moveTo(q, 0); } r.holes.push(h); const e = new THREE.ExtrudeGeometry(r, { ...o, depth: 0.0058, curveSegments: 28 }); e.translate(0, -0.0745, -0.0029); k.add(e, P.metal); k.box([0, -0.005, 0.0031], [0.0055, 0.05, 0.0004], P.darkMetal); k.torus([0, -0.0745, 0], 0.0118, 0.0006, P.metal, [0, 0, 1], null, 40);
  } },
  // a still camera seen from behind: lens towards -Z, hand grip at +X
  camera: { r: 0.1, m: 1.1, make: (k, P) => {
    const skin = P.rubber; slab(k, [-0.008, 0, 0], [0.122, 0.088, 0.036], 0.012, P.plastic, BLACK, 0.003); slab(k, [-0.01, 0.052, -0.004], [0.05, 0.026, 0.044], 0.009, P.plastic, BLACK, 0.003);
    k.sleeve([[0.054, -0.044, -0.022], [0.054, -0.035, -0.022], [0.054, 0, -0.024], [0.054, 0.032, -0.023], [0.054, 0.045, -0.021]], (t, a) => 0.0165 * (1 - 0.35 * Math.max(0, Math.abs(t - 0.5) * 2 - 0.86) / 0.14) * (1 + 0.06 * Math.sin(t * 12)), skin, null, 36, 40); slab(k, [0.054, 0, -0.012], [0.033, 0.086, 0.022], 0.006, skin, null, 0.002); k.sphere([0.054, 0.042, -0.0215], 0.0118, P.plastic, BLACK, 28); k.sphere([0.054, -0.042, -0.0215], 0.0118, P.plastic, BLACK, 28); // the grip
    k.cyl([0.054, 0.048, -0.024], [0.054, 0.0555, -0.026], 0.0062, P.darkMetal, 28); k.cyl([0.054, 0.0545, -0.0258], [0.054, 0.057, -0.0264], 0.0044, P.plastic, 24, C(0.05, 0.05, 0.055)); // shutter button
    k.cyl([0.032, 0.044, 0.002], [0.032, 0.0515, 0.002], 0.0105, P.darkMetal, 40); k.cyl([-0.05, 0.044, 0.002], [-0.05, 0.053, 0.002], 0.012, P.darkMetal, 40); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; k.box([-0.05 + Math.cos(a) * 0.012, 0.0485, 0.002 + Math.sin(a) * 0.012], [0.0012, 0.0075, 0.0012], P.darkMetal, [0, -a, 0]); }
    const at = -0.018, ring = (z0, z1, r, m, c = null, r2 = null) => k.cyl([at, 0, z0], [at, 0, z1], r, m, 64, c, r2); ring(-0.017, -0.024, 0.033, P.metal); ring(-0.023, -0.052, 0.0345, P.anodised, C(0.03, 0.03, 0.033)); ring(-0.051, -0.070, 0.0375, P.rubber); ring(-0.069, -0.092, 0.036, P.anodised, C(0.03, 0.03, 0.033), 0.0385); ring(-0.0915, -0.0935, 0.034, P.glassDark); for (let i = 0; i < 44; i++) { const a = i / 44 * TAU; k.box([at + Math.cos(a) * 0.0375, Math.sin(a) * 0.0375, -0.0605], [0.0022, 0.0022, 0.016], P.rubber, [0, 0, a]); } k.torus([at, 0, -0.093], 0.0365, 0.0019, P.anodised, [0, 0, 1], C(0.03, 0.03, 0.033), 64); k.torus([at, 0, -0.053], 0.0346, 0.0006, P.plastic, [0, 0, 1], C(0.6, 0.05, 0.03), 64);
    slab(k, [-0.018, -0.006, 0.0185], [0.074, 0.054, 0.004], 0.003, P.glassDark); slab(k, [-0.01, 0.052, 0.02], [0.032, 0.02, 0.012], 0.006, P.rubber); slab(k, [-0.01, 0.052, 0.0265], [0.02, 0.012, 0.001], 0.003, P.glassDark, null, 0.0003); for (const [x, y] of [[0.037, 0.026], [0.037, -0.030], [0.049, -0.030]]) k.cyl([x, y, 0.017], [x, y, 0.0205], 0.0035, P.plastic, 20, GREY); k.torus([0.037, -0.006, 0.0185], 0.0085, 0.002, P.darkMetal, [0, 0, 1], null, 36); k.cyl([0.037, -0.006, 0.017], [0.037, -0.006, 0.02], 0.004, P.plastic, 20, BLACK);
    k.box([-0.01, 0.0665, -0.002], [0.018, 0.002, 0.016], P.metal); k.box([-0.05, 0.028, -0.0184], [0.02, 0.006, 0.0006], P.plastic, null, PAPER); for (const x of [-0.071, 0.071]) k.torus([x, 0.034, -0.002], 0.005, 0.0011, P.metal, [0, 0, 1], null, 24);
  } },
  headphones: { r: 0.1, m: 0.22, make: (k, P) => {
    const arc = (r, a) => [Math.sin(a) * r, 0.012 + Math.cos(a) * r * 1.12, 0], pts = (r, a) => Array.from({ length: 15 }, (_, i) => arc(r, -a + i / 14 * 2 * a)); for (const z of [-0.0065, 0.0065]) k.tube(pts(0.0765, 1.62).map(([x, y]) => [x, y, z]), 0.0017, P.metal, null, 10); k.sleeve(pts(0.0755, 0.95), (t, a) => 0.0125 * (0.42 + 0.58 * Math.abs(Math.sin(a)) ** 0.8) * (0.75 + 0.25 * Math.sin(Math.PI * t) ** 0.4), P.fabric, BLACK, 28, 60);
    for (const s of [-1, 1]) { const x = s * 0.072; k.cyl([x - s * 0.002, -0.012, 0], [x + s * 0.016, -0.012, 0], 0.034, P.plastic, 64, BLACK, 0.029); k.torus([x - s * 0.006, -0.012, 0], 0.0255, 0.0098, P.fabric, [1, 0, 0], C(0.05, 0.05, 0.055), 48); k.cyl([x - s * 0.003, -0.012, 0], [x - s * 0.002, -0.012, 0], 0.0255, P.fabric, 40, GREY); k.cyl([x + s * 0.0155, -0.012, 0], [x + s * 0.0172, -0.012, 0], 0.019, P.anodised, 48, C(0.1, 0.1, 0.11)); k.box([s * 0.0775, 0.022, 0], [0.007, 0.03, 0.02], P.plastic, null, BLACK); }
    k.tube([[-0.08, -0.044, 0.004], [-0.079, -0.058, 0.008], [-0.066, -0.066, 0.018], [-0.05, -0.064, 0.024]], 0.0021, P.cable, BLACK, 12); k.cyl([-0.053, -0.0643, 0.023], [-0.044, -0.0635, 0.026], 0.0042, P.plastic, 20, BLACK);
  } },
  // a cloth-bound notebook: the cover faces +Z, the spine is at -X
  notebook: { r: 0.12, m: 0.2, make: (k, P) => {
    const red = C(0.2, 0.024, 0.02), W = 0.13, H = 0.18; for (const s of [-1, 1]) slab(k, [0.001, 0, s * 0.0072], [W, H, 0.0022], 0.006, P.fabric, red, 0.0006); k.cyl([-W / 2 + 0.0015, -H / 2, 0], [-W / 2 + 0.0015, H / 2, 0], 0.0083, P.fabric, 28, red); for (let i = 0; i < 12; i++) k.box([-0.0015, 0, -0.0055 + i * 0.001], [W - 0.008 + 0.0008 * Math.sin(i * 5), H - 0.007, 0.0009], P.plastic, null, C(0.74, 0.72, 0.65).multiplyScalar(0.92 + 0.08 * (i % 2)));
    k.box([W / 2 - 0.014, 0, 0.0085], [0.0055, H + 0.0006, 0.0008], P.fabric, null, BLACK); k.box([W / 2 - 0.014, 0, -0.0085], [0.0055, H + 0.0006, 0.0008], P.fabric, null, BLACK); for (const s of [-1, 1]) k.box([W / 2 - 0.014, s * (H / 2 + 0.0004), 0], [0.0055, 0.0008, 0.0176], P.fabric, null, BLACK); slab(k, [-0.008, 0.038, 0.0085], [0.07, 0.034, 0.0006], 0.002, P.plastic, PAPER, 0.0001); print(k, P, -0.037, 0.046, 3, 0.055, () => 0.0088, 0.008); k.box([0.02, -H / 2 - 0.008, 0], [0.005, 0.02, 0.0006], P.fabric, [0, 0, 0.1], C(0.7, 0.55, 0.2));
  } },
  'food packet': { r: 0.085, m: 0.14, make: (k, P) => {
    const c = C(0.46, 0.4, 0.28), z = pouch(k, 0.11, 0.14, 0.026, P.plastic, c, 5); label(k, P, 0, 0.004, 0.074, 0.07, z, PAPER); label(k, P, 0, 0.031, 0.074, 0.013, z, C(0.1, 0.3, 0.14), 0.0004); print(k, P, -0.032, 0.017, 5, 0.064, (x, y) => z(x, y) + 0.0003); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box([0, s * (0.0625 + i * 0.0028), 0], [0.108, 0.001, 0.0022], P.plastic, null, c.clone().multiplyScalar(0.8)); for (const [x, y] of [[-0.044, -0.056], [0.044, -0.056], [-0.044, 0.056], [0.044, 0.056]]) k.box([x, y, -0.0024], [0.014, 0.014, 0.002], P.fabric, null, C(0.75, 0.74, 0.7));
  } },
};
