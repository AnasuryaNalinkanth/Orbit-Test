// Contact sheet of captures: node tools/sheet.mjs out.png cols a.png b.png ...
import fs from 'node:fs';
import { decodePNG, writePNG } from './png.mjs';
const [, , out, cols, ...files] = process.argv;
const imgs = files.map((f) => decodePNG(fs.readFileSync(f)));
const w = imgs[0].width >> 1, h = imgs[0].height >> 1, C = +cols, R = Math.ceil(imgs.length / C);
const data = new Uint8Array(C * w * R * h * 3);
imgs.forEach((im, n) => {
  const ox = (n % C) * w, oy = Math.floor(n / C) * h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++)
    data[((oy + y) * C * w + ox + x) * 3 + k] = im.data[(y * 2 * im.width + x * 2) * im.channels + k];
});
writePNG(out, C * w, R * h, 3, data);
