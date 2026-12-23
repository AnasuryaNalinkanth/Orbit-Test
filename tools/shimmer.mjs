// How much the image shimmers in a slow pan: node tools/shimmer.mjs [query ...]  e.g. taa=0 taa=1 "taa=1&msaa=0"
// Pans by a fraction of a pixel per frame and compares each frame with the same view rendered at
// 4x4 the pixels and averaged. Prints, per view, the shimmer (frame-to-frame jumps that smooth motion
// can't explain) and the error against the reference, both as rms 8-bit levels.
import { chromium } from '../dev/browser.mjs';
import fs from 'node:fs';
import { writePNG } from './png.mjs';
const W = 640, H = 360, N = 10, STEP = 0.13;
const views = JSON.parse(fs.readFileSync('tools/shots.json', 'utf8')).filter((s) => ['lab', 'node1', 'ext_truss'].includes(s.name));
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const run = async (dpr, query) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  await page.goto(`http://localhost:5173/?capture&nohud&q=high&dpr=${dpr}&${query}`);
  await page.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
  const out = [];
  for (const v of views) out.push(await page.evaluate(({ v, W, H, N, STEP, dpr }) => {
    const a = window.__iss; a.manual = true;
    a.R.grade.quad.material.uniforms.uGrain.value = 0;
    a.poseTime(v); a.setPose(v.p, v.look, v.fov); a.resetExposure(); a.renderFrames(30, 1 / 60);
    a.R.exposure.params.manual = a.exposureInfo().exposure;
    const c = Object.assign(document.createElement('canvas'), { width: W * dpr, height: H * dpr }), x = c.getContext('2d', { willReadFrequently: true });
    const f = (v.fov || 72) * Math.PI / 180, px = 2 * Math.tan(f / 2) / H; // radians per pixel at the centre
    const d = v.look.map((q, i) => q - v.p[i]), frames = [];
    for (let i = -8; i < N; i++) {
      const t = i * STEP * px, co = Math.cos(t), si = Math.sin(t);
      a.setPose(v.p, [v.p[0] + d[0] * co + d[2] * si, v.p[1] + d[1], v.p[2] - d[0] * si + d[2] * co], v.fov);
      a.renderFrames(1, 0);
      if (i < 0) continue;
      x.drawImage(a.R.gl.domElement, 0, 0);
      const p = x.getImageData(0, 0, W * dpr, H * dpr).data; let s = '';
      for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) { // plain average; the browser's own shrinking skips pixels
        let l = 0;
        for (let yy = 0; yy < dpr; yy++) for (let k = ((y * dpr + yy) * W * dpr + q * dpr) * 4, e = k + dpr * 4; k < e; k += 4) l += p[k] * 0.2126 + p[k + 1] * 0.7152 + p[k + 2] * 0.0722;
        s += String.fromCharCode(Math.round(l / dpr / dpr));
      }
      frames.push(btoa(s));
    }
    a.R.exposure.params.manual = 0;
    return frames;
  }, { v, W, H, N, STEP, dpr }));
  await page.close();
  return out.map((fr) => fr.map((b) => Buffer.from(b, 'base64')));
};
// second difference over time: smooth motion cancels out, crawling edges and sparkles don't
const shimmer = (fr) => {
  let s = 0;
  for (let n = 1; n < N - 1; n++) for (let k = 0; k < W * H; k++) { const d = fr[n - 1][k] - 2 * fr[n][k] + fr[n + 1][k]; s += d * d; }
  return Math.sqrt(s / (N - 2) / W / H);
};
const error = (fr, ref) => { let s = 0; for (let n = 0; n < N; n++) for (let k = 0; k < W * H; k++) s += (fr[n][k] - ref[n][k]) ** 2; return Math.sqrt(s / N / W / H); };
const queries = process.argv.length > 2 ? process.argv.slice(2) : [''];
// SHIMMER_MAP=1: skip the reference and save frame | jump-map pictures to captures/
const MAP = !!process.env.SHIMMER_MAP;
const ref = MAP ? null : await run(4, 'taa=0');
if (ref) console.log('reference     ' + views.map((v, i) => `${v.name}: shimmer ${shimmer(ref[i]).toFixed(2)}`).join('   '));
for (const q of queries) {
  const game = await run(1, q);
  if (MAP) views.forEach((v, i) => {
    const o = Buffer.alloc(W * H * 6), g = game[i];
    for (let k = 0; k < W * H; k++) {
      const at = (Math.floor(k / W) * 2 * W + (k % W)) * 3;
      o.fill(g[4][k], at, at + 3);
      o.fill(Math.min(255, Math.abs(g[3][k] - 2 * g[4][k] + g[5][k]) * 6), at + W * 3, at + W * 3 + 3);
    }
    writePNG(`captures/shimmer_${v.name}_${q.replace(/\W/g, '')}.png`, W * 2, H, 3, o);
  });
  console.log((q || 'default').padEnd(14) + views.map((v, i) => `${v.name}: shimmer ${shimmer(game[i]).toFixed(2)} ${ref ? 'error ' + error(game[i], ref[i]).toFixed(1) : ''}`).join('   '));
}
await browser.close();
