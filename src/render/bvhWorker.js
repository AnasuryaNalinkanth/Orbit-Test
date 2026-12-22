import { buildBVH } from './bvh.js';
const W = 2048, tex = (n) => new Float32Array(W * Math.ceil(n / W) * 4);
// packs triangles and nodes the way raytrace.js reads them: rows of 2048 RGBA texels
onmessage = ({ data: { tri, look } }) => {
  const { order, nodes, depth } = buildBVH(tri), n = order.length, T = tex(n * 3), N = tex(nodes.length / 4); N.set(nodes);
  for (let i = 0; i < n; i++) { const s = order[i] * 9, l = order[i] * 3; for (let c = 0; c < 3; c++) { const o = (i * 3 + c) * 4; for (let k = 0; k < 3; k++) T[o + k] = tri[s + c * 3 + k] - (c ? tri[s + k] : 0); T[o + 3] = look[l + c]; } }
  postMessage({ T, N, depth, count: n }, [T.buffer, N.buffer]);
};
