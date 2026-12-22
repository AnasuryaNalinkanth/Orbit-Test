// Bounding-volume hierarchy for ray tracing: a tree of boxes that lets a ray skip almost every triangle.
// Built once from the station's fixed parts (in a worker), then walked by the shader in raytrace.js.
//   tri:  9 floats per triangle (three corners). Returns:
//   order: triangle order after sorting; nodes: 8 floats per node =
//     [min xyz, a, max xyz, b]  inner: a = index of first child (the second is a + 1), b = 0;  leaf: a = first triangle, b = count
const BINS = 12, LEAF = 4;

export function buildBVH(tri) {
  const n = tri.length / 9, order = new Uint32Array(n), box = new Float32Array(n * 6), mid = new Float32Array(n * 3), nodes = new Float32Array(Math.max(1, 2 * n) * 8);
  for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) { const a = tri[i * 9 + k], b = tri[i * 9 + 3 + k], c = tri[i * 9 + 6 + k], lo = Math.min(a, b, c), hi = Math.max(a, b, c); box[i * 6 + k] = lo; box[i * 6 + 3 + k] = hi; mid[i * 3 + k] = (lo + hi) / 2; } }
  let used = 1; const stack = [[0, 0, n, 0]], cnt = new Uint32Array(BINS), bb = new Float32Array(BINS * 6), right = new Float32Array(BINS); let depth = 0;
  const area = (b, o) => { const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const grow = (b, o, s, p) => { for (let k = 0; k < 3; k++) { if (s[p + k] < b[o + k]) b[o + k] = s[p + k]; if (s[p + 3 + k] > b[o + 3 + k]) b[o + 3 + k] = s[p + 3 + k]; } };
  const clear = (b, o) => { b[o] = b[o + 1] = b[o + 2] = Infinity; b[o + 3] = b[o + 4] = b[o + 5] = -Infinity; };
  const all = new Float32Array(6), cen = new Float32Array(6), acc = new Float32Array(6);
  while (stack.length) {
    const [node, s, e, d] = stack.pop(), o = node * 8; depth = Math.max(depth, d); clear(all, 0); clear(cen, 0);
    for (let i = s; i < e; i++) { const t = order[i]; grow(all, 0, box, t * 6); for (let k = 0; k < 3; k++) { const m = mid[t * 3 + k]; if (m < cen[k]) cen[k] = m; if (m > cen[3 + k]) cen[3 + k] = m; } }
    for (let k = 0; k < 3; k++) { nodes[o + k] = all[k]; nodes[o + 4 + k] = all[3 + k]; }
    const leaf = () => { nodes[o + 3] = s; nodes[o + 7] = e - s; };
    if (e - s <= LEAF) { leaf(); continue; }
    let best = Infinity, axis = -1, cut = 0;
    for (let k = 0; k < 3; k++) {
      const w = cen[3 + k] - cen[k]; if (w < 1e-7) continue; const f = BINS / w * 0.9999; cnt.fill(0); for (let b = 0; b < BINS; b++) clear(bb, b * 6);
      for (let i = s; i < e; i++) { const t = order[i], b = ((mid[t * 3 + k] - cen[k]) * f) | 0; cnt[b]++; grow(bb, b * 6, box, t * 6); }
      clear(acc, 0); let c = 0; for (let b = BINS - 1; b > 0; b--) { grow(acc, 0, bb, b * 6); c += cnt[b]; right[b] = c * area(acc, 0); }
      clear(acc, 0); c = 0; for (let b = 0; b < BINS - 1; b++) { grow(acc, 0, bb, b * 6); c += cnt[b]; const cost = c * area(acc, 0) + right[b + 1]; if (c && c < e - s && cost < best) { best = cost; axis = k; cut = b; } }
    }
    let m = s;
    if (axis < 0) m = (s + e) >> 1; // everything in one spot: just halve it
    else { const f = BINS / (cen[3 + axis] - cen[axis]) * 0.9999, lo = cen[axis]; let j = e - 1; while (m <= j) { if ((((mid[order[m] * 3 + axis] - lo) * f) | 0) <= cut) m++; else { const t = order[m]; order[m] = order[j]; order[j--] = t; } } if (m === s || m === e) m = (s + e) >> 1; }
    const child = used; used += 2; nodes[o + 3] = child; nodes[o + 7] = 0; stack.push([child, s, m, d + 1], [child + 1, m, e, d + 1]);
  }
  return { order, nodes: nodes.slice(0, used * 8), depth };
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
