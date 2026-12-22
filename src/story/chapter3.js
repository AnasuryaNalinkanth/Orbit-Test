// Chapter 3, "The valve": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 3.1 and 3.2.
export const MISSIONS = ['3.1', '3.2', 'end'];
const GOALS = { 3.1: 'Check on Ines.', 3.2: 'Play the last minute.' };
const T = { hint: 9, take: 2.6, leave: 3.2 };
/** The last minute, as the intercom kept it: [seconds in, who, what]. After the last line it runs on. */
export const TAPE = [[0.9, 'Ines', 'It won’t turn.'], [3.4, 'Tomas', 'Other way.'], [5.6, 'Ines', 'It is not the other way.'], [11.6, 'Ines', 'It was the other way.'], [14.6, 'Tomas', 'How’s Dev?'], [17.4, 'Ines', 'Breathing. I tied his door shut. He’d only come and help.']];
export const TAPE_ENDS = 22.5;

export class Chapter3 {
  constructor(at = '3.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.has = new Set(); this.taking = null; this.strapped = false; this.tape = null; this.said = 0; this.go(MISSIONS.includes(at) ? at : '3.1'); if (this.mission !== '3.1') this.has = new Set(['key', 'mask']); }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** The light on the intercom blinks until it is pressed. */
  get blinking() { return this.mission === '3.2' && this.tape === null; }
  get playing() { return this.tape !== null && !this.stopped; }

  /** f: { far: metres from the intercom } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt;
    if (this.taking && (this.taking.t += dt) >= T.take) { this.has.add(this.taking.what); this.emit('taken', { what: this.taking.what }); this.taking = null; this.t = 0; }
    if (this.mission === '3.1') {
      if (this.has.size === 2) this.go('3.2');
      else if (!this.taking && this.t > T.hint) this.has.has('key') ? this.hint('mask', 'There is a spare mask on her belt.') : this.hint('key', 'She has a key on a cord round her neck. Look at it and press E.');
    }
    if (this.mission === '3.2' && this.tape === null && this.t > T.hint) this.hint('tape', 'A light is blinking on the wall beside her. Look at it and press E.');
    if (this.playing) {
      this.tape += dt; while (this.said < TAPE.length && this.tape >= TAPE[this.said][0]) { const [, who, text] = TAPE[this.said++]; this.emit('line', { who, text }); }
      if (this.mission === '3.2' && this.tape >= TAPE_ENDS) this.go('end');
      if (this.mission === 'end' && f.far > T.leave) this.stop();
    }
    return this;
  }
  stop() { this.stopped = true; this.emit('stop'); }
  act(what) {
    if ((what === 'key' || what === 'mask') && !this.taking && !this.has.has(what)) { this.taking = { what, t: 0 }; this.emit('take', { what }); return true; }
    if (what === 'play' && this.blinking) { this.tape = 0; this.emit('play'); return true; }
    if (what === 'stop' && this.playing && this.mission === 'end') { this.stop(); return true; }
    if (what === 'strap' && !this.strapped && this.has.size === 2) { this.strapped = true; this.emit('strap'); return true; }
    return false;
  }
}
