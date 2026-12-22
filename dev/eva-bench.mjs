// Frame cost of the spacewalk views at 1080p high: median and 95th percentile GPU time. Run alone.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5173/?capture&quality=high'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 });
const out = await p.evaluate(async () => {
  const a = __iss, P = a.player, H = a.spacewalk, W = H.walk, res = [], spikes = []; a.manual = true; P.enabled = true; await a.loadEarth();
  const V = (q) => P.pos.clone().set(...q), raf = () => new Promise(requestAnimationFrame);
  H.wear(true); a.sys.airlock = a.sys.airlockTarget = 0; W.go('travel'); W.reel = true;
  const views = { hatch: [[-7.2, 0.4, 8.4], [-7.2, 2, 6]], boom: [[-6.4, 3.03, 6.3], [-2, 3.2, 7]], truss: [[-2.1, 3.0, 8], [-1.6, 3.9, 9.6]], site: [[-2.54, 3.98, 9.6], [-1.62, 3.8, 9.6]], earth: [[-2.54, 3.98, 9.6], [-8, -4, 14]], down: [[-2.54, 3.98, 9.6], [-2.5, 2.3, 9.62]] };
  a.setEva?.(true);
  for (const lamp of [false, true]) for (const [n, [pos, look]] of Object.entries(views)) {
    const g = [], c = []; H.lampOn = lamp; let calls = 0;
    for (let i = 0; i < 110; i++) { P.pos.set(...pos); P.vel.set(0, 0, 0); P.quat.setFromRotationMatrix(a.R.camera.matrix.clone().lookAt(P.pos, V(look), V([0, 1, 0]))); const t = performance.now(); P.update(1 / 60); a.renderFrames(1, 1 / 60); c.push(performance.now() - t); await raf(); const s = a.stats?.() ?? {}; if (i > 40) { if (s.gpuMs > 20) spikes.push(`${n}@${i}:${s.gpuMs.toFixed(0)}`); g.push(s.gpuMs); calls = Math.max(calls, s.calls ?? 0); } }
    const q = (l, f) => l.filter(Number.isFinite).sort((x, y) => x - y)[Math.floor(l.length * f)]?.toFixed(1); res.push(`${n}${lamp ? ' lamp' : ''}: GPU ${q(g, 0.5)} / ${q(g, 0.95)} ms, CPU ${q(c.slice(40), 0.5)} / ${q(c.slice(40), 0.95)} ms, calls ${calls}`);
  }
  res.push('slow frames: ' + spikes.join(' ')); return res;
});
console.log(out.join('\n')); await b.close();
