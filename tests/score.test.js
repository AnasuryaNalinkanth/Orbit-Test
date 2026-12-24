import { describe, it, expect } from 'vitest'; import { Score, LAYERS } from '../src/audio/score.js'; import { tension } from '../src/audio/synth.js';
const run = (s, secs, o) => { for (let t = 0; t < secs; t += 1 / 30) s.update(1 / 30, o); return [...s.gains]; };
describe('tension music', () => {
  it('is silent in free play and in the quiet, sad missions', () => { for (const base of [0, 0.18, 0.25]) expect(run(new Score(), 60, { base })).toEqual([0, 0, 0, 0]); });
  it('adds layers as the danger grows', () => { const on = (base) => run(new Score(), 60, { base }).filter((g) => g > 0.005).length; expect(on(0.35)).toBe(1); expect(on(0.48)).toBe(2); expect(on(0.62)).toBe(3); expect(on(0.85)).toBe(4); });
  it('climbs within seconds of a scare and takes longer to leave', () => { const s = new Score(); run(s, 40, { base: 0.45 }); const calm = s.level; run(s, 3, { base: 0.45, shock: 0.8 }); expect(s.level).toBeGreaterThan(calm + 0.25); const top = s.level; run(s, 3, { base: 0.45 }); expect(s.level).toBeGreaterThan(calm + 0.4 * (top - calm)); });
  it('makes room for a voice', () => { const s = new Score(), a = run(s, 60, { base: 0.8 }), b = [...s.update(1 / 30, { base: 0.8, hush: 0.5 })]; expect(b[0]).toBeLessThan(a[0] * 0.6); });
  it('loops without a click, all layers the same length', () => { const n = new Set(); for (const l of LAYERS) { const d = tension(16000, l); n.add(d.length); let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d.at(-1)), l).toBeLessThanOrEqual(step * 1.05); expect(d.every(Number.isFinite), l).toBe(true); } expect(n.size).toBe(1); });
});
