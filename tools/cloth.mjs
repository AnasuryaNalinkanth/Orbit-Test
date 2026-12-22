// Offline cloth: takes a smooth sculpted surface, gives it more fabric than the shape needs, and lets it
// buckle. Position-based relaxation (Macklin and Mueller's XPBD in the limit of still cloth): every edge wants
// its grown length, pairs of triangles resist folding, and a leash keeps the cloth near the body.
// Folds then land where real ones do: between seams, inside bends, where there is slack.
const { sqrt, max, min, hypot } = Math;

function edges(tri, n) {
  const m = new Map(), E = [], B = [];
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = tri[i + k], b = tri[i + (k + 1) % 3], c = tri[i + (k + 2) % 3], key = min(a, b) * n + max(a, b), o = m.get(key);
    if (o === undefined) { m.set(key, c); E.push(a, b); } else B.push(o, c);
  }
  return { E, B };
}
function split({ pos, tri }) {
  const mid = new Map(), out = [], p = pos.slice(), n = pos.length;
  const at = (a, b) => { const k = min(a, b) * n + max(a, b); let i = mid.get(k); if (i === undefined) { i = p.length; p.push([0, 1, 2].map((q) => (pos[a][q] + pos[b][q]) / 2)); mid.set(k, i); } return i; };
  for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]], ab = at(a, b), bc = at(b, c), ca = at(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
  return { pos: p, tri: out, mid, n };
}
/**
 * mesh: { pos: [[x,y,z]], tri }   settle(p): puts a point back on the smooth surface   normal(p): its outward normal
 * grow(p): { all, along, axis }   extra fabric in every direction, and extra along an axis (0.1 = 10%)
 * pin(p): 1 where the cloth is sewn or bonded down   lo(p), hi(p): how far it may sink or lift, in metres
 * seed(p): -1..1, where the first big folds start; without it they start from noise
 * broad: smoothing passes while the first folds form; more gives wider, softer folds
 * bend: 0..1 stiffness against folding   steps: passes for each level   levels: how many times the mesh is refined
 */
