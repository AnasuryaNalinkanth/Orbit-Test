import { describe, expect, it } from 'vitest';
import { CALLS, Chapter4, SKIP, UNITS } from '../src/story/chapter4.js';
import { Units } from '../src/story/units.js';
const run = (c, seconds, f = {}) => { const out = []; for (let i = 0; i < seconds * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
describe('chapter 4', () => {
  it('opens the shutters by holding the key, or by pressing it again and again', () => {
    const a = new Chapter4(); run(a, 3, { holding: true }); expect(a.open).toBeGreaterThan(0.4); expect(a.open).toBeLessThan(1); run(a, 2); const was = a.open; run(a, 1); expect(a.open).toBe(was); run(a, 8, { holding: true }); expect(a.mission).toBe('4.2');
    const b = new Chapter4(); for (let i = 0; i < 9; i++) { b.act('wind'); run(b, 1); } expect(b.open).toBe(1);
  });
  it('needs the screen before the radio, and all three channels in any order', () => {
    const c = new Chapter4('4.2'); expect(c.act('radio1')).toBe(false); c.act('wake'); run(c, 7); expect(c.contact).toBeLessThan(660); const said = [];
    for (const n of [2, 1, 3]) { expect(c.act(`radio${n}`)).toBe(true); expect(c.act('radio3')).toBe(false); said.push(...run(c, 11).filter((e) => e.type === 'call').map((e) => e.text), ...[]); } expect(c.mission).toBe('4.3'); expect(c.contact).toBeLessThanOrEqual(SKIP); expect(said).toEqual(CALLS);
  });
  it('ends when the time runs out, whatever has been tied down, and sooner if everything is', () => {
    const c = new Chapter4('4.3'); c.events.length = 0; c.act('tie'); expect(types(run(c, 80))).not.toContain('mission'); run(c, 12); expect(c.mission).toBe('end'); expect(c.tied).toBe(1);
    const d = new Chapter4('4.3'); for (let i = 0; i < UNITS; i++) d.act('tie'); expect(d.act('tie')).toBe(false); run(d, 9); expect(d.mission).toBe('end');
  });
});
describe('heavy units', () => {
  const make = () => new Units({ min: [-1, -1, -3], max: [1, 1, 3] }, [[-1, 0, -2], [-1, 0, 2], [1, 0, -2], [1, 0, 2]]);
  it('are slow to start and slow to stop, and push back', () => {
    const u = make(); u.shake(); const a = u.list[0]; a.p = [0, 0, 0]; a.v = [0, 0, 0]; u.grab(a); const dev = { p: [0, 0, 1.2], v: [0, 0, 0] }; for (let i = 0; i < 30; i++) u.step(1 / 60, [0, 0, 0.5], dev); expect(a.p[2]).toBeGreaterThan(0.03); expect(a.p[2]).toBeLessThan(0.12); expect(dev.v[2]).toBeLessThan(-0.05);
  });
  it('stay in the room and never come to life by themselves', () => { const u = make(); u.shake(); for (let i = 0; i < 60 * 120; i++) u.step(1 / 60, null, null); for (const a of u.list) { a.p.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(u.room.min[i] - 1e-6); expect(v).toBeLessThanOrEqual(u.room.max[i] + 1e-6); }); expect(Math.hypot(...a.v)).toBeLessThan(0.25); } });
  it('are steered into an empty frame once near it, and never into a full one', () => { const u = make(); u.shake(); expect(u.aim([-0.6, 0, -1.8])).toEqual([-1, 0, -2]); expect(u.aim([0, 0, 0])).toEqual([0, 0, 0]); const a = u.list[1]; a.p = [-1, 0, -2]; u.grab(a); u.tie(0); expect(u.aim([-0.6, 0, -1.8])).toEqual([-0.6, 0, -1.8]); });
  it('can be tied only to an empty frame, when close and slow', () => { const u = make(); expect(u.free(0)).toBe(false); u.shake(); expect(u.free(0)).toBe(true); const a = u.list[1]; a.p = [0, 0, 0]; u.grab(a); expect(u.frame()).toBe(-1); a.p = [-0.8, 0, -1.9]; a.v = [0.5, 0, 0]; expect(u.frame()).toBe(0); expect(u.slow()).toBe(false); a.v = [0.1, 0, 0]; expect(u.slow()).toBe(true); expect(u.tie(0)).toBe(true); expect(u.free(0)).toBe(false); expect(u.held).toBe(null); });
});
