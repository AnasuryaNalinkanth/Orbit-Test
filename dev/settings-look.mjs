// The pause screen with its settings: picture, and do the controls change the game? node dev/settings-look.mjs [outDir]
import { chromium } from 'playwright-core'; import fs from 'node:fs'; const out = process.argv[2] ?? 'captures/settings'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600)));
const ready = async () => { await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 }); await p.waitForTimeout(1500); };
await p.goto('http://localhost:5173/'); await ready(); await p.screenshot({ path: `${out}/start.png` });
const set = (i, v) => p.evaluate(([i, v]) => { const e = document.querySelectorAll('.settings input[type=range]')[i]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, [i, v]);
await p.locator('.panels summary').click(); await p.screenshot({ path: `${out}/open.png` }); await set(0, 2); await set(1, 90); await set(2, 0); await p.locator('.settings input[type=checkbox]').nth(0).check(); await p.locator('.settings select').selectOption('high'); await p.screenshot({ path: `${out}/changed.png` });
const read = () => p.evaluate(() => ({ s: { ...__iss.settings }, sens: __iss.player.sensitivity, inv: __iss.player.invert, fov: __iss.R.camera.fov })); console.log('changed', JSON.stringify(await read()));
await p.reload(); await ready(); console.log('after reload', JSON.stringify(await read()));
await p.locator('.panels summary').click(); await p.setViewportSize({ width: 1280, height: 600 }); await p.screenshot({ path: `${out}/short.png` }); await b.close();
