// Packs a tree and its triangles the way both the shader (raytrace.js) and the hands (game/solid.js) read them:
// four floats per texel, rows of 2048; a triangle is its first corner and two edges, a node its two corners.
export const ROW = 2048;
const tex = (n) => new Float32Array(ROW * Math.ceil(n / ROW) * 4);
export function packTree({ order, nodes }, tri, look = null) {
  const n = order.length, T = tex(n * 3), N = tex(nodes.length / 4); N.set(nodes);
  for (let i = 0; i < n; i++) { const s = order[i] * 9, l = order[i] * 3; for (let c = 0; c < 3; c++) { const o = (i * 3 + c) * 4; for (let k = 0; k < 3; k++) T[o + k] = tri[s + c * 3 + k] - (c ? tri[s + k] : 0); if (look) T[o + 3] = look[l + c]; } }
  return { T, N };
}
