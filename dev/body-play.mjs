// Drives the player by script and photographs the body: node dev/body-play.mjs scenes.json
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 600 } }), logs = [];
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && logs.push(m.text().slice(0, 700))); p.on('pageerror', (e) => logs.push(e.stack.slice(0, 700)));
await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? window.__iss?.error)), logs.join('\n')); process.exit(1); }
fs.mkdirSync('captures/body', { recursive: true });
for (const s of JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))) {
  const out = await p.evaluate(async (s) => {
    const a = window.__iss, P = a.player; a.manual = true;
    if (s.p) { a.poseTime(s); P.keys.clear(); P.mouse.right = false; P.rail = null; P.spin.set(0, 0, 0); a.setPose(s.p, s.look, s.fov ?? 72); a.resetExposure(); a.renderFrames(12, 1 / 30); }
    P.keys = new Set(s.keys ?? []); P.mouse.right = !!s.right; if (s.vel) P.vel.set(...s.vel); if (s.charge) P.charging = true;
    if (s.hold !== undefined) { const i = a.floating.items.findIndex((q) => q.name.toLowerCase().includes(s.hold)); a.floating.grab(i < 0 ? 0 : i); }
    if (s.use) a.body.use(P.pos.clone().set(...s.use));
    for (let i = 0; i < (s.frames ?? 30); i++) { P.update(1 / 60); a.renderFrames(1, 1 / 60); }
    if (s.turn) { a.R.camera.quaternion.copy(P.quat); }
    const h = a.body.hands; return { pos: P.pos.toArray().map((v) => +v.toFixed(2)), rail: !!P.rail, R: h.R.mode, L: h.L.mode, reachR: +h.R.p.distanceTo(h.R.shoulder).toFixed(2), reachL: +h.L.p.distanceTo(h.L.shoulder).toFixed(2), legs: a.body.want, dbg: s.dbg && ['R','L'].map((k) => ({ t: h[k].t, age: h[k].age, at: h[k].at, p: h[k].p.toArray().map((v) => +v.toFixed(2)), tp: h[k].target.p.toArray().map((v) => +v.toFixed(2)), S: h[k].shoulder.toArray().map((v) => +v.toFixed(2)), bone: a.body.fig.bone['hand' + k].getWorldPosition(P.pos.clone()).toArray().map((v) => +v.toFixed(2)) })).concat(P.rail && [P.rail.a.toArray(), P.rail.b.toArray(), P.rail.n.toArray()]) };
  }, s);
  console.log(s.name, JSON.stringify(out)); await p.screenshot({ path: `captures/body/${s.name}.png` });
}
if (logs.length) console.log(logs.slice(0, 6).join('\n'));
await b.close();
