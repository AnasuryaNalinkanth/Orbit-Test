// Fair cost of live ray tracing: on and off alternate every 20 frames, so clock changes affect both equally.
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5173/?capture&quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 }); await p.evaluate(() => __iss.R.rays.done);
const want = process.argv.slice(2);
for (const s of JSON.parse(fs.readFileSync('tools/shots.json', 'utf8')).filter((s) => want.includes(s.name))) console.log(s.name.padEnd(14), await p.evaluate(async (s) => {
  const a = __iss, g = { off: [], on: [] }; a.manual = true; a.setPose(s.p, s.look, s.fov); await a.loadEarth(); a.renderFrames(20, 1 / 60);
  for (let i = 0; i < 280; i++) { const on = Math.floor(i / 20) % 2; a.R.rays.on = !!on; a.renderFrames(1, 1 / 60); await new Promise(requestAnimationFrame); if (i % 20 > 8 && i > 39) g[on ? 'on' : 'off'].push(a.stats().gpuMs); }
  const q = (v, k) => v.sort((x, y) => x - y)[Math.floor(v.length * k)].toFixed(1); return `off ${q(g.off, 0.5)} / ${q(g.off, 0.95)}   on ${q(g.on, 0.5)} / ${q(g.on, 0.95)} ms (median / p95)`;
}, s));
await b.close();
