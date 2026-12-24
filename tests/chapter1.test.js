import { describe, expect, it } from 'vitest';
import { ALARMS, Chapter1 } from '../src/story/chapter1.js';

const idle = { offVent: 0, looked: false, speed: 0, rail: false, pushed: false, holding: false, nearHatch: false, throughGap: false };
const run = (c, s, f = {}, dt = 1 / 30) => { const seen = []; for (let t = 0; t < s; t += dt) { c.update(dt, { ...idle, ...f }); seen.push(...c.events.splice(0)); } return seen; };
const types = (list) => list.map((e) => e.type);

describe('chapter 1', () => {
  it('plays from waking to the open hatch', () => {
    const c = new Chapter1(); expect(c.events.splice(0)[0]).toMatchObject({ type: 'mission', mission: '1.1', goal: null });
    expect(run(c, 5)).toEqual([]); expect(c.lids).toBe(0); expect(c.dull).toBe(1);
    const waking = run(c, 12); expect(waking.find((e) => e.type === 'say').text).toBe('Harmony, go.'); expect(c.lids).toBe(1); expect(c.dull).toBe(0);
    expect(run(c, 3, { offVent: 80, looked: true }).at(-1).goal).toBe('Push off.');
    expect(types(run(c, 0.1, { pushed: true }))).toContain('adrift');
    expect(types(run(c, 1, { rail: true, speed: 0.02 }))).toContain('hand');
    expect(run(c, 6, { rail: true }).at(-1).mission).toBe('1.3');
    for (const a of ALARMS) expect(c.act(a)).toBe(true);
    expect(types(c.events.splice(0))).toEqual(['mute', 'goal', 'mute', 'goal', 'mute', 'call']); run(c, 0.1); expect(c.mission).toBe('1.4');
    expect(c.act('snooze')).toBe(true); c.act('hatch'); expect(types(c.events.splice(0))).toEqual(['snooze', 'jam', 'goal', 'say']);
    run(c, 2, { throughGap: true }); expect(c.mission).toBe('1.5');
    expect(c.act('hatch', { holding: false })).toBe(true); expect(c.cuts).toBe(0);
    for (let i = 0; i < 3; i++) c.act('hatch', { holding: true });
    expect(types(run(c, 12))).toEqual(expect.arrayContaining(['say', 'open', 'mission'])); expect(c.mission).toBe('end');
  });
  it('does not leave him stuck if he never finds a rail', () => { const c = new Chapter1('1.2'); run(c, 0.1, { pushed: true }); expect(types(run(c, 5, { speed: 0.01 }))).not.toContain('hand'); expect(types(run(c, 2, { speed: 0.01 }))).toContain('hand'); });
  it('lets him join or snooze his sister, or leave it, and remembers which', () => {
    const start = () => { const c = new Chapter1('1.3'); ALARMS.forEach((a) => c.act(a)); c.events.splice(0); return c; };
    let c = start(); expect(c.ringing).toBe(true); c.act('join'); expect(c.events.splice(0).map((e) => e.text ?? e.type)).toEqual(['join', 'Running late. Don’t wait up.']); expect([c.call, c.ringing, c.act('snooze')]).toEqual(['joined', false, false]);
    c = start(); c.act('snooze'); expect(types(c.events.splice(0))).toEqual(['snooze']); expect(c.call).toBe('snoozed');
    c = start(); run(c, 58); expect(c.ringing).toBe(true); run(c, 4); expect(c.call).toBe('snoozed'); expect(c.act('join')).toBe(false);
    expect(new Chapter1('1.5', 'joined').call).toBe('joined'); expect(new Chapter1('1.4').call).toBe('snoozed');
  });
  it('never blocks a player who does nothing at first', () => { const c = new Chapter1(); run(c, 30); expect(c.mission).toBe('1.2'); });
  it('alarms silenced early do not block the story', () => { const c = new Chapter1('1.2'); ALARMS.forEach((a) => c.act(a)); run(c, 0.1, { pushed: true }); run(c, 7, { rail: true }); expect(c.mission).toBe('1.4'); });
  it('a missed grab only means another try', () => {
    const c = new Chapter1('1.2'); run(c, 0.1, { pushed: true }); run(c, 30, { speed: 0.6 }); expect(c.mission).toBe('1.2');
    run(c, 7, { rail: true, speed: 0 }); expect(c.mission).toBe('1.3');
  });
  it('starts from any checkpoint with everything before it done', () => {
    const c = new Chapter1('1.5'); expect([c.muted.size, c.pulled, c.freed]).toEqual([3, true, false]);
    expect(new Chapter1('end').freed).toBe(true); expect(new Chapter1('nonsense').mission).toBe('1.1');
  });
  it('alarms fall back after a minute and hints come once', () => {
    const c = new Chapter1('1.3'); const e = run(c, 90); expect(c.alarmLevel).toBeCloseTo(0.45, 1); expect(e.filter((x) => x.type === 'hint')).toHaveLength(1);
  });
});
