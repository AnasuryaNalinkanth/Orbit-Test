// What the player's body costs on the graphics card, by taking turns with and without it: node dev/body-cost.mjs
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5173/?capture&nohud&q=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
const S = [['lab', [3.2, 0.1, 0], [-3, 0, 0], 72], ['looking down', [1.8, 0.2, 0.1], [1.2, -1.2, 0.1], 80]];
for (const [n, pos, look, fov] of S) for (const suit of [false, true]) {
  const r = await p.evaluate(async ([pos, look, fov, suit]) => {
    const a = __iss; a.manual = true; a.poseTime({ t: 1500 }); a.setPose(pos, look, fov); a.body.setSuit(suit); a.renderFrames(30, 1 / 60); const out = { on: [], off: [] }; const wait = () => new Promise((r) => requestAnimationFrame(r));
    for (let turn = 0; turn < 6; turn++) for (const k of ['on', 'off']) { a.body.root.traverse((o) => o.layers?.set(k === 'on' ? 0 : 31)); for (let i = 0; i < 40; i++) { a.renderFrames(1, 1 / 60); await wait(); if (i > 14) out[k].push(a.stats().gpuMs); } }
    a.body.root.traverse((o) => o.layers?.set(0)); a.body.setSuit(false); const m = (q, f) => q.sort((x, y) => x - y)[Math.floor(q.length * f)].toFixed(1); return `with body ${m(out.on, 0.5)} / ${m(out.on, 0.95)} ms, without ${m(out.off, 0.5)} / ${m(out.off, 0.95)} ms`;
  }, [pos, look, fov, suit]); console.log(n, suit ? 'suit' : 'clothes', r);
}
await b.close();
