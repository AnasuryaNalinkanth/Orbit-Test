import { describe, expect, it } from 'vitest';
import { Breath, BreathSound, closeFingers, FINGER_DELAY, slack, spring } from '../src/game/alive.js';
import { GRIPS } from '../src/game/pose.js';

describe('living movement', () => {
  it('legs swing past when the body stops, then settle', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      const p = { x: 0, y: 0, z: 1 }, v = { x: 0, y: 0, z: 0 }; let least = 1;
      for (let t = 0; t < 6; t += dt) { spring(p, v, { x: 0, y: 0, z: 0 }, 14, 2.6, dt); least = Math.min(least, p.z); }
      expect(least).toBeLessThan(-0.15); expect(least).toBeGreaterThan(-0.6); expect(Math.abs(p.z)).toBeLessThan(0.02);
    }
  });
  it('breath quickens with work and calms again', () => {
    const b = new Breath(); for (let i = 0; i < 300; i++) b.update(1 / 60); const rest = b.rate;
    b.work(0.8); for (let i = 0; i < 180; i++) b.update(1 / 60); expect(b.rate).toBeGreaterThan(rest * 1.4);
    for (let i = 0; i < 60 * 30; i++) b.update(1 / 60); expect(b.rate).toBeLessThan(rest * 1.05);
  });
  it('breaths are uneven, mostly faint when calm, and never loud', () => {
    const hear = (effort) => { const s = new BreathSound(), g = []; for (let i = 0; i < 4000; i++) { s.next(false, effort); g.push(s.next(true, effort).gain); } return g.sort((a, b) => a - b); }, calm = hear(0), hard = hear(1);
    expect(calm[2000]).toBeLessThan(0.03); expect(calm.at(-200) / calm[400]).toBeGreaterThan(4); expect(hard[2000]).toBeGreaterThan(calm[2000] * 2); expect(hard.at(-1)).toBeLessThan(0.22);
  });
  it('fingers close one after another and rest on fewer', () => {
    const g = { curl: {} }; for (const f of Object.keys(FINGER_DELAY)) g.curl[f] = [...GRIPS.relaxed.curl[f]];
    for (let t = 0; t < 0.09; t += 1 / 60) closeFingers(g, GRIPS.relaxed, GRIPS.bar, t, 0, 0, 1, 1 / 60);
    const done = (f) => (g.curl[f][1] - GRIPS.relaxed.curl[f][1]) / (GRIPS.bar.curl[f][1] - GRIPS.relaxed.curl[f][1]);
    expect(done('index')).toBeGreaterThan(done('ring') + 0.2); expect(done('ring')).toBeGreaterThan(done('pinky'));
    expect(slack(0.5)).toBe(0); expect(slack(5)).toBeGreaterThan(0.5);
  });
});
