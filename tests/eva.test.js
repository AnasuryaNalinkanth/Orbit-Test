import { describe, it, expect } from 'vitest';
import { Spacewalk, LEAK_CHECK } from '../src/game/eva.js';
import { ANCHORS, FOOT, HATCH, HOOK_LENGTH, REEL_LENGTH, ROUTE_RAILS, ROUTE_BOXES, SITE, BOLTS, PLUG, SPARE } from '../src/scene/evaRoute.js';
import { tetherLimit, Rope } from '../src/sim/tether.js';
import { createSystems, stepSystems } from '../src/sim/systems.js';
import { ExteriorWorld } from '../src/sim/exteriorWorld.js';
import { TRUSS } from '../src/render/exterior.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), xyz = (a) => ({ x: a[0], y: a[1], z: a[2] });
const places = { suit: [-7.9, 0, 3.4], panel: [-7.7, 0.2, 6.4], hatch: [HATCH.x, 0, HATCH.z], inner: [-7.7, 0, 5.6] };

describe('spacewalk', () => {
  it('can be played from suiting up to the closed hatch', () => {
    const sys = createSystems(), w = new Spacewalk({ sys, places }), seen = []; let t = 0, ventS = 0, pos = xyz([-7.2, 0, 4]);
    const vel = xyz([0, 0, 0]);
    while (w.step !== 'done' && t < 900) {
      if (w.step !== seen.at(-1)) seen.push(w.step);
      if (w.step === 'travel') for (let i = 1; i < ANCHORS.length && w.step === 'travel'; i++) { pos = xyz(ANCHORS[i].map((v, k) => v + [0, 0.4, 0.1][k])); expect(w.moveHook(pos)).toBe(i); }
      if (w.locked || w.step === 'travel') pos = xyz(FOOT.eye); else if (w.step === 'clip') pos = xyz([HATCH.x, 0, HATCH.z + 0.6]); else if (w.step === 'return') pos = xyz([HATCH.x, 0, HATCH.z - 0.5]); else pos = xyz([-7.2, 0, w.step === 'suitup' ? 3.4 : 6.3]);
      const g = w.targets()[0]?.p ?? [0, 0, 0], l = dist([pos.x, pos.y, pos.z], g);
      stepSystems(sys, 0.1, { sunVisible: 1, time: t }); w.update(0.1, { pos, vel, dir: xyz(g.map((v, k) => (v - [pos.x, pos.y, pos.z][k]) / l)), holding: true });
      if (sys.airlock < 100) expect(w.inner).toBe(1); // the station's air is behind a shut hatch whenever the lock is not full
      if (w.outer < 1) expect(sys.airlock).toBeLessThan(1); // and the outer one only moves in vacuum
      if (w.step.startsWith('venting')) ventS += 0.1; t += 0.1;
    }
    expect(seen).toEqual(['suitup', 'seal', 'sealing', 'vent1', 'venting1', 'check', 'venting2', 'hatch', 'opening', 'clip', 'travel', 'unplug', 'loosen', 'pull', 'stow', 'insert', 'tighten', 'replug', 'unlock', 'return', 'close', 'closing', 'repress', 'unseal', 'unsealing']);
    expect(w.repaired).toBe(true); expect(w.unit).toBe('new'); expect(w.bracket).toBe('old');
    expect(ventS).toBeGreaterThan(40); expect(ventS).toBeLessThan(80);
  });
  const at = (w, p, more = {}) => { const g = w.targets()[0]?.p ?? [0, 0, 0], pos = xyz(p), l = dist(p, g) || 1; w.update(0.1, { pos, vel: xyz([0, 0, 0]), dir: xyz(g.map((v, k) => (v - p[k]) / l)), holding: true, ...more }); return pos; };
  it('always lets you reach the work once your boots are locked, whichever ring you hooked last', () => {
    for (let ring = 0; ring < ANCHORS.length; ring++) { const w = new Spacewalk({ sys: createSystems(), places }); w.go('travel'); w.reel = true; w.hatchOpen = true; w.hook = ring; w.complete('feet'); const pos = at(w, FOOT.eye, { outside: true, holding: false }); expect(dist([pos.x, pos.y, pos.z], FOOT.eye)).toBeLessThan(1e-9); }
  });
  it('stays outside along the boom, behind the plane of the hatch', () => {
    const w = new Spacewalk({ sys: createSystems(), places }); w.go('return'); w.reel = true; w.hatchOpen = true;
    at(w, [-4, 3, 6.3], { outside: true }); expect(w.step).toBe('return'); expect(w.reel).toBe(true);
    at(w, [HATCH.x, 0, 6.9], { outside: false }); expect(w.step).toBe('close');
  });
  it('does not close the hatch again while E is still held, and lets you give up and go back in', () => {
    const w = new Spacewalk({ sys: createSystems(), places }), lock = [HATCH.x, 0, 6.3]; w.suited = true; w.go('hatch');
    for (let i = 0; i < 100; i++) at(w, lock, { outside: false }); expect(w.hatchOpen).toBe(true);
    at(w, lock, { outside: false, holding: false }); for (let i = 0; i < 80; i++) at(w, lock, { outside: false }); expect(w.hatchOpen).toBe(false); expect(w.sys.airlockTarget).toBeCloseTo(101.3);
  });
  it('will not shut a hatch on you, and will not vent from the wrong side of it', () => {
    const w = new Spacewalk({ sys: createSystems(), places }); w.suited = true; w.go('seal'); at(w, [-7.2, 0, 4.2]); expect(w.targets()).toEqual([]);
    for (let i = 0; i < 20; i++) at(w, [-7.2, 0, 6.3]); expect(w.step).toBe('sealing'); const was = w.inner; for (let i = 0; i < 50; i++) at(w, [-7.2, 0, 5.4], { clear: { inner: false, outer: true } }); expect(w.inner).toBe(was); expect(w.step).toBe('sealing');
    for (let i = 0; i < 30; i++) at(w, [-7.2, 0, 6.3], { holding: false }); expect(w.step).toBe('vent1');
  });
  it('waits at the suit check until it is confirmed', () => {
    const sys = createSystems(), w = new Spacewalk({ sys, places }); w.go('vent1'); w.complete('panel');
    for (let i = 0; i < 1200; i++) { stepSystems(sys, 0.1, { sunVisible: 1, time: 0 }); w.update(0.1, { pos: xyz([0, 0, 0]), vel: xyz([0, 0, 0]), dir: xyz([0, 1, 0]), holding: false }); }
    expect(w.step).toBe('check'); expect(sys.airlock).toBeCloseTo(LEAK_CHECK, 1);
  });
  it('puts everything within reach of the foot plate and every anchor within a hook length of the next', () => {
    for (const p of [...BOLTS, PLUG]) expect(dist(p, FOOT.eye)).toBeLessThan(1.05);
    expect(dist(SPARE.p, FOOT.eye)).toBeLessThan(1.5);
    for (let i = 1; i < ANCHORS.length; i++) expect(dist(ANCHORS[i], ANCHORS[i - 1])).toBeLessThan(HOOK_LENGTH - 0.4);
    expect(dist(ANCHORS.at(-1), FOOT.eye)).toBeLessThan(HOOK_LENGTH); expect(dist(ANCHORS[0], SITE.p)).toBeLessThan(REEL_LENGTH);
  });
  it('has rails close enough together to climb the whole way, with room for the body', () => {
    const world = new ExteriorWorld([{ min: [-TRUSS.half, TRUSS.y - TRUSS.half, TRUSS.z0], max: [TRUSS.half, TRUSS.y + TRUSS.half, TRUSS.z1] }, ...ROUTE_BOXES]);
    const mid = ROUTE_RAILS.map((r) => r.a.map((v, k) => (v + r.b[k]) / 2 + r.n[k] * 0.47)), left = new Set(mid.keys()), q = [0]; left.delete(0);
    while (q.length) { const i = q.pop(); for (const j of [...left]) if (dist(mid[i], mid[j]) < 1.7) { left.delete(j); q.push(j); } }
    expect([...left]).toEqual([]);
    for (const m of mid) expect(world.nearestSurface(m, 5).dist).toBeGreaterThan(0.3);
    expect(world.nearestSurface(FOOT.eye, 5).dist).toBeGreaterThan(0.3);
  });
});
describe('tether', () => {
  it('stops you at its length and springs back gently', () => {
    const p = xyz([0, 0, 0]), v = xyz([1, 0.2, 0]); let far = 0, jerk = 0;
    for (let i = 0; i < 900; i++) { p.x += v.x / 60; p.y += v.y / 60; p.z += v.z / 60; jerk = Math.max(jerk, tetherLimit(p, v, [0, 0, 0], 4)); far = Math.max(far, Math.hypot(p.x, p.y, p.z)); }
    expect(far).toBeLessThanOrEqual(4 + 1e-9); expect(jerk).toBeGreaterThan(0.9); expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.5);
  });
  it('keeps the rope attached at both ends without stretching', () => {
    const r = new Rope(28, 4); for (let i = 0; i < 600; i++) r.step(1 / 60, [0, 0, 0], [2 + Math.sin(i / 40), 0.3, 0]);
    const seg = []; for (let i = 0; i < 27; i++) seg.push(Math.hypot(...[0, 1, 2].map((k) => r.p[i * 3 + 3 + k] - r.p[i * 3 + k])));
    expect([...r.p].every(Number.isFinite)).toBe(true); expect(Math.max(...seg)).toBeLessThan((4 / 27) * 1.25); expect(r.p[0]).toBe(0);
  });
});
