import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Rooms, through } from '../src/audio/rooms.js';
import { SPACEWALK } from '../src/audio/radioScript.js';
import { TAKES, strike, materials, voice, voices, breath, murmur, rush } from '../src/audio/synth.js';

const SR = 24000;
const centre = (d) => { // average frequency, weighted by energy, from zero-lag differences
  let e = 0, g = 0; for (let i = 1; i < d.length; i++) { e += d[i] * d[i]; g += (d[i] - d[i - 1]) ** 2; } return (SR / Math.PI) * Math.asin(Math.min(1, Math.sqrt(g / e) / 2));
};
const rms = (d) => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
const ok = (d) => { let m = 0; for (const v of d) { if (!Number.isFinite(v)) return NaN; m = Math.max(m, Math.abs(v)); } return m; };

describe('sound recipes', () => {
  it('are finite, never clip, and end quietly', () => {
    for (const [n, f] of Object.entries(TAKES)) for (const s of [1, 2, 3]) { const d = f(SR, s); expect(ok(d), n).toBeLessThanOrEqual(1.0001); expect(Math.abs(d.at(-1)), n).toBeLessThan(0.02); }
    for (const d of [breath(SR, true, 1.4), breath(SR, false, 1.2), rush(SR, 2), murmur(SR, 'Copy, station.')]) expect(ok(d)).toBeLessThanOrEqual(1.0001);
  });
  it('never repeat exactly', () => { for (const n of ['grab', 'click', 'bump', 'creak']) expect([...TAKES[n](SR, 1).slice(0, 6000)]).not.toEqual([...TAKES[n](SR, 2).slice(0, 6000)]); });
  it('sound like different materials', () => {
    const c = Object.fromEntries(materials.map((m) => [m, centre(strike(SR, m))]));
    expect(c.glass).toBeGreaterThan(c.metal); expect(c.metal).toBeGreaterThan(c.fabric * 2); expect(c.plastic).toBeGreaterThan(c.fabric * 2); expect(c.hull).toBeLessThan(c.metal / 2);
  });
  it('give every module its own voice, with the Cupola quietest and Tranquility loudest', () => {
    const V = voices.filter((v) => v !== 'suit').map((id) => { const d = voice(SR, id, 4); return { id, c: centre(d), l: rms(d) }; });
    const by = [...V].sort((a, b) => a.l - b.l); expect(by[0].id).toBe('cupola'); expect(by.at(-1).id).toBe('tranquility');
    for (const a of V) for (const b of V) if (a.id < b.id) expect(Math.abs(Math.log2(a.c / b.c)) * 2 + Math.abs(Math.log2(a.l / b.l)), `${a.id} ${b.id}`).toBeGreaterThan(0.45);
  });
  it('loop without a click', () => { for (const id of voices) { const d = voice(SR, id, 4); let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d.at(-1)), id).toBeLessThanOrEqual(step); } });
  it('give longer lines a longer murmur', () => { expect(murmur(SR, 'Go ahead and move your hook to the next ring.').length).toBeGreaterThan(2 * murmur(SR, 'Copy that.').length); });
});

describe('sound between rooms', () => {
  const z = (id, x0, x1) => ({ id, min: [x0, -1, -1], max: [x1, 1, 1] }), R = new Rooms([z('a', 0, 4), z('b', 4.6, 8), z('c', 8.6, 12), z('far', 40, 44)]);
  it('comes through the hatch on the way, quieter and duller with each room', () => {
    expect(R.path(0, 0)).toEqual({ hops: 0, door: null }); expect(R.path(0, 2).hops).toBe(2); expect(R.path(0, 2).door[0]).toBeCloseTo(4.3); expect(R.path(0, 3).hops).toBe(Infinity);
    expect(through(2).gain).toBeLessThan(through(1).gain); expect(through(2).cutoff).toBeLessThan(through(1).cutoff); expect(R.at([4.2, 0, 0])).toBe(0); expect(R.at({ x: 9, y: 0, z: 0 })).toBe(2);
  });
  it('has a radio line only for steps that exist', () => { const src = readFileSync('src/game/eva.js', 'utf8'); for (const k of Object.keys(SPACEWALK)) expect(src).toContain(`${k}:`); });
});
