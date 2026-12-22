// The chapter 1 props close up under full light: node dev/story-props.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/story-props'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 960, height: 640 } });
p.on('pageerror', (e) => console.log(e.stack.slice(0, 500))); await p.goto('http://localhost:5173/?capture&nohud&nobody'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 });
await p.evaluate(() => { const a = __iss, s = a.story; a.manual = true; s.start('1.5'); s.lamps = () => { s.lamp.intensity = 0; }; s.keepShears = () => {};
  s.power.value = 0;
  a.view = (p, l, fov) => { a.setPose(p, l, fov); a.renderFrames(24, 1 / 60); }; });
const shot = async (n, f) => { await p.evaluate(f); await p.screenshot({ path: `${out}/${n}.png` }); };
const item = (i, d) => new Function(`const a = __iss, k = a.story.kit[${i}]; a.floating.step = () => {}; a.floating.state.set([7.6, 0.1, 0], k * 16); a.floating.state.set([0.35, 0.3, 0.1, 0.88], k * 16 + 6); a.view([7.6 + ${d} * 0.3, 0.1 + ${d} * 0.35, ${d}], [7.6, 0.1, 0], 45); a.floating.state.set([0, -50, 0], k * 16);`);
await shot('vent', () => __iss.view([9.7, 0.05, 0.62], [9.78, 0, 1.1], 60)); await shot('panel', () => __iss.view([7.3, 0.4, -0.45], [7.17, 0.46, -1.1], 62)); await shot('kit', () => __iss.view([7.35, 0.35, 0.45], [7.17, 0.05, 1.03], 60));
await shot('gap', () => __iss.view([4.72, 0.08, -0.2], [4.35, 0, -0.5], 62)); await shot('knot', () => { const P = __iss.story.props; P.knot.visible = true; __iss.story.knot = P.knot.position.clone().set(0, 0, 0); P.knot.position.set(7.6, 0.1, 0); __iss.view([7.65, 0.2, 0.4], [7.6, 0.1, 0], 45); });
await p.evaluate(() => { __iss.story.props.knot.visible = false; }); await shot('shears', item(0, 0.24)); await shot('bandage', item(1, 0.17)); await shot('gauze', item(3, 0.24)); await shot('pills', item(6, 0.17));
await b.close();
