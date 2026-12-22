// The frozen explosion, photographed: node dev/burst.mjs outDir [progress]
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/burst', s = +(process.argv[3] ?? 0); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 900))); await p.goto('http://localhost:5173/?capture&nohud&nobody'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 45000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? 'not ready'))); process.exit(1); }
await p.evaluate((s) => { const a = __iss; a.manual = true; a.story.start('end'); a.story.burst.progress(s); a.story.burst.lend(a.story.fire); }, s); await p.waitForTimeout(100);
const shot = async (n, pos, look, fov = 72) => { const r = await p.evaluate(([pos, look, fov]) => { const a = __iss; a.setPose(pos, look, fov); a.story.burst.update(a.R.camera.position); a.renderFrames(50, 1 / 60); const s = a.stats(); return `${s.calls ?? ''} calls`; }, [pos, look, fov]); console.log(n, r); await p.screenshot({ path: `${out}/${n}.png` }); };
await shot('enter', [3.4, 0.1, 0.1], [-0.75, 0, 0]); await shot('near', [1.3, 0, 0.1], [-0.75, -0.05, 0]); await shot('inside', [0.35, -0.45, 0.08], [-1.4, -0.25, -0.05]); await shot('far', [-2.6, 0.1, 0.1], [-0.75, 0, 0]); await shot('headset', [-0.2, 0.0, 0.12], [-0.75, 0, 0], 50);
await b.close();
