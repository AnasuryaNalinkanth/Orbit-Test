import { describe, expect, it } from 'vitest';
import { AFTER, Chapter6, ESCAPE, HUM, MORE, spread } from '../src/story/chapter6.js';
import { humToVoice, LINE_SECONDS, SLOW, speed } from '../src/audio/mei.js';
const run = (c, seconds, f = {}) => { const out = []; for (let i = 0; i < seconds * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
describe('chapter 6', () => {
  it('needs the key in its lock, then both keys held until they turn', () => {
    const c = new Chapter6(); expect(c.act('both')).toBe(false); expect(c.act('insert')).toBe(true); expect(types(run(c, 2))).toContain('inserted'); run(c, 1.5, { holding: true }); expect(c.turn).toBeGreaterThan(0.4); expect(c.stretched).toBe(true); expect(types(run(c, 1.2))).toContain('spring'); expect(c.turn).toBe(0); expect(types(run(c, 3, { holding: true }))).toContain('turned');
    const d = new Chapter6(); d.act('insert'); run(d, 2); for (let i = 0; i < 4; i++) { d.act('both'); run(d, 0.8); } expect(d.turn).toBe(1);
  });
  it('lets the hum become a voice, and time come back only after it', () => {
    const c = new Chapter6(); c.act('insert'); run(c, 2); run(c, 2.7, { holding: true }); expect(c.running).toBe(true); const e = types(run(c, HUM.over + 1)); expect(e.filter((x) => ['climb', 'shape', 'voice', 'stop', 'answer', 'mission'].includes(x))).toEqual(['climb', 'shape', 'voice', 'stop', 'answer', 'mission']); expect(c.mission).toBe('6.2'); expect(c.running).toBe(false);
  });
  it('gives him 40 seconds, and 15 more after two failures', () => {
    const c = new Chapter6('6.2'); c.events.length = 0; expect(types(run(c, ESCAPE + 0.2))).toContain('fail'); expect(types(run(c, 1.4))).toContain('again'); expect(c.allowed).toBe(ESCAPE); run(c, ESCAPE + 1.5); expect(c.allowed).toBe(ESCAPE + MORE);
  });
  it('keeps pace with someone quick, and still leaves time to shut the hatch', () => { const c = new Chapter6('6.2'); for (let i = 0; i < 10 * 30; i++) c.update(1 / 30, { way: i / 300 }); expect(c.x).toBeGreaterThan(0.5); run(c, 12, { way: 1 }); expect(c.x).toBeLessThan(1); expect((1 - c.x) * ESCAPE).toBeGreaterThan(2); });
  it('ends when the hatch is shut from the far side, and not before the bang and the hiss', () => {
    const c = new Chapter6('6.2'); run(c, 15); expect(c.act('slam', { out: false })).toBe(false); expect(c.act('slam', { out: true })).toBe(true); const e = types(run(c, 3)); expect(e).toContain('bang'); expect(c.mission).toBe('6.2'); run(c, 7); expect(c.mission).toBe('end'); expect(c.fails).toBe(0);
  });
  it('starts as a creep and only opens up at the end', () => { expect(spread(0)).toBe(0); expect(spread(0.3)).toBeLessThan(0.05); expect(spread(0.75)).toBeLessThan(0.16); expect(spread(1.5)).toBeGreaterThan(1.5); for (let x = 0; x < 1.4; x += 0.01) expect(spread(x + 0.01)).toBeGreaterThanOrEqual(spread(x)); expect(AFTER).toBe(2880); });
});
describe('the hum that is a voice', () => {
  const SR = 24000, d = humToVoice(SR), rate = (a, b) => { let n = 0; for (let i = a * SR + 1; i < b * SR; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n / (b - a); };
  it('begins as low as the ring and ends as words at normal speed', () => { expect(speed(1)).toBe(SLOW); expect(speed(20)).toBe(1); expect(206 * SLOW).toBeGreaterThan(33); expect(206 * SLOW).toBeLessThan(38); expect(rate(0, 2)).toBeLessThan(rate(9, 11)); expect(rate(9, 11)).toBeLessThan(rate(14, 15)); expect(d.length / SR).toBeCloseTo(14.1 + LINE_SECONDS, 1); });
  it('is finite, never clips and stays about as loud all the way', () => { let bad = 0; for (const v of d) if (!(Math.abs(v) <= 1)) bad++; expect(bad).toBe(0); const rms = (a, b) => Math.sqrt(d.slice(a * SR, b * SR).reduce((s, v) => s + v * v, 0) / ((b - a) * SR)); const l = [rms(0.5, 2), rms(6, 8), rms(12, 14), rms(14, 15.5)]; expect(Math.max(...l) / Math.min(...l)).toBeLessThan(2.6); });
});
