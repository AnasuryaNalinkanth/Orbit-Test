// Do moving objects leave trails? Floats a real object across the lab, then compares the frame with
// the same moment rendered without history. Prints the mean error in the strip behind the object.
import fs from 'node:fs';
import { chromium } from '../dev/browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5173/?capture&nohud&q=high&noworker&' + (process.argv[2] || ''));
await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
for (const speed of [0.3, 1, 3]) {
  const r = await p.evaluate((speed) => {
    const a = window.__iss; a.manual = true; a.R.grade.quad.material.uniforms.uGrain.value = 0;
    a.poseTime({}); a.setPose([1, 0, 0], [-3, 0, 0], 72); a.resetExposure();
    const f = a.props.floating.find((x) => x.name === 'camera').object, sync = a.floating.sync;
    a.floating.sync = () => {};
    const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), x = c.getContext('2d', { willReadFrequently: true });
    const grab = () => { x.drawImage(a.R.gl.domElement, 0, 0); return x.getImageData(0, 0, 1280, 720).data; };
    f.position.set(-0.5, 0, -0.8); a.renderFrames(30, 1 / 60);
    for (let i = 0; i < 40; i++) { f.position.z = 0.2 - ((39 - i) * speed) / 60; a.renderFrames(1, 1 / 60); }
    const moving = grab(), picture = a.R.gl.domElement.toDataURL('image/png');
    f.visible = false; if (a.R.taa) a.R.taa.reset = true; a.renderFrames(40, 1 / 60); const empty = grab(); f.visible = true;
    if (a.R.taa) a.R.taa.reset = true; a.renderFrames(40, 1 / 60); const still = grab();
    a.floating.sync = sync;
    // trail = pixels showing background once settled, that differ from it while the object is moving
    let n = 0, sum = 0, worst = 0;
    for (let y = 260; y < 460; y++) for (let q = 300; q < 980; q++) {
      const k = (y * 1280 + q) * 4, l = (d) => d[k] * 0.2126 + d[k + 1] * 0.7152 + d[k + 2] * 0.0722;
      if (Math.abs(l(still) - l(empty)) > 2) continue;
      const e = Math.abs(l(moving) - l(empty)); if (e > 8) n++; sum += e; worst = Math.max(worst, e);
    }
    return { trailPixels: n, worst: Math.round(worst), picture };
  }, speed);
  fs.writeFileSync(`captures/ghost_${speed}.png`, Buffer.from(r.picture.split(',')[1], 'base64')); delete r.picture;
  console.log(`${speed} m/s`, JSON.stringify(r));
}
await b.close();
