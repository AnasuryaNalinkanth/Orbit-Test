import { describe, expect, it } from 'vitest';
import { Chapter9, CUT, Hooks, LED, PUMP } from '../src/story/chapter9.js';
const run = (c, s, f = {}) => { const out = []; for (let i = 0; i < s * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (l) => l.map((e) => e.type);
const dressed = () => { const c = new Chapter9('9.2'); c.act('glove'); run(c, LED + 0.1); return c; };
describe('hooks', () => {
  it('never lets go of the last one', () => { const h = new Hooks(0); expect(h.can(0)).toBe(null); expect(h.can(2)).toBe(null); expect(h.use(1)).toBe('hook'); expect(h.can(1)).toBe(null); expect(h.can(2)).toBe(null); expect(h.use(0)).toBe('free'); expect(h.on).toEqual([1]); });
  it('goes back as well as on', () => { const h = new Hooks(1); expect(h.use(0)).toBe('hook'); expect(h.use(1)).toBe('free'); expect(h.at).toBe(0); });
});
describe('chapter 9', () => {
  it('needs both tools, then speaks, then moves on', () => { const c = new Chapter9(); expect(c.act('socket')).toBe(true); expect(c.act('socket')).toBe(false); expect(c.act('glove')).toBe(false); run(c, 10); expect(c.mission).toBe('9.1'); c.act('hook'); const e = run(c, 7); expect(types(e)).toContain('say'); expect(c.mission).toBe('9.2'); });
  it('notices the window once', () => { const c = new Chapter9(); expect(types(run(c, 2, { window: true })).filter((t) => t === 'seen').length).toBe(1); });
  it('makes one cut, on the push, and gives control back after it', () => { const c = new Chapter9('9.2'); c.events.length = 0; expect(c.act('glove')).toBe(true); expect(c.led).toBe(true); expect(types(run(c, CUT - 0.1))).not.toContain('cut'); expect(types(run(c, 0.3))).toContain('cut'); expect(c.act('line', { i: 1 })).toBe(false); expect(types(run(c, LED))).toContain('free'); expect(c.led).toBe(false); });
  it('teaches the hooks before the hatch will open', () => {
    const c = dressed(); expect(c.act('inner', { lock: true })).toBe(false); expect(c.act('line', { i: 1 })).toBe(true); expect(c.act('inner', { lock: true })).toBe(false); expect(c.act('line', { i: 0 })).toBe(true); expect(c.act('line', { i: 2 })).toBe(false); expect(c.act('inner')).toBe(false); expect(c.act('inner', { lock: true })).toBe(true);
    expect(c.act('line', { i: 2 })).toBe(true); expect(c.act('outer')).toBe(false); expect(c.act('line', { i: 1 })).toBe(true); expect(c.act('outer')).toBe(false); expect(types(run(c, PUMP + 0.2))).toContain('empty'); expect(c.act('outer')).toBe(true); run(c, 4.8); expect(c.mission).toBe('end'); });
  it('starts again from each checkpoint', () => { expect(new Chapter9('9.2').has.size).toBe(2); const e = new Chapter9('end'); expect(e.suited && e.inner && e.air === 0).toBe(true); });
});
