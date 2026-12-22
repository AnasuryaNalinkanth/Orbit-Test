// Starts the story from the real menu, with sound running, and measures GPU time at 1080p: node dev/story-menu.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); p.on('console', (m) => { if (/error|warn/.test(m.type()) && !/404/.test(m.text())) console.log(m.type(), m.text().slice(0, 300)); });
await p.goto('http://localhost:5173/?prof'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 }); await p.waitForTimeout(500); await p.screenshot({ path: 'captures/menu.png' });
await p.click('text=Story: chapter 1'); await p.waitForTimeout(14000);
const st = () => p.evaluate(() => { const a = __iss, g = a.R.timer.samples.slice(-90).sort((x, y) => x - y); return { active: a.story.active, m: a.story.ch?.mission, t: +a.story.time.toFixed(1), live: a.audio.live, ctx: a.audio.ctx?.state, loops: Object.keys(a.story.loops ?? {}).filter((k) => a.story.loops[k]).length, lock: !!document.pointerLockElement, gpu: +g[45]?.toFixed(2), p95: +g[85]?.toFixed(2), calls: a.stats().calls, scale: a.R.renderScale }; });
console.log(JSON.stringify(await st())); await p.screenshot({ path: 'captures/menu2.png' });
for (const at of ['1.3', '1.5', 'end']) { await p.evaluate((at) => { __iss.story.start(at); }, at); await p.waitForTimeout(5000); await p.evaluate(() => { __iss.R.timer.samples.length = 0; }); await p.waitForTimeout(4000); console.log(at, JSON.stringify(await st())); }
await p.evaluate(() => { __iss.story.stop(); __iss.setPose([3.2, 0.1, 0], [-3, 0, 0], 72); __iss.R.timer.samples.length = 0; }); await p.waitForTimeout(3500); console.log('free', JSON.stringify(await st()));
console.log(await p.evaluate(() => localStorage.getItem('story'))); await b.close();
