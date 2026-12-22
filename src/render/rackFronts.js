// Solid rack fronts. The painted rack wall also records where it drew each drawer, handle, socket,
// switch, latch and buckle (src/scene/rackParts.json, millimetres from the top left of an 8.4 m x 2.1 m
// sheet). Here drawers are pulled forward by a few centimetres and the parts become real geometry on top.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG } from '../core/rng.js';
import { MATERIAL_TILING, ATLAS_PAD } from '../scene/geometry.js';
import { surfacePoint } from '../scene/stationDef.js';
import PARTS from '../scene/rackParts.json' with { type: 'json' };

const SHEET_W = 8.4, SHEET_H = 2.1;

const inside = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const bounds = (poly) => [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1]))];

/** Part shapes in metres; +z points out of the rack. */
function shapes() {
  const at = (g, x, y, z) => g.translate(x, y, z), up = (g) => g.rotateX(Math.PI / 2); // cylinders point along z
  const cyl = (r1, r2, h, n, open = false) => up(new THREE.CylinderGeometry(r1, r2, h, n, 1, open));
  const bore = () => { // the inside wall of a socket, facing its axis
    const g = cyl(0.8, 0.8, 0.012, 20, true), nor = g.attributes.normal.array, ix = g.index.array;
    for (let i = 0; i < nor.length; i++) nor[i] *= -1;
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
    return g;
  };
  const merge = (...list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  const bar = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.06, 0], [0, -0.06, 0.018], [0, -0.05, 0.027], [0, 0.05, 0.027], [0, 0.06, 0.018], [0, 0.06, 0]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2), 20, 0.005, 8);
  return {
    handle: merge(bar, at(cyl(0.010, 0.011, 0.004, 14), 0, -0.06, 0.002), at(cyl(0.010, 0.011, 0.004, 14), 0, 0.06, 0.002)),
    // sockets are unit radius in x and y, scaled per instance
    socket: merge(at(cyl(1, 1, 0.014, 20, true), 0, 0, 0.007), at(new THREE.RingGeometry(0.8, 1, 20), 0, 0, 0.014), at(bore(), 0, 0, 0.008), at(new THREE.RingGeometry(1, 1.18, 20), 0, 0, 0.0025)),
    cap: merge(at(cyl(1.0, 1.05, 0.017, 20), 0, 0, 0.0085), at(cyl(0.72, 0.95, 0.004, 20), 0, 0, 0.019)),
    toggle: merge(at(cyl(0.0062, 0.0075, 0.005, 12), 0, 0, 0.0025), at(cyl(0.0034, 0.0022, 0.017, 8), 0, 0, 0.0085).rotateX(-0.42), at(new THREE.BoxGeometry(0.0025, 0.034, 0.015), -0.0115, 0, 0.0075), at(new THREE.BoxGeometry(0.0025, 0.034, 0.015), 0.0115, 0, 0.0075)),
    latch: merge(at(cyl(0.0135, 0.015, 0.006, 20), 0, 0, 0.003), at(new THREE.BoxGeometry(0.023, 0.006, 0.008), 0, 0, 0.0095)),
    buckle: merge(at(new THREE.BoxGeometry(0.038, 0.028, 0.009), 0, 0, 0.0045), at(new THREE.BoxGeometry(0.026, 0.010, 0.004), 0, 0, 0.011)),
  };
}

