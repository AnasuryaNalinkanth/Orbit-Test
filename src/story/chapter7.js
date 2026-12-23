// Chapter 7, "Hook 7": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 7.1 and 7.2.
export const MISSIONS = ['7.1', '7.2', 'end'];
const GOALS = { 7.1: 'Undock.', 7.2: 'Ask the pod what happened to hook 7.' }, LAST = 'Unlatch the side hatch, so it opens from outside.';
export const BAD = 6, HOOKS = 12, STEP = 0.27, REPLAY = 13;
/** The pod's own recording, in seconds. The run itself is the last nine. */
export const LINES = [[0.35, 'Mei', 'Nine seconds for us, six days for everyone else.'], [4.2, 'Mei', 'One. Two. There goes Neptune. Four.'], [7.8, 'Tomas', 'What is that?'], [8.8, 'Mei', 'That’s Planet Nine. That’s really it.'], [10.6, 'Ines', 'Then why has it got stars in it?']];
const T = { first: 0.6, stall: 0.6 + HOOKS * STEP + 0.5, over: 0.6 + HOOKS * STEP + 2.2, seven: 2.4, bent: REPLAY + 2.6, lever: 1.1, leave: 3.6, hint: 12 };

export class Chapter7 {
  constructor(at = '7.1', call = null) { this.events = []; this.time = 0; this.hinted = new Set(); this.call = call; this.shut = false; this.seated = false; this.tries = 0; this.run = null; this.replay = null; this.said = 0; this.side = null; this.told = null; this.go(MISSIONS.includes(at) ? at : '7.1'); if (this.mission === '7.2') { this.shut = this.seated = true; this.tries = 2; } if (this.mission === 'end') { this.tries = 2; this.replay = 99; this.side = 99; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** One hook's light: 'off', 'green', 'red' (it blinks) or 'wait' (red, steady: press it). */
  light(i) { if (i === BAD) { if (this.replay !== null && this.replay < T.bent) return 'steady'; return this.run === null ? (this.tries ? 'red' : 'off') : this.run > T.stall ? 'red' : 'off'; } return this.run === null ? (this.tries ? 'green' : 'off') : this.run > T.first + i * STEP ? 'green' : 'off'; }
  /** What the small screen shows. */
  get screen() { return this.replay !== null ? (this.replay < REPLAY ? 'replay' : this.replay < T.bent ? 'crash' : 'bent') : this.mission === '7.2' ? 'failed' : this.run !== null && this.run > T.stall ? 'failed' : 'call'; }
  get bent() { return this.replay !== null && this.replay >= T.bent; }

  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this;
    if (this.mission === '7.1') {
      if (this.run !== null) {
        const was = this.run; this.run += dt; for (let i = 0; i < HOOKS; i++) { const at = T.first + i * STEP; if (i !== BAD && was < at && this.run >= at) this.emit('light', { i }); }
        if (was < T.stall && this.run >= T.stall) this.emit('stall', { n: this.tries + 1 }); if (this.run >= T.over) { this.run = null; this.tries++; this.t = 0; if (this.tries === 2) this.told = 0; else this.hint('again', 'Press UNDOCK again.'); }
      } else if (this.told !== null) { this.told += dt; if (this.told >= 0.7 && this.said === 0) { this.said = 1; this.emit('seven'); } if (this.told >= T.seven) this.go('7.2'); }
      else if (this.t > T.hint) { if (f.inside && !this.shut) this.hint('shut', 'Pull the pod’s hatch shut.'); else if (this.shut && !this.seated) this.hint('sit', 'Strap in, in front of the row of lights.'); else if (this.seated) this.hint('undock', 'UNDOCK is on the right of the console.'); }
    } else {
      if (this.replay === null) { if (this.t > T.hint) this.hint('red', 'Press the red light.'); return this; }
      const was = this.replay; this.replay += dt; for (const [at, who, text] of LINES) if (was < at && this.replay >= at) this.emit('line', { who, text }); if (was < REPLAY && this.replay >= REPLAY) this.emit('crash');
      if (was < T.bent && this.replay >= T.bent) { this.emit('bent'); this.emit('goal', { goal: LAST }); this.t = 0; }
      if (this.bent && this.side === null && this.t > T.hint) this.hint('side', this.seated ? 'Look down and undo the straps first.' : 'The side hatch is overhead, by the nose.');
      if (this.side !== null) { const s = this.side; this.side += dt; if (s < T.lever && this.side >= T.lever) this.emit('unlatched'); if (this.side >= T.leave) this.go('end'); }
    }
    return this;
  }
  act(what) {
    const first = this.mission === '7.1', idle = this.run === null && this.told === null;
    if (what === 'door' && !this.seated && (first ? !this.shut : this.bent) ) { this.shut = !this.shut; this.emit(this.shut ? 'shut' : 'open'); this.t = 0; return true; }
    if (what === 'sit' && this.shut && !this.seated && first) { this.seated = true; this.emit('sit'); this.t = 0; return true; }
    if (what === 'stand' && this.seated && this.bent) { this.seated = false; this.emit('stand'); return true; }
    if (what === 'undock' && first && this.seated && idle) { this.run = 0; this.emit('undock', { n: this.tries + 1 }); return true; }
    if (what === 'red' && this.mission === '7.2' && this.replay === null) { this.replay = 0; this.emit('replay'); return true; }
    if (what === 'side' && this.bent && !this.seated && this.side === null) { this.side = 0; this.emit('side'); return true; }
    return false;
  }
  /** 0 latched, 1 open: how far the side hatch's lever has gone. */
  get lever() { return this.side === null ? 0 : Math.min(1, this.side / T.lever); }
}
