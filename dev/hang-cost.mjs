// What the two suits on their mounts cost, taking turns in one run: node dev/hang-cost.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5173/?capture&nohud&nobody&q=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 40000 });
for (const [n, pos, look, fov] of [['airlock', [-6.75, 0.35, 3.3], [-7.9, 0.1, 3.5], 75], ['lab', [3.2, 0.1, 0], [-3, 0, 0], 72]]) console.log(n, await p.evaluate(async ([pos, look, fov]) => {
  const a = __iss; a.manual = true; a.poseTime({ t: 1500 }); a.setPose(pos, look, fov); a.renderFrames(30, 1 / 60); const out = { on: [], off: [] }, wait = () => new Promise((r) => requestAnimationFrame(r));
  for (let turn = 0; turn < 8; turn++) for (const k of ['on', 'off']) { for (const s of a.hanging.suits) s.visible = k === 'on'; for (let i = 0; i < 40; i++) { a.renderFrames(1, 1 / 60); await wait(); if (i > 14) out[k].push(a.stats().gpuMs); } }
  const m = (q, f) => q.sort((x, y) => x - y)[Math.floor(q.length * f)].toFixed(1); return `with suits ${m(out.on, 0.5)} / ${m(out.on, 0.95)} ms, without ${m(out.off, 0.5)} / ${m(out.off, 0.95)} ms`;
}, [pos, look, fov]));
await b.close();
