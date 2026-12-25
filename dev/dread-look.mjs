// How the dread looks: every room calm, at the bottom of a sag, and without it. node dev/dread-look.mjs outDir [missions]
import fs from 'node:fs'; import { chromium } from './browser.mjs';
const out = process.argv[2], list = (process.argv[3] ?? '1.4,2.1,3.1,4.2,8.1').split(','); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500)));
await p.goto((process.env.GAME ?? 'http://localhost:5173/') + '?quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.click('button:visible >> nth=0'); await p.waitForTimeout(1500);
for (const m of list) {
  await p.evaluate((m) => { const s = __iss.story; s.stop(); s.start(m); __iss.manual = false; s.dread.d.wait = 1e9; s.dread.d.strain = 1e9; }, m); await p.waitForTimeout(7000); await p.screenshot({ path: `${out}/${m}-calm.png` });
  await p.evaluate(() => { __iss.story.dread.d.begin('draw'); __iss.story.dread.d.event.deep = 1; }); await p.waitForTimeout(1700); await p.screenshot({ path: `${out}/${m}-sag.png` });
  await p.waitForTimeout(3500); const fps = await p.evaluate(async () => { let n = 0; const t = performance.now(); while (performance.now() - t < 2000) { await new Promise((r) => requestAnimationFrame(r)); n++; } return n / 2; });
  await p.evaluate(() => { const d = __iss.story.dread; d.end(); __iss.story.dread = undefined; __iss.kept = d; }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/${m}-without.png` }); await p.evaluate(() => { __iss.story.dread = __iss.kept; }); console.log(m, 'fps with it', fps);
}
await b.close();
