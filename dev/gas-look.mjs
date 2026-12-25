// Every place gas gets out or in, from close by. node dev/gas-look.mjs outDir [names]
import fs from 'node:fs'; import { chromium } from './browser.mjs';
const out = process.argv[2], only = process.argv[3]?.split(','); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 900)); });
await p.goto((process.env.GAME ?? 'http://localhost:5173/') + '?quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.click('button:visible >> nth=0'); await p.waitForTimeout(2500);
const shots = { // mission, eye, target, what to set, seconds to wait
  warn: ['2.1', [-0.1, 0.05, 0.75], 'crack', 'S.lab.clock = 0; S.__t = "warn"', 0], jet: ['2.1', [0.5, 0.1, 0.72], 'crack', '', 0], jetnear: ['2.1', [-0.25, 0.25, 0.55], 'crack', '', 0], fog: ['6.2', [2.3, 0.1, 0.2], 'crack', '', 6], frost: ['3.1', [-8.35, 0.12, -0.1], 'frost', '', 6],
  holes: ['8.1', [0, 0, 0], 'hole', 'const c = S.cross.ch; c.even = 99; c.level = true; c.open = true; c.pressure = 0.4;', 5] };
for (const [n, [m, eye, aim, set, wait]] of Object.entries(shots)) { if (only && !only.includes(n)) continue;
  await p.evaluate(({ m, set }) => { const S = __iss.story; if ((S.chapters.find((h) => h.on && h.ch)?.ch ?? S.ch)?.mission !== m) { S.stop(); S.start(m); } __iss.manual = false; eval(set); }, { m, set }); await p.waitForTimeout(900);
  await p.evaluate(async ({ eye, aim, n, wait }) => {
    const A = __iss, S = A.story, P = A.player, T = P.pos.clone(), o = A.R.camera.clone(), t0 = performance.now(); document.querySelectorAll('.objectives,.story-goal').forEach((e) => { e.style.visibility = 'hidden'; });
    const goal = () => { if (aim === 'crack') T.copy(S.leaks.list[0].at); else if (aim === 'frost') T.copy(S.leaks.list[1].at); else { const h = S.cross.props.spots.map((s) => s).sort((a, b) => Math.abs(a.p.x) - Math.abs(b.p.x))[2]; T.copy(h.p); P.pos.copy(h.p).addScaledVector(h.n, 0.55).add({ x: 0.22, y: 0.05, z: 0.1 }); } };
    const ok = () => { const s = (performance.now() - t0) / 1000; if (n.startsWith('jet')) return S.lab.fire > 0.5 && ((A.__f ??= performance.now()), performance.now() - A.__f > 600); if (n === 'warn') return S.lab.warn > 0.6; return s > wait; };
    A.__f = undefined; const mine = (A.__run = (A.__run ?? 0) + 1), hold = () => { P.pos.set(...eye); goal(); P.vel.set(0, 0, 0); o.position.copy(P.pos); o.up.set(0, 1, 0); o.lookAt(T); P.quat.copy(o.quaternion); if (mine === A.__run) requestAnimationFrame(hold); }; hold(); while (!ok() && performance.now() - t0 < 14000) await new Promise((r) => requestAnimationFrame(r));
  }, { eye, aim, n, wait });
  await p.screenshot({ path: `${out}/${n}.png` }); console.log(n, await p.evaluate(async () => { const S = __iss.story; let k = 0; const t = performance.now(); while (performance.now() - t < 1000) { await new Promise((r) => requestAnimationFrame(r)); k++; } return `${k} fps, puffs ${S.burst.vapour.puffs.length} + ${S.leaks.gas.puffs.length}, live ${__iss.audio.live}`; })); }
await b.close();
