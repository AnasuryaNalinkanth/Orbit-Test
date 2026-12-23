#!/usr/bin/env node
// Turns the NASA maps in data/earth-src into game files:
//   public/textures/earth_{albedo,aux,clouds}.png   whole globe, 4096 x 2048
//   public/earth/{c,d}_X_Y.webp                     16 x 8 tiles at the maps' full 1.85 km per pixel
// aux / d channels: height (255 = 6400 m), water, city lights, depth (255 = sea level, 0 = -8000 m).
// The d tiles hold the four channels as grey planes stacked top to bottom, which compresses cleanly.
// The browser does the decoding; the page is served from this machine only.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../dev/browser.mjs';
import { writePNG } from './png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'data', 'earth-src'), TEX = path.join(ROOT, 'public', 'textures'), OUT = path.join(ROOT, 'public', 'earth');
const FILES = { col: 'world.200407.3x21600x10800.jpg', elev: 'gebco_08_rev_elev_21600x10800.jpg', bath: 'gebco_08_rev_bath_21600x10800.jpg', night: 'BlackMarble_2016_3km_gray.jpg', cloud: 'cloud_combined_2048.jpg' };
for (const f of Object.values(FILES)) if (!fs.existsSync(path.join(SRC, f))) throw new Error(`missing ${f}: see docs/references/earth/INDEX.md`);
fs.mkdirSync(OUT, { recursive: true });

const srv = http.createServer((q, r) => {
  const name = q.url.slice(1);
  if (q.method === 'POST') {
    const parts = []; q.on('data', (d) => parts.push(d)).on('end', () => {
      const buf = Buffer.concat(parts), m = /^([a-z_]+)-(\d+)x(\d+)x(\d)$/.exec(name), t = /^[cd]_\d+_\d+$/.test(name);
      if (m) writePNG(path.join(TEX, `${m[1]}.png`), +m[2], +m[3], +m[4], buf);
      else if (t) fs.writeFileSync(path.join(OUT, `${name}.webp`), buf);
      r.end();
    });
  } else if (Object.values(FILES).includes(name)) fs.createReadStream(path.join(SRC, name)).pipe(r);
  else { r.setHeader('content-type', 'text/html'); r.end('<body>'); }
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r));
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage();
p.on('console', (m) => console.log(m.text()));
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
await p.evaluate(async (FILES) => {
  const blob = {};
  for (const [k, f] of Object.entries(FILES)) blob[k] = await (await fetch('/' + f)).blob();
  const post = (name, body) => fetch('/' + name, { method: 'POST', body });
  const canvas = (w, h) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, alpha: false });
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // deep sea from the depth map; shallow seas, reefs and lakes from their colour (almost no red, or nearly black)
  const water = (r, g, bl, bath, elev) => {
    const m = Math.max(g, bl), low = ss(6, 2, elev);
    const tinted = ss(0.5, 0.25, r / (m + 2)) * ss(0.35, 0.6, bl / (g + 1)), black = ss(40, 24, r + g + bl) * ss(0.28, 0.5, bl / (g + 1)); // dark rainforest is green, dark sea is not
    const lake = ss(4, 14, bl - Math.max(r, g * 0.92)) * ss(75, 45, r + g);
    return Math.max(ss(254.8, 252, bath) * ss(14, 4, elev), low * Math.max(tinted, black), lake);
  };
  const pack = (C, E, B, N) => {
    const n = E.length / 4, o = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const k = i * 4; o[k] = E[k]; o[k + 1] = 255 * water(C[k], C[k + 1], C[k + 2], B[k], E[k]); o[k + 2] = N[k]; o[k + 3] = B[k]; }
    return o;
  };
  // ---- whole globe
  {
    const W = 4096, H = 2048, get = async (k) => { const x = canvas(W, H); x.drawImage(await createImageBitmap(blob[k], { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' }), 0, 0); return x.getImageData(0, 0, W, H).data; };
    const C = await get('col'), aux = pack(C, await get('elev'), await get('bath'), await get('night')), rgb = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) { rgb[i * 3] = C[i * 4]; rgb[i * 3 + 1] = C[i * 4 + 1]; rgb[i * 3 + 2] = C[i * 4 + 2]; }
    await post(`earth_albedo-${W}x${H}x3`, rgb); await post(`earth_aux-${W}x${H}x4`, aux);
    const c = await get('cloud'), g = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) g[i] = c[i * 4];
    await post(`earth_clouds-${W}x${H}x1`, g);
    console.log('globe done');
  }
  // ---- tiles, one row of the globe at a time
  const NX = 16, NY = 8, T = 1350, P = 5, S = T + 2 * P, W = NX * T, H = NY * T;
  for (let ty = 0; ty < NY; ty++) {
    const row = {};
    for (const [k, s] of [['col', 1], ['elev', 1], ['bath', 1], ['night', 0.625]]) {
      const y0 = Math.max(0, ty * T - P * 2), y1 = Math.min(H, (ty + 1) * T + P * 2);
      row[k] = { bm: await createImageBitmap(blob[k], 0, Math.round(y0 * s), W * s, Math.round((y1 - y0) * s)), y0, s };
    }
    for (let tx = 0; tx < NX; tx++) {
      const cut = (k) => {
        const x = canvas(S, S), { bm, y0, s } = row[k];
        x.imageSmoothingQuality = 'high';
        // draws the neighbours' edge pixels as a border; wraps around the date line, repeats at the poles
        const put = (dx) => x.drawImage(bm, dx * 1 + P - tx * T, y0 - ty * T + P, W, bm.height / s);
        if (ty === 0) x.drawImage(bm, 0, 0, W * s, 1, P - tx * T, 0, W, P); if (ty === NY - 1) x.drawImage(bm, 0, bm.height - 1, W * s, 1, P - tx * T, S - P, W, P);
        put(0); if (tx === 0) put(-W); if (tx === NX - 1) put(W);
        return x;
      };
      const cx = cut('col'), D = pack(...[cx, cut('elev'), cut('bath'), cut('night')].map((x) => x.getImageData(0, 0, S, S).data));
      await post(`c_${tx}_${ty}`, await cx.canvas.convertToBlob({ type: 'image/webp', quality: 0.88 }));
      const st = canvas(S, S * 4), im = st.createImageData(S, S * 4);
      for (let q = 0; q < 4; q++) for (let i = 0; i < S * S; i++) { const o = (q * S * S + i) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = D[i * 4 + q]; im.data[o + 3] = 255; }
      st.putImageData(im, 0, 0);
      await post(`d_${tx}_${ty}`, await st.canvas.convertToBlob({ type: 'image/webp', quality: 0.85 }));
    }
    console.log(`row ${ty + 1} of ${NY}`);
  }
}, FILES);
await b.close(); srv.close();
const all = fs.readdirSync(OUT), mb = (re) => (all.filter((f) => re.test(f)).reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0) / 1048576).toFixed(1);
console.log(`${all.length} tiles: colour ${mb(/^c/)} MB, data ${mb(/^d/)} MB`);
