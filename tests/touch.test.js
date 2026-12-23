import { describe, it, expect } from 'vitest'; import * as THREE from 'three';
import { Touch, outline } from '../src/game/touch.js'; import { Solid } from '../src/game/solid.js'; import { Bodies, STRIDE, StaticWorld, stepBodies } from '../src/sim/physics.js';
const mesh = (w, h, d, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); return m; }, make = (o, mass) => ({ object: o, mass, shape: outline(o) });
const play = (items, bodies, solid, secs, each = () => {}) => { const T = new Touch(items), empty = new StaticWorld([]), hits = []; for (let t = 0; t < secs; t += 1 / 60) { stepBodies(bodies, empty, 1 / 60); T.update(bodies.data, solid, -1, () => {}, (e) => hits.push(e)); each(bodies.data); } return hits; };
const far = (it, d, i, axis) => Math.max(...it.shape.pts.map((p) => p.clone().applyQuaternion(new THREE.Quaternion(d[i * STRIDE + 6], d[i * STRIDE + 7], d[i * STRIDE + 8], d[i * STRIDE + 9])).getComponent(axis) + d[i * STRIDE + axis]));
describe('loose things', () => {
  it('a thrown wrench does not poke through a thin panel, however it tumbles', () => {
    const solid = new Solid(); solid.addMeshes(mesh(2, 2, 0.002, 0, 0, 1));
    for (const [speed, spin] of [[0.6, 2], [2.8, 4], [2.8, 0], [6, 9]]) { const w = make(mesh(0.02, 0.17, 0.006), 0.14), b = new Bodies(1); b.set(0, { p: [0, 0, 0], v: [0.1, 0, speed], w: [spin, 1, 0], radius: w.shape.core, mass: 0.14 }); let worst = -1; const hits = play([w], b, solid, 3, (d) => { worst = Math.max(worst, far(w, d, 0, 2) - 0.999); }); expect(worst).toBeLessThan(0.004); expect(hits.length).toBeGreaterThan(0); expect(b.data[5]).toBeLessThan(0); }
  });
  it('two things knock each other away and keep their momentum', () => {
    const A = make(mesh(0.02, 0.17, 0.006), 0.14), B = make(mesh(0.14, 0.2, 0.01), 0.3), b = new Bodies(2); b.set(0, { p: [0.02, 0.03, -0.5], v: [0, 0, 1.5], w: [3, 0, 0], radius: A.shape.core, mass: 0.14 }); b.set(1, { p: [0, 0, 0], radius: B.shape.core, mass: 0.3 });
    const hits = play([A, B], b, null, 1.5), d = b.data; expect(hits.length).toBeGreaterThan(0); expect(d[STRIDE + 5]).toBeGreaterThan(0.1); expect(d[2]).toBeLessThan(d[STRIDE + 2]); expect(0.14 * d[5] + 0.3 * d[STRIDE + 5]).toBeGreaterThan(0.14 * 1.5 * 0.7); expect(0.14 * d[5] + 0.3 * d[STRIDE + 5]).toBeLessThan(0.14 * 1.5 * 1.05);
  });
  it('comes to no harm resting against a wall', () => {
    const solid = new Solid(); solid.addMeshes(mesh(2, 2, 0.1, 0, 0, 1)); const w = make(mesh(0.1, 0.1, 0.1), 0.2), b = new Bodies(1); b.set(0, { p: [0, 0, 0.899], v: [0, 0, 0.001], radius: w.shape.core, mass: 0.2 }); play([w], b, solid, 5); expect(Math.hypot(b.data[3], b.data[4], b.data[5])).toBeLessThan(0.05); expect(b.data[2]).toBeGreaterThan(0.8);
  });
});
