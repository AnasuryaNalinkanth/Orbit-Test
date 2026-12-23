import { describe, expect, it } from 'vitest';
import { Chapter11, NINE, T, TURNS } from '../src/story/chapter11.js';

const run = (c, s, f = {}) => { const out = []; for (let t = 0; t < s; t += 0.05) { c.update(0.05, typeof f === 'function' ? f(c) : f); out.push(...c.events.splice(0)); } return out; }, types = (e) => e.map((x) => x.type);
const ready = () => { const c = new Chapter11(); c.act('strut'); run(c, T.strut + 0.1); c.act('socket'); run(c, T.fit + 0.1); return c; };
const adrift = () => { const c = new Chapter11('11.2'); run(c, T.led + 0.1); return c; };

describe('chapter 11', () => {
  it('needs the strut out of the way before the socket fits', () => {
    const c = new Chapter11(); expect(c.events[0]).toMatchObject({ goal: 'Undo hook 7.' }); expect(c.act('socket')).toBe(false); expect(c.act('strut')).toBe(true); expect(c.act('socket')).toBe(false); run(c, T.strut + 0.1); expect(c.act('socket')).toBe(true);
  });
  it('slips when rushed, and never for a careful hand', () => {
    const a = ready(), rushed = run(a, 30, { holding: true }); expect(types(rushed)).toContain('strain'); expect(types(rushed)).toContain('slip'); expect(a.slips).toBeGreaterThan(1);
    const b = ready(); let on = true; const calm = run(b, 60, (c) => { if (c.speed > 0.7) on = false; if (c.speed < 0.2) on = true; return { holding: on }; }); expect(types(calm)).not.toContain('slip'); expect(types(calm)).toContain('free'); expect(b.turned).toBe(1);
  });
  it('the line snaps tight, then gives control back, and hints after four seconds', () => {
    const c = new Chapter11('11.2'), e = types(run(c, T.led + 0.2)); expect(e).toEqual(expect.arrayContaining(['snap', 'control'])); expect(c.phase).toBe('line'); expect(types(run(c, 3.5))).not.toContain('hint'); expect(types(run(c, 1))).toContain('hint'); expect(c.act('push')).toBe(false); expect(c.act('line')).toBe(true);
  });
  it('the flight takes nine seconds and counts to three', () => {
    const c = adrift(); c.act('line'); c.act('push', { aim: 5 }); const e = run(c, NINE - T.catch - 0.2, { grip: true }); expect(e.filter((x) => x.type === 'count').map((x) => x.n)).toEqual([1, 2, 3]); expect(c.caught).toBeNull(); run(c, 0.5, { grip: true }); expect(c.phase).toBe('rail');
  });
  it('a missed grab, a bad aim or waiting too long goes back to the hook letting go', () => {
    for (const [aim, wait] of [[5, NINE + T.late + 0.2], [80, NINE]]) { const c = adrift(); c.act('line'); c.act('push', { aim }); expect(types(run(c, wait, { grip: aim > 32 }))).toContain('missed'); expect(c.mission).toBe('11.2'); expect(['drag', 'led', 'line']).toContain(c.phase); }
    const c = adrift(); expect(types(run(c, T.far))).toContain('missed');
  });
  it('is over when the hatch is shut and the air is back', () => {
    const c = adrift(); c.act('line'); c.act('push'); run(c, NINE, { grip: true }); expect(c.act('in')).toBe(true); expect(c.act('shut')).toBe(false); run(c, T.in + 0.1); expect(c.act('valve')).toBe(false); expect(c.act('shut')).toBe(true); run(c, T.shut + 0.1); expect(c.air).toBe(0); expect(c.act('valve')).toBe(true);
    const e = types(run(c, T.air + T.rest + 0.2)); expect(e).toEqual(expect.arrayContaining(['strap', 'fan', 'full', 'mission'])); expect(c.mission).toBe('end'); expect(TURNS).toBeGreaterThan(3);
  });
});
describe('the pod pulling ahead', () => { it('goes slowly at first, then faster, about 3.5 m in the nine seconds he has', async () => { const { ahead } = await import('../src/story/chapter11.js'); const go = ahead(8 + NINE, 8) - ahead(8, 8); expect(go).toBeGreaterThan(3.2); expect(go).toBeLessThan(3.8); let was = 0; for (let s = 0; s < 30; s += 0.5) { const g = ahead(s, 8); expect(g).toBeGreaterThanOrEqual(was); was = g; } expect(ahead(17, 8) - ahead(16, 8)).toBeGreaterThan(2 * (ahead(9, 8) - ahead(8, 8))); }); });
