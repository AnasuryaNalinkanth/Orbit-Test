// How long a player waits before they can press play, first visit and second: node dev/load-time.mjs url...
import { chromium } from './browser.mjs';
for (const url of process.argv.slice(2)) { const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), c = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  for (const n of ['first', 'second']) { const p = await c.newPage(); p.on('pageerror', (e) => console.log('ERROR', e.message)); const t = Date.now(); await p.goto(url); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 120000 }); console.log(url, n, ((Date.now() - t) / 1000).toFixed(1), 's'); await p.close(); } await b.close(); }
