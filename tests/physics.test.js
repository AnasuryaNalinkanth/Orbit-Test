import { describe, it, expect } from 'vitest';
import { StaticWorld, Bodies, stepBodies, momentum, STRIDE, DEFAULT_PARAMS } from '../src/sim/physics.js';

const box = (c, h, q) => ({ c, h, q });
// a closed 2x2x2 m cabin made of six slabs
const cabin = new StaticWorld([
  box([0, -1.1, 0], [1.2, 0.1, 1.2]), box([0, 1.1, 0], [1.2, 0.1, 1.2]),
  box([-1.1, 0, 0], [0.1, 1.2, 1.2]), box([1.1, 0, 0], [0.1, 1.2, 1.2]),
  box([0, 0, -1.1], [1.2, 1.2, 0.1]), box([0, 0, 1.1], [1.2, 1.2, 0.1]),
]);
const noDrag = { ...DEFAULT_PARAMS, airDrag: 0, angularDrag: 0 };

describe('zero-g physics', () => {
  it('drifts in a straight line with no forces (Newton I)', () => {
    const b = new Bodies(1); b.set(0, { p: [0, 0, 0], v: [0.1, 0.05, 0], radius: 0.05, mass: 0.2 });
    for (let i = 0; i < 60; i++) stepBodies(b, cabin, 1 / 60, noDrag);
    expect(b.data[0]).toBeCloseTo(0.1, 5); expect(b.data[1]).toBeCloseTo(0.05, 5);
  });
  it('conserves momentum in a free pair collision', () => {
    const b = new Bodies(2);
    b.set(0, { p: [-0.3, 0, 0], v: [0.5, 0, 0], radius: 0.05, mass: 0.2 });
    b.set(1, { p: [0.3, 0.01, 0], v: [-0.2, 0, 0], radius: 0.05, mass: 0.5 });
    const before = momentum(b);
    let hit = false;
    for (let i = 0; i < 120; i++) hit = stepBodies(b, cabin, 1 / 60, noDrag).some((e) => e.j === 1) || hit;
    const after = momentum(b);
    expect(hit).toBe(true);
    for (let k = 0; k < 3; k++) expect(after.p[k]).toBeCloseTo(before.p[k], 5);
    expect(after.ke).toBeLessThanOrEqual(before.ke + 1e-9);
  });
  it('never tunnels through a wall at 3 m/s', () => {
    const b = new Bodies(1); b.set(0, { p: [0, 0, 0], v: [3, 0, 0], radius: 0.05, mass: 0.2 });
    for (let i = 0; i < 300; i++) { stepBodies(b, cabin, 1 / 60, noDrag); expect(Math.abs(b.data[0])).toBeLessThan(1.0); }
  });
  it('bounces with the configured restitution', () => {
    const b = new Bodies(1); b.set(0, { p: [0.5, 0, 0], v: [1, 0, 0], radius: 0.05, mass: 0.2 });
    for (let i = 0; i < 60; i++) stepBodies(b, cabin, 1 / 60, noDrag);
    expect(b.data[3]).toBeCloseTo(-DEFAULT_PARAMS.restitution, 2);
  });
  it('picks up spin from a glancing contact', () => {
    const b = new Bodies(1); b.set(0, { p: [0, -0.9, 0], v: [0.5, -0.3, 0], radius: 0.05, mass: 0.2 });
    for (let i = 0; i < 60; i++) stepBodies(b, cabin, 1 / 60, noDrag);
    const w = Math.hypot(b.data[10], b.data[11], b.data[12]);
    expect(w).toBeGreaterThan(0.5);
  });
  it('raycasts against an oriented box', () => {
    const s = Math.SQRT1_2;
    const w = new StaticWorld([box([5, 0, 0], [0.5, 0.5, 0.5], [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)])]);
    const hit = w.raycast([0, 0, 0], [1, 0, 0], 20);
    expect(hit).not.toBeNull();
    expect(hit.t).toBeCloseTo(5 - 0.5 / Math.cos(Math.PI / 4) * s * Math.SQRT2 * Math.cos(Math.PI / 4) / s * s, 0); // ~4.29
    expect(hit.t).toBeGreaterThan(4.2); expect(hit.t).toBeLessThan(4.35);
  });
});
