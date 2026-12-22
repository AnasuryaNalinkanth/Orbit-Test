// Close photographs of the suited arms in the real game, several poses: node dev/suit.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/suit'; fs.mkdirSync(out, { recursive: true });
const one = process.argv[3];
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: one ? 2 : 1 });
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 900))); p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://localhost:5173/?capture&nohud&q=high' + (one ? '&dpr=2' : '')); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
await p.evaluate(async () => {
  const a = __iss, P = a.player, W = a.spacewalk.walk; a.manual = true; P.enabled = true;
  window.tick = (n) => { for (let i = 0; i < n; i++) { P.update(1 / 60); a.renderFrames(1, 1 / 60); } };
  a.setPose([-7.2, 0.1, 3.4], [-7.9, 0, 3.5], 72); tick(2); P.keys = new Set(['KeyE']); for (let i = 0; i < 900 && !W.suited; i++) tick(1); P.keys = new Set();
  window.aim = (pos, to, up = [0, 1, 0]) => { const V = (q) => P.pos.clone().set(...q).clone(); P.pos.set(...pos); P.vel.set(0, 0, 0); P.quat.setFromRotationMatrix(a.R.camera.matrix.clone().lookAt(V(pos), V(to), V(up))); };
  a.setEva(true); a.poseTime({ t: 1500 });
});
const S = [['down', [-4.2, 3.6, 7.6], [-4.2, -8, 9.6], [0, 0, 1], false], ['ahead', [-4.2, 3.6, 7.6], [-4.2, 3.0, 12], [0, 1, 0], false], ['rail', [-7.2, 2.3, 7.2], [-6.4, 2.6, 6.3], [0, 1, 0], true], ['boom', [-4.2, 3.0, 6.3], [-2.5, 3.0, 6.4], [0, 1, 0], true]];
for (const [n, pos, to, up, grip] of S) { if (one && !one.includes(n)) continue; await p.evaluate(async ([pos, to, up, grip]) => { const a = __iss, P = a.player; for (let i = 0; i < 70; i++) { aim(pos, to, up); P.mouse.right = grip; tick(1); } a.resetExposure(); tick(20); P.mouse.right = false; }, [pos, to, up, grip]); await p.screenshot({ path: `${out}/${n}.png` }); }
// close-ups at double size
await p.setViewportSize({ width: 1600, height: 900 });
await b.close();
