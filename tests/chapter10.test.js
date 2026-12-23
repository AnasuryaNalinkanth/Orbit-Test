import { describe, expect, it } from 'vitest';
import { Chapter10, LAST, LOST, STARTS, TEAR } from '../src/story/chapter10.js';
import { SWAP } from '../src/story/chapter9.js';

const run = (c, s, f = {}) => { const out = []; for (let t = 0; t < s; t += 0.05) { c.update(0.05, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
const step = (c, i) => { expect(c.act('line', { i: i + 1 })).toBe(true); run(c, SWAP + 0.1, { grip: true, dark: c.dusk !== null }); };
const toTear = () => { const c = new Chapter10(); for (let i = 0; i < TEAR; i++) step(c, i); return c; };
const toGlow = () => { const c = toTear(); c.act('line', { i: TEAR }); c.act('line', { i: TEAR + 1 }); step(c, TEAR + 1); run(c, 20, { dark: true, grip: true }); return c; };

describe('chapter 10', () => {
  it('opens with its goal and hooks forward one place at a time', () => {
    const c = new Chapter10(); expect(c.events[0]).toMatchObject({ type: 'mission', goal: 'Reach the pod.' });
    expect(c.act('line', { i: 2 })).toBe(false); expect(c.act('line', { i: 1 })).toBe(true); expect(c.act('line', { i: 2 })).toBe(false); expect(c.act('line', { i: 0 })).toBe(false); expect(types(run(c, SWAP + 0.1))).toContain('freed'); expect(c.line.on).toEqual([1]); expect(c.act('line', { i: 0 })).toBe(false);
  });
  it('never lets go of the only hook, except at the tear', () => {
    const c = new Chapter10(); expect(c.act('line', { i: 0 })).toBe(false); const d = toTear(); expect(d.act('line', { i: TEAR + 1 })).toBe(false); expect(d.act('line', { i: TEAR })).toBe(true); expect(d.line.on).toEqual([]); expect(d.act('line', { i: TEAR + 1 })).toBe(true); expect(d.line.on).toEqual([TEAR + 1]);
  });
  it('drifting off costs only time while hooked, and the stretch when not', () => {
    const c = toTear(); c.events.length = 0; expect(types(run(c, 3, { away: 9 }))).not.toContain('lost'); c.act('line', { i: TEAR }); const e = run(c, 0.2, { away: LOST + 0.5 }); expect(e.find((x) => x.type === 'lost')).toMatchObject({ at: STARTS[1] }); expect(c.line.on).toEqual([TEAR]);
  });
  it('goes black first, then glows', () => {
    const c = toTear(); const e = run(c, 3, { dark: true }); expect(types(e)).toContain('dusk'); expect(c.glow).toBe(0); expect(types(run(c, 3, { dark: true }))).toContain('glow'); run(c, 9, { dark: true }); expect(c.glow).toBeGreaterThan(0.5);
  });
  it('warns before each jolt, and only throws off someone who is not holding on', () => {
    const c = toGlow(), e = run(c, 18, { grip: true }); expect(types(e).filter((x) => x === 'jolt').length).toBeGreaterThanOrEqual(2); expect(types(e)).not.toContain('thrown'); expect(types(e).indexOf('tremble')).toBeLessThan(types(e).lastIndexOf('jolt')); expect(types(run(c, 10, { grip: false }))).toContain('thrown');
  });
  it('ends once he is hooked to the docking ring', () => {
    const c = toGlow(); for (let i = c.line.at; i < LAST; i++) step(c, i); expect(types(run(c, 4, { grip: true, dark: true }))).toContain('mission'); expect(c.mission).toBe('end');
  });
});
describe('the burning side', () => { it('warns before it hurts, and lets him go back', async () => { const { Chapter10 } = await import('../src/story/chapter10.js'); const c = new Chapter10(); c.dusk = 60; const go = (s, hot) => { const out = []; for (let i = 0; i < s * 30; i++) { c.update(1 / 30, { hot, grip: true, out: true }); out.push(...c.events.splice(0).map((e) => e.type)); } return out; }; const a = go(1.5, true); expect(a).toContain('hot'); expect(a).not.toContain('scorched'); go(2, false); expect(c.hot).toBe(0); expect(go(3, true)).toContain('scorched'); }); });
