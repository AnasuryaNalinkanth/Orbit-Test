// The torn wing and the glow, frozen at chosen moments from a rail and from the Cupola: node dev/wing-look.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const out = process.argv[2] ?? 'captures/wing'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); await p.addInitScript(() => localStorage.setItem('story', '5.1')); await p.goto('http://localhost:5173/'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
await p.click('button:visible >> nth=0'); await p.waitForTimeout(2500); const files = [];
for (const [name, pos, look] of [['rail', [-7.72, -0.42, -4.38], [-7.05, -2.4, -4.55]], ['cupola', [-7.2, -2.0, -4.5], [-6.6, -3.4, -5.0]]]) for (const gone of [0.8, 1.6, 2.4, 3.2, 4.0]) {
  await p.evaluate(async ([pos, look, gone]) => { const a = __iss, s = a.story.pass, pl = a.player; for (let i = 0; i < 14; i++) { s.ch.t = 63 + gone; s.gone = gone; for (const k of ['pencil', 'shake-warn0', 'shake0', 'shake-warn1', 'shake1', 'shake-warn2', 'shake2', 'warn-bang', 'bang']) s.ch.done.add(k); s.host.settings.guided = false; pl.spawn(pos, look); await new Promise((r) => requestAnimationFrame(r)); } }, [pos, look, gone]);
  const f = `${name}${gone}.png`; files.push(f); await p.screenshot({ path: `${out}/${f}` }); }
await b.close(); process.chdir(out); execFileSync('node', ['../../tools/sheet.mjs', `../${out.split('/').pop()}.png`, '3', ...files]);
