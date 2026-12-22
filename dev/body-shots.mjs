import { chromium } from 'playwright-core';
import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 800, height: 800 } });
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 500))); p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://localhost:5173/dev/body.html' + (process.argv[3] ? '?f=' + process.argv[3] : '')); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
fs.mkdirSync('captures/body', { recursive: true });
for (const [n, script] of Object.entries(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')))) { await p.evaluate(script); await p.screenshot({ path: `captures/body/${n}.png` }); }
await b.close();
