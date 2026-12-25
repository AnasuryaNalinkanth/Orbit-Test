// Ten quick minutes of dread in the real game: does every kind of event happen, and do loose things really move? node dev/dread-events.mjs
import { chromium } from './browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500)));
await p.goto((process.env.GAME ?? 'http://localhost:5173/') + '?quality=low'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.click('button:visible >> nth=0'); await p.waitForTimeout(1500);
for (const m of (process.argv[2] ?? '1.4,3.1,4.3,8.1,2.3,10.1').split(',')) console.log(m, await p.evaluate(async (m) => {
  const s = __iss.story, D = s.dread, seen = {}; s.stop(); s.start(m); __iss.manual = false; await new Promise((r) => setTimeout(r, 1500)); const old = D.happen, f = s.floating, nudge = f.nudge; let moved = 0; f.nudge = function (...a) { moved++; return nudge.apply(this, a); };
  D.happen = function (e, eye) { seen[e] = (seen[e] ?? 0) + 1; const n = moved; const r = old.call(this, e, eye); if (e === 'drift') seen.moved = (seen.moved ?? 0) + (moved > n ? 1 : 0); return r; };
  for (let i = 0; i < 8; i++) { D.d.wait = Math.min(D.d.wait, 0.1); D.d.strain = Math.min(D.d.strain, 0.1); D.d.drift = Math.min(D.d.drift, 0.1); await new Promise((r) => setTimeout(r, 900)); if (D.d.event) D.d.event.t = 9; }
  D.happen = old; delete f.nudge; return JSON.stringify({ ...seen, caption: s.caption.textContent }); }, m));
await p.evaluate(() => __iss.story.stop()); console.log('after the story', await p.evaluate(() => { const u = __iss.story.grade.quad.material.uniforms; return [u.uVignette.value, u.uGrain.value, u.uSat.value].join(' '); })); await b.close();
