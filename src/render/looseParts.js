/** The parts' triangles put where they stand now. parts: [{ id, m: sixteen floats per copy }]; have: id -> { tri, look } in its own space. */
export function place(parts, have) {
  let n = 0; for (const p of parts) n += (have.get(p.id)?.look.length ?? 0) / 3 * p.m.length / 16; const tri = new Float32Array(n * 9), look = new Float32Array(n * 3); let t = 0;
  for (const { id, m } of parts) { const h = have.get(id); if (!h) continue; for (let q = 0; q < m.length; q += 16) { look.set(h.look, t * 3); for (let i = 0, o = t * 9; i < h.tri.length; i += 3, o += 3) { const x = h.tri[i], y = h.tri[i + 1], z = h.tri[i + 2]; for (let k = 0; k < 3; k++) tri[o + k] = m[q + k] * x + m[q + 4 + k] * y + m[q + 8 + k] * z + m[q + 12 + k]; } t += h.look.length / 3; } }
  return { tri, look, count: n };
}
/** Point a tree's nodes at where it will lie inside the larger textures. */
export function rebase(nodes, tri0, node0) { for (let i = 0; i < nodes.length; i += 8) nodes[i + 3] += nodes[i + 7] ? tri0 : node0; }
