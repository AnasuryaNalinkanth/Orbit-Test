// Every loose object held, as the player sees it, then close up from two sides: node dev/hold-shots.mjs outDir [name part] [suit]
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/hold', only = process.argv[3] ?? '', suit = process.argv[4] === 'suit'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 600 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 45000 }); const err = await p.evaluate(() => __iss.error); if (err) { console.log(err); process.exit(1); }
const names = await p.evaluate(async ([only, suit]) => { const a = __iss; await a.solid?.ready; a.manual = true; if (suit) a.body.setSuit(true); const seen = new Set(), f = a.floating; a.list = []; f.items.forEach((it, i) => { const n = it.hold ?? it.name; if (it.liquid || seen.has(n) || !n.includes(only)) return; seen.add(n); a.list.push([i, n]); }); return a.list.map((l) => l[1]); }, [only, suit]);
for (let k = 0; k < names.length; k++) {
  const n = names[k].replace(/\W+/g, '-');
  await p.evaluate((k) => { const a = __iss, f = a.floating, i = a.list[k][0], P = a.player.pos; if (f.held >= 0) f.put(f.held, [0, -40 - k, 0]); f.items[i].object.visible = true; a.setPose([6.6, 0.05, 0], [5, 0, -0.1], 72); f.put(i, [6.0, 0, -0.12]); a.interaction.focusFloat = i; a.interaction.click(); a.renderFrames(60, 1 / 30); }, k);
  await p.screenshot({ path: `${out}/${n}.png` });
  for (const [t, d] of [['a', [-0.06, 0.07, 0.24]], ['b', [-0.26, 0.02, -0.03]]]) {
    await p.evaluate((d) => { const a = __iss, c = a.R.camera, V = c.position.constructor, h = a.body.hands.R; const was = [c.position.clone(), c.quaternion.clone(), c.fov], at = new V(...a.floating.items[a.floating.held].object.position.toArray()).lerp(h.p, 0.4); c.position.copy(new V(...d).applyQuaternion(was[1])).add(at); c.up.set(0, 1, 0); c.lookAt(at); c.fov = 50; c.near = 0.02; c.updateProjectionMatrix(); c.updateMatrixWorld(true); for (let i = 0; i < 16; i++) a.R.render(1 / 60, 1); window.back = () => { c.position.copy(was[0]); c.quaternion.copy(was[1]); c.fov = was[2]; c.updateProjectionMatrix(); c.updateMatrixWorld(true); }; }, d);
    await p.screenshot({ path: `${out}/${n}-${t}.png` }); await p.evaluate(() => back());
  }
}
console.log(names.join(', ')); await b.close();
