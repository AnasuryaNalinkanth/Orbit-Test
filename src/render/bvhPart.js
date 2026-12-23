import { buildBVH } from './bvh.js';
onmessage = ({ data }) => { const t = buildBVH(data); postMessage(t, [t.order.buffer, t.nodes.buffer]); };
