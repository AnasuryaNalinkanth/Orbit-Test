// The inside of the escape pod: tunnel, cabin, four seats, the console with its twelve hook lights, and the side hatch.
// It is fitted inside the hull drawn by exteriorParts.js (buildVehicle), whose capsule starts at S.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), PI = Math.PI, TAU = PI * 2;
export const S = 13.79, MOUTH = 13.98, AFT = 16.02, WALL = 0.17;
const HULL = [[0, 0.82], [0.10, 0.93], [0.42, 1.12], [1.05, 1.42], [1.75, 1.72], [2.25, 1.905], [2.45, 1.955], [2.6, 1.955]];
/** Radius of the cabin's inner wall at x. */
export const inner = (x) => { const u = x - S; for (let i = 1; i < HULL.length; i++) if (HULL[i][0] >= u) { const [a, b] = [HULL[i - 1], HULL[i]], t = (u - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t - WALL; } return 1.78; };
const at = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r];
export const SEAT = V(15.42, 0.12, -0.31), CONSOLE = V(14.87, -0.145, -0.31), FACE = V(0.90, 0.44, 0).normalize(), DOOR = { hinge: V(MOUTH, 0, 0.55), r: 0.525 }, SIDE = V(S + 1.05, inner(S + 1.05), 0);
export const HOOKS = 12, BAD = 6; // the seventh
const WINDOWS = [[S + 0.95, PI / 2], [S + 0.95, -PI / 2]], CREAM = C(0.62, 0.615, 0.585), GREY = C(0.16, 0.165, 0.175), BLACK = C(0.03, 0.03, 0.034);
const F = (px, w = 500) => `${w} ${px}px "Segoe UI", system-ui, sans-serif`;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { g: c.getContext('2d', { willReadFrequently: true }), t }; }; // kept in memory: a canvas on the graphics card stalls the frame each time it is copied
/** A place on the cabin wall, facing in: local x runs round the cabin, y towards the nose. */
const onWall = (k, x, a, lift = 0) => { const s = (inner(x + 0.05) - inner(x - 0.05)) / 0.1, n = V(s, -Math.cos(a), -Math.sin(a)).normalize(); return k.frame(V(...at(x, inner(x), a)).addScaledVector(n, lift).toArray(), n.toArray(), [-1, 0, 0]); };