/** @returns { root, sockets } with sockets: [{ module, p, n, up }] for plugging in cables */
export function buildRackFronts(station, built, mats, seed = 77) {
  const rng = new RNG(seed), root = new THREE.Group(), geo = shapes(), sockets = [];
  root.name = 'rack fronts';
  const P = mats.props, material = { handle: P.metal, socket: P.metal, cap: P.plastic, toggle: P.metal, latch: P.metal, buckle: P.plastic };
  const instances = new Map(), slabs = new Map(); // keyed by module
  const { atlas, density } = built;
  for (const { surface: s, chart } of built.meshes) {
    if (s.mat !== 'rackwall' && s.mat !== 'overhead') continue;
    const turn = s.mat === 'rackwall' && s.ey[1] < 0 ? -1 : 1, ov = MATERIAL_TILING[s.mat].ov;
    const [x0, y0, x1, y1] = bounds(s.outer), holes = s.holes.map(bounds);
    const clear = (a, b, c, d, m) => a > x0 + m && b > y0 + m && c < x1 - m && d < y1 - m && holes.every((h) => c < h[0] - m || a > h[2] + m || d < h[1] - m || b > h[3] + m);
    const ex = new THREE.Vector3(...s.ex).multiplyScalar(turn), ey = new THREE.Vector3(...s.ey).multiplyScalar(turn), n = new THREE.Vector3(...s.n);
    const spot = (q, z) => new THREE.Vector3(...surfacePoint(s, q)).addScaledVector(n, z);
    const uv = ([x, y]) => [turn * x / SHEET_W, turn * y / SHEET_H + ov];
    const uv1 = ([x, y]) => [(chart.x + ATLAS_PAD + (x - chart.x0) * density) / atlas.width, (chart.y + ATLAS_PAD + (y - chart.y0) * density) / atlas.height];
    for (let k = -2; k <= 2; k++) for (let m = -2; m <= 2; m++) {
      const place = (x, y) => [turn * (x / 1000 + k * SHEET_W), turn * ((1 - y / 1000 / SHEET_H) - ov + m) * SHEET_H];
      let raised = null; // the drawer most recently placed, which carries the parts that follow it
      for (const q of PARTS) {
        const c = place(q.x, q.y);
        if (q.type === 'face') {
          raised = null;
          const d = place(q.x + q.w, q.y + q.h), a = [Math.min(c[0], d[0]), Math.min(c[1], d[1])], b = [Math.max(c[0], d[0]), Math.max(c[1], d[1])];
          if (!clear(...a, ...b, 0.004)) continue;
          const z = q.kind === 'cloth' ? rng.range(0.018, 0.045) : rng.chance(0.55) ? rng.range(0.008, 0.03) : 0;
          raised = { a, b, z };
          if (!z) continue;
          const list = slabs.get(s.module) ?? slabs.set(s.module, { pos: [], nor: [], uv: [], uv1: [] }).get(s.module);
          const quad = (pts, zs, normal, flip) => {
            const ids = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
            for (const i of ids) { list.pos.push(...spot(pts[i], zs[i])); list.nor.push(...normal); list.uv.push(...uv(pts[i])); list.uv1.push(...uv1(pts[i])); }
          };
          const e = 0.004, soft = q.kind === 'cloth' ? 0.02 : e; // front edge drawn in slightly, like a bevel
          const base = [a, [b[0], a[1]], b, [a[0], b[1]]], front = [[a[0] + soft, a[1] + soft], [b[0] - soft, a[1] + soft], [b[0] - soft, b[1] - soft], [a[0] + soft, b[1] - soft]];
          quad(front, [z, z, z, z], n.toArray(), false);
          const X = new THREE.Vector3(...s.ex), Y = new THREE.Vector3(...s.ey), side = [Y.clone().negate(), X.clone(), Y.clone(), X.clone().negate()];
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4, N = side[i].multiplyScalar(z).addScaledVector(n, soft).normalize();
            quad([base[i], base[j], front[j], front[i]], [0, 0, z, z], N.toArray(), false);
          }
          continue;
        }
        const margin = 0.02;
        if (!clear(c[0], c[1], c[0], c[1], margin) || !inside(s.outer, ...c)) continue;
        const on = raised && c[0] > raised.a[0] && c[0] < raised.b[0] && c[1] > raised.a[1] && c[1] < raised.b[1] ? raised.z : 0;
        const p = spot(c, on), M = new THREE.Matrix4().makeBasis(ex, ey, n).setPosition(p);
        if (q.type === 'toggle' && q.up > 0) M.multiply(new THREE.Matrix4().makeRotationZ(Math.PI)); // painted y runs downwards
        if (q.type === 'latch') M.multiply(new THREE.Matrix4().makeRotationZ(rng.chance(0.85) ? 0 : rng.range(0.3, 1.5)));
        if (q.r) M.multiply(new THREE.Matrix4().makeScale(q.r / 1000, q.r / 1000, 1));
        const key = s.module + ':' + q.type;
        (instances.get(key) ?? instances.set(key, []).get(key)).push(M);
        if (q.type === 'socket') sockets.push({ module: s.module, p, n: n.clone(), up: ey.clone(), right: ex.clone(), r: q.r / 1000 });
      }
    }
  }
  for (const [key, list] of instances) {
    const type = key.split(':')[1], mesh = new THREE.InstancedMesh(geo[type], material[type], list.length);
    if (material[type].vertexColors && !geo[type].attributes.color) {
      const base = material[type].userData.base ?? new THREE.Color(1, 1, 1), n = geo[type].attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([base.r, base.g, base.b], i * 3);
      geo[type].setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    list.forEach((M, i) => mesh.setMatrixAt(i, M));
    mesh.computeBoundingSphere(); mesh.castShadow = type === 'handle'; mesh.receiveShadow = true; mesh.name = key;
    root.add(mesh);
  }
  for (const [module, d] of slabs) {
    const g = new THREE.BufferGeometry();
    for (const [name, size, key] of [['position', 3, 'pos'], ['normal', 3, 'nor'], ['uv', 2, 'uv'], ['uv1', 2, 'uv1']]) g.setAttribute(name, new THREE.Float32BufferAttribute(d[key], size));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mats.surfaces.rackwall);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = module + ':drawers';
    root.add(mesh);
  }
  return { root, sockets };
}
