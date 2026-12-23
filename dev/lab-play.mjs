// Chapter 2 with real keys: through the hatch, along the clear way, to the far side: node dev/lab-play.mjs outDir [start]
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const out = process.argv[2] ?? 'captures/lab', at = process.argv[3] ?? '2.1'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500))); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 700)));
await p.addInitScript((at) => localStorage.setItem('story', at), at); await p.goto((process.env.GAME ?? 'http://localhost:5173/') + '?prof'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 45000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? 'not ready'))); process.exit(1); }
await p.click('button:visible >> nth=0'); await p.waitForTimeout(900); const files = [];
const shot = async (n) => { files.push(`${n}.png`); await p.screenshot({ path: `${out}/${n}.png` }); console.log(n, await p.evaluate(() => { const a = __iss, l = a.story.lab, P = a.player.pos; return `${l.ch?.mission} x ${P.x.toFixed(2)} y ${P.y.toFixed(2)} z ${P.z.toFixed(2)} burns ${l.ch?.scorched} rate ${l.rate.toFixed(0)} rail ${a.player.rail?.module ?? '-'} | ${document.getElementById('prof').textContent.slice(0, 60)}`; })); };
/** Turn to face a point, then hold W until he is near it. */
const go = async (to, near = 0.22, look = to) => { for (let i = 0; i < 34; i++) { const d = await p.evaluate(([to, look]) => { const a = __iss, P = a.player.pos, q = a.player.quat.clone(), T = P.clone().set(...look), m = a.player.quat.clone(); const o = a.R.camera.clone(); o.position.copy(P); o.up.set(0, 1, 0); o.lookAt(T); if (T.distanceTo(P) > 0.05) q.slerp(o.quaternion, 0.6); a.player.quat.copy(q); return P.distanceTo(P.clone().set(...to)); }, [to, look]); if (d < near) break; await p.keyboard.down('KeyW'); await p.waitForTimeout(110); } await p.keyboard.up('KeyW'); };
await shot('hatch'); await go([4.0, 0, 0], 0.2); await p.waitForTimeout(1300); await shot('watch'); await go([2.6, -0.05, 0.05]); await p.waitForTimeout(400); await shot('whole');
for (const [n, q] of [['door', [1.5, -0.1, 0.05]], ['in', [0.75, -0.36, 0.16]], ['pipe', [0.1, -0.5, 0.05]], ['ring', [-0.75, -0.5, 0]], ['lid', [-1.45, -0.5, 0.04]], ['out', [-2.3, -0.1, 0.05]]]) { await go(q, 0.16); await shot(n); }
await go([-2.45, 0, 0.1], 0.2, [-2.6, 0.1, -1]); await p.waitForTimeout(500); await shot('panel');
await b.close(); process.chdir(out); execFileSync('node', ['../../tools/sheet.mjs', `../${out.split('/').pop()}.png`, '3', ...files]);
