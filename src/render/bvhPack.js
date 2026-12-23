// Packs a tree and its triangles the way both the shader (raytrace.js) and the hands (game/solid.js) read them:
// four floats per texel, rows of 2048; a triangle is its first corner and two edges, a node its two corners.
export const ROW = 2048;
const tex = (n, spare = 0) => new Float32Array(ROW * (Math.ceil(n / ROW) + spare) * 4);
export const SPARE = { T: 294, N: 196 }; // rows left empty at the end for things that come, go and move (looseTree.js): about 200,000 triangles
export function packTree({ order, nodes }, tri, look = null, spare = false, into = null) { // into: arrays to fill again instead of making new ones; anything past the end is left as it was
  const n = order.length, T = into?.T ?? tex(n * 3, spare ? SPARE.T + 3 : 0), N = into?.N ?? tex(nodes.length / 4, spare ? SPARE.N : 0); N.set(nodes);
  for (let i = 0; i < n; i++) { const s = order[i] * 9, l = order[i] * 3; for (let c = 0; c < 3; c++) { const o = (i * 3 + c) * 4; for (let k = 0; k < 3; k++) T[o + k] = tri[s + c * 3 + k] - (c ? tri[s + k] : 0); if (look) T[o + 3] = look[l + c]; } }
  return { T, N };
}
