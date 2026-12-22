import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Player } from '../src/game/player.js';
import { ExteriorWorld } from '../src/sim/exteriorWorld.js';
import { ROUTE_RAILS, ROUTE_BOXES, FOOT, HATCH } from '../src/scene/evaRoute.js';
import { TRUSS } from '../src/render/exterior.js';

describe('climbing outside', () => {
  const world = new ExteriorWorld([{ min: [-TRUSS.half, TRUSS.y - TRUSS.half, TRUSS.z0], max: [TRUSS.half, TRUSS.y + TRUSS.half, TRUSS.z1] }, ...ROUTE_BOXES]);
  const stops = [[HATCH.x, 0.9, HATCH.z + 0.7], [HATCH.x, 2.3, 7.0], [-6.3, 3.0, 6.3], [-4.2, 3.0, 6.3], [-2.3, 3.0, 6.4], [-2.15, 3.1, 8.6]];
  const walk = (route) => {
    const P = new Player(world, ROUTE_RAILS, new THREE.PerspectiveCamera()); P.eva = true; P.setRails(ROUTE_RAILS); P.pos.set(...route[0]); P.mouse.right = true; P.keys.add('KeyW'); const times = [];
    for (const q of route.slice(1)) { let n = 0; const g = new THREE.Vector3(...q); while (P.pos.distanceTo(g) > 0.6 && n < 2400) { P.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(P.pos, g, new THREE.Vector3(0, 1, 0))); P.update(1 / 60); n++; } times.push(n); expect(n, `stuck at ${P.pos.toArray().map((v) => v.toFixed(2))} on the way to ${q}`).toBeLessThan(2400); }
    return times;
  };
  it('gets from the hatch to the worksite just by looking ahead, gripping and pushing forward', () => { walk(stops); expect(new THREE.Vector3(...stops.at(-1)).distanceTo(new THREE.Vector3(...FOOT.p))).toBeLessThan(2); });
  it('gets back again', () => { walk(stops.toReversed()); });
});
