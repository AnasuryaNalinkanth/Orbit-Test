// Packs the real sky for the game. Usage: node tools/make-sky.mjs
//   data/sky-src/bsc5.dat.gz (Yale Bright Star Catalogue, 5th edition) -> public/sky/stars.bin
//   data/sky-src/lroc_color_2k.jpg, ldem_3_8bit.jpg (NASA SVS CGI Moon Kit, LRO) -> public/sky/moon.jpg, moon_height.jpg
import fs from 'node:fs';
import zlib from 'node:zlib';

const SRC = 'data/sky-src/', OUT = 'public/sky/';
fs.mkdirSync(OUT, { recursive: true });
const rows = zlib.gunzipSync(fs.readFileSync(SRC + 'bsc5.dat.gz')).toString('latin1').split('\n');
const out = [];
for (const l of rows) {
  if (!l.slice(75, 77).trim()) continue; // a few old entries are not stars and have no position
  const num = (a, b) => Number(l.slice(a, b)), sign = l[83] === '-' ? -1 : 1;
  const ra = (num(75, 77) + num(77, 79) / 60 + num(79, 83) / 3600) * 15, dec = sign * (num(84, 86) + num(86, 88) / 60 + num(88, 90) / 3600);
  const mag = num(102, 107), bv = l.slice(109, 114).trim() ? num(109, 114) : 0.6;
  if (![ra, dec, mag, bv].every(Number.isFinite)) throw new Error('bad row: ' + l.slice(0, 20));
  out.push(ra, dec, mag, bv);
}
fs.writeFileSync(OUT + 'stars.bin', Buffer.from(new Float32Array(out).buffer));
fs.copyFileSync(SRC + 'lroc_color_2k.jpg', OUT + 'moon.jpg'); fs.copyFileSync(SRC + 'ldem_3_8bit.jpg', OUT + 'moon_height.jpg');
console.log(out.length / 4, 'stars');
