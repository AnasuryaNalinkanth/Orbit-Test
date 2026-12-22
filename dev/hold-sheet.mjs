// Two tidy sheets of close-ups for people: node dev/hold-sheet.mjs holdDir gloveDir
import { execFileSync } from 'node:child_process'; import fs from 'node:fs';
const [d, g] = process.argv.slice(2), pick = (dir, k) => fs.readdirSync(dir).filter((f) => f.endsWith(`-${k}.png`)).map((f) => `${dir}/${f}`);
execFileSync('node', ['tools/sheet.mjs', 'captures/held-bare.png', '4', ...pick(d, 'a').slice(0, 20)]); execFileSync('node', ['tools/sheet.mjs', 'captures/held-behind.png', '4', ...pick(d, 'b')]); if (g) execFileSync('node', ['tools/sheet.mjs', 'captures/held-gloves.png', '4', ...pick(g, 'a')]);
