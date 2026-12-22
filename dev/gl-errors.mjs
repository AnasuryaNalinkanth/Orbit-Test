// First distinct browser console errors and warnings, to find faulty draw calls.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } }), seen = new Map();
p.on('console', (m) => { if (m.type() === 'log' || m.type() === 'info') return; const t = m.text().replace(/0x[0-9A-F]+/gi, '').slice(0, 420); seen.set(t, (seen.get(t) ?? 0) + 1); });
await p.goto(`http://localhost:5173/?capture&quality=${process.argv[2] ?? 'high'}`); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
await p.evaluate(async () => { await __iss.R.rays?.done; __iss.manual = true; __iss.renderFrames(5, 1 / 60); }); for (const [t, n] of seen) console.log(n, t); await b.close();
