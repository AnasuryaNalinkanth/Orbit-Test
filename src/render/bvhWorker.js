import { buildBVH } from './bvh.js';
import { packTree } from './bvhPack.js';
onmessage = ({ data: { tri, look } }) => { const tree = buildBVH(tri), { T, N } = packTree(tree, tri, look); postMessage({ T, N, depth: tree.depth, count: tree.order.length }, [T.buffer, N.buffer]); };
