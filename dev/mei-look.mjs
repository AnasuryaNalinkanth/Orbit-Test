// The head model from the front, side and back, in the Lab's light: node dev/mei-look.mjs out.png
import { chromium } from 'playwright-core'; import { execFileSync } from 'node:child_process';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 900 } });
p.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 500))); await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 45000 });
console.log(await p.evaluate(() => { const a = __iss; a.manual = true; return JSON.stringify(Object.entries(a.body.fig.meshes).map(([n, m]) => [n, m.visible, m.geometry.index.count / 3, m.material.userData.kind])); }));
const files = [];
for (const [n, d] of Object.entries({ front: [0, 0, -0.6], side: [0.6, 0, -0.05], back: [0.1, 0.1, 0.6], three: [-0.42, 0.05, -0.42] })) {
  await p.evaluate((d) => { const a = __iss, B = a.body, h = B.fig.meshes.head; h.visible = true; B.root.visible = true; if (!window.froze) { window.froze = true; B.update = () => {}; B.root.position.set(2.0, 0, 0); B.root.quaternion.identity(); B.root.matrixAutoUpdate = true; B.root.updateMatrixWorld(true); }
    const c = B.fig.bone.head.getWorldPosition(B.root.position.clone()); c.y += 0.03; a.setPose([c.x + d[0], c.y + d[1], c.z + d[2]], [c.x, c.y, c.z], 40); a.renderFrames(40, 1 / 60); }, d); const f = `captures/head-${n}.png`; files.push(f); await p.screenshot({ path: f });
}
await b.close(); execFileSync('node', ['tools/sheet.mjs', process.argv[2] ?? 'captures/head.png', '2', ...files]);
