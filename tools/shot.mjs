// Headless capture helper: node tools/shot.mjs <outPrefix> [w h] [url-query]
// Loads the game in Edge (playwright-core, channel msedge, GPU enabled) and runs the
// shots described by a JSON list of { name, p, look, fov, t, frames }.
import { chromium } from '../dev/browser.mjs';
import fs from 'node:fs';

const [, , shotsFile, outDir = 'captures', W = '1920', H = '1080', query = ''] = process.argv;
const shots = JSON.parse(fs.readFileSync(shotsFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
let ready = false;
page.on('pageerror', (e) => { logs.push(`[pageerror] ${e.message}`); if (!ready) { console.error('page failed to load:', e.message); process.exit(1); } });
await page.goto(`http://localhost:5173/?capture&nohud&${query}`);
await page.waitForFunction(() => window.__iss && (window.__iss.ready || window.__iss.error), null, { timeout: 120000 });
ready = true;
const err = await page.evaluate(() => window.__iss.error);
if (err) { console.log(logs.join('\n')); console.error(err); process.exit(1); }
const gpu = await page.evaluate(() => { const gl = window.__iss.R.gl.getContext(); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; });
console.log('GPU:', gpu);
for (const s of shots) {
  await page.evaluate(async (s) => {
    const a = window.__iss; a.manual = true;
    a.poseTime(s);
    a.setPose(s.p, s.look, s.fov);
    await a.loadEarth();
    a.resetExposure();
    a.renderFrames(s.frames ?? 40, 1 / 30);
  }, s);
  await page.screenshot({ path: `${outDir}/${s.name}.png` });
  const info = await page.evaluate(() => ({ ...window.__iss.exposureInfo(), ...window.__iss.stats() }));
  console.log(s.name, JSON.stringify(info));
}
const warn = logs.filter((l) => /error|warn/i.test(l));
if (warn.length) console.log(warn.slice(0, 30).join('\n'));
await browser.close();
