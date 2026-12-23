// Collision world for EVA: the outside of the pressurised modules as finite
// cylinders, plus the truss and large equipment as boxes. Same query API as
// StaticWorld (sphereContacts / nearestSurface) so the player code is shared.
import { MODULES } from '../scene/stationDef.js';

export class ExteriorWorld {
  constructor(extraBoxes = []) { // axis-aligned boxes: truss, boom, equipment
    this.cyl = MODULES.map((m) => ({ c: m.center, a: m.axis, r: m.hullR + 0.06, h: m.length / 2 + (m.kind === 'node' ? 0.3 : 0.15) }));
    // aft segment and visiting vehicle
    this.cyl.push({ c: [-24.8, 0, 0], a: [1, 0, 0], r: 2.1, h: 13.2 }, ...[[11.8, 13.1, 1.16], [13.1, 14.2, 0.98], [14.2, 14.9, 1.42], [14.9, 15.6, 1.72], [15.6, 19.2, 2.0]].map(([a, b, r]) => ({ c: [(a + b) / 2, 0, 0], a: [1, 0, 0], r, h: (b - a) / 2 })));
    this.boxes = extraBoxes; // axis-aligned {min,max}
  }
  _closest(p, res) {
    let best = Infinity;
    for (const c of this.cyl) {
      const d = [p[0] - c.c[0], p[1] - c.c[1], p[2] - c.c[2]];
      const t = d[0] * c.a[0] + d[1] * c.a[1] + d[2] * c.a[2];
      const rv = [d[0] - t * c.a[0], d[1] - t * c.a[1], d[2] - t * c.a[2]];
      const rl = Math.hypot(...rv) || 1e-6;
      const ct = Math.max(-c.h, Math.min(c.h, t));
      const insideR = rl < c.r, insideT = Math.abs(t) < c.h;
      let q;
      if (insideR && insideT) { // inside: push out through the nearest face (side or cap)
        const ds = c.r - rl, dc = c.h - Math.abs(t);
        q = ds < dc ? rv.map((v, k) => c.c[k] + t * c.a[k] + (v / rl) * c.r) : rv.map((v, k) => c.c[k] + Math.sign(t) * c.h * c.a[k] + v);
      } else {
        const rr = Math.min(rl, c.r);
        q = rv.map((v, k) => c.c[k] + ct * c.a[k] + (v / rl) * rr);
      }
      const dist = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const sd = insideR && insideT ? -dist : dist;
      if (sd < best) { best = sd; res.q = q; res.inside = insideR && insideT; }
    }
    for (const b of this.boxes) {
      const q = [0, 1, 2].map((k) => Math.max(b.min[k], Math.min(b.max[k], p[k])));
      const dist = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (dist < best) { best = dist; res.q = q; res.inside = false; }
    }
    res.dist = best;
    return res;
  }
  sphereContacts(p, r, out = []) {
    out.length = 0;
    const res = this._closest(p, {});
    if (res.dist < r) {
      let n = [p[0] - res.q[0], p[1] - res.q[1], p[2] - res.q[2]];
      const l = Math.hypot(...n) || 1;
      n = n.map((v) => (res.inside ? -v : v) / l);
      out.push({ n, depth: r - res.dist });
    }
    return out;
  }
  nearestSurface(p, maxR) {
    const res = this._closest(p, {});
    return res.dist <= maxR ? { dist: Math.max(0, res.dist), n: this._normal(p, res) } : { dist: Infinity, n: null };
  }
  _normal(p, res) { const n = [p[0] - res.q[0], p[1] - res.q[1], p[2] - res.q[2]], l = Math.hypot(...n) || 1; return n.map((v) => (res.inside ? -v : v) / l); }
  /** Sphere tracing: step by the distance to the nearest surface. */
  raycast(o, d, maxT = 50) {
    for (let t = 0, i = 0; t < maxT && i < 64; i++) {
      const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], res = this._closest(p, {});
      if (res.dist < 0.003) return i === 0 ? null : { t, n: this._normal(p.map((v, k) => v - d[k] * 0.01), this._closest(p.map((v, k) => v - d[k] * 0.01), {})) };
      t += Math.max(res.dist, 0.002);
    }
    return null;
  }
}
