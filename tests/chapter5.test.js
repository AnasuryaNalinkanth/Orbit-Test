import { describe, expect, it } from 'vitest';
import { Chapter5, heat, NEXT_PASS, PASS, warning, weight } from '../src/story/chapter5.js';
import { Units } from '../src/story/units.js';
const run = (c, seconds, f = {}) => { const out = []; for (let i = 0; i < seconds * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
describe('chapter 5', () => {
  it('warns before every hard shake, and lasts 60 to 90 seconds', () => {
    for (const s of PASS.shakes) { expect(warning(s.at - 1)).toBeGreaterThan(0.4); expect(weight(s.at - 1)).toBeLessThan(0.3); expect(weight(s.at + 1)).toBeGreaterThan(0.18); expect(weight(s.at + 1)).toBeLessThan(0.35); } for (const s of PASS.shakes.slice(1)) expect(weight(s.at - 5)).toBeLessThan(0);
    expect(PASS.quiet).toBeGreaterThan(60); expect(PASS.quiet).toBeLessThan(90); expect(weight(PASS.quiet)).toBe(0); expect(weight(5)).toBe(0); expect(heat(62)).toBeGreaterThan(0.95); expect(heat(80)).toBe(0);
    for (let t = 0, w = 0; t < 80; t += 1 / 120) { const n = weight(t); expect(Math.abs(n - w)).toBeLessThan(0.02); w = n; } // never jumps
  });
  it('plays once in order, then counts down from 88:00 until the screen is read', () => {
    const c = new Chapter5(), e = types(run(c, 72, { rail: true })); expect(e.filter((x) => ['pencil', 'bang', 'quiet', 'count'].includes(x))).toEqual(['pencil', 'bang', 'quiet', 'count']); expect(e.filter((x) => x === 'shake').length).toBe(3); expect(e).not.toContain('hint');
    expect(c.mission).toBe('5.1'); expect(c.left).toBeLessThan(NEXT_PASS); expect(c.left).toBeGreaterThan(NEXT_PASS - 4); run(c, 3, { looks: true }); expect(c.mission).toBe('end'); const was = c.left; run(c, 1, { rate: 10 }); expect(was - c.left).toBeCloseTo(10, 0);
  });
  it('starts the pass again after two hits, not one, and one blow counts once', () => {
    const c = new Chapter5(); run(c, 22); expect(c.hit('unit')).toBe(true); expect(c.hit('unit')).toBe(false); run(c, 2); expect(c.hit('wall')).toBe(true); expect(types(c.events)).toContain('down'); expect(c.pull).toBe(0); expect(types(run(c, 1.3))).toContain('again'); expect(c.t).toBeLessThan(PASS.back + 1); expect(c.hits).toBe(0); expect(types(run(c, 60)).filter((x) => x === 'shake').length).toBe(3);
  });
  it('tells a player who holds nothing how to hold on', () => { const c = new Chapter5(); expect(types(run(c, 5))).toContain('hint'); });
});
describe('loose units in the pass', () => {
  const fall = (tied) => { const u = new Units({ min: [-0.8, -0.8, -2], max: [0.8, 0.8, 2] }, [[-0.8, 0, -1], [-0.8, 0, 1], [0.8, 0, -1], [0.8, 0, 1]]); u.shake(); if (tied) u.list.forEach((b, i) => { u.held = b; u.tie(i); }); let worst = 0; for (let t = 0; t < 70; t += 1 / 90) { u.step(1 / 90, null, null, [weight(t), 0, 0]); worst = Math.max(worst, ...u.list.map((b) => b.v[0])); } return { u, worst }; };
  it('fall hard to the forward wall, but only if they were not tied down', () => { const a = fall(false); expect(a.worst).toBeGreaterThan(0.45); expect(a.worst).toBeLessThan(1.5); expect(fall(true).worst).toBe(0); });
});
