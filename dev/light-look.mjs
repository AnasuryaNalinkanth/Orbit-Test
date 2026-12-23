// Story rooms with live reflections off and on, a turn of the head, and his own body: node dev/light-look.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs'; const out = process.argv[2] ?? 'captures/light'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500)));
await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 });
await p.evaluate(() => __iss.R.rays.done);
const go = (m, from, look, fov, sec, on) => p.evaluate(([m, from, look, fov, sec, on]) => { const a = __iss, pl = a.player; a.manual = true; a.R.rays.on = on; if (m && window.lastM !== m) { a.story.start(m); window.lastM = m; } for (let i = 0; i < sec * 30; i++) { pl.spin.set(0, 0, 0); pl.vel.set(0, 0, 0); pl.rail = null; a.setPose(from, look, fov); a.renderFrames(1, 1 / 30); } return a.R.exposure; }, [m, from, look, fov, sec, on]);
const rooms = [['cabin', '1.2', [6.2, 0.1, 0.1], [9.5, 0, 0], 72], ['cabin2', '1.4', [8.6, 0, 0], [4.4, 0, 0], 72], ['lab', '2.1', [2.0, 0.05, 0.1], [-2, 0, 0], 72], ['unity', '3.1', [-5.6, 0.1, 0.2], [-9.2, 0, 0], 72], ['node3', '4.1', [-7.2, 0.1, -2.2], [-7.2, -0.6, -6], 75], ['pod', '7.1', [12.9, 0.15, 0.2], [15.2, 0, -0.2], 75]];
const only = process.argv[3]?.split(',');
for (const [n, m, f, l, v] of rooms) if (!only || only.includes(n)) for (const on of only ? [true] : [false, true]) { try { await go(m, f, l, v, 1.5, on); await p.screenshot({ path: `${out}/${n}_${on ? 'on' : 'off'}.png` }); } catch (e) { console.log(n, e.message.slice(0, 200)); } }
await b.close();
