// Writes the exact render triangles (same definition, same atlas) for the baker.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Color } from 'three';
import { Kit } from '../src/render/kit.js';
import { buildProps } from '../src/render/props.js';
import { buildRackFronts } from '../src/render/rackFronts.js';
import { buildStation } from '../src/scene/stationDef.js';
import { buildSurfaceMeshes, lightQuads, sceneHash, BAKE_ALBEDO } from '../src/scene/geometry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SPACING = 0.35;

const occ = (v, extra = {}) => ({ type: 'occluder', albedo: [v, v, v], ...extra });
const OCCLUDERS = { white: occ(0.66), rack: occ(0.55), fabric: occ(0.6, { vertexColors: true }), metal: occ(0.5), darkMetal: occ(0.1), blueRail: occ(0.2),
  cloth: occ(1, { vertexColors: true }), anodised: occ(1, { vertexColors: true }), plastic: occ(1, { vertexColors: true, userData: { base: new Color(0x1a1b1e) } }), cable: occ(1, { vertexColors: true }), glassDark: occ(0.02), rubber: occ(0.03), visor: occ(0.5) };

export function exportScene(file = path.join(ROOT, 'baker', 'build', 'scene.bin')) {
  Kit.plain = true;
  const station = buildStation();
  const built = buildSurfaceMeshes(station);
  const tris = [];
  for (const m of built.meshes) {
    const albedo = BAKE_ALBEDO[m.surface.mat] || BAKE_ALBEDO.occluder;
    for (let i = 0; i < m.indices.length; i += 3) {
      const id = [m.indices[i], m.indices[i + 1], m.indices[i + 2]];
      tris.push([...id.flatMap((k) => [...m.positions.slice(k * 3, k * 3 + 3)]), ...id.flatMap((k) => [...m.uv1s.slice(k * 2, k * 2 + 2)]), ...albedo, 0, 0, 0, m.chart ? 1 : 0]);
    }
  }
  // equipment, bags and cables block and bounce light but receive none themselves (they use the probes)
  let occluders = 0;
  const { sockets } = buildRackFronts(station, built, { props: OCCLUDERS, surfaces: {} }); // so cables run exactly as in the game
  for (const mesh of buildProps(station, { props: OCCLUDERS }, { slotRect: () => ({ x: 0, y: 0, w: 1, h: 1 }), material: OCCLUDERS.glassDark }, sockets).root.children) {
    if (mesh.isInstancedMesh || !mesh.geometry) continue; // indicator lights, and the thin suit hoses
    const g = mesh.geometry, pos = g.attributes.position, col = g.attributes.color, a = mesh.material.albedo;
    const n = g.index ? g.index.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const id = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
      const tint = col ? [col.getX(id[0]), col.getY(id[0]), col.getZ(id[0])] : [1, 1, 1];
      tris.push([...id.flatMap((k) => [pos.getX(k), pos.getY(k), pos.getZ(k)]), 0, 0, 0, 0, 0, 0, ...a.map((v, k) => v * tint[k]), 0, 0, 0, 0]);
      occluders++;
    }
  }
  for (const q of lightQuads(station)) {
    const [a, b, c, d] = q.corners, n = q.light.n;
    for (let [p, r, s] of [[a, b, c], [a, c, d]]) {
      const e1 = r.map((v, k) => v - p[k]), e2 = s.map((v, k) => v - p[k]);
      const facing = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
      if (facing < 0) [r, s] = [s, r];
      tris.push([...p, ...r, ...s, 0, 0, 0, 0, 0, 0, 0.7, 0.7, 0.7, ...q.emission, 0]);
    }
  }
  const { min, max } = station.bounds;
  const dims = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / SPACING) + 1);
  const zones = station.zones.flatMap((z) => [...z.min, ...z.max]);
  const head = Buffer.alloc(6 * 4 + 4 * 4 + 4);
  [tris.length, built.atlas.width, built.atlas.height, ...dims].forEach((v, i) => head.writeInt32LE(v, i * 4));
  [...min, SPACING].forEach((v, i) => head.writeFloatLE(v, 24 + i * 4));
  head.writeInt32LE(zones.length / 6, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(new Float32Array(zones).buffer), Buffer.from(new Float32Array(tris.flat()).buffer)]));
  return { file, triangles: tris.length, occluders, atlas: built.atlas, dims, min: [...min], spacing: SPACING, sceneHash: sceneHash(station, built) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(exportScene());
