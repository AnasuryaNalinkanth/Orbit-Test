// Zero-gravity rigid-body dynamics and collision queries.
// Static station geometry is a set of oriented boxes in a uniform spatial grid;
// dynamic objects are spheres-with-orientation (adequate for pens, tools, bags
// and droplets drifting in a cabin). Pure JS, runs in the worker and in tests.

export class StaticWorld {
  /** boxes: [{c:[x,y,z], h:[hx,hy,hz], q?:[x,y,z,w]}] */
  constructor(boxes, cellSize = 1.0) {
    this.cell = cellSize; this.boxes = boxes;
    this.n = boxes.length;
    this.c = new Float64Array(this.n * 3);
    this.h = new Float64Array(this.n * 3);
    this.R = new Float64Array(this.n * 9); // row-major rotation (local->world)
    this.grid = new Map();
    for (let i = 0; i < this.n; i++) {
      const b = boxes[i];
      this.c.set(b.c, i * 3);
      this.h.set(b.h, i * 3);
      this.R.set(quatToMat(b.q || [0, 0, 0, 1]), i * 9);
      // world AABB of the OBB
      const ext = [0, 0, 0];
      for (let r = 0; r < 3; r++) {
        ext[r] = Math.abs(this.R[i * 9 + r * 3]) * b.h[0] + Math.abs(this.R[i * 9 + r * 3 + 1]) * b.h[1] + Math.abs(this.R[i * 9 + r * 3 + 2]) * b.h[2];
      }
      const lo = b.c.map((v, k) => Math.floor((v - ext[k]) / cellSize));
      const hi = b.c.map((v, k) => Math.floor((v + ext[k]) / cellSize));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const key = cellKey(x, y, z);
        let arr = this.grid.get(key);
        if (!arr) this.grid.set(key, (arr = []));
        arr.push(i);
      }
    }
    this._stamp = new Uint32Array(this.n);
    this._frame = 1;
  }

  /** Candidate box indices overlapping the AABB [p-r, p+r]. */
  candidates(p, r, out) {
    out.length = 0;
    const f = ++this._frame;
    const s = this.cell;
    const x0 = Math.floor((p[0] - r) / s), x1 = Math.floor((p[0] + r) / s);
    const y0 = Math.floor((p[1] - r) / s), y1 = Math.floor((p[1] + r) / s);
    const z0 = Math.floor((p[2] - r) / s), z1 = Math.floor((p[2] + r) / s);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const arr = this.grid.get(cellKey(x, y, z));
      if (!arr) continue;
      for (const i of arr) if (this._stamp[i] !== f) { this._stamp[i] = f; out.push(i); }
    }
    return out;
  }

  /** Closest point on box i to p, plus signed info. Returns {dist, n:[..], inside} */
  closest(i, p, res) {
    const c = this.c, R = this.R, h = this.h, o = i * 3, m = i * 9;
    const dx = p[0] - c[o], dy = p[1] - c[o + 1], dz = p[2] - c[o + 2];
    // local = R^T * d
    const l0 = R[m] * dx + R[m + 3] * dy + R[m + 6] * dz;
    const l1 = R[m + 1] * dx + R[m + 4] * dy + R[m + 7] * dz;
    const l2 = R[m + 2] * dx + R[m + 5] * dy + R[m + 8] * dz;
    const q0 = clamp(l0, -h[o], h[o]), q1 = clamp(l1, -h[o + 1], h[o + 1]), q2 = clamp(l2, -h[o + 2], h[o + 2]);
    let e0 = l0 - q0, e1 = l1 - q1, e2 = l2 - q2;
    let dist = Math.hypot(e0, e1, e2);
    let inside = false;
    if (dist < 1e-9) {
      // inside: push out along the axis of least penetration
      inside = true;
      const p0 = h[o] - Math.abs(l0), p1 = h[o + 1] - Math.abs(l1), p2 = h[o + 2] - Math.abs(l2);
      e0 = e1 = e2 = 0;
      if (p0 <= p1 && p0 <= p2) { e0 = Math.sign(l0) || 1; dist = -p0; }
      else if (p1 <= p2) { e1 = Math.sign(l1) || 1; dist = -p1; }
      else { e2 = Math.sign(l2) || 1; dist = -p2; }
    } else { e0 /= dist; e1 /= dist; e2 /= dist; }
    res.dist = dist; res.inside = inside;
    res.n[0] = R[m] * e0 + R[m + 1] * e1 + R[m + 2] * e2;
    res.n[1] = R[m + 3] * e0 + R[m + 4] * e1 + R[m + 5] * e2;
    res.n[2] = R[m + 6] * e0 + R[m + 7] * e1 + R[m + 8] * e2;
    return res;
  }

  /** All contacts of a sphere with the world: [{n, depth, box}] */
  sphereContacts(p, r, out = []) {
    out.length = 0;
    const cand = this.candidates(p, r, this._cand || (this._cand = []));
    const res = this._res || (this._res = { dist: 0, n: [0, 0, 0], inside: false });
    for (const i of cand) {
      this.closest(i, p, res);
      if (res.dist < r) out.push({ n: [res.n[0], res.n[1], res.n[2]], depth: r - res.dist, box: i });
    }
    return out;
  }

  /** Distance from p to the nearest surface within maxR (Infinity if none). */
  nearestSurface(p, maxR) {
    const cand = this.candidates(p, maxR, this._cand2 || (this._cand2 = []));
    const res = { dist: 0, n: [0, 0, 0], inside: false };
    let best = Infinity, bn = null;
    for (const i of cand) {
      this.closest(i, p, res);
      if (res.dist < best) { best = res.dist; bn = [...res.n]; }
    }
    return { dist: best, n: bn };
  }

  /** Ray vs OBBs (slab test in local space). */
  raycast(o, d, maxT = 50) {
    let bestT = maxT, bestI = -1, bestN = null;
    // march through grid cells along the ray conservatively
    const steps = Math.ceil(maxT / this.cell) + 1;
    const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const t = s * this.cell;
      if (t > bestT + this.cell) break;
      const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
      const cand = this.candidates(p, this.cell, []);
      for (const i of cand) {
        if (seen.has(i)) continue; seen.add(i);
        const hit = this.rayBox(i, o, d);
        if (hit && hit.t < bestT) { bestT = hit.t; bestI = i; bestN = hit.n; }
      }
    }
    return bestI < 0 ? null : { t: bestT, box: bestI, n: bestN };
  }

  rayBox(i, o, d) {
    const c = this.c, R = this.R, h = this.h, k = i * 3, m = i * 9;
    const dx = o[0] - c[k], dy = o[1] - c[k + 1], dz = o[2] - c[k + 2];
    const lo = [R[m] * dx + R[m + 3] * dy + R[m + 6] * dz, R[m + 1] * dx + R[m + 4] * dy + R[m + 7] * dz, R[m + 2] * dx + R[m + 5] * dy + R[m + 8] * dz];
    const ld = [R[m] * d[0] + R[m + 3] * d[1] + R[m + 6] * d[2], R[m + 1] * d[0] + R[m + 4] * d[1] + R[m + 7] * d[2], R[m + 2] * d[0] + R[m + 5] * d[1] + R[m + 8] * d[2]];
    let tmin = -Infinity, tmax = Infinity, axis = -1, sgn = 0;
    for (let a = 0; a < 3; a++) {
      const he = h[k + a];
      if (Math.abs(ld[a]) < 1e-12) { if (Math.abs(lo[a]) > he) return null; continue; }
      let t1 = (-he - lo[a]) / ld[a], t2 = (he - lo[a]) / ld[a];
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      // entering face normal points against the ray direction
      if (t1 > tmin) { tmin = t1; axis = a; sgn = ld[a] > 0 ? -1 : 1; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    if (tmax < 0 || tmin < 0) return null;
    const ln = [0, 0, 0]; ln[axis] = sgn;
    return { t: tmin, n: [R[m] * ln[0] + R[m + 1] * ln[1] + R[m + 2] * ln[2], R[m + 3] * ln[0] + R[m + 4] * ln[1] + R[m + 5] * ln[2], R[m + 6] * ln[0] + R[m + 7] * ln[1] + R[m + 8] * ln[2]] };
  }
}

/**
 * Dynamic bodies: struct-of-arrays so the state can be shipped to/from a
 * worker as a single transferable Float32Array.
 * Layout per body (STRIDE floats): px py pz | vx vy vz | qx qy qz qw | wx wy wz | radius | mass | flags
 */
export const STRIDE = 16;
export const FLAG_KINEMATIC = 1, FLAG_SLEEPING = 2, FLAG_LIQUID = 4;

export class Bodies {
  constructor(count) {
    this.count = count;
    this.data = new Float32Array(count * STRIDE);
    for (let i = 0; i < count; i++) this.data[i * STRIDE + 9] = 1; // qw
  }
  set(i, { p, v = [0, 0, 0], q = [0, 0, 0, 1], w = [0, 0, 0], radius = 0.05, mass = 0.1, flags = 0 }) {
    const o = i * STRIDE, d = this.data;
    d.set(p, o); d.set(v, o + 3); d.set(q, o + 6); d.set(w, o + 10);
    d[o + 13] = radius; d[o + 14] = mass; d[o + 15] = flags;
  }
}

export const DEFAULT_PARAMS = Object.freeze({
  restitution: 0.35,
  friction: 0.4,
  airDrag: 0.015,      // 1/s, cabin air slowly bleeds momentum
  angularDrag: 0.01,
  substeps: 2,
  sleepSpeed: 0.0,
});

/**
 * Advance bodies by dt. `air(p)` optionally returns the local ventilation
 * airflow velocity [m/s]; objects relax toward it through drag.
 * Returns contact events [{i, j, impulse, p}] (j = -1 for static).
 */
export function stepBodies(bodies, world, dt, params = DEFAULT_PARAMS, air = null, pull = null) {
  const d = bodies.data, n = bodies.count;
  const events = [];
  const sub = params.substeps;
  const h = dt / sub;
  const contacts = [];
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const flags = d[o + 15];
      if (flags & FLAG_KINEMATIC) continue;
      // drag toward local airflow
      let ax = 0, ay = 0, az = 0;
      if (air) { const a = air(d[o], d[o + 1], d[o + 2]); ax = a[0]; ay = a[1]; az = a[2]; }
      const k = Math.min(1, params.airDrag * h);
      d[o + 3] += (ax - d[o + 3]) * k; d[o + 4] += (ay - d[o + 4]) * k; d[o + 5] += (az - d[o + 5]) * k;
      const ka = 1 - Math.min(1, params.angularDrag * h);
      d[o + 10] *= ka; d[o + 11] *= ka; d[o + 12] *= ka;
      if (pull) { d[o + 3] += pull[0] * h; d[o + 4] += pull[1] * h; d[o + 5] += pull[2] * h; } // the station is being slowed down
      // integrate
      d[o] += d[o + 3] * h; d[o + 1] += d[o + 4] * h; d[o + 2] += d[o + 5] * h;
      integrateQuat(d, o + 6, d[o + 10], d[o + 11], d[o + 12], h);
      // static collisions
      const r = d[o + 13];
      const p = [d[o], d[o + 1], d[o + 2]];
      world.sphereContacts(p, r, contacts);
      for (const c of contacts) {
        d[o] += c.n[0] * c.depth; d[o + 1] += c.n[1] * c.depth; d[o + 2] += c.n[2] * c.depth;
        const J = resolveStatic(d, o, c.n, params);
        if (J > 0.002) events.push({ i, j: -1, impulse: J, p: [d[o], d[o + 1], d[o + 2]] });
      }
    }
    // pairwise (small counts: spatial hash)
    const cell = 0.5, map = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const key = cellKey(Math.floor(d[o] / cell), Math.floor(d[o + 1] / cell), Math.floor(d[o + 2] / cell));
      let arr = map.get(key); if (!arr) map.set(key, (arr = [])); arr.push(i);
    }
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const cx = Math.floor(d[o] / cell), cy = Math.floor(d[o + 1] / cell), cz = Math.floor(d[o + 2] / cell);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        const arr = map.get(cellKey(cx + x, cy + y, cz + z)); if (!arr) continue;
        for (const j of arr) {
          if (j <= i) continue;
          const J = resolvePair(d, i, j, params);
          if (J > 0.002) events.push({ i, j, impulse: J, p: [d[o], d[o + 1], d[o + 2]] });
        }
      }
    }
  }
  return events;
}

