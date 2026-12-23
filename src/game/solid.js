// What the body can touch: the very triangles that are drawn, not the rough boxes the player's movement uses.
// Each part is a tree of boxes over triangles (packed by bvhWorker.js) and may move, e.g. a hatch door.
import * as THREE from 'three';
import { buildBVH } from '../render/bvh.js';
import { packTree } from '../render/bvhPack.js';

const stack = new Int32Array(128), a = new THREE.Vector3(), b = new THREE.Vector3(), M = new THREE.Matrix4();

export class Solid {
  constructor() { this.parts = []; }
  /** T: triangles, N: nodes, four floats per texel as the ray tracer keeps them. object: whose frame they are in (null: the world's). on(): is it there now? */
  add(T, N, object = null, on = null) { const p = { T, N, object, on }; this.parts.push(p); return p; }
  /** Small sets of triangles, built at once. object: its meshes are taken in its own frame, so it may move. */
  addMeshes(root, { moving = false, on = null, skip = () => false } = {}) {
    root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert(), list = [], v = new THREE.Vector3(), I = new THREE.Matrix4(), corners = (g) => g.index ? g.index.count : g.attributes.position.count; let n = 0, k = 0;
    root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !skip(o)) { list.push(o); n += corners(o.geometry) * (o.isInstancedMesh ? o.count : 1); } }); if (!n) return null; const tri = new Float32Array(n * 3); // sized once: growing lists cost several times the memory
    for (const o of list) { const g = o.geometry, P = g.attributes.position, c = corners(g); for (let q = 0; q < (o.isInstancedMesh ? o.count : 1); q++) { M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, I); M.multiply(I); } if (moving) M.premultiply(inv); for (let i = 0; i < c; i++, k += 3) v.fromBufferAttribute(P, g.index ? g.index.getX(i) : i).applyMatrix4(M).toArray(tri, k); } }
    const t = packTree(buildBVH(tri), tri); return this.add(t.T, t.N, moving ? root : null, on);
  }
  /** First surface along a ray: { t, n } with n facing back along it, or null. o and d are arrays, d of length 1. */
  raycast(o, d, far = 50) {
    let best = null;
    for (const p of this.parts) {
      if (p.on && !p.on()) continue; let ox = o[0], oy = o[1], oz = o[2], dx = d[0], dy = d[1], dz = d[2];
      if (p.object) { M.copy(p.object.matrixWorld).invert(); a.set(ox, oy, oz).applyMatrix4(M); b.set(dx, dy, dz).transformDirection(M); [ox, oy, oz, dx, dy, dz] = [a.x, a.y, a.z, b.x, b.y, b.z]; }
      const h = ray(p.T, p.N, ox, oy, oz, dx, dy, dz, far); if (!h) continue; far = h.t; best = h; if (p.object) { a.set(...h.n).transformDirection(p.object.matrixWorld); best.n = [a.x, a.y, a.z]; }
    }
    return best;
  }
  /** Nearest surface within r of p: { dist, p, n } with n pointing from the surface towards p; dist is Infinity if there is none. */
  nearestSurface(p, r) {
    const best = { dist: Infinity, p: null, n: null }; let lim = r;
    for (const s of this.parts) {
      if (s.on && !s.on()) continue; let q = p; if (s.object) { M.copy(s.object.matrixWorld).invert(); q = a.set(...p).applyMatrix4(M).toArray(); }
      const h = nearest(s.T, s.N, q[0], q[1], q[2], lim); if (!h) continue; lim = h.dist; best.dist = h.dist; best.p = s.object ? a.set(...h.p).applyMatrix4(s.object.matrixWorld).toArray() : h.p;
    }
    if (best.p) { const l = best.dist || 1; best.n = p.map((v, k) => (v - best.p[k]) / l); } return best;
  }
}

function ray(T, N, ox, oy, oz, dx, dy, dz, far) {
  const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, hit = -1, t1 = far; stack[sp++] = 0;
  while (sp) {
    const k = stack[--sp] * 8, x0 = (N[k] - ox) * ix, x1 = (N[k + 4] - ox) * ix, y0 = (N[k + 1] - oy) * iy, y1 = (N[k + 5] - oy) * iy, z0 = (N[k + 2] - oz) * iz, z1 = (N[k + 6] - oz) * iz;
    const lo = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), hi = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), t1); if (lo > hi) continue;
    const c = N[k + 7], s = N[k + 3]; if (!c) { if (sp < 126) { stack[sp++] = s; stack[sp++] = s + 1; } continue; }
    for (let i = s; i < s + c; i++) {
      const q = i * 12, e1x = T[q + 4], e1y = T[q + 5], e1z = T[q + 6], e2x = T[q + 8], e2y = T[q + 9], e2z = T[q + 10], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue;
      const sx = ox - T[q], sy = oy - T[q + 1], sz = oz - T[q + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 1e-5 && t < t1) { t1 = t; hit = q; }
    }
  }
  if (hit < 0) return null; const e1x = T[hit + 4], e1y = T[hit + 5], e1z = T[hit + 6], e2x = T[hit + 8], e2y = T[hit + 9], e2z = T[hit + 10]; let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.hypot(nx, ny, nz) * (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1) || 1; return { t: t1, n: [nx / l, ny / l, nz / l] };
}
const tri = new THREE.Triangle(), P = new THREE.Vector3(), Q = new THREE.Vector3();
function nearest(T, N, x, y, z, r) {
  let sp = 0, d2 = r * r, found = null; stack[sp++] = 0; P.set(x, y, z);
  while (sp) {
    const k = stack[--sp] * 8, ax = Math.max(N[k] - x, 0, x - N[k + 4]), ay = Math.max(N[k + 1] - y, 0, y - N[k + 5]), az = Math.max(N[k + 2] - z, 0, z - N[k + 6]); if (ax * ax + ay * ay + az * az >= d2) continue;
    const c = N[k + 7], s = N[k + 3]; if (!c) { if (sp < 126) { stack[sp++] = s; stack[sp++] = s + 1; } continue; }
    for (let i = s; i < s + c; i++) { const q = i * 12, e1x = T[q + 4], e1y = T[q + 5], e1z = T[q + 6], e2x = T[q + 8], e2y = T[q + 9], e2z = T[q + 10], nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, off = nx * (x - T[q]) + ny * (y - T[q + 1]) + nz * (z - T[q + 2]); if (off * off > d2 * (nx * nx + ny * ny + nz * nz) * 1.000001) continue; /* its plane is already too far */ tri.a.set(T[q], T[q + 1], T[q + 2]); tri.b.set(T[q + 4], T[q + 5], T[q + 6]).add(tri.a); tri.c.set(T[q + 8], T[q + 9], T[q + 10]).add(tri.a); tri.closestPointToPoint(P, Q); const d = Q.distanceToSquared(P); if (d < d2) { d2 = d; found = [Q.x, Q.y, Q.z]; } }
  }
  return found && { dist: Math.sqrt(d2), p: found };
}
