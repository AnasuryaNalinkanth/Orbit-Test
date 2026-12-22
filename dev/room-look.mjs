// Bright photographs of a room from given places: node dev/room-look.mjs out.png "x,y,z>x,y,z" ...
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const [out, ...views] = process.argv.slice(2), dir = out.replace(/\.png$/, ''); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 960, height: 600 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500))); await p.goto('http://localhost:5173/?capture'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 }); const files = [];
await p.evaluate(() => { document.getElementById('help')?.classList.add('off'); __iss.body && (__iss.body.fig.root.visible = false); });
for (const [i, v] of views.entries()) { const [a, l] = v.split('>').map((s) => s.split(',').map(Number)); await p.evaluate(([a, l]) => { __iss.setPose(a, l, 80); __iss.renderFrames(24, 1 / 30); }, [a, l]); files.push(`${i}.png`); await p.screenshot({ path: `${dir}/${i}.png` }); }
await b.close(); process.chdir(dir); execFileSync('node', ['../../tools/sheet.mjs', `../${dir.split('/').pop()}.png`, '2', ...files]);