function resolveStatic(d, o, nrm, params) {
  const r = d[o + 13], m = d[o + 14];
  // contact point velocity = v + w × (-n r)
  const rx = -nrm[0] * r, ry = -nrm[1] * r, rz = -nrm[2] * r;
  const wx = d[o + 10], wy = d[o + 11], wz = d[o + 12];
  const vx = d[o + 3] + (wy * rz - wz * ry), vy = d[o + 4] + (wz * rx - wx * rz), vz = d[o + 5] + (wx * ry - wy * rx);
  const vn = vx * nrm[0] + vy * nrm[1] + vz * nrm[2];
  if (vn >= 0) return 0;
  const jn = -(1 + params.restitution) * vn * m;
  d[o + 3] += jn / m * nrm[0]; d[o + 4] += jn / m * nrm[1]; d[o + 5] += jn / m * nrm[2];
  // friction impulse on tangential slip, also spins the object
  const tx = vx - vn * nrm[0], ty = vy - vn * nrm[1], tz = vz - vn * nrm[2];
  const tl = Math.hypot(tx, ty, tz);
  if (tl > 1e-6) {
    const I = 0.4 * m * r * r;
    const effMass = 1 / (1 / m + r * r / I);
    const jt = Math.min(params.friction * jn, tl * effMass);
    const ux = -tx / tl, uy = -ty / tl, uz = -tz / tl;
    d[o + 3] += jt / m * ux; d[o + 4] += jt / m * uy; d[o + 5] += jt / m * uz;
    // angular: dw = I^-1 (r × J)
    d[o + 10] += (ry * uz - rz * uy) * jt / I;
    d[o + 11] += (rz * ux - rx * uz) * jt / I;
    d[o + 12] += (rx * uy - ry * ux) * jt / I;
  }
  return jn;
}

