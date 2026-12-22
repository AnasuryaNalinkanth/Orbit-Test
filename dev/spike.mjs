// Which system causes periodic slow GPU frames? Switches one off at a time and lists the slow frames.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5173/?capture&quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 });
console.log((await p.evaluate(async () => {
  const a = __iss, P = a.player, H = a.spacewalk, res = []; a.manual = true; P.enabled = true; await a.loadEarth(); H.wear(true); a.sys.airlock = a.sys.airlockTarget = 0; H.walk.go('travel'); a.setEva(true);
  const gl = a.R.gl, ctx = gl.getContext(), px = new Uint8Array(4), raf = () => new Promise(requestAnimationFrame), nop = () => {};
  const run = async (name, n = 130) => { const slow = [], wall = []; for (let i = 0; i < n; i++) { P.pos.set(-2.54, 3.98, 9.6); P.vel.set(0, 0, 0); const t = performance.now(); a.renderFrames(1, 1 / 60); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); const w = performance.now() - t; if (i > 20) { wall.push(w); if (a.stats().gpuMs > 20) slow.push(i); } await raf(); } wall.sort((x, y) => x - y); res.push(`${name}: slow ${slow.join()} | wall median ${wall[wall.length >> 1].toFixed(1)} p95 ${wall[Math.floor(wall.length * .95)].toFixed(1)} max ${wall.at(-1).toFixed(1)}`); };
  await run('warm up'); await run('all on');
  const pr = a.probes ?? null; if (pr) { const u = pr.update; pr.update = nop; await run('no reflections'); pr.update = u; } else res.push('no probes handle');
  const sm = gl.shadowMap; sm.enabled = false; await run('no shadows'); sm.enabled = true;
  a.clock.timeScale = 0; await run('clock stopped'); a.clock.timeScale = 5;
  const scr = a.screens; if (scr?.update) { const u = scr.update; scr.update = nop; await run('no screens'); scr.update = u; } else res.push('no screens handle');
  a.R.gl.info.autoReset; await run('all on again');
  return res;
})).join('\n')); await b.close();
