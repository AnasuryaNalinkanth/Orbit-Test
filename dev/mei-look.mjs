// Mei's head from several sides in plain light: node dev/mei-look.mjs out.png [nohair]
import { chromium } from 'playwright-core'; import { execFileSync } from 'node:child_process';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 700 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500))); await p.goto('http://localhost:5173/?capture&nohud&nobody'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 45000 }).catch(() => {});
if (!(await p.evaluate(() => window.__iss?.ready))) { console.log(await p.evaluate(() => String(window.__iss?.error?.stack ?? 'not ready'))); process.exit(1); }
const files = [], bald = process.argv[3] === 'nohair';
for (const [n, d] of Object.entries({ front: [0, 0, -0.55], side: [0.55, 0, -0.03], three: [0.36, 0.06, -0.42], back: [0.2, 0.2, 0.6] })) {
  await p.evaluate(([d, bald]) => { const a = __iss, s = a.story, M = s.mei; a.manual = true; s.active = false; s.props.root.visible = true; s.burst.root.visible = false; s.labProps.root.visible = true; M.group.visible = true;
    const h = M.fig.bone.head; M.group.position.set(0, 0, 0); h.getObjectByName('mei-hair').visible = !bald; M.group.updateMatrixWorld(true); const V = (q) => h.position.clone().set(...q), c = h.localToWorld(V([0, 0.085, 0.0])), e = h.localToWorld(V([d[0], 0.085 + d[1], d[2]])), up = h.localToWorld(V([0, 1.085, 0])).sub(c).normalize(), cam = a.R.camera;
    a.setPose(e.toArray(), c.toArray(), 38); const set = a.setPose; cam.up.copy(up); cam.lookAt(c); cam.up.set(0, 1, 0); cam.updateMatrixWorld(true); const l = s.lamp, side = h.localToWorld(V([0.9, 0.7, -1.2])); l.position.copy(side); l.target.position.copy(c); l.color.set(0xffffff); l.intensity = 1.1; l.angle = 0.6; l.distance = 14; l.updateMatrixWorld(); l.target.updateMatrixWorld(); window.lampKeep = () => { l.intensity = 1.1; }; a.renderFrames(45, 1 / 60); }, [d, bald]);
  const f = `captures/mei-${n}.png`; files.push(f); await p.screenshot({ path: f });
}
await b.close(); execFileSync('node', ['tools/sheet.mjs', process.argv[2] ?? 'captures/mei.png', '2', ...files]);
