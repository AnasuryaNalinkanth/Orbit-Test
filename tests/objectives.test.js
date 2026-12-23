import { describe, it, expect } from 'vitest'; import fs from 'node:fs'; import { ObjectiveList, CLUES } from '../src/game/objectives.js';
const show = (l) => l.items.map((i) => (i.done ? '✓' : '') + i.text).join(' | ');
describe('the objective list', () => {
  it('ticks a goal off when the next one comes, and starts afresh with a chapter', () => { const l = new ObjectiveList(); expect(l.set(1, 'Push off.')).toBe(true); expect(l.set(1, 'Push off.')).toBe(false); l.set(1, 'Silence the alarms.'); expect(show(l)).toBe('✓Push off. | Silence the alarms.'); l.set(2, 'Cross the Lab.'); expect(show(l)).toBe('Cross the Lab.'); });
  it('goes back up the list at a checkpoint', () => { const l = new ObjectiveList(); l.set(4, 'A'); l.set(4, 'B'); l.set(4, 'C'); l.set(4, 'B'); expect(show(l)).toBe('✓A | B'); });
  it('has nothing open when the goal is taken away', () => { const l = new ObjectiveList(); l.set(12, 'Fire the engine.'); expect(l.set(12, null)).toBe(true); expect(show(l)).toBe('✓Fire the engine.'); expect(l.set(12, null)).toBe(false); });
  it('has a clue for every mission', () => { const src = Array.from({ length: 12 }, (_, i) => fs.readFileSync(`src/story/chapter${i + 1}.js`, 'utf8')).join('\n'); for (const m of new Set(src.match(/'\d+\.\d'/g))) expect(typeof CLUES[m.slice(1, -1)], m).toBe('function'); });
});
