// The key and the mask as he looks at them: node dev/take-look.mjs out.png
import { chromium } from 'playwright-core'; import { execFileSync } from 'node:child_process';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500)));
await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 }); const f = [];
await p.evaluate(() => { const a = __iss; a.manual = true; a.story.start('3.1'); a.go = (s) => { for (let i = 0; i < s * 60; i++) { a.player.update(1 / 60); a.renderFrames(1, 1 / 60); } }; });
for (const [w, at] of [['key', [-8.6, 0.4, -0.45]], ['mask', [-8.5, 0.1, -0.25]]]) for (const t of [0.8, 1.0]) { await p.evaluate(([w, at, t]) => { const a = __iss; if (t < 0.9) { a.player.spawn(at, [-9.1, 0.0, -0.45]); a.go(0.3); a.story.unity.use(w); } a.go(t); }, [w, at, t]); f.push(`${process.env.TEMP}/take-${w}${t}.png`); await p.screenshot({ path: f.at(-1) }); if (t > 0.9) await p.evaluate(() => __iss.go(1.4)); }
await b.close(); execFileSync('node', ['tools/sheet.mjs', process.argv[2], '2', ...f]);
