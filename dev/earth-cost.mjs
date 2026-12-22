// Whole-frame GPU time at 1080p high for Earth-heavy views. With two ports, two versions of the game take turns.
import { chromium } from 'playwright-core';
const ports = process.argv.slice(2); if (!ports.length) ports.push('5173');
const V = { down: { p: [-7.2, -20, -4.5], look: [-7.2, -100, -10], fov: 65, t: 1800 }, horizon: { p: [-7.2, -20, -4.5], look: [100, -45, 10], fov: 65, t: 1500 }, lowsun: { p: [-7.2, -20, -4.5], look: [100, -60, 10], fov: 65, event: 'sunrise', offset: 240 }, cupola: { p: [-7.2, -3.0, -4.5], look: [-7.2, -8, -5.5], fov: 72, t: 1800 } };
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pages = [];
for (const port of ports) { const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); await p.goto(`http://localhost:${port}/?capture&q=high`); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 }); await p.evaluate(() => __iss.R.rays?.done); pages.push([port, p]); }
for (const [name, s] of Object.entries(V)) {
  const got = Object.fromEntries(ports.map((q) => [q, []]));
  for (let round = 0; round < 3; round++) for (const [port, p] of pages) {
    await p.bringToFront();
    got[port].push(...await p.evaluate(async ([s, first]) => {
      const a = __iss, out = []; a.manual = true; if (first) { a.poseTime(s); a.setPose(s.p, s.look, s.fov); await a.loadEarth(); a.resetExposure(); }
      for (let i = 0; i < 50; i++) { a.renderFrames(1, 1 / 60); await new Promise(requestAnimationFrame); if (i > 14) out.push(a.stats().gpuMs); } return out;
    }, [s, round === 0]));
  }
  console.log(name.padEnd(9), ports.map((q) => { const v = got[q].sort((x, y) => x - y); return `${q}: ${v[v.length >> 1].toFixed(1)} / ${v[Math.floor(v.length * 0.95)].toFixed(1)}`; }).join('   '), 'ms (median / p95)');
}
await b.close();
