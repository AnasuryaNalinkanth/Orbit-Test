// Cupola fittings: bolted window frames with seals, shutter cranks, corner ribs, cable runs,
// a camera with a long lens and an air hose. Everything goes into the shared equipment kit,
// so the light bake sees it too.

import * as THREE from 'three';
import { CUPOLA } from '../scene/stationDef.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
const FRAME = C(0.27, 0.275, 0.29), LIGHTER = C(0.42, 0.425, 0.44), RUBBER = C(0.02, 0.02, 0.022), BLACK = C(0.03, 0.03, 0.033), CREAM = C(0.7, 0.69, 0.64);

/** Move every edge of a convex counter-clockwise polygon outwards by d. */
export function offsetPoly(poly, d) {
  const n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = [u[1] / lu, -u[0] / lu], nv = [v[1] / lv, -v[0] / lv], k = d / (1 + nu[0] * nv[0] + nu[1] * nv[1]);
    out.push([b[0] + (nu[0] + nv[0]) * k, b[1] + (nu[1] + nv[1]) * k]);
  }
  return out;
}
const V2 = (l) => l.map(([x, y]) => new THREE.Vector2(x, y));

export function dressCupola(kit, station, P, rng, { laptop, lights }) {
  const cu = CUPOLA, wins = station.windows.filter((w) => w.module === 'cupola'), [cx, , cz] = station.cupolaCenter;
  const ring = (outer, inner, z, depth, color, bevel = 0.004) => {
    const s = new THREE.Shape(V2(outer)); s.holes.push(new THREE.Path(V2(inner).reverse()));
    kit.add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 1 }), P.anodised, new THREE.Matrix4().makeTranslation(0, 0, z), color);
  };
  for (const w of wins) {
    const round = w.poly.length > 10, edges = w.poly.map((a, i) => [a, w.poly[(i + 1) % w.poly.length]]);
    kit.push(new THREE.Matrix4().makeBasis(new THREE.Vector3(...w.ex), new THREE.Vector3(...w.ey), new THREE.Vector3(...w.n)).setPosition(...w.origin));
    ring(offsetPoly(w.poly, 0.052), offsetPoly(w.poly, 0.007), 0.0, 0.014, FRAME); // clamp ring, then steps down to each pane
    ring(offsetPoly(w.poly, 0.02), offsetPoly(w.poly, 0.004), 0.018, 0.006, LIGHTER, 0.002);
    ring(offsetPoly(w.poly, 0.001), offsetPoly(w.poly, -0.012), -0.052, 0.014, LIGHTER, 0.002);
    ring(offsetPoly(w.poly, 0.001), offsetPoly(w.poly, -0.022), -0.115, 0.014, FRAME, 0.002);
    const seal = offsetPoly(w.poly, -0.003), bolts = offsetPoly(w.poly, 0.035);
    seal.forEach((a, i) => { const b = seal[(i + 1) % seal.length]; kit.cyl([...a, -0.012], [...b, -0.012], 0.0065, P.plastic, 8, RUBBER); if (!round) kit.sphere([...a, -0.012], 0.0065, P.plastic, RUBBER, 8); });
    const bolt = (x, y) => { kit.cyl([x, y, 0.017], [x, y, 0.0195], 0.0095, P.metal, 14); kit.cyl([x, y, 0.019], [x, y, 0.0265], 0.0062, P.metal, 6); };
    if (round) for (let i = 0; i < 36; i++) { const a = (i + 0.5) / 36 * Math.PI * 2, R = cu.centerWindowR + 0.035; bolt(Math.cos(a) * R, Math.sin(a) * R); }
    else bolts.forEach((a, i) => { const b = bolts[(i + 1) % bolts.length], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.075)); for (let k = 0; k < n; k++) bolt(a[0] + (b[0] - a[0]) * (k + 0.5) / n, a[1] + (b[1] - a[1]) * (k + 0.5) / n); });
    if (!round) { // shutter crank above the window's widest edge
      const up = new THREE.Vector3(0, 1, 0), lx = up.dot(new THREE.Vector3(...w.ex)), ly = up.dot(new THREE.Vector3(...w.ey));
      const top = edges.map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).sort((p, q) => (q[0] * lx + q[1] * ly) - (p[0] * lx + p[1] * ly))[0], l = Math.hypot(lx, ly);
      const at = [top[0] + lx / l * 0.088, top[1] + ly / l * 0.088], a = rng.range(0, 6.28), arm = [at[0] + Math.cos(a) * 0.05, at[1] + Math.sin(a) * 0.05];
      kit.cyl([...at, 0.0], [...at, 0.03], 0.03, P.anodised, 24, LIGHTER, 0.026); kit.cyl([...at, 0.03], [...at, 0.05], 0.012, P.metal, 16);
      kit.cyl([...at, 0.045], [...arm, 0.05], 0.006, P.metal, 10); kit.cyl([...arm, 0.045], [...arm, 0.082], 0.0095, P.plastic, 16, BLACK);
      const side = [-ly / l, lx / l]; kit.box([at[0] + side[0] * 0.12, at[1] + side[1] * 0.12, 0.002], [0.08, 0.028, 0.002], P.white, [0, 0, Math.atan2(side[1], side[0])]);
    }
    kit.pop();
  }
  // ribs along the six corners, with a cable clipped to every second one
  for (let k = 0; k < 6; k++) {
    const a = cornerAngle(k), top = new THREE.Vector3(cx + Math.cos(a) * (cu.R0 - 0.02), cu.topY, cz + Math.sin(a) * (cu.R0 - 0.02)), bot = new THREE.Vector3(cx + Math.cos(a) * (cu.R1 - 0.02), cu.bottomY, cz + Math.sin(a) * (cu.R1 - 0.02));
    const dir = bot.clone().sub(top), len = dir.length(), mid = top.clone().add(bot).multiplyScalar(0.5), inward = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
    kit.frame(mid.toArray(), dir.toArray(), inward.toArray());
    kit.soft([0, 0, 0], [0.075, 0.05, len], P.anodised, 0.012, FRAME); kit.box([0, 0.027, 0], [0.03, 0.006, len * 0.94], P.anodised, null, LIGHTER);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) kit.cyl([s * 0.027, 0.024, (i / 8 - 0.5) * len * 0.88], [s * 0.027, 0.03, (i / 8 - 0.5) * len * 0.88], 0.0055, P.metal, 6);
    if (k % 2) for (const [x, col, r] of [[0.044, CREAM, 0.007], [0.058, C(0.05, 0.12, 0.4), 0.005]]) { kit.tube([[x, 0.012, -len / 2], [x + 0.004, 0.016, -len * 0.15], [x, 0.012, len * 0.2], [x, 0.012, len * 0.47]], r, P.cable, col, 8); for (const z of [-0.3, 0.05, 0.35]) kit.box([0.05, 0.012, z * len], [0.05, 0.022, 0.012], P.plastic, null, BLACK); }
    kit.pop();
  }
  // cable loom round the ceiling, just inside the corners
  const y = cu.topY - 0.03;
  for (let c = 0; c < 5; c++) {
    const pts = []; for (let i = 0; i <= 36; i++) { const a = 0.5 + i / 36 * 5.2; pts.push([cx + Math.cos(a) * (1.13 + c * 0.013 + 0.006 * Math.sin(i * 1.7 + c)), y - 0.012 * (c % 2) - 0.006 * Math.sin(i * 0.9 + c * 2), cz + Math.sin(a) * (1.13 + c * 0.013 + 0.006 * Math.sin(i * 1.7 + c))]); }
    kit.tube(pts, 0.0045 + 0.0012 * (c % 3), P.cable, [CREAM, C(0.05, 0.12, 0.4), BLACK, CREAM, C(0.16, 0.35, 0.18)][c], 7);
  }
  for (const a of [0.47, 5.73]) { kit.frame([cx + Math.cos(a) * 1.156, y, cz + Math.sin(a) * 1.156], [-Math.sin(a), 0, Math.cos(a)]); kit.soft([0, 0, 0], [0.13, 0.075, 0.11], P.anodised, 0.012, FRAME); kit.pop(); } // junction boxes at both ends
  for (let i = 0; i < 9; i++) { const a = 0.6 + i * 0.62; kit.frame([cx + Math.cos(a) * 1.156, y, cz + Math.sin(a) * 1.156], [-Math.sin(a), 0, Math.cos(a)]); kit.box([0, 0, 0], [0.09, 0.045, 0.016], P.plastic, null, BLACK); kit.pop(); }
  // ribbed air hose, plugged into the ceiling at both ends
  { const A = [cx + 0.64, cz + 0.56], B = [cx + 0.86, cz - 0.12], y0 = cu.topY; kit.sleeve([[A[0], y0 - 0.02, A[1]], [A[0] + 0.01, y0 - 0.10, A[1] - 0.02], [cx + 0.80, y0 - 0.17, cz + 0.24], [B[0], y0 - 0.10, B[1] + 0.03], [B[0], y0 - 0.02, B[1]]], (t) => 0.034 + 0.0035 * Math.sin(t * 270), P.plastic, CREAM, 18, 230);
    for (const [x, z] of [A, B]) { kit.cyl([x, y0 + 0.004, z], [x, y0 - 0.012, z], 0.062, P.anodised, 40, FRAME); kit.cyl([x, y0 - 0.012, z], [x, y0 - 0.044, z], 0.043, P.plastic, 36, BLACK); kit.torus([x, y0 - 0.040, z], 0.043, 0.004, P.metal, [0, 1, 0], null, 40); for (let i = 0; i < 6; i++) { const a = i * 1.0472; kit.cyl([x + Math.cos(a) * 0.052, y0 - 0.010, z + Math.sin(a) * 0.052], [x + Math.cos(a) * 0.052, y0 - 0.016, z + Math.sin(a) * 0.052], 0.0045, P.metal, 6); } } }
  // laptop on an arm beside the arm controls
  kit.frame([cx - 0.62, cu.topY - 0.24, cz + 0.62], [0.65, 0.15, -0.65]); laptop('lab1', 1.95); kit.pop();
  // camera with a 400 mm lens on a bracket, aimed down and out
  kit.frame([cx + 0.55, cu.topY - 0.35, cz - 0.55], [0.32, -0.86, -0.32]);
  camera(kit, P); lights.push([kit.M.clone(), [-0.05, 0.052, -0.032], C(1, 0.08, 0.05)]);
  kit.pop();
  kit.cyl([cx + 0.6, cu.topY, cz - 0.62], [cx + 0.6, cu.topY - 0.2, cz - 0.62], 0.012, P.metal, 14); kit.sphere([cx + 0.6, cu.topY - 0.2, cz - 0.62], 0.02, P.anodised, BLACK, 16); kit.cyl([cx + 0.6, cu.topY - 0.2, cz - 0.62], [cx + 0.56, cu.topY - 0.31, cz - 0.57], 0.01, P.metal, 14);
}

