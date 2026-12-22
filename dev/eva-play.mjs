// Plays the whole spacewalk in the real game by script: walks the route, does every task, photographs each step.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), logs = [], t0 = Date.now();
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && logs.push(m.text().slice(0, 900))); p.on('pageerror', (e) => logs.push(e.stack.slice(0, 700)));
await p.goto('http://localhost:5173/?capture'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? window.__iss?.error)), logs.join('\n')); process.exit(1); }
fs.mkdirSync('captures/evaplay', { recursive: true });
await p.evaluate(async () => {
  const a = window.__iss, P = a.player, W = a.spacewalk.walk; a.manual = true; P.enabled = true; document.getElementById('help')?.classList.add('off');
  const V = (q) => P.pos.clone().set(...q); a.setPose([-7.2, 0.1, 3.4], [-7.9, 0, 3.5], 72); await a.loadEarth(); a.resetExposure();
  window.look = (q) => { const m = a.R.camera.matrix.clone().lookAt(P.pos, V(q), V([0, 1, 0])); P.quat.setFromRotationMatrix(m); };
  window.tick = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { P.update(dt); a.renderFrames(1, dt); } };
  // look at the current target and hold E until the step changes
  window.work = (max = 900) => { const s = W.step, d = W.bolts.join(); P.keys = new Set(['KeyE']); let n = 0; while (W.step === s && W.bolts.join() === d && n++ < max) { if (n === 1) { P.keys = new Set(); tick(1); P.keys = new Set(['KeyE']); } const t = W.targets()[0]; if (t) look(t.p); tick(1); } P.keys = new Set(); return { from: s, to: W.step, frames: n }; };
  // climb towards a point with rails and hands, like a player: grip the rail ahead, pull, let go, grip the next
  window.climb = (q, max = 1500, stop = 0.7) => { let n = 0, grip = 0; const goal = V(q); while (P.pos.distanceTo(goal) > stop && n++ < max) { look(q); P.keys = new Set(['KeyW']); P.mouse.right = (n % 90) < 75; if (P.rail) grip++; tick(1); if (n % 20 === 0) W.moveHook(P.pos); } P.keys = new Set(); P.mouse.right = false; return { left: +P.pos.distanceTo(goal).toFixed(2), frames: n, gripped: grip, hook: W.hook, at: P.pos.toArray().map((v) => +v.toFixed(2)) }; };
});
const run = async (name, fn, arg) => { const r = await p.evaluate(fn, arg); await p.evaluate(() => tick(2)); const s = await p.evaluate(() => { const a = window.__iss, h = a.body.hands; return { step: a.spacewalk.walk.step, eva: a.player.eva, air: +a.sys.airlock.toFixed(1), sun: +a.clock.out.sunVisible.toFixed(2), R: h.R.mode, L: h.L.mode }; }); console.log(name.padEnd(12), JSON.stringify(r ?? ''), JSON.stringify(s)); await p.screenshot({ path: `captures/evaplay/${name}.png` }); };
const only = process.argv[2];
await run('suitup', () => work());
await run('panel', () => { const a = window.__iss; a.player.pos.set(-7.2, 0.1, 6.2); return work(); });
await run('venting', () => { tick(200); });
await run('check', () => { let n = 0; while (__iss.spacewalk.walk.step === 'venting1' && n++ < 200) tick(10); return work(); });
await run('hatch', () => { let n = 0; while (__iss.spacewalk.walk.step === 'venting2' && n++ < 400) tick(10); __iss.player.pos.set(-7.2, 0, 6.3); return work(); });
await run('door', () => { look([-7.2, -0.3, 9]); tick(30); });
await run('out', () => { const P = __iss.player; P.vel.set(0, 0, 0.7); look([-7.2, 0, 12]); tick(150); P.vel.set(0, 0, 0); });
await run('clip', () => work());
await run('settled', () => { tick(90); });
await run('top', () => climb([-7.2, 2.3, 7.2], 700));
await run('boom', () => climb([-6.4, 3.0, 6.3], 700));
await run('boommid', () => climb([-4.2, 3.0, 6.3], 900));
await run('truss', () => climb([-2.1, 3.1, 6.6], 900));
await run('trussmid', () => climb([-2.15, 3.2, 8.6], 900));
await run('feet', () => work());
await run('atwork', () => { look([-1.7, 3.8, 9.6]); tick(60); });
await run('unplug', () => work());
await run('bolt', () => { const P = __iss.player, W = __iss.spacewalk.walk; P.keys = new Set(['KeyE']); for (let i = 0; i < 90; i++) { look(W.targets()[0].p); tick(1); } });
await run('loosened', () => { for (let i = 0; i < 4 && __iss.spacewalk.walk.step === 'loosen'; i++) work(); });
await run('pull', () => { work(); look([-1.7, 3.7, 9.9]); tick(40); });
await run('stow', () => { work(); look([-1.7, 3.8, 9.7]); tick(40); });
await run('insert', () => work());
await run('tighten', () => { for (let i = 0; i < 4 && __iss.spacewalk.walk.step === 'tighten'; i++) work(); });
await run('replug', () => { work(); look([-1.7, 3.7, 9.6]); tick(20); });
await run('view', () => { look([-6, -4, 14]); tick(60); });
await run('lookdown', () => { look([-2.45, 2.3, 9.62]); tick(90); });
await run('night', () => { const a = __iss; a.clock.setTime(a.clock.t + a.clock.nextTransition().seconds + (a.clock.out.sunVisible > 0.5 ? 300 : 0) * 1); if (a.clock.out.sunVisible > 0.5) a.clock.setTime(a.clock.t + a.clock.nextTransition().seconds + 300); a.setTime(a.clock.t); look([-1.7, 3.8, 9.7]); tick(120); });
await run('unlock', () => work());
await run('back1', () => climb([-2.3, 3.0, 6.4], 900));
await run('back2', () => climb([-6.3, 3.0, 6.3], 900));
await run('back3', () => climb([-7.2, 2.3, 7.0], 900));
await run('back4', () => climb([-7.2, 0.9, 8.0], 900));
await run('home', () => { const P = __iss.player; P.vel.set(0, 0, 0); let n = 0; while (P.pos.distanceTo(P.pos.clone().set(-7.2, 0, 8.2)) > 0.12 && n++ < 200) { P.pos.lerp(P.pos.clone().set(-7.2, 0, 8.2), 0.05); look([-7.2, 0, 5]); tick(1); } P.vel.set(0, 0, -0.5); tick(130); P.vel.set(0, 0, 0); });
await run('close', () => { look([-7.2, 0, 7.3]); return work(); });
await run('done', () => { let n = 0; while (__iss.spacewalk.walk.step === 'repress' && n++ < 400) tick(10); });
if (logs.length) console.log([...new Set(logs)].slice(0, 6).join('\n'));
console.log('seconds', ((Date.now() - t0) / 1000).toFixed(0)); await b.close();
