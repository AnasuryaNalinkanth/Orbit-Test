import { describe, it, expect } from 'vitest';
import { clean, load, save, DEFAULTS } from '../src/game/settings.js';
import { inSight } from '../src/game/aim.js';
const shelf = (s) => ({ getItem: () => s, setItem(_, v) { s = v; } }), at = (deg) => ({ x: Math.sin(deg * Math.PI / 180), y: 0, z: -Math.cos(deg * Math.PI / 180) }), eye = { x: 0, y: 0, z: 0 };
describe('settings', () => {
  it('remembers changes and ignores nonsense', () => { const s = shelf(null); expect(load(s)).toEqual(DEFAULTS); save({ ...DEFAULTS, speed: 2, invert: true }, s); expect(load(s)).toMatchObject({ speed: 2, invert: true }); expect(clean({ speed: 99, fov: 'wide', quality: 'best', shake: -1, other: 1 })).toEqual({ ...DEFAULTS, speed: 3, shake: 0 }); expect(load(shelf('{broken'))).toEqual(DEFAULTS); });
});
describe('holding E', () => {
  it('counts only while the cursor is on the thing itself', () => { const v = { x: 0, y: 0, z: -1 }; expect(inSight(eye, at(0), v, 0.1)).toBe(true); expect(inSight(eye, at(7), v, 0.1)).toBe(true); expect(inSight(eye, at(12), v, 0.1)).toBe(false); expect(inSight(eye, at(25), v, 0.1)).toBe(false); expect(inSight(eye, at(180), v, 0.1)).toBe(false); });
});
