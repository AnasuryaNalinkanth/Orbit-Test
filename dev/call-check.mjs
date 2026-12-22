// Nadia's call with real keys: Join and Snooze, what the screen shows and what is remembered: node dev/call-check.mjs [url]
import { chromium } from 'playwright-core'; import { execFileSync } from 'node:child_process';
const url = process.argv[2] ?? 'http://localhost:5173/', b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), files = [];
for (const pick of ['join', 'snooze']) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 } }), p = await c.newPage(); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 400)));
  await p.addInitScript(() => localStorage.setItem('story', '1.3')); await p.goto(url); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 }); await p.waitForTimeout(500);
  const names = await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.textContent.trim())); console.log(names.join(' | ').slice(0, 160)); await p.click('button:visible >> nth=0'); await p.waitForTimeout(1500);
  const look = (id) => p.evaluate((id) => { const a = __iss, it = a.story.items.find((i) => i.id === id), v = it.v; a.player.spawn([v.x, v.y, v.z + 0.55], v.toArray()); a.player.vel.set(0, 0, 0); a.player.spin.set(0, 0, 0); }, id);
  for (const id of ['power', 'air', 'orbit']) { await look(id); await p.waitForTimeout(250); await p.keyboard.press('KeyE'); await p.waitForTimeout(250); }
  for (const id of ['join', 'snooze']) { await look(id); await p.waitForTimeout(400); console.log(id, 'prompt:', await p.evaluate(() => __iss.interaction.prompt.textContent)); if (id === 'join') { const f = `captures/call-${pick}-ring.png`; files.push(f); await p.screenshot({ path: f }); } }
  await look(pick); await p.waitForTimeout(300); await p.keyboard.press('KeyE'); await p.waitForTimeout(2600); const f = `captures/call-${pick}.png`; files.push(f); await p.screenshot({ path: f });
  console.log(pick, JSON.stringify(await p.evaluate(() => ({ call: __iss.story.ch.call, saved: localStorage.getItem('story-call'), mission: __iss.story.ch.mission, line: document.querySelector('.caption, #caption')?.textContent, prompt: __iss.interaction.prompt.textContent })))); await c.close();
}
await b.close(); execFileSync('node', ['tools/sheet.mjs', 'captures/call.png', '2', ...files]);