/** The lining, with real openings for the windows. */
function lining() {
  const xs = [], as = [], pos = [], uv = [], idx = []; for (let i = 0; i <= 26; i++) xs.push(MOUTH + (AFT - MOUTH) * i / 26); for (let i = 0; i < 96; i++) as.push(i / 96 * TAU);
  for (const [x, a] of WINDOWS) { xs.push(x - 0.12, x + 0.12); const d = 0.09 / inner(x); for (const s of [-d, d]) as.push((a + s + TAU) % TAU); } xs.sort((m, n) => m - n); as.sort((m, n) => m - n); as.push(TAU);
  const mouth = (x) => Math.min(inner(x), 0.56 + (x - MOUTH) * 6); for (const x of xs) for (const a of as) { pos.push(...at(x, mouth(x), a)); uv.push(a * 1.1, x); }
  const W = as.length, open = (x, a) => WINDOWS.some(([wx, wa]) => { const d = Math.atan2(Math.sin(a - wa), Math.cos(a - wa)); return Math.abs(x - wx) < 0.119 && Math.abs(d) * inner(wx) < 0.089; });
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < W - 1; j++) { if (open((xs[i] + xs[i + 1]) / 2, (as[j] + as[j + 1]) / 2)) continue; const p = i * W + j; idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** A quilted pad that follows the wall's curve: rounded corners, a full middle, a stitched line down the centre. R is the wall's radius there. */
function quilt(w, h, R, thick = 0.03, seg = 40) {
  const g = new THREE.PlaneGeometry(w, h, seg, seg), p = g.attributes.position, uv = g.attributes.uv, r = 0.05; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i); const s = (v, H) => { const u = v / H; return Math.sign(u) * (1 - Math.max(0, 1 - Math.abs(u)) ** 1.7) * H; }; x = s(x, w / 2); y = s(y, h / 2); // rows gather at the edges, where it bends most
    const qx = Math.max(0, Math.abs(x) - w / 2 + r), qy = Math.max(0, Math.abs(y) - h / 2 + r), d = r - Math.hypot(qx, qy), e = clampTo(d / 0.035), seam = Math.exp(-((Math.abs(x) / 0.006) ** 2)) * 0.006; p.setXYZ(i, x, y, x * x / (2 * R) + (d <= 0 ? -0.012 : thick * Math.sqrt(1 - (1 - e) ** 2) - seam * e)); uv.setXY(i, x * 2.2, y * 2.2); }
  g.computeVertexNormals(); return g;
}
/** Flat webbing along a line, its face turned towards `face`; 4 cm wide and 2 mm thick, edges rounded. */
function webbing(points, face, wide = 0.042, thick = 0.0024, along = 48) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), pos = [], uv = [], idx = [], F = V(...face), N = 12, len = curve.getLength(); for (let i = 0; i <= along; i++) { const c = curve.getPointAt(i / along), t = curve.getTangentAt(i / along), w = V().crossVectors(t, F).normalize(), n = V().crossVectors(w, t).normalize(); for (let j = 0; j <= N; j++) { const a = j / N * TAU, x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.35 * wide / 2, y = Math.sin(a) * thick; pos.push(...c.clone().addScaledVector(w, x).addScaledVector(n, y).toArray()); uv.push(i / along * len * 3, x * 3); } }
  for (let i = 0; i < along; i++) for (let j = 0; j < N; j++) { const p = i * (N + 1) + j; idx.push(p, p + 1, p + N + 1, p + 1, p + N + 2, p + N + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const clampTo = (x) => Math.max(0, Math.min(1, x));
const tubeIn = (profile, seg = 96) => { const g = new THREE.LatheGeometry(profile.map(([x, r]) => new THREE.Vector2(r, x)), seg); g.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(1, 0, 0), V(0, 0, -1))); const i = g.index.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; g.computeVertexNormals(); return g; }; // seen from inside
const slab = (w, h, r, d, hole = null) => { const box = (s, w, h, r) => { s.absarc(w - r, h - r, r, 0, PI / 2); s.absarc(-w + r, h - r, r, PI / 2, PI); s.absarc(-w + r, -h + r, r, PI, PI * 1.5); s.absarc(w - r, -h + r, r, PI * 1.5, TAU); return s; }, s = box(new THREE.Shape(), w, h, r); if (hole) s.holes.push(box(new THREE.Path(), ...hole)); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 12 }); };

