import { describe, it, expect } from 'vitest';
import GRASPS from '../src/game/grasps.json' with { type: 'json' };
import { HOW } from '../src/game/holds.js';
import { LOOSE } from '../src/render/looseItems.js';
import * as THREE from 'three';
import { medicalItems } from '../src/story/harmonyProps.js';
import { Solid } from '../src/game/solid.js';

describe('holding things', () => {
  const P = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial({ vertexColors: true })) });
  it('has a grip of its own for everything that can be picked up', () => { for (const n of [...Object.keys(LOOSE), ...medicalItems(P).map((i) => i.hold ?? i.name)]) { expect(HOW[n], n).toBeTruthy(); expect(GRASPS[n]?.skin && GRASPS[n]?.glove, n).toBeTruthy(); } });
  it('touches with the fingers it should, and none goes in', () => { for (const [n, g] of Object.entries(GRASPS)) for (const s of ['skin', 'glove']) { expect(g[s].check.deepest, `${n} ${s}`).toBeLessThan(2); expect(Math.max(...g[s].check.gaps), `${n} ${s}`).toBeLessThan(1.6); } });
  it('feels walls and moving doors where they are', () => {
    const S = new Solid(), wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1)), door = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1)); wall.position.z = -3; S.addMeshes(wall); let there = true; S.addMeshes(door, { moving: true, on: () => there });
    door.position.z = -1; door.updateMatrixWorld(true); const h = S.raycast([0, 0, 0], [0, 0, -1]); expect(h.t).toBeCloseTo(0.95, 4); expect(h.n[2]).toBeCloseTo(1, 4); expect(S.nearestSurface([0.2, 0, -0.9], 0.3).dist).toBeCloseTo(0.05, 4);
    there = false; expect(S.raycast([0, 0, 0], [0, 0, -1]).t).toBeCloseTo(2.95, 4); expect(S.nearestSurface([0, 0, 0], 0.5).dist).toBe(Infinity);
  });
});
