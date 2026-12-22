// Chapter 4, "The fall": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 4.1 to 4.3.
export const MISSIONS = ['4.1', '4.2', '4.3', 'end'];
const GOALS = { 4.1: 'Look outside.', 4.2: 'Check the orbit.', 4.3: 'Tie down anything heavy.' };
const T = { hint: 9, wind: 6.5, press: 0.9, look: 3.2, corrected: 4.2, houston: 6.5, call: 5.2, nothing: 5 };
export const CONTACT = 11 * 60, SKIP = 90, UNITS = 4;
export const CALLS = ['Houston, station on one, comm check.', 'Houston, station on two.', 'Anybody, on anything.'];

export class Chapter4 {
  constructor(at = '4.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.open = 0; this.turning = 0; this.awake = false; this.tried = []; this.calling = null; this.contact = CONTACT; this.tied = 0; this.go(MISSIONS.includes(at) ? at : '4.1'); if (this.mission > '4.1') this.open = 1; if (this.mission > '4.2') { this.awake = true; this.tried = [1, 2, 3]; this.contact = SKIP; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get canCall() { return this.mission === '4.2' && this.awake && this.since > T.houston && !this.calling && this.tried.length < 3; }

  /** f: { holding: is E held down on the crank, atWindow: is he in the Cupola } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.awake) this.since = (this.since ?? 0) + dt;
    if (this.mission === '4.1') {
      if (f.holding) this.turning = Math.max(this.turning, 0.15);
      if (this.turning > 0 && this.open < 1) { this.turning -= dt; const was = this.open; this.open = Math.min(1, this.open + dt / T.wind); if (Math.floor(was * 26) !== Math.floor(this.open * 26)) this.emit('click', { at: this.open }); if (this.open >= 1) { this.t = 0; this.emit('opened'); } }
      if (this.open >= 1 && this.t > T.look) this.go('4.2'); else if (this.open === 0 && this.t > T.hint) f.atWindow ? this.hint('wind', 'Hold E on the crank to wind the shutters open.') : this.hint('where', 'The Cupola is through the opening in the floor of the next room.');
    }
    if (this.mission === '4.2') {
      if (!this.awake) { if (this.t > T.hint) this.hint('screen', 'There is a screen behind him. Look at it and press E.'); }
      else {
        this.contact = Math.max(SKIP, this.contact - dt); const s = this.since;
        if (s > T.corrected && !this.asked) { this.asked = true; this.emit('say', { text: 'Corrected from what?' }); }
        if (s > T.houston && !this.told) { this.told = true; this.emit('goal', { goal: 'Call Houston.' }); }
        if (this.calling) { this.calling.t += dt; if (this.tried.length === 3 && !this.stirred && this.calling.t > T.call + 1.8) { this.stirred = true; this.emit('stir'); } if (this.calling.t > T.call + (this.tried.length === 3 ? T.nothing : 0)) { this.calling = null; this.emit('dead', { n: this.tried.length }); if (this.tried.length === 3) { this.contact = SKIP; this.emit('skip'); this.go('4.3'); } } }
        else if (s > T.houston + T.hint && !this.tried.length) this.hint('radio', 'Three radio channels are beside the screen. Try each one.');
      }
    } else if (this.mission === '4.3') {
      this.contact = Math.max(0, this.contact - dt); if (this.tied === UNITS && this.contact > 8) this.contact = 8;
      if (this.contact <= 0) this.go('end'); else if (this.t > 5) this.hint('units', 'Take hold of a loose unit with E. Bring it to an empty frame on the wall, slow it down, and press E again.');
    }
    return this;
  }
  act(what) {
    if (what === 'wind' && this.mission === '4.1' && this.open < 1) { this.turning = T.press; return true; }
    if (what === 'wake' && this.mission === '4.2' && !this.awake) { this.awake = true; this.since = 0; this.emit('wake'); return true; }
    const n = { radio1: 1, radio2: 2, radio3: 3 }[what]; if (n && this.canCall && !this.tried.includes(n)) { this.tried.push(n); this.calling = { n, t: 0 }; this.emit('call', { n, text: CALLS[this.tried.length - 1] }); return true; }
    if (what === 'tie' && this.mission === '4.3' && this.tied < UNITS) { this.tied++; this.emit('tied', { n: this.tied }); return true; }
    return false;
  }
}
