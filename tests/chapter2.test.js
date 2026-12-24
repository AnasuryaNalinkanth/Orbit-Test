import { describe, expect, it } from 'vitest';
import { Chapter2, CYCLE, HITS, JET, jetAt } from '../src/story/chapter2.js';
import { CRACK, HOLDS, inJet, JETS, PATH, RING } from '../src/story/burst.js';

const run = (c, s, f = {}) => { const out = []; for (let t = 0; t < s; t += 0.05) { c.update(0.05, { x: 3, ...f }); out.push(...c.events.splice(0)); } return out; };
describe('chapter 2', () => {
  it('runs from the hatch to the two locks', () => {
    const c = new Chapter2(); expect(c.events.splice(0)[0]).toMatchObject({ mission: '2.1', goal: 'Cross the Lab.' });
    expect(run(c, 1, { x: 4.6 })).toEqual([]); expect(run(c, 1, { gauge: true }).map((e) => e.type)).toEqual(['tank']);
    run(c, 0.1, { x: 1.7 }); expect(c.mission).toBe('2.2'); run(c, 0.1, { x: -1.8 }); expect(c.mission).toBe('2.3');
    run(c, 2, { x: -3, looksAt: 'left' }); expect(c.act('strap')).toBe(false); expect(c.act('pulse')).toBe(true); expect(c.act('pulse')).toBe(false); expect(c.still).toBe(true);
    expect(run(c, 10, { x: -3 }).map((e) => e.type)).toEqual(['pulse', 'own', 'done']); expect(c.mission).toBe('2.3');
    expect(run(c, 1, { x: -3, looksAt: 'right' }).map((e) => e.type)).toEqual(['seen', 'mission']); expect(c.mission).toBe('end'); expect(c.act('strap')).toBe(true);
  });
  it('speaks to the tank once, even if he never looks at the gauge', () => { const c = new Chapter2(); c.events.length = 0; expect(run(c, 2, { x: 2 }).map((e) => e.type)).toEqual(['tank']); });
  it('hits him once per jet and sends him back after three', () => {
    const c = new Chapter2('2.2'); run(c, 0.1, { x: 0 }); expect(run(c, 0.5, { x: 0, jet: true }).map((e) => e.type)).toEqual(['chill']);
    run(c, 2, { x: 0 }); run(c, 0.1, { x: 0, jet: true }); run(c, 2, { x: 0 }); expect(c.hits).toBe(HITS - 1);
    expect(run(c, 0.1, { x: 0, jet: true }).map((e) => e.type)).toEqual(['chill', 'back']); expect(c.hits).toBe(0);
  });
  it('always warns for a second before a jet, and leaves time to pass', () => {
    let last = jetAt(0), warned = 0, quiet = 0; for (let t = 0; t < CYCLE * 3; t += 0.01) { const j = jetAt(t); if (j.fire && !last.fire) { expect(warned).toBeGreaterThan(0.95); warned = 0; } if (j.warn) warned += 0.01; if (!j.fire) quiet += 0.01; last = j; } expect(quiet / 3).toBeGreaterThan(4); expect(JET.warn).toBeGreaterThanOrEqual(1);
  });
  it('blows the jet across the way through, and over it in chapter 6', () => {
    const along = []; for (let i = 1; i < PATH.length; i++) for (let k = 0; k <= 10; k++) along.push(PATH[i - 1].clone().lerp(PATH[i], k / 10)); const n = (d) => along.filter((p) => inJet(p, d)).length;
    expect(n(JETS.low)).toBeGreaterThan(1); expect(n(JETS.low)).toBeLessThan(along.length / 3); expect(n(JETS.high)).toBe(0); expect(inJet(PATH[1], JETS.low)).toBe(false); expect(CRACK.z).toBeLessThan(-0.5);
  });
  it('keeps the way through inside the ring', () => { for (const p of PATH) expect(Math.hypot(p.y, p.z)).toBeLessThan(0.56); expect(PATH.some((p) => p.x > RING.x) && PATH.some((p) => p.x < RING.x)).toBe(true); expect(Object.keys(HOLDS)).toEqual(['door', 'pipe', 'lid']); });
  it('counts a press of E on a lock as having looked at it, and says which is left', () => { const c = new Chapter2('2.3'); expect(c.unread).toBe('left'); c.act('pulse'); expect(c.act('left')).toBe(false); for (let i = 0; i < 600; i++) c.update(1 / 60, {}); expect(c.act('strap')).toBe(true); expect(c.act('left')).toBe(true); expect(c.unread).toBe('right'); expect(c.act('left')).toBe(false); c.act('right'); c.update(1 / 60, {}); expect(c.mission).toBe('end'); });
});
