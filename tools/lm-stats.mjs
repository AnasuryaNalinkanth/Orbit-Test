// Mean baked lamp light per module, area weighted: node tools/lm-stats.mjs [lightmap.bin]
import fs from 'node:fs';
import { DataUtils } from 'three';
import { buildStation } from '../src/scene/stationDef.js';
import { buildSurfaceMeshes, ATLAS_PAD } from '../src/scene/geometry.js';
const raw = fs.readFileSync(process.argv[2] || 'public/bake/lightmap.bin');
const px = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2);
const b = buildSurfaceMeshes(buildStation()), out = {};
if (px.length !== b.atlas.width * b.atlas.height * 4) throw new Error('lightmap does not match the current atlas');
for (const m of b.meshes) {
  if (!m.chart) continue;
  const o = (out[m.surface.module] ??= [0, 0]);
  for (let y = ATLAS_PAD; y < m.chart.h - ATLAS_PAD; y++) for (let x = ATLAS_PAD; x < m.chart.w - ATLAS_PAD; x++) {
    const v = DataUtils.fromHalfFloat(px[((m.chart.y + y) * b.atlas.width + m.chart.x + x) * 4 + 1]);
    if (v > 0) { o[0] += v; o[1]++; }
  }
}
console.log(Object.entries(out).map(([k, [s, n]]) => `${k} ${(s / n).toFixed(3)}`).join('  '));
