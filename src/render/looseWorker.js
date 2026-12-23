import { buildBVH } from './bvh.js';
import { packTree, ROW, SPARE } from './bvhPack.js';
import { place, rebase } from './looseParts.js';
const have = new Map(); let into = null; // two arrays go back and forth between here and the page, so rebuilding leaves nothing behind to clear away
onmessage = ({ data }) => {
  if (data.add !== undefined) { have.set(data.add, data); return; }
  into = data.back ? { T: new Float32Array(data.back[0]), N: new Float32Array(data.back[1]) } : into ?? { T: new Float32Array(SPARE.T * ROW * 4), N: new Float32Array(SPARE.N * ROW * 4) };
  const { tri, look, count } = place(data.parts, have); if (!count) { postMessage({ count: 0 }); return; }
  const tree = buildBVH(tri); if (tree.nodes.length / 4 > SPARE.N * ROW || count * 3 > SPARE.T * ROW) { postMessage({ count: 0 }); return; }
  rebase(tree.nodes, data.tri0, data.node0); const { T, N } = packTree(tree, tri, look, false, into); into = null; postMessage({ T, N, count, rowsT: Math.ceil(count * 3 / ROW), rowsN: Math.ceil(tree.nodes.length / 4 / ROW) }, [T.buffer, N.buffer]);
};
