import { describe, expect, it } from 'vitest';
import { Chapter12, IGNORE, T } from '../src/story/chapter12.js';

const run = (c, s, f = () => ({})) => { const out = []; for (let t = 0; t < s; t += 0.05) { c.update(0.05, f(c)); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
const lit = () => { const c = new Chapter12(); c.act('sit'); run(c, T.sit + 0.1); c.act('fire'); return c; };
/** Someone who sees the dot leave the middle and pushes it back, a little late. */
const person = (c) => ({ x: c.x > 0.25 ? -1 : c.x < -0.25 ? 1 : 0, y: c.y > 0.25 ? -1 : c.y < -0.25 ? 1 : 0 });

describe('chapter 12', () => {
  it('fires only once he is strapped in', () => { const c = new Chapter12(); expect(c.act('fire')).toBe(false); expect(c.act('sit')).toBe(true); expect(c.act('fire')).toBe(false); run(c, T.sit + 0.1); expect(c.act('fire')).toBe(true); expect(c.act('fire')).toBe(false); });
  it('a person who pushes back gets down without being sent back', () => { const c = lit(), e = types(run(c, T.land + T.rest + 1, person)); expect(e).not.toContain('lost'); for (const k of ['cutoff', 'glow', 'steer', 'white', 'grey', 'clear', 'land', 'mission']) expect(e).toContain(k); expect(e.filter((x) => x === 'tug').length).toBe(3); expect(c.mission).toBe('end'); });
  it('letting go of the control sets off the alarm, and ignoring it goes back to the engine', () => { const c = lit(), e = types(run(c, T.fade)); expect(e).toContain('alarm'); expect(e).toContain('lost'); expect(e.indexOf('lost')).toBeGreaterThan(e.indexOf('alarm')); expect(c.seated).toBe(true); expect(c.act('fire')).toBe(true); expect(IGNORE).toBe(10); });
  it('weight comes back: none, a push, over four, then one', () => { const c = lit(); expect(new Chapter12().weight).toBe(0); c.run = 5; expect(c.weight).toBeCloseTo(0.35, 1); c.run = T.burn + 1; expect(c.weight).toBeLessThan(0.05); c.run = T.white + 4; expect(c.weight).toBeGreaterThan(3.8); c.run = 90; expect(c.weight).toBeCloseTo(1, 1); });
  it('fire gives way to cloud before the ground is there', () => { const c = lit(); c.run = T.white; expect(c.heat).toBeGreaterThan(0.95); expect(c.white).toBe(1); c.run = T.grey; expect(c.heat).toBe(0); expect(c.cloud).toBe(1); c.run = 100; expect(c.cloud).toBe(0); expect(c.height).toBeGreaterThan(50); c.run = T.land; expect(c.height).toBe(0); });
  it('goes outside for the parachutes only, with cloud at both ends, and can be skipped', () => { const c = lit(); c.run = T.shot[0] - 0.1; expect(c.outside).toBe(false); expect(c.act('skip')).toBe(false); c.run = T.shot[0]; expect(c.outside).toBe(true); expect(c.cloud).toBe(1); for (const s of T.tugs) { expect(s).toBeGreaterThan(T.shot[0]); expect(s).toBeLessThan(T.shot[1] - 3); } c.run = T.shot[1] - 0.01; expect(c.cloud).toBe(1); for (const o of c.opened) expect(o).toBeCloseTo(1, 2); c.run = T.shot[1]; expect(c.outside).toBe(false); c.run = 76; expect(c.act('skip')).toBe(true); expect(c.outside).toBe(false); expect(c.act('skip')).toBe(false); });
});
