import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildStation } from '../src/scene/stationDef.js';
import { buildSurfaceMeshes, lightQuads, sceneHash } from '../src/scene/geometry.js';
import { buildProps } from '../src/render/props.js';
import { buildRackFronts } from '../src/render/rackFronts.js';

const station = buildStation();

describe('lighting', () => {
  it('the committed bake matches the current station', () => {
    const man = JSON.parse(fs.readFileSync('public/bake/manifest.json', 'utf8'));
    const built = buildSurfaceMeshes(station);
    expect(man.sceneHash).toBe(sceneHash(station, built));
    expect([man.atlas.width, man.atlas.height]).toEqual([built.atlas.width, built.atlas.height]);
  });

  it('no equipment covers a lamp', () => {
    const mat = () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const names = ['white', 'rack', 'fabric', 'metal', 'darkMetal', 'blueRail', 'plastic', 'cable', 'glassDark', 'cloth', 'visor', 'anodised', 'rubber'];
    const props0 = Object.fromEntries(names.map((n) => [n, mat()]));
    const { sockets } = buildRackFronts(station, buildSurfaceMeshes(station), { props: props0, surfaces: {} });
    const props = buildProps(station, { props: props0 }, { slotRect: () => ({ x: 0, y: 0, w: 1, h: 1 }), material: mat() }, sockets);
    const meshes = props.root.children.filter((m) => !m.isInstancedMesh);
    const ray = new THREE.Raycaster(); ray.far = 0.3;
    const covered = [];
    for (const { light, corners } of lightQuads(station)) {
      const c = corners.map((p) => new THREE.Vector3(...p)), n = new THREE.Vector3(...light.n);
      let hits = 0;
      for (const u of [0.1, 0.5, 0.9]) for (const v of [0.2, 0.8]) {
        ray.set(c[0].clone().lerp(c[1], u).lerp(c[3].clone().lerp(c[2], u), v).addScaledVector(n, 0.002), n);
        if (ray.intersectObjects(meshes).length) hits++;
      }
      if (hits > 2) covered.push(`${light.id} ${hits}/6`);
    }
    expect(covered).toEqual([]);
  }, 30000);
});
