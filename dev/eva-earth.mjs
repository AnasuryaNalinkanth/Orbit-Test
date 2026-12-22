// The suited view straight down at Earth: node dev/eva-earth.mjs out.png [seconds along the orbit] [port]
import { chromium } from 'playwright-core';
const [, , out = 'captures/eva-earth.png', t = '1800', port = '5173'] = process.argv;
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }), logs = [];
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && logs.push(m.text().slice(0, 900))); p.on('pageerror', (e) => logs.push(e.message));
await p.goto('http://localhost:' + port + '/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 60000 });
const info = await p.evaluate(async (t) => {
  const a = window.__iss, P = a.player, W = a.spacewalk.walk; a.manual = true; P.enabled = true;
  const tick = (n) => { for (let i = 0; i < n; i++) { P.update(1 / 60); a.renderFrames(1, 1 / 60); } };
  a.setPose([-7.2, 0.1, 3.4], [-7.9, 0, 3.5], 72); tick(2);
  P.keys = new Set(['KeyE']); for (let i = 0; i < 900 && !W.suited; i++) tick(1); P.keys = new Set();
  a.setEva(true); a.poseTime({ t });
  const look = () => { P.pos.set(-4.2, 3.6, 7.6); P.vel.set(0, 0, 0); const V = (q) => P.pos.clone().set(...q), eye = P.pos.clone(), aim = V([-4.2, -8, 9.6]).clone(); P.pos.copy(eye); P.quat.setFromRotationMatrix(a.R.camera.matrix.clone().lookAt(eye, aim, eye.clone().set(0, 0, 1))); };
  look(); tick(5); await a.loadEarth(); a.resetExposure(); for (let i = 0; i < 60; i++) { look(); tick(1); }
  return { suited: W.suited, ...a.stats(), ...a.exposureInfo() };
}, +t);
await p.screenshot({ path: out }); console.log(out, JSON.stringify(info), logs.join('\n').slice(0, 900)); await b.close();