export function buildPod(mats) {
  const P = mats.props, root = new THREE.Group(), materials = []; root.name = 'pod';
  const mk = (o, opt) => { const m = new THREE.MeshStandardMaterial(o); patchMaterial(m, { probes: true, detailStrength: 0.08, smudge: 0.3, ...opt }); materials.push(m); return m; }, glow = (map, k = 1.1) => new THREE.MeshBasicMaterial({ map, color: C(k, k, k), toneMapped: false });
  const wall = mk({ color: CREAM.clone(), roughness: 0.62 }), k = new Kit();

  // ---- the tunnel: a square frame where the station's round-cornered one ends, a ribbed sleeve, the docking ring with its hooks
  { const s = new THREE.Shape(); s.moveTo(-0.53, -0.53); s.lineTo(0.53, -0.53); s.lineTo(0.53, 0.53); s.lineTo(-0.53, 0.53); s.closePath(); const h = new THREE.Path(); h.absellipse(0, 0, 0.497, 0.497, 0, TAU); s.holes.push(h); const g = new THREE.ShapeGeometry(s, 64); k.frame([11.815, 0, 0], [-1, 0, 0]); k.add(g, wall); k.pop();
    k.add(tubeIn([[11.80, 0.497], [11.95, 0.512], [12.9, 0.512], [13.02, 0.535], [13.24, 0.535], [13.26, 0.56], [13.64, 0.56], [13.66, 0.535], [13.9, 0.535], [MOUTH, 0.56]]), wall);
    for (const x of [11.86, 12.12, 12.38, 12.64, 12.9]) k.torus([x, 0, 0], 0.508, 0.008, P.metal, [1, 0, 0], null, 96); for (const x of [13.255, 13.65]) k.torus([x, 0, 0], 0.55, 0.012, P.darkMetal, [1, 0, 0], null, 96); k.torus([13.45, 0, 0], 0.557, 0.007, P.rubber, [1, 0, 0], null, 96);
    for (let i = 0; i < HOOKS; i++) { const a = (i + 0.5) / HOOKS * TAU, n = V(0, -Math.cos(a), -Math.sin(a)).toArray(); k.frame(at(13.45, 0.553, a), n, [1, 0, 0]); k.box([0, 0, 0.004], [0.085, 0.26, 0.012], P.metal); k.box([0, 0.05, 0.02], [0.036, 0.10, 0.026], P.darkMetal); k.cyl([-0.026, -0.05, 0.018], [0.026, -0.05, 0.018], 0.011, P.metal, 24); for (const y of [-0.11, 0.11]) k.cyl([0, y, 0.008], [0, y, 0.017], 0.007, P.darkMetal, 6); k.pop(); }
    for (const a of [0.7, 2.5, 4.0]) k.tube([at(11.9, 0.498, a), at(12.3, 0.494, a + 0.03), at(12.8, 0.496, a), at(13.2, 0.522, a + 0.02)], 0.009, P.cable, a > 3 ? C(0.4, 0.4, 0.38) : BLACK, 12);
  }
  // ---- the lining, its padded panels and what is fixed to it
  k.add(lining(), wall); k.torus([MOUTH + 0.012, 0, 0], 0.562, 0.02, P.metal, [1, 0, 0], null, 96);
  for (const x of [S + 0.42, S + 1.42, S + 2.02]) k.torus([x, 0, 0], inner(x) - 0.002, 0.006, P.darkMetal, [1, 0, 0], null, 128);
  { const g = new THREE.CircleGeometry(inner(AFT) + 0.02, 96); k.frame([AFT, 0, 0], [-1, 0, 0]); k.add(g, wall); k.pop(); }
  const pad = (x, a, w, h, col = C(0.50, 0.525, 0.56)) => { const R = inner(x); onWall(k, x, a); k.add(quilt(w, h, R), P.cloth, null, col); for (const u of [-1, 1]) for (const v of [-1, 1]) { const X = u * (w / 2 - 0.045), Y = v * (h / 2 - 0.045), z = X * X / (2 * R) + 0.024; k.cyl([X, Y, z], [X, Y, z + 0.009], 0.009, P.metal, 24); } k.pop(); };
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; if (Math.abs(Math.sin(a)) < 0.93 && Math.cos(a) < 0.8) { pad(S + 0.68, a, 0.44, 0.42); pad(S + 1.14, a, 0.56, 0.44); } pad(S + 1.74, a, 0.72, 0.46, C(0.44, 0.465, 0.50)); }
  // windows: a deep frame, a dark seal, and the pane
  const panes = []; for (const [x, a] of WINDOWS) { onWall(k, x, a); k.add(slab(0.165, 0.185, 0.06, 0.018, [0.086, 0.108, 0.036]), P.metal); k.push(new THREE.Matrix4().makeTranslation(0, 0, -0.15)); k.add(slab(0.115, 0.14, 0.045, 0.155, [0.089, 0.111, 0.038]), P.rubber); k.pop(); for (let i = 0; i < 10; i++) { const u = (i % 5 - 2) * 0.066, v = i < 5 ? -0.158 : 0.158; k.cyl([u, v, 0.02], [u, v, 0.027], 0.006, P.darkMetal, 6); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.225), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, roughness: 0.03, clearcoat: 1, depthWrite: false })); m.applyMatrix4(k.M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.02))); panes.push(m); k.pop(); }
  // rails to pull along by, lamps, an air grille, lockers behind the seats
  const RAILS = [[at(12.08, 0.46, 2.36), at(13.1, 0.46, 2.36)], [at(12.08, 0.46, -0.78), at(13.1, 0.46, -0.78)], [at(14.32, 0.90, 0.95), at(15.2, 1.24, 0.95)], [at(14.32, 0.90, -0.95), at(15.2, 1.24, -0.95)]], rails = RAILS.map(([a, b]) => { const A = V(...a), B = V(...b), n = A.clone().add(B).setX(0).negate().normalize(); return { a: A, b: B, n, module: 'pod', story: true }; });
  for (const { a, b, n } of rails) { const d = b.clone().sub(a).normalize(), p = (t, l) => a.clone().lerp(b, t).addScaledVector(n, -l).toArray(); k.tube([p(-0.02, 0.05), p(0.03, 0.004), p(0.5, 0), p(0.97, 0.004), p(1.02, 0.05)], 0.0145, P.blueRail, null, 18); void d; }
  for (const s of [-1, 1]) { onWall(k, S + 0.86, s * 0.51, 0.004); k.soft([0, 0, 0.014], [0.10, 0.52, 0.03], P.plastic, 0.012, GREY); k.pop(); }
  { k.frame([AFT - 0.004, 0.86, 0.62], [-1, 0, 0]); k.box([0, 0, 0.012], [0.3, 0.3, 0.024], P.plastic, null, GREY); for (let i = 0; i < 11; i++) k.box([0, -0.12 + i * 0.024, 0.028], [0.25, 0.007, 0.012], P.metal, [0.5, 0, 0]); k.pop(); }
  for (const [y, z, w, h] of [[1.05, -0.42, 0.62, 0.42], [1.05, 0.10, 0.36, 0.42], [-1.20, -0.42, 0.72, 0.46], [-1.20, 0.38, 0.72, 0.46], [0.62, 1.15, 0.42, 0.5], [0.62, -1.15, 0.42, 0.5]]) { k.frame([AFT - 0.004, y, z], [-1, 0, 0]); k.add(slab(w / 2, h / 2, 0.035, 0.18), P.plastic, null, CREAM); k.box([0, h / 2 - 0.07, 0.19], [0.11, 0.035, 0.012], P.metal); k.box([0, -h / 2 + 0.06, 0.184], [w * 0.5, 0.004, 0.004], P.plastic, null, BLACK); k.pop(); }

  // ---- seats: shell, cushions, head rest, harness lying open
  const seat = (z, open) => { const shell = C(0.20, 0.205, 0.215), pad2 = C(0.075, 0.08, 0.092);
    k.soft([15.785, -0.27, z], [0.07, 1.06, 0.47], P.plastic, 0.03, shell); k.soft([15.725, -0.40, z], [0.075, 0.66, 0.36], P.cloth, 0.03, pad2, z); k.soft([15.715, 0.115, z], [0.085, 0.24, 0.27], P.cloth, 0.035, pad2, z + 1); for (const s of [-1, 1]) { k.soft([15.70, -0.36, z + s * 0.212], [0.15, 0.62, 0.045], P.plastic, 0.02, shell); k.soft([15.695, 0.115, z + s * 0.155], [0.13, 0.20, 0.04], P.plastic, 0.018, shell); }
    k.soft([15.47, -0.875, z], [0.62, 0.06, 0.47], P.plastic, 0.025, shell); k.soft([15.44, -0.828, z], [0.52, 0.06, 0.38], P.cloth, 0.025, pad2, z + 2); k.soft([15.155, -1.06, z], [0.05, 0.36, 0.42], P.plastic, 0.02, shell); for (const s of [-1, 1]) { k.tube([[15.80, -0.80, z + s * 0.17], [15.86, -0.95, z + s * 0.17], [AFT, -1.02, z + s * 0.17]], 0.018, P.metal, null, 16); k.tube([[15.80, 0.1, z + s * 0.17], [15.9, 0.2, z + s * 0.17], [AFT, 0.24, z + s * 0.17]], 0.018, P.metal, null, 16); }
    if (open) for (const s of [-1, 1]) { const w = s * 0.075; k.add(webbing([[15.69, 0.02, z + w], [15.655, -0.12, z + w * 1.25], [15.63 - 0.03 * s, -0.33, z + w * 2.1], [15.60, -0.50, z + w * 2.5]], [-1, 0.3, 0]), P.cloth, null, C(0.30, 0.31, 0.33)); k.add(webbing([[15.72, -0.74, z + s * 0.2], [15.60, -0.72, z + s * 0.185], [15.46, -0.70, z + s * 0.11], [15.36, -0.725, z + s * 0.05]], [-0.3, 1, 0]), P.cloth, null, C(0.30, 0.31, 0.33)); k.box([15.35, -0.728, z + s * 0.045], [0.035, 0.012, 0.045], P.metal); } };
  for (const z of [-0.93, 0.31, 0.93]) seat(z, true); seat(SEAT.z, false);
  root.add(k.build('pod-cabin')); root.add(...panes);
  // the harness of his seat: loose, and done up over his chest
  const belts = (done) => { const h = new Kit(), z = SEAT.z, web = C(0.34, 0.35, 0.37), band = (pts) => h.add(webbing(pts, [-1, 0.75, 0]), P.cloth, null, web); for (const s of [-1, 1]) { const w = s * 0.085; if (done) { band([[15.69, 0.04, z + w], [15.56, -0.045, z + w], [15.40, -0.10, z + w], [15.315, -0.23, z + w * 0.9], [15.285, -0.40, z + w * 0.45], [15.28, -0.455, z + w * 0.3]]); band([[15.72, -0.72, z + s * 0.2], [15.52, -0.62, z + s * 0.19], [15.34, -0.55, z + s * 0.12], [15.275, -0.505, z + s * 0.035]]); } else { band([[15.69, 0.02, z + w], [15.655, -0.12, z + w * 1.25], [15.60, -0.33, z + w * 2.1], [15.55, -0.50, z + w * 2.6]]); band([[15.72, -0.74, z + s * 0.2], [15.60, -0.72, z + s * 0.185], [15.46, -0.70, z + s * 0.13], [15.36, -0.725, z + s * 0.08]]); } } if (done) { h.cyl([15.285, -0.48, z], [15.262, -0.48, z], 0.036, P.metal, 40); h.cyl([15.263, -0.48, z], [15.256, -0.48, z], 0.026, P.plastic, 36, C(0.5, 0.05, 0.03)); } const g = h.build(done ? 'pod-belts-done' : 'pod-belts-open'); root.add(g); return g; };
  const loose = belts(false), done = belts(true); done.visible = false;

  // ---- the console: the row of twelve, UNDOCK under its guard, and a small screen on a stalk
  const lights = [], face = []; let undock, screen; {
    const c = new Kit(), W = 1.34, H = 0.25; c.frame(CONSOLE.toArray(), FACE.toArray()); const M = c.M.clone(), on = (x, y, z) => V(x, y, z).applyMatrix4(M);
    c.soft([0, 0, -0.045], [W, H, 0.11], P.plastic, 0.02, GREY); c.box([0, 0, 0.0115], [W - 0.03, H - 0.03, 0.004], P.plastic, null, C(0.055, 0.058, 0.064)); for (const x of [-0.63, -0.32, 0.27, 0.63]) for (const y of [-0.098, 0.098]) c.cyl([x, y, 0.012], [x, y, 0.0175], 0.006, P.metal, 24);
    for (const s of [-1, 1]) c.tube([[s * 0.52, -0.09, -0.08], [s * 0.54, -0.28, -0.12], [s * 0.50, -0.52, -0.10], [s * 0.46, -0.72, 0.02]], 0.022, P.metal, null, 18);
    for (let i = 0; i < HOOKS; i++) { const x = -0.44 + i * 0.058; c.box([x, 0.012, 0.016], [0.046, 0.046, 0.010], P.metal); c.box([x, 0.012, 0.0205], [0.039, 0.039, 0.003], P.plastic, null, BLACK); const m = new THREE.Mesh(slab(0.0155, 0.0155, 0.004, 0.004), new THREE.MeshBasicMaterial({ color: C(0.02, 0.02, 0.02), toneMapped: false })); m.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0.012, 0.021))); m.name = `hook-${i + 1}`; root.add(m); lights.push(m); face.push(on(x, 0.012, 0.027)); }
    // UNDOCK: a square cap between two guard bars
    const u = 0.42; c.box([u, 0.0, 0.0145], [0.17, 0.19, 0.004], P.plastic, null, C(0.60, 0.42, 0.03)); for (let i = -2; i <= 2; i++) for (const y of [-0.085]) c.box([u + i * 0.034, y, 0.0168], [0.014, 0.018, 0.001], P.plastic, [0, 0, -0.6], BLACK); c.box([u, 0, 0.017], [0.115, 0.115, 0.004], P.metal); for (const s of [-1, 1]) c.tube([[u + s * 0.068, -0.05, 0.014], [u + s * 0.068, -0.05, 0.052], [u + s * 0.068, 0.05, 0.052], [u + s * 0.068, 0.05, 0.014]], 0.0055, P.metal, null, 14);
    const cap = new THREE.Mesh(slab(0.034, 0.034, 0.008, 0.014), mk({ color: C(0.55, 0.05, 0.03), roughness: 0.4, emissive: C(1, 0.08, 0.03), emissiveIntensity: 0.25 })); cap.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(u, 0, 0.018))); root.add(cap); undock = { cap, at: on(u, 0, 0.04), push: FACE.clone().negate() };
    for (const y of [0.045, 0, -0.045]) { c.cyl([0.57, y, 0.012], [0.57, y, 0.024], 0.012, P.metal, 28); c.cyl([0.57, y, 0.022], [0.575, y + 0.012, 0.05], 0.0045, P.metal, 20, null, 0.0065); }
    // printed words: HOOKS 1 to 12, UNDOCK
    const l = canvas(2048, 384), px = (x) => (x / W + 0.5) * 2048, py = (y) => (0.5 - y / H) * 384; l.g.clearRect(0, 0, 2048, 384); l.g.fillStyle = '#c9cdc9'; l.g.textAlign = 'center'; l.g.textBaseline = 'middle'; l.g.font = F(40, 600); for (let i = 0; i < HOOKS; i++) l.g.fillText(String(i + 1), px(-0.44 + i * 0.058), py(-0.035)); l.g.font = F(38, 600); l.g.fillText('H O O K S', px(-0.121), py(0.068)); l.g.fillRect(px(-0.462), py(0.068), px(-0.20) - px(-0.462), 3); l.g.fillRect(px(-0.042), py(0.068), px(0.220) - px(-0.042), 3); l.g.fillStyle = '#17150c'; l.g.font = F(30, 700); l.g.fillText('UNDOCK', px(u), py(0.078)); l.t.needsUpdate = true;
    const print = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mk({ map: l.t, transparent: true, roughness: 0.6, depthWrite: false })); print.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0178))); root.add(print);
    c.tube([[0.27, 0.10, -0.05], [0.28, 0.16, -0.06], [0.285, 0.2, -0.05]], 0.016, P.metal, null, 16); c.push(new THREE.Matrix4().makeTranslation(0.29, 0.245, -0.03)); c.soft([0, 0, -0.008], [0.33, 0.20, 0.03], P.plastic, 0.01, C(0.05, 0.052, 0.058)); for (const s of [-1, 1]) for (const y of [-0.088, 0.088]) c.cyl([s * 0.154, y, 0.007], [s * 0.154, y, 0.0095], 0.004, P.metal, 20); c.pop();
    const sc = canvas(1024, 576); sc.t.generateMipmaps = false; sc.t.minFilter = THREE.LinearFilter; screen = { ...sc, at: on(0.29, 0.245, -0.02) }; const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.295, 0.166), glow(sc.t)); sm.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0.29, 0.245, -0.0145))); root.add(sm); c.pop(); root.add(c.build('pod-console'));
  }
  // two more screens, asleep but for a line of text
  // ---- the round hatch between the pod and the tunnel; hinge along Y, closed along -Z
  const door = new THREE.Group(); { const d = new Kit(), R = DOOR.r; d.push(new THREE.Matrix4().makeTranslation(0.03, 0, -0.55)); d.cyl([-0.022, 0, 0], [0.022, 0, 0], R, P.plastic, 96, C(0.60, 0.595, 0.57)); d.torus([-0.012, 0, 0], R - 0.012, 0.012, P.rubber, [1, 0, 0], null, 96);
    for (const s of [-1, 1]) { d.torus([s * 0.024, 0, 0], R - 0.05, 0.010, P.metal, [1, 0, 0], null, 96); d.torus([s * 0.026, 0.0, 0], 0.115, 0.016, P.metal, [1, 0, 0], null, 64); for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; d.tube([[s * 0.03, Math.cos(a) * 0.135, Math.sin(a) * 0.135], [s * 0.034, Math.cos(a) * 0.3, Math.sin(a) * 0.3], [s * 0.03, Math.cos(a) * 0.45, Math.sin(a) * 0.45]], 0.0085, P.metal, null, 14); d.push(new THREE.Matrix4().makeRotationX(a)); d.box([s * 0.032, 0.462, 0], [0.024, 0.05, 0.045], P.darkMetal); d.pop(); } d.tube([[s * 0.026, -0.12, -0.36], [s * 0.09, -0.11, -0.36], [s * 0.09, 0.11, -0.36], [s * 0.026, 0.12, -0.36]], 0.0135, P.blueRail, null, 16); }
    d.cyl([-0.026, 0, 0], [0.026, 0, 0], 0.103, P.glassDark, 56); d.pop(); d.cyl([0.03, -0.12, 0], [0.03, 0.12, 0], 0.016, P.metal, 28); d.box([0.03, 0, -0.03], [0.03, 0.18, 0.05], P.metal); door.add(d.build('pod-door')); door.position.copy(DOOR.hinge); root.add(door); }

  // ---- the side hatch overhead: a framed panel, its little window, and the lever that unlatches it
  const lever = new THREE.Group(); let sideLamp, leverAt; { const h = new Kit(); onWall(h, SIDE.x, 0, 0.056); const M = h.M.clone(); h.add(slab(0.345, 0.395, 0.12, 0.085, [0.318, 0.368, 0.108]), P.metal, new THREE.Matrix4().makeTranslation(0, 0, -0.065)); h.add(slab(0.308, 0.358, 0.10, 0.018), P.plastic, null, C(0.60, 0.595, 0.57)); h.add(slab(0.095, 0.095, 0.045, 0.02, [0.072, 0.072, 0.034]), P.metal, new THREE.Matrix4().makeTranslation(0, 0.14, 0.012)); h.add(slab(0.074, 0.074, 0.035, 0.008), P.glassDark, new THREE.Matrix4().makeTranslation(0, 0.14, 0.014));
    for (const s of [-1, 1]) for (const y of [-0.24, 0, 0.24]) { h.box([s * 0.296, y, 0.026], [0.06, 0.055, 0.02], P.darkMetal); h.cyl([s * 0.296, y, 0.034], [s * 0.296, y, 0.044], 0.011, P.metal, 24); } h.cyl([0, -0.14, 0.018], [0, -0.14, 0.045], 0.05, P.metal, 40); h.box([0, -0.285, 0.0225], [0.20, 0.05, 0.004], P.plastic, null, C(0.6, 0.42, 0.03)); h.pop(); root.add(h.build('pod-side-hatch'));
    const q = new Kit(); q.cyl([0, 0, 0], [0, 0, 0.022], 0.032, P.darkMetal, 36); q.soft([0.085, 0, 0.022], [0.19, 0.030, 0.022], P.plastic, 0.009, C(0.55, 0.05, 0.03)); lever.add(q.build('pod-lever')); lever.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.14, 0.045))); lever.userData.rest = lever.quaternion.clone(); root.add(lever); leverAt = V(0.10, -0.14, 0.07).applyMatrix4(M);
    const l = canvas(512, 128); l.g.fillStyle = '#17150c'; l.g.textAlign = 'center'; l.g.textBaseline = 'middle'; l.g.font = F(50, 700); l.g.fillText('SIDE HATCH: LATCH', 256, 66); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.0475), mk({ map: l.t, transparent: true, depthWrite: false, roughness: 0.6 })); p.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.285, 0.0255))); root.add(p);
    sideLamp = new THREE.Mesh(new THREE.CircleGeometry(0.011, 28), new THREE.MeshBasicMaterial({ color: C(1.5, 0.4, 0.02), toneMapped: false })); sideLamp.applyMatrix4(M.clone().multiply(new THREE.Matrix4().makeTranslation(0.13, -0.225, 0.023))); root.add(sideLamp); }
  // strip lamps along the shoulders of the cabin
  const lamps = [-1, 1].map((s) => { const h = new Kit(); onWall(h, S + 0.86, s * 0.51, 0.004); const m = new THREE.Mesh(slab(0.034, 0.24, 0.02, 0.004), new THREE.MeshBasicMaterial({ color: C(0, 0, 0), toneMapped: false })); m.applyMatrix4(h.M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.028))); h.pop(); root.add(m); return m; });
  root.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && !o.material.transparent) o.castShadow = o.receiveShadow = true; });

  // ---- what stops a body in here
  const boxes = []; { const q = new THREE.Quaternion(), ring = (x0, x1, r, n = 12) => { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; boxes.push({ c: at((x0 + x1) / 2, r + 0.15, a), h: [(x1 - x0) / 2, 0.15, (r + 0.15) * Math.tan(PI / n) + 0.02], q: q.setFromAxisAngle(V(1, 0, 0), a).toArray() }); } };
    ring(11.7, MOUTH, 0.505); for (let i = 0; i < 6; i++) { const a = MOUTH + (AFT - MOUTH) * i / 6, b = MOUTH + (AFT - MOUTH) * (i + 1) / 6; ring(a, b, inner((a + b) / 2) - 0.03, 16); } ring(MOUTH - 0.1, MOUTH - 0.0, 0.56); boxes.push({ c: [AFT + 0.1, 0, 0], h: [0.1, 2, 2], q: [0, 0, 0, 1] }, { c: CONSOLE.toArray(), h: [0.05, 0.12, 0.66], q: q.setFromAxisAngle(V(0, 0, 1), Math.atan2(FACE.y, FACE.x)).toArray() }, { c: [15.80, -0.3, 0], h: [0.13, 0.55, 1.2], q: [0, 0, 0, 1] }, { c: [15.46, -0.88, 0], h: [0.31, 0.06, 1.2], q: [0, 0, 0, 1] }); }
  const doorBox = { c: [MOUTH + 0.03, 0, 0], h: [0.04, 0.55, 0.55], q: [0, 0, 0, 1] };

  let shown = ''; const draw = (id, paint) => { if (id === shown) return; shown = id; const g = screen.g; g.fillStyle = '#080c10'; g.fillRect(0, 0, 1024, 576); g.textBaseline = 'middle'; g.textAlign = 'left'; paint(g); screen.t.needsUpdate = true; };
  return { root, materials, lights, face, undock, screen, draw, F, door, lever, leverAt, sideLamp, lamps, loose, done, rails, boxes, doorBox, colour: (i, r, g, b) => lights[i].material.color.setRGB(r, g, b) };
}
