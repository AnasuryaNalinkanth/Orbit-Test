// Bounding-volume hierarchy for ray tracing: a tree of boxes that lets a ray skip almost every triangle.
// Built once from the station's fixed parts (in a worker), then walked by the shader in raytrace.js.
//   tri:  9 floats per triangle (three corners). Returns:
//   order: triangle order after sorting; nodes: 8 floats per node =
//     [min xyz, a, max xyz, b]  inner: a = index of first child (the second is a + 1), b = 0;  leaf: a = first triangle, b = count
const BINS = 12, LEAF = 4, FEW = 14; // so few triangles are simply split down the middle: weighing every cut costs more than it saves

// Each triangle's box travels with it as the lists are split (8 floats: low corner, high corner, number), so memory is read
// in order; following an index into the original list instead made the build several times slower.
export function buildBVH(tri) {
  const n = tri.length / 9, R = new Float32Array(n * 8), nodes = new Float32Array(Math.max(1, 2 * n) * 8);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = tri[i * 9 + k], b = tri[i * 9 + 3 + k], c = tri[i * 9 + 6 + k]; R[i * 8 + k] = a < b ? (a < c ? a : c) : b < c ? b : c; R[i * 8 + 3 + k] = a > b ? (a > c ? a : c) : b > c ? b : c; R[i * 8 + 6] = i; }
  let used = 1, depth = 0; const stack = [0, 0, n, 0], cnt = new Uint32Array(BINS * 3), bb = new Float64Array(BINS * 18), right = new Float64Array(BINS), acc = new Float64Array(6);
  const area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const grow = (o) => { for (let k = 0; k < 3; k++) { if (bb[o + k] < acc[k]) acc[k] = bb[o + k]; if (bb[o + 3 + k] > acc[3 + k]) acc[3 + k] = bb[o + 3 + k]; } };
  const clear = () => { acc[0] = acc[1] = acc[2] = Infinity; acc[3] = acc[4] = acc[5] = -Infinity; };
  const put = (b, ax, ay, az, bx, by, bz) => { cnt[b]++; const w = b * 6; if (ax < bb[w]) bb[w] = ax; if (ay < bb[w + 1]) bb[w + 1] = ay; if (az < bb[w + 2]) bb[w + 2] = az; if (bx > bb[w + 3]) bb[w + 3] = bx; if (by > bb[w + 4]) bb[w + 4] = by; if (bz > bb[w + 5]) bb[w + 5] = bz; };
  const swap = (p, q) => { for (let k = 0; k < 7; k++) { const t = R[p + k]; R[p + k] = R[q + k]; R[q + k] = t; } }, lo = new Float64Array(3), f = new Float64Array(3);
  const part = (s, e, k, half) => { let m = s, j = e - 1; while (m <= j) { const p = m * 8; if (R[p + k] + R[p + 3 + k] <= half) m++; else swap(p, j-- * 8); } return m; };
  while (stack.length) {
    const d = stack.pop(), e = stack.pop(), s = stack.pop(), o = stack.pop() * 8; if (d > depth) depth = d;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let p = s * 8, q = e * 8; p < q; p += 8) {
      const ax = R[p], ay = R[p + 1], az = R[p + 2], bx = R[p + 3], by = R[p + 4], bz = R[p + 5], mx = ax + bx, my = ay + by, mz = az + bz; // twice the middle
      if (ax < x0) x0 = ax; if (ay < y0) y0 = ay; if (az < z0) z0 = az; if (bx > x1) x1 = bx; if (by > y1) y1 = by; if (bz > z1) z1 = bz;
      if (mx < cx0) cx0 = mx; if (mx > cx1) cx1 = mx; if (my < cy0) cy0 = my; if (my > cy1) cy1 = my; if (mz < cz0) cz0 = mz; if (mz > cz1) cz1 = mz;
    }
    nodes[o] = x0; nodes[o + 1] = y0; nodes[o + 2] = z0; nodes[o + 4] = x1; nodes[o + 5] = y1; nodes[o + 6] = z1;
    if (e - s <= LEAF) { nodes[o + 3] = s; nodes[o + 7] = e - s; continue; }
    const wx = cx1 - cx0, wy = cy1 - cy0, wz = cz1 - cz0; lo[0] = cx0; lo[1] = cy0; lo[2] = cz0;
    if (e - s <= FEW) {
      const k = wx >= wy && wx >= wz ? 0 : wy >= wz ? 1 : 2, half = lo[k] + (k === 0 ? wx : k === 1 ? wy : wz) / 2; let m = part(s, e, k, half); if (m === s || m === e) m = (s + e) >> 1;
      const child = used; used += 2; nodes[o + 3] = child; nodes[o + 7] = 0; stack.push(child, s, m, d + 1, child + 1, m, e, d + 1); continue;
    }
    const fx = f[0] = wx < 2e-7 ? 0 : BINS / wx * 0.9999, fy = f[1] = wy < 2e-7 ? 0 : BINS / wy * 0.9999, fz = f[2] = wz < 2e-7 ? 0 : BINS / wz * 0.9999;
    cnt.fill(0); for (let b = 0; b < BINS * 3; b++) { const q = b * 6; bb[q] = bb[q + 1] = bb[q + 2] = Infinity; bb[q + 3] = bb[q + 4] = bb[q + 5] = -Infinity; }
    for (let p = s * 8, q = e * 8; p < q; p += 8) {
      const ax = R[p], ay = R[p + 1], az = R[p + 2], bx = R[p + 3], by = R[p + 4], bz = R[p + 5];
      put(((ax + bx - cx0) * fx) | 0, ax, ay, az, bx, by, bz); put(BINS + (((ay + by - cy0) * fy) | 0), ax, ay, az, bx, by, bz); put(2 * BINS + (((az + bz - cz0) * fz) | 0), ax, ay, az, bx, by, bz);
    }
    let best = Infinity, axis = -1, cut = 0;
    for (let k = 0; k < 3; k++) {
      if (!f[k]) continue; const K = k * BINS;
      clear(); let c = 0; for (let b = BINS - 1; b > 0; b--) { grow((K + b) * 6); c += cnt[K + b]; right[b] = c * area(acc); }
      clear(); c = 0; for (let b = 0; b < BINS - 1; b++) { grow((K + b) * 6); c += cnt[K + b]; const cost = c * area(acc) + right[b + 1]; if (c && c < e - s && cost < best) { best = cost; axis = k; cut = b; } }
    }
    let m = s;
    if (axis < 0) m = (s + e) >> 1; // everything in one spot: just halve it
    else {
      const g = f[axis], l = lo[axis]; let j = e - 1;
      while (m <= j) { const p = m * 8; if ((((R[p + axis] + R[p + 3 + axis] - l) * g) | 0) <= cut) m++; else swap(p, j-- * 8); }
      if (m === s || m === e) m = (s + e) >> 1;
    }
    const child = used; used += 2; nodes[o + 3] = child; nodes[o + 7] = 0; stack.push(child, s, m, d + 1, child + 1, m, e, d + 1);
  }
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = R[i * 8 + 6];
  return { order, nodes: nodes.slice(0, used * 8), depth };
}

