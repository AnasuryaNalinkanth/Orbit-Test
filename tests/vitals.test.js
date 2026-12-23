import { describe, it, expect } from 'vitest'; import { Vitals, SHOCK, TENSE, trace } from '../src/game/vitals.js'; import fs from 'node:fs';
const run = (v, s, base = 0) => { let shown = false; for (let i = 0; i < s * 60; i++) { v.update(1 / 60, base); shown ||= v.shown; } return shown; };
describe('Dev’s heart', () => {
  it('rests between 60 and 75 with the meter hidden', () => { const v = new Vitals(); expect(run(v, 60)).toBe(false); expect(v.bpm).toBeGreaterThan(60); expect(v.bpm).toBeLessThan(75); });
  it('jumps when something happens, shows the meter, and calms down slowly', () => { const v = new Vitals(); run(v, 30, 0.35); const calm = v.bpm; v.feel('hand'); expect(v.gasp).toBe(true); expect(v.shown).toBe(true); run(v, 4, 0.35); const top = v.bpm; expect(top).toBeGreaterThan(calm + 25); run(v, 4, 0.35); expect(v.bpm).toBeGreaterThan(calm + 12); run(v, 50, 0.35); expect(v.bpm).toBeLessThan(calm + 6); expect(v.shown).toBe(false); });
  it('never leaves what a heart can do', () => { const v = new Vitals(); for (let i = 0; i < 40; i++) { v.feel('missed'); v.work(1); run(v, 1, 1); expect(v.bpm).toBeLessThan(166); } });
  it('beats as often as it says', () => { const v = new Vitals(); run(v, 60, 0.5); let n = 0, sum = 0; for (let i = 0; i < 3600; i++) { v.update(1 / 60, 0.5); n += v.beat; sum += v.bpm / 3600; } expect(Math.abs(n - sum)).toBeLessThan(2); });
  it('knows every mission, and only events that chapters really send', () => { const src = Array.from({ length: 12 }, (_, i) => fs.readFileSync(`src/story/chapter${i + 1}.js`, 'utf8')).join('\n'); for (const m of new Set(src.match(/'\d+\.\d'/g))) expect(TENSE, m).toHaveProperty([m.slice(1, -1)]); for (const k in SHOCK) expect(src, k).toMatch(new RegExp(`'${k}'`)); });
  it('draws one sharp peak a beat', () => { const x = Array.from({ length: 200 }, (_, i) => trace(i / 200)); expect(Math.max(...x)).toBeGreaterThan(0.9); expect(Math.abs(x[0]) + Math.abs(x[199])).toBeLessThan(0.02); });
});
