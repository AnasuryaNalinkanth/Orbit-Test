// Chapter 1, "The vent": what has to happen, in order, with no graphics or sound in it, so it can be tested alone.
// The host reports what the player is doing; this answers with events: goals, lines, sounds and directed moments.
// Script: the story document and MISSIONS.md, missions 1.1 to 1.5.
export const MISSIONS = ['1.1', '1.2', '1.3', '1.4', '1.5', 'end'];
export const ALARMS = ['power', 'air', 'orbit'];
export const CUTS = 3;

const GOALS = { 1.2: 'Push off.', 1.3: 'Silence the alarms.', 1.4: 'Get to the Lab.', 1.5: 'Find something to cut it with.' };
const T = { black: 5, sharp: 9, line: 13.5, answer: 18, giveUp: 28, hint: 8, hand: 5.5, quieter: 60, unanswered: 60 };

export class Chapter1 {
  /** at: the mission to begin with, from the last checkpoint. call: what was done about Nadia's call before it, 'joined' or 'snoozed'. */
  constructor(at = '1.1', call = null) {
    this.events = []; this.time = 0; this.still = 0; this.hinted = new Set(); this.muted = new Set(); this.call = null; this.cuts = 0; // call: null until it is answered
    this.pulled = this.seen = this.calling = this.freed = false; this.go(MISSIONS.includes(at) ? at : '1.1');
    const i = MISSIONS.indexOf(this.mission);
    if (i > 2) { ALARMS.forEach((a) => this.muted.add(a)); this.calling = true; this.call = call ?? 'snoozed'; }
    if (i > 3) this.pulled = this.seen = true;
    if (i > 4) { this.cuts = CUTS; this.freed = true; }
  }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.still = 0; this.phase = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get awake() { return this.mission !== '1.1' || this.t > T.black; }
  /** 0 with the eyes shut, 1 wide open: two heavy blinks, then awake. */
  get lids() {
    if (this.mission !== '1.1') return 1;
    const t = this.t - T.black - 1; if (t <= 0) return 0;
    const s = (a, b) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
    return Math.min(1, 0.45 * s(0, 1.1) * (1 - s(1.4, 1.8)) + 0.75 * s(2.2, 3.2) * (1 - s(3.8, 4.05)) + s(4.1, 4.9));
  }
  /** The chime is sounding. */
  get ringing() { return this.calling && !this.call; }
  /** 1 while sounds are still far away and dull, 0 when they are sharp. */
  get dull() { return this.mission === '1.1' ? Math.max(0, Math.min(1, 1 - (this.t - T.black - 1) / (T.sharp - T.black - 1))) : 0; }
  /** How loud the alarms are: they creep in at the start and fall back if nobody comes. */
  get alarmLevel() {
    const on = this.mission === '1.1' ? Math.max(0, Math.min(1, (this.t - T.black) / 3)) : 1;
    return on * (this.time > T.quieter ? 0.45 + 0.55 * Math.max(0, 1 - (this.time - T.quieter) / 10) : 1);
  }

  /** f: { offVent: degrees the view has turned from the vent, looked, speed, rail, pushed, holding, nearHatch, throughGap } */
  update(dt, f) {
    this.t += dt; this.time += dt; const t = this.t;
    if (this.ringing && (this.rang = (this.rang ?? 0) + dt) > T.unanswered) { this.call = 'snoozed'; this.emit('snooze', { byItself: true }); }
    switch (this.mission) {
      case '1.1':
        if (t > T.line && this.phase === 0) { this.phase = 1; this.emit('say', { text: 'Harmony, go.' }); }
        if (f.looked) this.moved = true;
        if (t > T.black + 6 + T.hint && !this.moved) this.hint('look', 'Move the mouse to look around.');
        if (t > T.answer && (f.offVent > 50 || t > T.giveUp)) this.go('1.2'); // nobody answers
        break;
      case '1.2':
        if (this.phase === 0) {
          if (f.pushed) { this.phase = 1; this.emit('adrift'); this.emit('goal', { goal: 'Take hold of a blue handrail.' }); this.still = 0; } else if (t > 2.5) this.hint('push', 'Look where you want to go. Hold Space, then let go to push off.');
        } else if (this.phase === 1) {
          this.still = f.rail && f.speed < 0.12 ? this.still + dt : 0;
          if (!f.rail && (this.wait = (this.wait ?? 0) + dt) > 1.5) this.hint('grab', 'Hold the right mouse button near a blue handrail to grab it.');
          this.rest = !f.rail && f.speed < 0.12 ? (this.rest ?? 0) + dt : 0; // or he comes to rest without a rail: that will do after a while
          if (this.still > 0.35 || this.rest > 6) { this.phase = 2; this.t = 0; this.emit('hand'); }
        } else if (t > T.hand) this.go('1.3');
        break;
      case '1.3':
        if (this.muted.size === ALARMS.length) this.go('1.4');
        else if (t > T.hint) this.hint('move', 'W A S D moves you along a rail or a wall you can reach.');
        break;
      case '1.4':
        if (this.pulled && f.throughGap) { this.still += dt; if (this.still > 1.1 && !this.seen) { this.seen = true; this.go('1.5'); } }
        else if (this.pulled && t > (this.pulledAt ?? 0) + T.hint) this.hint('gap', 'Look through the gap.');
        break;
      case '1.5':
        if (this.cuts >= CUTS) {
          if (this.phase === 0 && t > 2.6) { this.phase = 1; this.emit('say', { text: '...Ines?' }); }
          if (this.phase === 1 && t > 4.6) { this.phase = 2; this.freed = true; this.emit('open'); }
          if (this.phase === 2 && t > 10.5) this.go('end');
        } else if (f.holding) { if (!this.tools) this.emit('goal', { goal: 'Cut the strap that holds the hatch.' }); this.tools = true; if (f.nearHatch) this.hint('cut', 'Press E to cut.'); } else if (t > 14) this.hint('kit', 'The medical kit has burst open. Look for the shears.');
        break;
    }
    return this;
  }

  /** The player used something. Returns true if it counted. */
  act(what, f = {}) {
    const now = this.mission;
    if (ALARMS.includes(what)) {
      if (now < '1.2' || this.muted.has(what)) return false; // awake enough to press things from 1.2 on
      this.muted.add(what); this.emit('mute', { what });
      if (this.muted.size === ALARMS.length) { this.calling = true; this.emit('call'); } else this.emit('goal', { goal: `Silence the alarms. ${ALARMS.length - this.muted.size} left.` });
      return true;
    }
    if (what === 'join' || what === 'snooze') {
      if (!this.ringing) return false; this.call = what === 'join' ? 'joined' : 'snoozed'; this.emit(what);
      if (what === 'join') this.emit('say', { text: 'Running late. Don’t wait up.', after: 1.6 }); return true;
    }
    if (what === 'hatch') {
      if (now === '1.4' && !this.pulled) { this.pulled = true; this.pulledAt = this.t; this.emit('jam'); this.emit('goal', { goal: 'Look through the gap in the hatch.' }); this.emit('say', { text: 'Guys, your door’s stuck.', after: 1.2 }); return true; }
      if (now === '1.5' && f.holding && this.cuts < CUTS) { this.cuts++; this.emit('cut', { n: this.cuts }); if (this.cuts === CUTS) { this.t = 0; this.emit('goal', { goal: '' }); } return true; }
      if (now !== 'end' && !this.freed) { this.emit('rattle'); return true; }
    }
    return false;
  }
}
