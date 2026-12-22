// Four heavy units loose in a room, with no graphics in it: slow to start, slow to stop. Metres, kilograms, seconds.
export const MASS = 95, DEV = 82, R = 0.25, PULL = 0.62, CATCH = 0.45, GUIDE = 0.85;
const sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), add = (a, b, k = 1) => a.forEach((v, i) => { a[i] = v + b[i] * k; });

export class Units {
  /** room: { min, max } for a unit's centre. homes: where each frame on the wall is. */
  constructor(room, homes) { this.room = room; this.homes = homes; this.list = homes.map((h, i) => ({ id: i, p: h.slice(), v: [0, 0, 0], w: [0, 0, 0], loose: false, tied: null })); this.held = null; this.events = []; }
  /** The jolt: all four drift out of their frames. */
  shake() { const d = [[0.10, 0.03, -0.035], [0.085, -0.02, 0.05], [-0.095, 0.035, 0.03], [-0.08, -0.03, -0.045]]; this.list.forEach((u, i) => { if (u.tied !== null) return; u.loose = true; u.v = d[i % 4].slice(); u.w = [0.16 - 0.09 * i, 0.12 + 0.05 * (i % 2), 0.06 * i - 0.1]; }); }
  free(home) { return !this.list.some((u) => u.tied === home || (!u.loose && u.tied === null && u.id === home)); }
  /** The empty frame that a held unit could be tied to now, or -1: close enough and slow enough. */
  frame(u = this.held) { if (!u) return -1; let best = -1, bd = CATCH; this.homes.forEach((h, i) => { const d = len(sub(h, u.p)); if (d < bd && this.free(i)) { bd = d; best = i; } }); return best; }
  /** Where his arms steer a held unit: ahead of him, or into an empty frame once one is near. */
  aim(want) { let h = null, bd = GUIDE; this.homes.forEach((q, i) => { const d = len(sub(q, want)); if (d < bd && this.free(i)) { bd = d; h = q; } }); return h ?? want; }
  slow(u = this.held) { return !!u && len(u.v) < 0.30; }
  grab(u) { if (u.loose && !this.held) { this.held = u; return true; } return false; }
  drop() { const u = this.held; this.held = null; return u; }
  tie(i) { const u = this.held; if (!u || i < 0) return false; u.tied = i; u.loose = false; u.v = [0, 0, 0]; u.w = [0, 0, 0]; this.held = null; return true; }

  /** pull: which way everything falls, in m/s², while the station is being slowed down. want: where the held unit should be. dev: { p, v } his body, pushed back by what he pulls. */
  step(dt, want, dev, pull = null) {
    for (const u of this.list) {
      if (!u.loose) { if (u.tied !== null) { const h = this.homes[u.tied]; add(u.p, sub(h, u.p), 1 - Math.exp(-dt * 6)); } continue; }
      if (pull) add(u.v, pull, dt);
      if (u === this.held && want) { // he can only pull so hard: about 60 newtons
        const a = sub(want, u.p).map((d, i) => d * 2.2 - (u.v[i] - (dev?.v[i] ?? 0)) * 2.4), l = len(a), k = l > PULL ? PULL / l : 1; add(u.v, a, k * dt); if (dev) add(dev.v, a, -k * dt * (MASS / DEV) * 0.55); u.w = u.w.map((x) => x * Math.exp(-dt * 1.6)); if (l > 0 && len(sub(want, u.p)) > 1.6) { this.held = null; this.events.push({ type: 'slip', u }); }
        if (dev) { const d = sub(dev.p, u.p), l = len(d); if (l < 0.60 && l > 1e-4) { const n = d.map((x) => x / l), vn = n.reduce((s, x, i) => s + x * (dev.v[i] - u.v[i]), 0); add(dev.v, n, Math.max(0, -vn) * Math.min(1, dt * 12) + (0.60 - l) * 3 * dt); } } // his arms keep it off his chest
      } else if (dev) { const d = sub(u.p, dev.p), l = len(d), m = R + 0.20; if (l < m && l > 1e-4) { const n = d.map((x) => x / l), vn = n.reduce((s, x, i) => s + x * (u.v[i] - dev.v[i]), 0); if (vn < 0) { const j = -(1.15 * vn) / (1 / MASS + 1 / DEV); add(u.v, n, j / MASS); add(dev.v, n, -j / DEV); this.events.push({ type: 'knock', u, hard: -vn * 0.6, dev: -vn }); } add(u.p, n, (m - l) * 0.5); } }
      add(u.p, u.v, dt);
      for (let i = 0; i < 3; i++) { const lo = this.room.min[i], hi = this.room.max[i], out = u.p[i] < lo ? lo : u.p[i] > hi ? hi : null; if (out !== null) { u.p[i] = out; const hard = Math.abs(u.v[i]); u.v[i] *= -0.38; if (hard > 0.03) { u.w = u.w.map((x, k) => x * 0.7 + (k === i ? 0 : 0.25 * hard)); this.events.push({ type: 'knock', u, hard }); } } }
    }
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) { const a = this.list[i], b = this.list[j]; if (!a.loose && !b.loose) continue; const d = sub(b.p, a.p), l = len(d), m = R * 1.9; if (l >= m || l < 1e-4) continue; const n = d.map((x) => x / l), vn = n.reduce((s, x, k) => s + x * (b.v[k] - a.v[k]), 0), ka = a.loose ? 1 : 0, kb = b.loose ? 1 : 0; if (vn < 0) { const J = -1.35 * vn / (ka + kb); add(a.v, n, -J * ka); add(b.v, n, J * kb); if (-vn > 0.03) this.events.push({ type: 'knock', u: b, hard: -vn }); } add(a.p, n, -(m - l) * ka / (ka + kb)); add(b.p, n, (m - l) * kb / (ka + kb)); }
  }
}
