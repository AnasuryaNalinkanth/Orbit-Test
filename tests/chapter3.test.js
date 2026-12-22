import { describe, expect, it } from 'vitest';
import { Chapter3, TAPE } from '../src/story/chapter3.js';
const run = (c, seconds, f = { far: 1 }) => { const out = []; for (let i = 0; i < seconds * 30; i++) { c.update(1 / 30, f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
describe('chapter 3', () => {
  it('needs both the key and the mask, one at a time', () => {
    const c = new Chapter3(); expect(c.act('play')).toBe(false); expect(c.act('key')).toBe(true); expect(c.act('mask')).toBe(false); run(c, 3); expect(c.mission).toBe('3.1'); expect(c.act('key')).toBe(false); expect(c.act('mask')).toBe(true); run(c, 3); expect(c.mission).toBe('3.2');
  });
  it('plays every line in order, then runs on until it is turned off', () => {
    const c = new Chapter3('3.2'); c.events.length = 0; expect(c.act('stop')).toBe(false); c.act('play'); expect(c.act('stop')).toBe(false); const e = run(c, 25); expect(e.filter((x) => x.type === 'line').map((x) => x.text)).toEqual(TAPE.map((l) => l[2])); expect(c.mission).toBe('end'); expect(c.playing).toBe(true); run(c, 60); expect(c.playing).toBe(true); expect(c.act('stop')).toBe(true); expect(c.playing).toBe(false);
  });
  it('stops by itself when he leaves, but never before her last line', () => {
    const c = new Chapter3('3.2'); c.act('play'); run(c, 10, { far: 9 }); expect(c.playing).toBe(true); expect(types(run(c, 14, { far: 9 }))).toContain('stop'); expect(c.playing).toBe(false);
  });
  it('lets him strap her in only once he has what he came for, and never asks for it', () => { const c = new Chapter3(); expect(c.act('strap')).toBe(false); const d = new Chapter3('3.2'); expect(d.act('strap')).toBe(true); expect(d.act('strap')).toBe(false); });
  it('hints only if he is stuck', () => { const c = new Chapter3(); expect(types(run(c, 5))).not.toContain('hint'); expect(types(run(c, 6))).toContain('hint'); });
});