const cornerAngle = (k) => (k / 6) * Math.PI * 2 + Math.PI / 6; // as in stationDef

/** Camera body with grip, viewfinder hump and a long white lens; +z looks out of the lens. */
export function camera(kit, P) {
  kit.soft([0, 0, 0], [0.15, 0.1, 0.06], P.plastic, 0.016, BLACK); kit.soft([-0.062, -0.004, 0.022], [0.04, 0.1, 0.05], P.plastic, 0.016, RUBBER);
  kit.soft([0, 0.06, -0.002], [0.06, 0.04, 0.062], P.plastic, 0.013, BLACK); kit.box([0, 0.062, -0.036], [0.04, 0.025, 0.012], P.plastic, null, RUBBER);
  kit.box([0.01, -0.008, -0.0325], [0.075, 0.052, 0.004], P.glassDark); kit.cyl([-0.055, 0.05, 0.012], [-0.055, 0.058, 0.014], 0.009, P.metal, 16); kit.cyl([0.05, 0.05, 0], [0.05, 0.062, 0], 0.016, P.plastic, 20, BLACK);
  kit.cyl([0, 0, 0.028], [0, 0, 0.05], 0.036, P.metal, 32); kit.cyl([0, 0, 0.05], [0, 0, 0.12], 0.037, P.plastic, 32, CREAM); kit.cyl([0, 0, 0.12], [0, 0, 0.17], 0.043, P.plastic, 32, RUBBER);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; kit.box([Math.cos(a) * 0.0435, Math.sin(a) * 0.0435, 0.145], [0.004, 0.004, 0.042], P.plastic, [0, 0, a], BLACK); }
  kit.cyl([0, 0, 0.17], [0, 0, 0.25], 0.044, P.plastic, 36, CREAM, 0.058); kit.torus([0, 0, 0.252], 0.058, 0.0035, P.plastic, [0, 0, 1], C(0.5, 0.05, 0.04), 40);
  kit.cyl([0, 0, 0.25], [0, 0, 0.34], 0.061, P.plastic, 36, BLACK, 0.063); kit.cyl([0, 0, 0.338], [0, 0, 0.3405], 0.056, P.glassDark, 36);
  kit.tube([[-0.075, 0.03, 0], [-0.13, 0.0, -0.05], [-0.06, -0.09, -0.12], [0.06, -0.07, -0.13], [0.12, 0.01, -0.06], [0.075, 0.03, 0]], 0.005, P.fabric, C(0.08, 0.08, 0.09), 8);
}
