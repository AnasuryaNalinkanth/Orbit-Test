// Debug helper: crop + nearest-upscale a region of a PNG. node tools/crop.mjs in.png out.png x y w h scale
import fs from 'node:fs';
import { decodePNG, writePNG } from './png.mjs';
const [, , inp, out, x0, y0, w, h, sc = '4'] = process.argv;
const img = decodePNG(fs.readFileSync(inp));
const S = +sc, W = +w * S, H = +h * S, c = img.channels;
const o = new Uint8Array(W * H * c);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const sx = +x0 + Math.floor(x / S), sy = +y0 + Math.floor(y / S);
  for (let k = 0; k < c; k++) o[(y * W + x) * c + k] = img.data[(sy * img.width + sx) * c + k];
}
writePNG(out, W, H, c, o);
