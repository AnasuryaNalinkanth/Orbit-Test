import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { TAKES, gas, room } from '../src/audio/synth.js';
import { close } from '../src/story/leaks.js';
const SR = 24000, rms = (d) => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
describe('sound effects', () => {
  it('has a recipe and a loudness for every sound the game plays', () => {
    const engine = readFileSync('src/audio/audio.js', 'utf8'), level = engine.match(/const LEVEL = \{([^}]*)\}/)[1], named = new Set([...level.matchAll(/(\w+):/g)].map((m) => m[1])), special = new Set(['depress', 'repress', 'push', 'chime', 'suitbeep', 'warning']);
    for (const n of named) expect(TAKES[n], n).toBeTypeOf('function');
    for (const dir of ['src', 'src/story', 'src/game']) for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const m of readFileSync(`${dir}/${f}`, 'utf8').matchAll(/(?:\ba|audio\??)\.play\('([\w-]+)'/g)) expect(named.has(m[1]) || special.has(m[1]), `${f}: ${m[1]}`).toBe(true);
  });
  it('makes gas that loops without a click, each kind different', () => { const all = ['thin', 'spit', 'whistle', 'frost'].map((k) => gas(SR, k, 3)); for (const d of all) { let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d.at(-1))).toBeLessThanOrEqual(step); expect(Math.max(...d.map(Math.abs))).toBeLessThanOrEqual(1); } expect(new Set(all.map((d) => rms(d).toFixed(3))).size).toBe(4); });
  it('hears the close detail of a leak only up close', () => { expect(close(0.3)).toBe(1); expect(close(1)).toBeGreaterThan(0.2); expect(close(1)).toBeLessThan(0.8); expect(close(2)).toBe(0); });
  it('lets a room die away', () => { const d = room(SR, 0.6, 0.5), n = d.length; expect(rms(d.slice(0, n / 4))).toBeGreaterThan(8 * rms(d.slice(3 * n / 4))); });
});
