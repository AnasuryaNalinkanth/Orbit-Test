// Close photographs of the player's own hands in the real game: node dev/hands.mjs outDir
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const out = process.argv[2] ?? 'captures/hands'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 900))); p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://localhost:5173/?capture&nohud&q=high&dpr=2'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
const shots = Object.fromEntries(JSON.parse(fs.readFileSync('tools/shots.json', 'utf8')).map((s) => [s.name, s]));
for (const [n, s] of [['night', shots.cupola_night], ['day', { ...shots.cupola_night, event: undefined, t: 1500 }], ['lab', { ...shots.cupola_night, p: [2.0, 0.1, 0], look: [-1.0, -1.2, 0.05], event: undefined, t: 1500 }]]) {
  const at = await p.evaluate(async (s) => {
    const a = __iss; a.manual = true; a.poseTime(s); a.setPose(s.p, s.look, s.fov); await a.loadEarth(); a.resetExposure(); a.renderFrames(50, 1 / 30);
    return ['handL', 'handR', 'middle1L', 'middle1R'].map((k) => { let o; a.body.root.traverse((q) => { if (q.name === k) o = q; }); const v = a.R.camera.position.clone(); o.getWorldPosition(v); v.project(a.R.camera); return [(v.x + 1) * 960, (1 - v.y) * 540, v.z]; });
  }, s);
  for (const [side, i] of [['L', 2], ['R', 3]]) {
    const [x, y, z] = at[i]; if (z > 1 || x < 0 || x > 1920 || y < 0 || y > 1080) { console.log(n, side, 'off screen'); continue; }
    await p.screenshot({ path: `${out}/${n}${side}.png`, clip: { x: Math.max(0, Math.min(1400, x - 260)), y: Math.max(0, Math.min(700, y - 170)), width: 520, height: 380 } });
  }
}
await b.close();
