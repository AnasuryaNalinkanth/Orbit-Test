// Drift, grab a rail, hold: records how legs, torso and fingers follow. node dev/alive-check.mjs [outDir]
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 960, height: 600 } });
p.on('pageerror', (e) => console.log(e.stack.slice(0, 500))); await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 });
console.log(await p.evaluate(() => { const a = __iss, P = a.player; a.manual = true; a.poseTime({ t: 1500 });
  const r = a.station.rails.filter((q) => Math.abs(q.a[0] - q.b[0]) > 0.4 && q.a[0] > -2 && q.a[0] < 2 && q.a[1] > -0.6 && q.a[1] < 0.9)[0] ?? a.station.rails[5]; window.R0 = r;
  const m = r.a.map((v, i) => (v + r.b[i]) / 2), eye = m.map((v, i) => v + r.n[i] * 0.5); a.setPose([eye[0] - 0.55, eye[1], eye[2]], [m[0] + 0.1, m[1], m[2]], 80); a.resetExposure(); a.renderFrames(12, 1 / 30); return JSON.stringify(r); }));
const strip = [0, 10, 20, 30, 45, 70, 120, 300]; let n = 0;
for (const to of strip) {
  const s = await p.evaluate(([from, to]) => { const a = __iss, P = a.player, B = a.body, rows = []; if (from === 0 && to === 0) P.vel.set(0.9, 0, 0);
    for (let i = from; i < to; i++) { P.mouse.right = i >= 6; P.update(1 / 60); a.renderFrames(1, 1 / 60); }
    const h = B.hands[B.hands.R.mode === 'rail' ? 'R' : 'L'], q = (f) => +h.grip.curl[f][1].toFixed(2); return { v: +P.vel.length().toFixed(2), rail: !!P.rail, hand: h.s + ':' + h.mode, fingers: [q('index'), q('middle'), q('ring'), q('pinky'), q('thumb')], sway: B.sway.toArray().map((v) => +v.toFixed(2)), give: +B.give.length().toFixed(3), effort: +B.breath.effort.toFixed(2), rate: +B.breath.rate.toFixed(2) }; }, [n, to]);
  console.log(String(to).padStart(3), JSON.stringify(s)); if (out) await p.screenshot({ path: `${out}/f${String(to).padStart(3, '0')}.png` }); n = to;
}
await b.close();
