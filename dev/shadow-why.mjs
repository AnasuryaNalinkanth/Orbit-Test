// What makes the dark patches on the Lab's floor? The same view with parts of the lighting off.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; fs.mkdirSync('captures/why', { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1000, height: 700 } }); p.on('pageerror', (e) => console.log('ERROR', e.message));
await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 });
for (const n of ['normal', 'noloose', 'noprops']) { console.log(n, JSON.stringify(await p.evaluate((n) => { const a = __iss; a.manual = true; const near = []; if (n !== 'normal') for (const it of a.floating.items) it.object.visible = false; if (n === 'noprops') { a.R.gl.shadowMap.enabled = false; a.R.scene.traverse((o) => { if (o.isMesh && o.castShadow) o.castShadow = false; }); a.R.gl.shadowMap.needsUpdate = true; }
  for (let i = 0; i < 60; i++) { a.player.spin.set(0, 0, 0); a.player.vel.set(0, 0, 0); a.setPose([2.2, 0.15, 0.1], [1.9, -0.9, 0.1], 60); a.renderFrames(1, 1 / 30); }
  if (n === 'normal') for (let i = 0; i < a.floating.items.length; i++) { const q = a.floating.state.subarray(i * 16, i * 16 + 3); if (Math.abs(q[0] - 2) < 1.6) near.push([a.floating.items[i].name, ...[...q].map((v) => +v.toFixed(2))]); } return near; }, n))); await p.screenshot({ path: `captures/why/${n}.png` }); }
await b.close();
