// Plays chapter 1 from start to end with simulated input and photographs each moment: node dev/story-play.mjs outDir [from]
import { chromium } from './browser.mjs'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/story', from = process.argv[3] ?? '1.1'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('console', m.text().slice(0, 700)); });
await p.goto((process.env.GAME ?? 'http://localhost:5173/') + '?capture'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 });
await p.evaluate((from) => { const a = __iss; a.manual = true; document.getElementById('help').classList.add('off'); a.setPose([5, 0, 0], [4, 0, 0], 78); a.log = []; a.story.start(from); const on = a.story.on.bind(a.story); a.story.on = (e) => { a.log.push(`${a.story.time.toFixed(1)}s ${e.type} ${e.mission ?? e.what ?? e.text ?? e.n ?? ''}${e.goal ? ' "' + e.goal + '"' : ''}`); on(e); };
  const THREE_ = a.player.pos.constructor, Q = a.player.quat.constructor;
  a.look = (t, k = 0.12) => { const c = a.R.camera.position, d = new THREE_(...t).sub(c).normalize(), f = new THREE_(0, 0, -1).applyQuaternion(a.player.quat); a.player.quat.premultiply(new Q().slerp(new Q().setFromUnitVectors(f, d), k)); };
  a.go = (sec, each) => { for (let i = 0; i < sec * 30; i++) { each?.(); a.player.update(1 / 30); a.renderFrames(1, 1 / 30); } const P = a.player; return `${a.story.ch.mission} t=${a.story.time.toFixed(1)} pos=${P.pos.toArray().map((v) => v.toFixed(2))} v=${P.vel.length().toFixed(2)} rail=${!!P.rail} prompt="${a.interaction.prompt.textContent}" ev=${a.exposureInfo?.()?.toFixed?.(2)}`; };
  a.key = (c) => a.interaction.key({ code: c }); }, from);
const run = async (label, fn, arg) => { const s = await p.evaluate(fn, arg); const log = await p.evaluate(() => __iss.log.splice(0)); console.log(label, '|', s); for (const l of log) console.log('   ', l); await p.screenshot({ path: `${out}/${label}.png` }); };
const at = (m) => from <= m;
if (at('1.1')) {
  await run('01-lids', () => __iss.go(8.6)); await run('02-soft', () => __iss.go(2)); await run('03-vent', () => __iss.go(3.4)); await run('04-line', () => __iss.go(1.5));
  await run('05-room', () => __iss.go(5, () => __iss.look([5, 0, -0.6], 0.06)));
}
if (at('1.2')) {
  await run('06-push', () => { const a = __iss; a.go(1, () => a.look([9.4, 0.45, 1.0], 0.1)); a.player.vel.set(-0.35, 0.25, -0.12); a.player.events.push({ type: 'push' }); return a.go(0.4); });
  await run('07-grab', () => { const a = __iss; a.player.mouse.right = true; return a.go(1.6); });
  await run('08-hand1', () => __iss.go(0.7)); await run('09-hand2', () => __iss.go(1.1)); await run('10-hand3', () => __iss.go(1.4)); await run('11-after', () => { const s = __iss.go(3); __iss.player.mouse.right = false; return s; });
}
await run('11b-until', () => { const a = __iss; for (let i = 0; i < 40 && a.story.ch.mission === '1.2'; i++) a.go(0.5); return a.go(0.1); }); // the drying hand takes as long as it takes
if (at('1.3')) {
  await run('12-panel', () => { const a = __iss; a.player.pos.set(7.45, 0.35, -0.3); a.player.vel.set(0, 0, 0); a.player.spin.set(0, 0, 0); return a.go(1.5, () => a.look([7.17, 0.45, -1.1], 0.2)); });
  await run('13-mute1', () => { const a = __iss; a.go(1, () => a.look(a.story.props.keys[0].at.toArray(), 0.25)); a.key('KeyE'); return a.go(0.6); });
  await run('14-call', () => { const a = __iss; for (const i of [1, 2]) { a.go(1, () => a.look(a.story.props.keys[i].at.toArray(), 0.25)); a.key('KeyE'); } return a.go(1.5, () => a.look([7.17, 0.45, -1.1], 0.2)); });
}
if (at('1.4')) {
  await run('15-hatch', () => { const a = __iss; a.player.pos.set(5.7, 0, -0.1); a.player.vel.set(0, 0, 0); return a.go(1.5, () => a.look([4.5, 0, 0], 0.2)); });
  await run('16-jam', () => { const a = __iss; a.player.pos.set(5.2, 0, -0.2); a.go(1, () => a.look([4.45, 0, -0.44], 0.2)); a.key('KeyE'); return a.go(1.5, () => a.look([4.45, 0, -0.44], 0.2)); });
  await run('17-gap', () => { const a = __iss; a.player.pos.set(4.95, 0.05, -0.12); a.player.vel.set(0, 0, 0); return a.go(2.5, () => a.look([4.36, 0, -0.52], 0.3)); });
}
await run('18-kit', () => { const a = __iss; a.player.pos.set(6.1, 0, -0.2); a.player.vel.set(0, 0, 0); return a.go(2, () => a.look([7.17, 0.1, 1.0], 0.2)); });
await run('19-shears', () => { const a = __iss, f = a.floating, i = a.story.shears, at = () => [...f.state.subarray(i * 16, i * 16 + 3)]; const s = at(); a.player.pos.set(s[0] - 0.5, s[1], s[2] - 0.3); a.player.vel.set(0, 0, 0); a.go(1.2, () => a.look(at(), 0.4)); a.interaction.click(); return a.go(1) + ' held ' + f.held + ' of ' + i; });
await run('20-ready', () => { const a = __iss; a.player.pos.set(4.98, 0.04, -0.18); a.player.vel.set(0, 0, 0); return a.go(1.2, () => a.look([4.36, 0, -0.515], 0.3)); });
await run('21-cut1', () => { __iss.key('KeyE'); return __iss.go(0.4); });
await run('22-cut3', () => { const a = __iss; a.go(1); a.key('KeyE'); a.go(1.2); a.key('KeyE'); return a.go(1.2); });
await run('23-knot', () => __iss.go(2.2)); await run('24-open1', () => __iss.go(2.5, () => __iss.look([3, 0, -0.1], 0.1))); await run('25-open2', () => __iss.go(5, () => __iss.look([1, 0.1, -0.3], 0.1)));
await run('26-end', () => __iss.go(2));
await b.close();
