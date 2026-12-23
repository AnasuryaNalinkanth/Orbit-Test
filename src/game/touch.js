// Fine contact for loose things. The simulation moves each one as a small ball; here its real outline (a few points on
// its surface) is tested against the triangles that are drawn, and against the outlines of the other loose things.
import * as THREE from 'three';
import { STRIDE, FLAG_KINEMATIC } from '../sim/physics.js';

const POINTS = 14, BOUNCE = 0.35, GRIP = 0.35, FAR = 90;
const v = new THREE.Vector3(), w = new THREE.Vector3(), r = new THREE.Vector3(), j = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), iq = new THREE.Quaternion(), qi = new THREE.Quaternion(), qj = new THREE.Quaternion();

/** The outline of an object: well spread points on it, its box, and its inner and outer radius, in its own frame. */
export function outline(object) {
  object.updateWorldMatrix(true, true); const inv = object.matrixWorld.clone().invert(), all = [], box = new THREE.Box3(), M = new THREE.Matrix4();
  object.traverse((o) => { const P = o.isMesh && o.geometry.attributes.position; if (!P?.array.length) return; M.multiplyMatrices(inv, o.matrixWorld); const step = Math.max(1, Math.floor(P.count / 1500)); for (let i = 0; i < P.count; i++) { const p = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(M); box.expandByPoint(p); if (i % step === 0) all.push(p); } });
  if (!all.length) return null; const pts = [all.reduce((a, b) => (b.lengthSq() > a.lengthSq() ? b : a))], d = all.map((p) => p.distanceTo(pts[0]));
  while (pts.length < POINTS && pts.length < all.length) { let k = 0; d.forEach((x, i) => { if (x > d[k]) k = i; }); if (d[k] < 0.004) break; pts.push(all[k]); all.forEach((p, i) => { d[i] = Math.min(d[i], p.distanceTo(all[k])); }); }
  const s = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()); return { pts, half: s.clone().multiplyScalar(0.5), mid, core: Math.max(0.004, Math.min(s.x, s.y, s.z) * 0.45), reach: Math.max(...pts.map((p) => p.length())) };
}

/** An impulse at r from the middle along n, for one body against something that does not give (or by share m). Returns its size. */
function bounce(d, o, r, n, mass, R, other = null) {
  const at = (k, out) => { out.set(d[k + 10], d[k + 11], d[k + 12]); return out; }, I = 0.4 * mass * R * R; j.copy(at(o, w)).cross(r); const vx = d[o + 3] + j.x - (other?.v.x ?? 0), vy = d[o + 4] + j.y - (other?.v.y ?? 0), vz = d[o + 5] + j.z - (other?.v.z ?? 0), vn = vx * n.x + vy * n.y + vz * n.z; if (vn >= 0) return 0;
  c.copy(r).cross(n); const k = 1 / mass + c.lengthSq() / I + (other?.k ?? 0), J = -(1 + (vn < -0.05 ? BOUNCE : 0)) * vn / k; let tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z; const tl = Math.hypot(tx, ty, tz) || 1, f = Math.min(GRIP * J, tl / k); // friction, never more than stops the slip
  const px = n.x * J - tx / tl * f, py = n.y * J - ty / tl * f, pz = n.z * J - tz / tl * f; d[o + 3] += px / mass; d[o + 4] += py / mass; d[o + 5] += pz / mass; c.copy(r).cross(j.set(px, py, pz)); d[o + 10] += c.x / I; d[o + 11] += c.y / I; d[o + 12] += c.z / I; return J;
}