export function drape(mesh, { settle, normal, grow, pin, lo, hi, bend = 0.25, steps = [160, 120], levels = 1, rand, push = 0, broad = 0, seed = null }) {
  let { pos: base, tri } = mesh, off = null;
  for (let level = 0; level <= levels; level++) {
    if (level > 0) {
      const s = split({ pos: base, tri }), o2 = off.slice(); o2.length = s.pos.length;
      for (const [k, i] of s.mid) { const b = k % s.n, a = (k - b) / s.n; o2[i] = [0, 1, 2].map((q) => (off[a][q] + off[b][q]) / 2); }
      base = s.pos.map((p, i) => (i < s.n ? p : settle(p))); tri = s.tri; off = o2;
    }
    const n = base.length, { E, B } = edges(tri, n), X = new Float64Array(n * 3), N = new Float64Array(n * 3), free = new Float64Array(n), LO = new Float64Array(n), HI = new Float64Array(n), G = [];
    for (let i = 0; i < n; i++) {
      const p = base[i], q = normal(p); free[i] = 1 - pin(p); LO[i] = lo(p) * free[i]; HI[i] = hi(p) * free[i]; G.push(grow(p));
      for (let k = 0; k < 3; k++) { N[i * 3 + k] = q[k]; X[i * 3 + k] = p[k] + (off ? off[i][k] : q[k] * (seed ? 0.45 + 0.5 * seed(p) + 0.1 * rand() : (rand() - 0.35) * 0.5) * HI[i]); }
    }
    const make = (P, flat) => { // constraints in shuffled order, so no direction is favoured
      const m = P.length / 2, order = Uint32Array.from({ length: m }, (_, i) => i); for (let i = m - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
      const A = new Uint32Array(m), C = new Uint32Array(m), L = new Float64Array(m);
      order.forEach((o, i) => {
        const a = P[o * 2], c = P[o * 2 + 1], d = [0, 1, 2].map((k) => base[a][k] - base[c][k]), l = hypot(...d), g = G[a], h = G[c]; let s = 1 + (g.all + h.all) / 2;
        if (g.axis) { const ct = (d[0] * g.axis[0] + d[1] * g.axis[1] + d[2] * g.axis[2]) / (l || 1); s += ((g.along + h.along) / 2) * ct * ct; }
        A[i] = a; C[i] = c; L[i] = l * s;
      });
      return { A, C, L, m };
    };
    const S = make(E), F = make(B);
    const relax = ({ A, C, L, m }, k) => {
      for (let i = 0; i < m; i++) {
        const a = A[i], c = C[i], w = free[a] + free[c]; if (w === 0) continue;
        const a3 = a * 3, c3 = c * 3, x = X[a3] - X[c3], y = X[a3 + 1] - X[c3 + 1], z = X[a3 + 2] - X[c3 + 2], l = sqrt(x * x + y * y + z * z) || 1e-9, f = (k * (L[i] - l)) / (l * w), fa = f * free[a], fc = f * free[c];
        X[a3] += x * fa; X[a3 + 1] += y * fa; X[a3 + 2] += z * fa; X[c3] -= x * fc; X[c3 + 1] -= y * fc; X[c3 + 2] -= z * fc;
      }
    };
    for (let s = 0; s < steps[level]; s++) {
      relax(S, 0.8); relax(F, bend); if (s % 3 === 0) relax(F, bend);
      if (level === 0 && broad && s % 8 === 0 && s < steps[0] * 0.6) for (let r = 0; r < broad; r++) { // iron out folds too narrow for the cloth's thickness
        const D = new Float64Array(n * 3), c = new Uint16Array(n); for (let i = 0; i < E.length; i += 2) { const a = E[i], b = E[i + 1]; c[a]++; c[b]++; for (let k = 0; k < 3; k++) { D[a * 3 + k] += X[b * 3 + k] - base[b][k]; D[b * 3 + k] += X[a * 3 + k] - base[a][k]; } }
        for (let i = 0; i < n; i++) if (free[i] > 0) for (let k = 0; k < 3; k++) { const j = i * 3 + k, o = X[j] - base[i][k]; X[j] = base[i][k] + (o + D[j] / (c[i] || 1)) / 2 * 1.03; }
      }
      for (let i = 0; i < n; i++) { // the leash
        const j = i * 3, b = base[i]; if (free[i] === 0) { for (let k = 0; k < 3; k++) X[j + k] = b[k]; continue; }
        let x = X[j] - b[0], y = X[j + 1] - b[1], z = X[j + 2] - b[2]; const d = x * N[j] + y * N[j + 1] + z * N[j + 2] + push * HI[i], e = d < -LO[i] ? -LO[i] : d > HI[i] ? HI[i] : d;
        const u = d - push * HI[i]; let tx = x - u * N[j], ty = y - u * N[j + 1], tz = z - u * N[j + 2]; const t = sqrt(tx * tx + ty * ty + tz * tz), lim = HI[i] * 1.2, r = t > lim ? lim / t : 1;
        X[j] = b[0] + tx * r + e * N[j]; X[j + 1] = b[1] + ty * r + e * N[j + 1]; X[j + 2] = b[2] + tz * r + e * N[j + 2];
      }
    }
    off = base.map((b, i) => [X[i * 3] - b[0], X[i * 3 + 1] - b[1], X[i * 3 + 2] - b[2]]);
    if (level === levels) {
      // normals from the folded surface, and how deep each point lies in a fold compared with its surroundings
      const nor = new Float64Array(n * 3), pos = base.map((b, i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]);
      for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]], u = [0, 1, 2].map((k) => pos[b][k] - pos[a][k]), v = [0, 1, 2].map((k) => pos[c][k] - pos[a][k]), q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const o of [a, b, c]) for (let k = 0; k < 3; k++) nor[o * 3 + k] += q[k]; }
      const h = Float64Array.from({ length: n }, (_, i) => off[i][0] * N[i * 3] + off[i][1] * N[i * 3 + 1] + off[i][2] * N[i * 3 + 2]); let sm = h.slice(); const deg = new Float64Array(n); for (const e of E) deg[e]++;
      for (let r = 0; r < 24; r++) { const t = new Float64Array(n); for (let i = 0; i < E.length; i += 2) { t[E[i]] += sm[E[i + 1]]; t[E[i + 1]] += sm[E[i]]; } for (let i = 0; i < n; i++) t[i] = deg[i] ? (t[i] / deg[i] + sm[i]) / 2 : sm[i]; sm = t; }
      return { pos, base, tri, nor: base.map((_, i) => { const l = hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; return [nor[i * 3] / l, nor[i * 3 + 1] / l, nor[i * 3 + 2] / l]; }), deep: Array.from(sm, (v, i) => (v - h[i]) / (HI[i] || 1)) };
    }
  }
}