function resolvePair(d, i, j, params) {
  const a = i * STRIDE, b = j * STRIDE;
  const dx = d[b] - d[a], dy = d[b + 1] - d[a + 1], dz = d[b + 2] - d[a + 2];
  const rs = d[a + 13] + d[b + 13];
  const dist2 = dx * dx + dy * dy + dz * dz;
  if (dist2 >= rs * rs || dist2 < 1e-12) return 0;
  const dist = Math.sqrt(dist2);
  const nx = dx / dist, ny = dy / dist, nz = dz / dist;
  const kinA = d[a + 15] & FLAG_KINEMATIC, kinB = d[b + 15] & FLAG_KINEMATIC;
  const ima = kinA ? 0 : 1 / d[a + 14], imb = kinB ? 0 : 1 / d[b + 14];
  if (ima + imb === 0) return 0;
  const pen = rs - dist;
  const ca = ima / (ima + imb), cb = imb / (ima + imb);
  d[a] -= nx * pen * ca; d[a + 1] -= ny * pen * ca; d[a + 2] -= nz * pen * ca;
  d[b] += nx * pen * cb; d[b + 1] += ny * pen * cb; d[b + 2] += nz * pen * cb;
  const rvn = (d[b + 3] - d[a + 3]) * nx + (d[b + 4] - d[a + 4]) * ny + (d[b + 5] - d[a + 5]) * nz;
  if (rvn >= 0) return 0;
  const J = -(1 + params.restitution) * rvn / (ima + imb);
  d[a + 3] -= J * ima * nx; d[a + 4] -= J * ima * ny; d[a + 5] -= J * ima * nz;
  d[b + 3] += J * imb * nx; d[b + 4] += J * imb * ny; d[b + 5] += J * imb * nz;
  return J;
}