/** Four equal shares of the triangles from one end of the station to the other, so four workers can each build a part. */
export function share(tri) {
  const n = tri.length / 9, B = 4096, mid = (i) => tri[i * 9] + tri[i * 9 + 3] + tri[i * 9 + 6], count = new Uint32Array(B); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const m = mid(i); if (m < lo) lo = m; if (m > hi) hi = m; }
  const f = (B - 1) / Math.max(1e-6, hi - lo), bin = (i) => ((mid(i) - lo) * f) | 0; for (let i = 0; i < n; i++) count[bin(i)]++;
  const to = new Uint8Array(B); let sum = 0; for (let b = 0; b < B; b++) { to[b] = Math.min(3, Math.floor(sum / n * 4)); sum += count[b]; }
  const size = [0, 0, 0, 0]; for (let b = 0; b < B; b++) size[to[b]] += count[b];
  const ids = size.map((c) => new Uint32Array(c)), at = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { const g = to[bin(i)]; ids[g][at[g]++] = i; }
  return ids.map((id) => { const t = new Float32Array(id.length * 9); for (let i = 0; i < id.length; i++) { const p = id[i] * 9; for (let k = 0; k < 9; k++) t[i * 9 + k] = tri[p + k]; } return { id, tri: t }; });
}
/** One tree from the four parts: two levels on top, then the parts one after another. */
export function join(ids, parts) {
  const nodes = new Float32Array(parts.reduce((n, p) => n + p.nodes.length, 24)), order = new Uint32Array(ids.reduce((n, a) => n + a.length, 0)); let base = 7, first = 0;
  parts.forEach((p, g) => {
    const place = (j) => (j === 0 ? 3 + g : base + j - 1), N = p.nodes, c = N.length / 8;
    for (let j = 0; j < c; j++) { const o = place(j) * 8; for (let k = 0; k < 8; k++) nodes[o + k] = N[j * 8 + k]; nodes[o + 3] = N[j * 8 + 7] ? N[j * 8 + 3] + first : place(N[j * 8 + 3]); }
    for (let i = 0; i < p.order.length; i++) order[first + i] = ids[g][p.order[i]]; base += c - 1; first += p.order.length;
  });
  for (const [n, a] of [[1, 3], [2, 5], [0, 1]]) { for (let k = 0; k < 3; k++) { nodes[n * 8 + k] = Math.min(nodes[a * 8 + k], nodes[a * 8 + 8 + k]); nodes[n * 8 + 4 + k] = Math.max(nodes[a * 8 + 4 + k], nodes[a * 8 + 12 + k]); } nodes[n * 8 + 3] = a; nodes[n * 8 + 7] = 0; }
  return { order, nodes, depth: 2 + Math.max(...parts.map((p) => p.depth)) };
}

/** The same walk the shader does, for tests: nearest hit { t, tri } or null. */
export function trace({ order, nodes }, tri, o, d, far = Infinity) {
  let best = null, t1 = far; const stack = [0], inv = d.map((v) => 1 / (v || 1e-12));
  while (stack.length) {
    const p = stack.pop() * 8; let a = 0, b = t1; for (let k = 0; k < 3; k++) { const u = (nodes[p + k] - o[k]) * inv[k], v = (nodes[p + 4 + k] - o[k]) * inv[k]; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); } if (a > b) continue;
    const c = nodes[p + 7]; if (!c) { stack.push(nodes[p + 3], nodes[p + 3] + 1); continue; }
    for (let i = nodes[p + 3]; i < nodes[p + 3] + c; i++) { const h = hit(tri, order[i] * 9, o, d); if (h > 1e-5 && h < t1) { t1 = h; best = { t: h, tri: order[i] }; } }
  } return best;
}
export function hit(T, i, o, d) {
  const e1 = [0, 1, 2].map((k) => T[i + 3 + k] - T[i + k]), e2 = [0, 1, 2].map((k) => T[i + 6 + k] - T[i + k]), x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const p = x(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-14) return -1; const s = [0, 1, 2].map((k) => o[k] - T[i + k]), u = dot(s, p) / det, q = x(s, e1), v = dot(d, q) / det; return u < 0 || v < 0 || u + v > 1 ? -1 : dot(e2, q) / det;
}
