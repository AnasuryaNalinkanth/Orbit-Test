import { describe, it, expect } from 'vitest';
import { Dread, FLOOR } from '../src/story/dread.js';
const run = (o, seconds = 600) => { const d = new Dread(3), seen = [], levels = []; for (let t = 0; t < seconds; t += 1 / 60) { for (const e of d.update(1 / 60, o)) seen.push([e, t]); levels.push(d.level); } return { seen, levels }; };
const count = (r, k) => r.seen.filter((e) => e[0] === k).length;
/** The most times the light falls by a tenth or more within any one second. */
const flashes = (l) => { const at = []; let top = l[0], low = l[0], down = false; l.forEach((v, i) => { if (down) { low = Math.min(low, v); if (v > low + 0.1) { down = false; top = v; } } else { top = Math.max(top, v); if (v < top - 0.1) { down = true; low = v; at.push(i / 60); } } }); return Math.max(0, ...at.map((t) => at.filter((x) => x >= t && x < t + 1).length)); };
describe('dread', () => {
  it('sags with the ring, blinks with the hull once the ring is off', () => { const a = run({ ring: true }), b = run({ ring: false }); expect(count(a, 'draw')).toBeGreaterThan(8); expect(count(a, 'contact')).toBe(0); expect(count(b, 'contact')).toBeGreaterThan(8); expect(count(b, 'draw')).toBe(0); });
  it('never goes fully dark and never flashes more than three times a second', () => { for (const ring of [true, false]) { const { levels } = run({ ring, tense: 1 }); expect(Math.min(...levels)).toBeGreaterThanOrEqual(FLOOR - 1e-6); expect(flashes(levels)).toBeLessThanOrEqual(3); } });
  it('is gentle with flickering switched off, and still where it is not allowed', () => { expect(Math.min(...run({ ring: false, flicker: false }).levels)).toBeGreaterThan(0.7); const off = run({ on: false }); expect(off.seen).toEqual([]); expect(Math.min(...off.levels)).toBe(1); });
  it('makes no sound without air', () => expect(count(run({ air: false }), 'strain')).toBe(0));
});