export function integrateQuat(d, o, wx, wy, wz, h) {
  const qx = d[o], qy = d[o + 1], qz = d[o + 2], qw = d[o + 3];
  const hx = wx * h * 0.5, hy = wy * h * 0.5, hz = wz * h * 0.5;
  let nx = qx + (hx * qw + hy * qz - hz * qy);
  let ny = qy + (hy * qw + hz * qx - hx * qz);
  let nz = qz + (hz * qw + hx * qy - hy * qx);
  let nw = qw + (-hx * qx - hy * qy - hz * qz);
  const l = Math.hypot(nx, ny, nz, nw) || 1;
  d[o] = nx / l; d[o + 1] = ny / l; d[o + 2] = nz / l; d[o + 3] = nw / l;
}

export function quatToMat(q) {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

/** Total linear momentum and kinetic energy (used by tests). */
export function momentum(bodies) {
  const d = bodies.data; let px = 0, py = 0, pz = 0, ke = 0;
  for (let i = 0; i < bodies.count; i++) {
    const o = i * STRIDE, m = d[o + 14];
    px += m * d[o + 3]; py += m * d[o + 4]; pz += m * d[o + 5];
    ke += 0.5 * m * (d[o + 3] ** 2 + d[o + 4] ** 2 + d[o + 5] ** 2);
  }
  return { p: [px, py, pz], ke };
}

function cellKey(x, y, z) { return ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024); }
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
