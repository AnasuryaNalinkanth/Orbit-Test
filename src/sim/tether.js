// A safety tether: a hard limit on how far you can drift, and a light rope to look at.

/** Keep pos within `length` of the anchor; takes away outward speed with a small spring back. Returns the jerk (m/s). */
export function tetherLimit(pos, vel, anchor, length) {
  const d = [pos.x - anchor[0], pos.y - anchor[1], pos.z - anchor[2]], l = Math.hypot(...d);
  if (l <= length) return 0;
  const n = d.map((v) => v / l), vn = vel.x * n[0] + vel.y * n[1] + vel.z * n[2], over = l - length;
  pos.x -= n[0] * over; pos.y -= n[1] * over; pos.z -= n[2] * over;
  if (vn <= 0) return 0;
  const J = vn * 1.25; vel.x -= n[0] * J; vel.y -= n[1] * J; vel.z -= n[2] * J;
  return vn;
}

/** Weightless rope between two moving ends (Verlet points with fixed spacing). Slack forms lazy curves. */
export class Rope {
  constructor(n = 28, length = 4) { this.n = n; this.length = length; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.fresh = true; }
  reset(a, b) {
    for (let i = 0; i < this.n; i++) { const t = i / (this.n - 1), s = Math.sin(t * Math.PI) * 0.15; for (let k = 0; k < 3; k++) this.p[i * 3 + k] = this.q[i * 3 + k] = a[k] + (b[k] - a[k]) * t + s * (k === 1 ? 1 : 0.4); }
    this.fresh = false;
  }
  /** slack: rope length actually paid out (never shorter than the gap between the ends). */
  step(dt, a, b, length = this.length) {
    if (this.fresh) this.reset(a, b);
    const { p, q, n } = this, gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), rest = Math.max(length, gap) / (n - 1), damp = Math.exp(-dt * 1.2);
    for (let i = 3; i < (n - 1) * 3; i++) { const v = (p[i] - q[i]) * damp; q[i] = p[i]; p[i] += v; }
    for (let it = 0; it < 14; it++) {
      // stiffness: each point leans towards the middle of its neighbours, momentum kept (p and q move together)
      for (let span = 1; span <= 3; span += 2) for (let i = span; i < n - span; i++) for (let k = 0; k < 3; k++) {
        const o = i * 3 + k, m = ((p[o - span * 3] + p[o + span * 3]) / 2 - p[o]) * 0.25; p[o] += m; q[o] += m;
      }
      for (let k = 0; k < 3; k++) { p[k] = a[k]; p[(n - 1) * 3 + k] = b[k]; }
      for (let i = 0; i < n - 1; i++) {
        const o = i * 3, dx = p[o + 3] - p[o], dy = p[o + 4] - p[o + 1], dz = p[o + 5] - p[o + 2], l = Math.hypot(dx, dy, dz) || 1e-6, c = ((l - rest) / l) * (l > rest ? 0.5 : 0.05); // resists pulling, hardly pushing
        const wa = i === 0 ? 0 : i === n - 2 ? 2 : 1, wb = i === n - 2 ? 0 : i === 0 ? 2 : 1;
        p[o] += dx * c * wa; p[o + 1] += dy * c * wa; p[o + 2] += dz * c * wa; p[o + 3] -= dx * c * wb; p[o + 4] -= dy * c * wb; p[o + 5] -= dz * c * wb;
      }
    }
    for (let k = 0; k < 3; k++) { p[k] = a[k]; p[(n - 1) * 3 + k] = b[k]; }
  }
}
