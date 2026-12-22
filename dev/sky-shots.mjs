// Photographs the Moon at several phases through a long lens, a setting Sun and Moon, and known constellations.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } }), logs = [];
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && logs.push(m.text().slice(0, 600))); p.on('pageerror', (e) => logs.push(e.message));
await p.goto('http://localhost:5173/?capture&nobody'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? ''))); console.log(logs.join('\n')); process.exit(1); }
fs.mkdirSync('captures/sky', { recursive: true });
await p.evaluate(() => {
  const a = window.__iss; a.manual = true; a.clock.timeScale = 0; document.getElementById('hud').style.display = 'none';
  const V = (x, y, z) => a.player.pos.clone().set(x, y, z);
  window.V = V;
  window.aim = (dir, fov, frames = 25) => { const P = [-4, 14, -14]; const go = () => { a.setPose(P, P.map((v, k) => v + dir[['x', 'y', 'z'][k]] * 10), fov); a.resetExposure(); a.renderFrames(frames, 1 / 60); }; go(); };
  // time of the first moment after t0 that satisfies test(out)
  window.find = (t0, step, n, test) => { for (let i = 0; i < n; i++) { a.clock.setTime(t0 + i * step); a.clock.update?.(0); if (test(a.clock.out)) return t0 + i * step; } return null; };
  window.eq = (ra, dec) => V(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)).applyQuaternion(a.clock.out.eciToBody);
});
const only = process.argv.slice(2); // names to photograph; all by default
const shot = async (name, fn) => { if (only.length && !only.includes(name)) return; console.log(name, JSON.stringify(await p.evaluate(fn))); await p.screenshot({ path: `captures/sky/${name}.png` }); };
const phase = (lo, hi) => `(() => { const a = __iss, t = find(0, 240, 12000, (o) => { const k = Math.acos(o.moonDir.dot(o.sunDir)) * 57.3; return k > ${lo} && k < ${hi} && o.moonDir.y > 0.2; }); if (t === null) return 'none'; a.setTime(t); aim(a.clock.out.moonDir, 0.9); const o = a.clock.out; return { t, phase: +(Math.acos(o.moonDir.dot(o.sunDir)) * 57.3).toFixed(1), day: +(t / 86400).toFixed(1) }; })()`;
await shot('moon_full', phase(172, 180)); await shot('moon_quarter', phase(88, 95)); await shot('moon_crescent', phase(28, 38));
const low = (body, alt0, alt1, more, fov, day = 0) => `(() => { const a = __iss, t = find(${day} * 86400, 1.5, 60000, (o) => { const r = o.earthCenter.length(), e = Math.asin(o.${body}.y), h = r * Math.cos(e) - 6371; return e < 0 && h > ${alt0} && h < ${alt1} && ${more}; }); if (t === null) return 'none'; a.setTime(t); const d = a.clock.out.${body}.clone(); aim(d, ${fov}); return { t, sun: a.clock.out.sunVisible }; })()`;
await shot('sun_set', low('sunDir', 2, 6, 'true', 3)); await shot('moon_set', low('moonDir', 2, 7, 'o.sunVisible < 0.01', 2, 6));
const con = (ra, dec, fov, day = 0) => `(() => { const a = __iss, t = find(${day} * 86400, 20, 9000, (o) => o.sunVisible < 0.001 && o.moonDir.y < 0.1 && eq(${ra} * Math.PI / 180, ${dec} * Math.PI / 180).y > 0.3); a.setTime(t); aim(eq(${ra} * Math.PI / 180, ${dec} * Math.PI / 180), ${fov}, 90); return t; })()`;
await shot('orion', con(84, 0, 34)); await shot('dipper', con(187, 57, 34)); await shot('crux', con(190, -61, 34, 150)); await shot('galaxy', con(266, -29, 80, 180));
if (logs.length) console.log([...new Set(logs)].slice(0, 5).join('\n')); await b.close();
