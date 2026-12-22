// Export -> compile -> path trace -> public/bake/. Usage: npm run bake [-- spp bounces]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportScene } from './export-scene.mjs';
import { buildBaker } from './build-baker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'bake');
const spp = +(process.argv[2] || 768), bounces = +(process.argv[3] || 5);

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // leave the computer usable; the tracer inherits this
const s = exportScene();
const exe = buildBaker();
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
execFileSync(exe, [s.file, OUT, String(spp), String(spp), String(bounces)], { stdio: 'inherit' });
const seconds = (Date.now() - t0) / 1000;
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({
  sceneHash: s.sceneHash, spp, bounces, seconds,
  atlas: { width: s.atlas.width, height: s.atlas.height }, lightmap: { file: 'lightmap.bin' },
  probes: { files: [0, 1, 2, 3].map((i) => `probe${i}.bin`), dims: s.dims, min: s.min, spacing: s.spacing },
}, null, 2));
console.log(`baked in ${seconds.toFixed(1)} s -> public/bake`);
