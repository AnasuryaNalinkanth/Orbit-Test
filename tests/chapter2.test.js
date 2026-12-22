import { describe, expect, it } from 'vitest';
import { BURNS, Chapter2, rate } from '../src/story/chapter2.js';
import { HOLDS, PATH, RING } from '../src/story/burst.js';

const run = (c, s, f = {}) => { const out = []; for (let t = 0; t < s; t += 0.05) { c.update(0.05, { x: 3, ...f }); out.push(...c.events.splice(0)); } return out; };
describe('chapter 2', () => {
  it('runs from the hatch to the two locks', () => {
    const c = new Chapter2(); expect(c.events.splice(0)[0]).toMatchObject({ mission: '2.1', goal: 'Cross the Lab.' });
    expect(run(c, 1, { x: 4.6 })).toEqual([]); expect(run(c, 1)[0].type).toBe('watch');
    run(c, 0.1, { x: 1.7 }); expect(c.mission).toBe('2.2'); run(c, 0.1, { x: -1.8 }); expect(c.mission).toBe('2.3');
    run(c, 2, { x: -3, looksAt: 'left' }); expect(c.act('strap')).toBe(false); expect(c.act('pulse')).toBe(true); expect(c.act('pulse')).toBe(false); expect(c.still).toBe(true);
    expect(run(c, 10, { x: -3 }).map((e) => e.type)).toEqual(['pulse', 'own', 'done']); expect(c.mission).toBe('2.3');
    expect(run(c, 1, { x: -3, looksAt: 'right' }).map((e) => e.type)).toEqual(['seen', 'mission']); expect(c.mission).toBe('end'); expect(c.act('strap')).toBe(true);
  });
  it('burns him once per touch and sends him back after three', () => {
    const c = new Chapter2('2.2'); c.events.length = 0; expect(run(c, 0.5, { x: 0, hot: true }).map((e) => e.type)).toEqual(['burn']);
    run(c, 2, { x: 0 }); run(c, 0.1, { x: 0, hot: true }); run(c, 2, { x: 0 }); expect(c.burns).toBe(BURNS - 1);
    expect(run(c, 0.1, { x: 0, hot: true }).map((e) => e.type)).toEqual(['burn', 'back']); expect(c.burns).toBe(0); expect(c.scorched).toBe(3);
  });
  it('runs time faster outside the nearer he is to the ring', () => {
    expect(rate(6)).toBe(1); expect(rate(-6)).toBe(1); expect(rate(3)).toBeCloseTo(10); expect(rate(-0.75)).toBeCloseTo(60);
    let last = 0; for (let x = 5; x > -0.7; x -= 0.05) { const r = rate(x); expect(r).toBeGreaterThanOrEqual(last); last = r; }
  });
  it('keeps the way through inside the ring', () => { for (const p of PATH) expect(Math.hypot(p.y, p.z)).toBeLessThan(0.56); expect(PATH.some((p) => p.x > RING.x) && PATH.some((p) => p.x < RING.x)).toBe(true); expect(Object.keys(HOLDS)).toEqual(['door', 'pipe', 'lid']); });
});