export class Touch {
  /** items: { object, mass, liquid, shape? }; state: the shared body buffer. */
  constructor(items) { this.items = items; this.was = items.map(() => null); }
  /** Correct the state in place. changed(i) is told each body that was moved; hit({ i, j, impulse, p }) hears the knocks. */
  update(d, solid, held, changed, hit) {
    const near = [];
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i], s = it.shape, o = i * STRIDE; if (it.liquid || !s || Math.abs(d[o]) + Math.abs(d[o + 1]) + Math.abs(d[o + 2]) > FAR) { this.was[i] = null; continue; } near.push(i);
      const was = this.was[i], p = [d[o], d[o + 1], d[o + 2]], now = [...p, d[o + 6], d[o + 7], d[o + 8], d[o + 9]]; if (i === held || !solid) { this.was[i] = now; continue; }
      if (was && was.every((x, k) => Math.abs(x - now[k]) < 1e-5)) continue; let moved = false, top = 0, left = 0;
      if (was) { v.set(p[0] - was[0], p[1] - was[1], p[2] - was[2]); const l = v.length(); if (l > 1e-5 && l < 0.3) { v.divideScalar(l); const h = solid.raycast(was, v.toArray(), l + s.core); if (h) { const t = Math.max(0, h.t - s.core); for (let k = 0; k < 3; k++) p[k] = was[k] + v.getComponent(k) * Math.min(l, t); n.set(...h.n); r.copy(v).multiplyScalar(s.core); top = Math.max(top, bounce(d, o, r, n, it.mass, s.reach)); moved = true; } } } // never through a thin panel in one step
      if (solid.nearestSurface(p, s.reach).p) for (let go = 0; go < 3; go++) { // the outline: a line from the middle to each point must not cross anything
        let deep = 0.0004, best = null; q.set(d[o + 6], d[o + 7], d[o + 8], d[o + 9]); for (const a of s.pts) { r.copy(a).applyQuaternion(q); const l = r.length(); if (l < 1e-4) continue; v.copy(r).divideScalar(l); const h = solid.raycast(p, [v.x, v.y, v.z], l); if (!h) continue; const e = (l - h.t) * -(v.x * h.n[0] + v.y * h.n[1] + v.z * h.n[2]); if (e > deep) { deep = e; best = [h.n, r.clone()]; } }
        left = best ? deep : 0; if (!best) break; n.set(...best[0]); for (let k = 0; k < 3; k++) p[k] += n.getComponent(k) * deep; top = Math.max(top, bounce(d, o, best[1], n, it.mass, s.reach)); moved = true;
      }
      if (left > 0.003 && was && !was.wedged) { for (let k = 0; k < 3; k++) { p[k] = was[k]; d[o + 3 + k] *= -0.4; d[o + 10 + k] *= -0.4; } d.set(was.slice(3), o + 6); left = 0; } // a corner spun into a gap: back to where it was clear, turning the other way
      if (moved) { d.set(p, o); changed(i); if (top > 0.002) hit({ i, j: -1, impulse: top, p: [...p] }); } this.was[i] = [d[o], d[o + 1], d[o + 2], d[o + 6], d[o + 7], d[o + 8], d[o + 9]]; this.was[i].wedged = left > 0.003;
    }
    // loose things against each other: a point of one inside the box of the other
    for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
      const i = near[a], k = near[b], A = this.items[i], B = this.items[k], o = i * STRIDE, u = k * STRIDE, R = A.shape.reach + B.shape.reach, dx = d[o] - d[u], dy = d[o + 1] - d[u + 1], dz = d[o + 2] - d[u + 2]; if (dx * dx + dy * dy + dz * dz > R * R) continue;
      qi.set(d[o + 6], d[o + 7], d[o + 8], d[o + 9]); qj.set(d[u + 6], d[u + 7], d[u + 8], d[u + 9]); let deep = 0.0006, best = null;
      for (const [X, x, qx, Y, y, qy, sign] of [[A, o, qi, B, u, qj, 1], [B, u, qj, A, o, qi, -1]]) { iq.copy(qy).invert(); for (const pt of X.shape.pts) { v.copy(pt).applyQuaternion(qx); const wx = v.x + d[x], wy = v.y + d[x + 1], wz = v.z + d[x + 2]; w.set(wx - d[y], wy - d[y + 1], wz - d[y + 2]).applyQuaternion(iq).sub(Y.shape.mid); let e = Infinity, ax = 0; for (let m = 0; m < 3; m++) { const g = Y.shape.half.getComponent(m) - Math.abs(w.getComponent(m)); if (g < e) { e = g; ax = m; } } if (e > deep) { deep = e; n.set(0, 0, 0).setComponent(ax, Math.sign(w.getComponent(ax)) || 1).applyQuaternion(qy).multiplyScalar(sign); best = { n: n.clone(), at: [wx, wy, wz] }; } } }
      if (!best) continue; const fa = i === held || d[o + 15] & FLAG_KINEMATIC, fb = k === held || d[u + 15] & FLAG_KINEMATIC, ma = fa ? 0 : 1 / A.mass, mb = fb ? 0 : 1 / B.mass; if (!(ma + mb)) continue; deep = Math.min(deep, 0.02); // apart by degrees, not with a jump
      const N = best.n, ra = new THREE.Vector3(best.at[0] - d[o], best.at[1] - d[o + 1], best.at[2] - d[o + 2]), rb = new THREE.Vector3(best.at[0] - d[u], best.at[1] - d[u + 1], best.at[2] - d[u + 2]);
      const vel = (y, rr) => new THREE.Vector3(d[y + 10], d[y + 11], d[y + 12]).cross(rr).add(new THREE.Vector3(d[y + 3], d[y + 4], d[y + 5])), give = (S, m, rr) => (m ? m + new THREE.Vector3().copy(rr).cross(N).lengthSq() / (0.4 * S.mass * S.shape.reach ** 2) : 0), va = vel(o, ra), vb = vel(u, rb); let J = 0;
      if (ma) { J = bounce(d, o, ra, N, A.mass, A.shape.reach, { v: vb, k: give(B, mb, rb) }); for (let m = 0; m < 3; m++) d[o + m] += N.getComponent(m) * deep * ma / (ma + mb); changed(i); }
      if (mb) { const back = N.clone().negate(); J = Math.max(J, bounce(d, u, rb, back, B.mass, B.shape.reach, { v: va, k: give(A, ma, ra) })); for (let m = 0; m < 3; m++) d[u + m] -= N.getComponent(m) * deep * mb / (ma + mb); changed(k); }
      if (J > 0.002) hit({ i, j: k, impulse: J, p: best.at });
    }
  }
}
