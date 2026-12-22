// Collision world for EVA: the outside of the pressurised modules as finite
// cylinders, plus the truss and large equipment as boxes. Same query API as
// StaticWorld (sphereContacts / nearestSurface) so the player code is shared.
import { MODULES } from '../scene/stationDef.js';

export class ExteriorWorld {
  constructor(extraBoxes = []) {
    this.cyl = MODULES.map((m) => ({ c: m.center, a: m.axis, r: m.hullR + 0.06, h: m.length / 2 + (m.kind === 'node' ? 0.3 : m.kind === 'crewlock' ? 0 : 0.15) }));
    // aft segment and visiting vehicle
    this.cyl.push({ c: [-24.8, 0, 0], a: [1, 0, 0], r: 2.1, h: 13.2 }, { c: [15.5, 0, 0], a: [1, 0, 0], r: 2.0, h: 3.7 });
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
    return res.dist <= maxR ? { dist: Math.max(0, res.dist), n: null } : { dist: Infinity, n: null };
  }
}
