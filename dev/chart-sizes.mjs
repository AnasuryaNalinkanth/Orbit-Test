// Writes down how many lightmap texels each surface gets, so that every computer lays the atlas out the same way.
// Run before `npm run bake` whenever the station's shape changes: node dev/chart-sizes.mjs
import fs from 'node:fs'; import { buildStation } from '../src/scene/stationDef.js'; import { buildSurfaceMeshes } from '../src/scene/geometry.js';
const c = buildSurfaceMeshes(buildStation(), { sizes: {} }).charts, ids = new Set(c.map((q) => q.id)); if (ids.size !== c.length) throw new Error('two surfaces share an id');
fs.writeFileSync('src/scene/chartSizes.js', `// Made by dev/chart-sizes.mjs. Lightmap texels per surface: [width, height].\nexport const CHART_SIZES = {\n${c.map((q) => `  ${JSON.stringify(q.id)}: [${q.w}, ${q.h}],`).join('\n')}\n};\n`); console.log(c.length, 'surfaces');
