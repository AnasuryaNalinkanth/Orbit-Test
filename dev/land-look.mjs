// The landing place with the pod out of the way: node dev/land-look.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const out = process.argv[2] ?? 'captures/land'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600)));
await p.addInitScript(() => localStorage.setItem('story', '12.1')); await p.goto('http://localhost:5173/?nohud'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.click('button:visible >> nth=0'); await p.waitForFunction(() => __iss.story.time > 1.5, null, { timeout: 40000 });
await p.evaluate(() => { const s = __iss.story; s.settings.guided = false; s.homeward.use('sit'); }); await p.waitForTimeout(4600); const files = [];
await p.evaluate(() => { const s = __iss.story; s.podProps.root.visible = false; s.podHull.visible = false; for (const m of Object.values(__iss.body?.fig.meshes ?? s.body.fig.meshes)) m.visible = false; s.body.unit.group.visible = false; s.homeward.hands = () => {}; s.homeward.bare = () => {}; });
for (const [n, run, dx, dy, dz] of [['clear', 91, 0, -0.35, -1], ['mid', 98, 0, -0.25, -1], ['low', 106, 0, -0.12, -1], ['down', 114, 0, 0, -1], ['left', 114, -1, 0, -0.4], ['near', 114, 0.5, -0.5, -1]]) {
  await p.evaluate(([run]) => { __iss.story.homeward.ch.run = run; }, [run]);
  for (let i = 0; i < 24; i++) { await p.evaluate(([x, y, z]) => { const a = __iss, m = a.story.homeward.land.land.matrixWorld, o = a.R.camera.clone(), d = o.position.clone().set(x, y, z).transformDirection(m), u = o.position.clone().set(0, 1, 0).transformDirection(m); o.position.copy(a.player.pos); o.up.copy(u); o.lookAt(o.position.clone().add(d)); a.player.quat.slerp(o.quaternion, 0.4); a.story.setFov(72); }, [dx, dy, dz]); await p.waitForTimeout(30); }
  await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png` }); files.push(`${n}.png`); }
await b.close(); process.chdir(out); execFileSync('node', ['../../tools/sheet.mjs', `../${out.split('/').pop()}.png`, '2', ...files]);
