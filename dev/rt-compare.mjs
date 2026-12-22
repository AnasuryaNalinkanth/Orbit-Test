// The same views with live ray tracing off and on: pictures side by side and the cost on the graphics card.
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => { if (/error|ERROR/.test(m.text()) && !/404/.test(m.text())) console.log(m.text().slice(0, 900)); });
await p.goto('http://localhost:5173/?capture&quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
console.log(JSON.stringify(await p.evaluate(() => (__iss.R ?? __iss.renderer).rays.done)));
const want = process.argv.slice(2), shots = JSON.parse(fs.readFileSync('tools/shots.json', 'utf8')).filter((s) => want.includes(s.name)); fs.mkdirSync('captures/rt', { recursive: true });
for (const s of shots) for (const on of [false, true]) {
  console.log(s.name, on ? 'traced ' : 'without', await p.evaluate(async ({ s, on }) => { const a = __iss, g = []; a.manual = true; (a.R ?? a.renderer).rays.on = on; if (s.t !== undefined) a.setTime(s.t); a.setPose(s.p, s.look, s.fov); await a.loadEarth(); for (let i = 0; i < 110; i++) { a.renderFrames(1, 1 / 60); await new Promise(requestAnimationFrame); if (i > 40) g.push(a.stats().gpuMs); } g.sort((x, y) => x - y); return `median ${g[g.length >> 1].toFixed(2)} p95 ${g[Math.floor(g.length * 0.95)].toFixed(2)} ms`; }, { s, on }));
  await p.screenshot({ path: `captures/rt/${s.name}_${on ? 'on' : 'off'}.png` });
}
await b.close();
