import { describe, expect, it } from 'vitest';
import { AFTER, Chapter6, ESCAPE, HUM, MORE, pressure } from '../src/story/chapter6.js';
const run = (c, seconds, f = {}) => { const out = []; for (let i = 0; i < seconds * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
describe('chapter 6', () => {
  it('needs the key in its lock, then both keys held until they turn', () => {
    const c = new Chapter6(); expect(c.act('both')).toBe(false); expect(c.act('insert')).toBe(true); expect(types(run(c, 2))).toContain('inserted'); run(c, 1.5, { holding: true }); expect(c.turn).toBeGreaterThan(0.4); expect(c.stretched).toBe(true); expect(types(run(c, 1.2))).toContain('spring'); expect(c.turn).toBe(0); expect(types(run(c, 3, { holding: true }))).toContain('turned');
    const d = new Chapter6(); d.act('insert'); run(d, 2); for (let i = 0; i < 4; i++) { d.act('both'); run(d, 0.8); } expect(d.turn).toBe(1);
  });
  it('answers the panel once: after reading it, or at the latest as he reaches for the keys', () => { const c = new Chapter6(); const e = types(run(c, 5, { looks: true })); expect(e.filter((x) => x === 'sure' || x === 'answer')).toEqual(['sure', 'answer']); c.act('insert'); run(c, 2); expect(types(run(c, 3, { holding: true }))).not.toContain('answer'); const d = new Chapter6(); d.act('insert'); run(d, 2); expect(types(run(d, 1, { holding: true }))).toContain('answer'); });
  it('lets the hum slide away, then leaves it quiet, then starts the tank', () => {
    const c = new Chapter6(); c.act('insert'); run(c, 2); run(c, 2.7, { holding: true }); expect(c.running).toBe(true); expect(c.left).toBe(1); let last = 1; const e = []; for (let i = 0; i < (HUM.over + 1) * 30; i++) { c.update(1 / 30); expect(c.left).toBeLessThanOrEqual(last); last = c.left; e.push(...types(c.events.splice(0))); }
    expect(e.filter((x) => ['fall', 'stop', 'mission', 'red'].includes(x))).toEqual(['fall', 'stop', 'mission', 'red']); expect(c.left).toBe(0); expect(c.mission).toBe('6.2'); expect(c.running).toBe(false); expect(HUM.over - HUM.stop).toBeGreaterThan(2.9); expect(HUM.free).toBeLessThan(HUM.over);
  });
  it('gives him 40 seconds, and 15 more after two failures', () => {
    const c = new Chapter6('6.2'); c.events.length = 0; expect(types(run(c, ESCAPE + 0.2))).toContain('fail'); expect(types(run(c, 1.4))).toContain('again'); expect(c.allowed).toBe(ESCAPE); run(c, ESCAPE + 1.5); expect(c.allowed).toBe(ESCAPE + MORE);
  });
  it('keeps pace with someone quick, and still leaves time to shut the hatch', () => { const c = new Chapter6('6.2'); for (let i = 0; i < 10 * 30; i++) c.update(1 / 30, { way: i / 300 }); expect(c.x).toBeGreaterThan(0.5); run(c, 12, { way: 1 }); expect(c.x).toBeLessThan(1); expect((1 - c.x) * ESCAPE).toBeGreaterThan(2); });
  it('ends when the hatch is shut from the far side, and not before the bang and the hiss', () => {
    const c = new Chapter6('6.2'); run(c, 15); expect(c.act('slam', { out: false })).toBe(false); expect(c.act('slam', { out: true })).toBe(true); const e = types(run(c, 3)); expect(e).toContain('bang'); expect(c.mission).toBe('6.2'); run(c, 7); expect(c.mission).toBe('end'); expect(c.fails).toBe(0);
  });
  it('sends the needle into the red at once and only upwards', () => { expect(pressure(0)).toBeLessThan(0.85); expect(pressure(0.15)).toBeGreaterThan(0.85); expect(pressure(1)).toBeCloseTo(1.08); for (let x = 0; x < 1; x += 0.01) expect(pressure(x + 0.01)).toBeGreaterThanOrEqual(pressure(x)); expect(AFTER).toBe(84 * 60); });
});
