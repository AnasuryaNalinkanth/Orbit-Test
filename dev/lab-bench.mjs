// Frame times at 1080p in the story's heaviest places, played live: node dev/lab-bench.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.addInitScript(() => localStorage.setItem('story', '2.1')); await p.goto(process.argv[2] ?? 'http://localhost:5173/?prof'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 }); await p.click('button:visible >> nth=0'); await p.waitForTimeout(1500);
console.log('quality', await p.evaluate(() => JSON.stringify(__iss.quality).slice(0, 300)));
for (const [n, pos, look] of [['harmony', [7, 0, 0], [5, 0, 0]], ['hatch', [4.4, 0, 0], [0, 0, 0]], ['whole', [2.3, 0, 0], [-0.75, 0, 0]], ['inside', [0.1, -0.5, 0.05], [-1.4, -0.2, 0]], ['ring', [-0.75, -0.5, 0], [-0.4, 0.3, 0.4]], ['mei', [-2.4, 0.05, 0.1], [-3.2, 0, -0.6]], ['back', [-2.9, 0.1, 0.1], [0, 0, 0]]]) {
  console.log(n.padEnd(8), await p.evaluate(async ([pos, look]) => { const a = __iss, P = a.player, o = a.R.camera.clone(), T = P.pos.clone().set(...look), ms = [], gpu = []; let last = performance.now(); const t0 = last;
    while (performance.now() - t0 < 5000) { P.pos.set(...pos); P.vel.set(0, 0, 0); o.position.copy(P.pos); o.lookAt(T); P.quat.copy(o.quaternion); await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); if (n - t0 > 2000) { ms.push(n - last); gpu.push(a.R.timer.last); } last = n; }
    ms.sort((x, y) => x - y); gpu.sort((x, y) => x - y); const q = (l, k) => l[Math.floor(l.length * k)].toFixed(1); return `frame median ${q(ms, 0.5)} ms, 95% ${q(ms, 0.95)}, worst ${q(ms, 0.999)} | GPU median ${q(gpu, 0.5)} | ${document.getElementById('prof').textContent.match(/draws.*scale [\d.]+/)?.[0]}`; }, [pos, look]));
}
await b.close();
