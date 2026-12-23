import { buildBVH, join, share } from './bvh.js';
import { packTree } from './bvhPack.js';
const part = (tri) => new Promise((ok, no) => { const w = new Worker(new URL('./bvhPart.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { w.terminate(); ok(data); }; w.onerror = no; w.postMessage(tri, [tri.buffer]); });
// four helpers share a big job; if this browser will not start them, it is done here alone
const build = async (tri) => { if (tri.length < 9 * 2e5) return buildBVH(tri); try { const g = share(tri); return join(g.map((x) => x.id), await Promise.all(g.map((x) => part(x.tri)))); } catch { return buildBVH(tri); } };
onmessage = async ({ data: { tri, look } }) => { const tree = await build(tri), { T, N } = packTree(tree, tri, look, true); postMessage({ T, N, depth: tree.depth, count: tree.order.length }, [T.buffer, N.buffer]); };
