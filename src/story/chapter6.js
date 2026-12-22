// Chapter 6, "Two keys": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 6.1 and 6.2.
export const MISSIONS = ['6.1', '6.2', 'end'];
const GOALS = { 6.1: 'Shut down the ring.', 6.2: 'Get to Harmony.' };
/** The hum, in seconds after both keys have turned. voice: when the words come at normal speed. */
export const HUM = { hold: 2, climb: 12, voice: 14, stop: 16.2, answer: 18.2, over: 20.6, lead: [11.4, 15.6] };
export const ESCAPE = 40, MORE = 15, AFTER = 48 * 60, BURNS = 3;
const T = { hint: 9, insert: 1.5, turn: 2.6, press: 1.0, black: 1.2, seen: 0.5, hiss: 6.5, again: 1.3 }, smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/** How far the explosion has come, as metres per metre-a-second: a creep, a drift, and at the end everything at once. x: 0 to 1 of the time he has. */
export const spread = (x) => (x <= 0 ? 0 : x < 1 ? 0.012 * Math.min(1, x * 12) + 0.20 * x ** 2 + 0.12 * x ** 7 : 0.332 + 3.2 * (x - 1));

export class Chapter6 {
  constructor(at = '6.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.key = null; this.turning = 0; this.turn = 0; this.hum = null; this.fails = 0; this.burns = 0; this.since = 9; this.u = 0; this.shut = false; this.down = null; this.done = new Set(); this.go(MISSIONS.includes(at) ? at : '6.1'); if (this.mission > '6.1') { this.key = T.insert; this.turn = 1; this.hum = HUM.over; } if (this.mission === 'end') { this.shut = true; this.u = 99; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get inserted() { return this.key !== null && this.key >= T.insert; }
  /** Both hands and a foot are busy: he cannot move away. */
  get stretched() { return this.mission === '6.1' && this.inserted && (this.turn > 0 || (this.hum !== null && this.hum < HUM.stop)); }
  /** The ring still bends time until its hum has run out. */
  get running() { return this.hum === null || this.hum < HUM.stop; }
  get allowed() { return ESCAPE + MORE * Math.floor(this.fails / 2); }
  get x() { return this.mission === '6.2' || this.mission === 'end' ? this.u / this.allowed : 0; }
  get spread() { return spread(this.x); }

  /** The explosion keeps pace with him: someone quick still feels it at his back, but never with less than a fifth of the time left. way: 0 where the keys are, 1 at the hatch. */
  #pace(way, dt) { return dt * (this.x < 0.8 * way ? 3 : 1); }
  /** f: { way: how far he has got, 0 to 1; holding: is E held on Mei's key, looks: is he reading the panel, hot: is he touching something hot, out: is he through the hatch } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; this.since += dt; if (this.mission === 'end') { this.u += dt; return this; }
    const once = (id, run) => { if (!this.done.has(id)) { this.done.add(id); run(); } };
    if (this.down !== null) { this.down += dt; if (this.down >= T.black) { this.down = null; this.u = 0; this.burns = 0; this.shut = false; this.emit('again'); } return this; }
    if (this.mission === '6.1') {
      if (f.looks) { this.read = (this.read ?? 0) + dt; if (this.read > T.seen) once('sure', () => this.emit('sure')); }
      if (this.key !== null && this.key < T.insert) { this.key += dt; if (this.key >= T.insert) { this.t = 0; this.emit('inserted'); } }
      if (this.inserted && this.hum === null) {
        if (f.holding) this.turning = Math.max(this.turning, 0.15); const was = this.turn; this.turning = Math.max(0, this.turning - dt);
        this.turn = this.turning > 0 ? Math.min(1, this.turn + dt / T.turn) : Math.max(0, this.turn - dt / 0.5); if (was === 0 && this.turn > 0) this.emit('reach'); if (was > 0.35 && this.turning === 0 && was - dt / 0.5 <= 0.35) this.emit('spring');
        if (this.turn >= 1) { this.hum = 0; this.emit('turned'); }
      }
      if (this.hum !== null) { this.hum += dt; for (const [id, at] of [['climb', HUM.hold], ['shape', HUM.hold + 7], ['voice', HUM.voice], ['stop', HUM.stop], ['answer', HUM.answer]]) if (this.hum >= at) once(id, () => this.emit(id)); if (this.hum >= HUM.over) this.go('6.2'); }
      else if (this.t > T.hint) this.key === null ? this.hint('key', 'Ines’s key fits the empty lock at the right end of the ring’s panel.') : this.inserted && this.hint('both', 'Hold E on Mei’s key. He can reach the other one with his foot.');
    } else {
      this.u += this.#pace(f.way ?? 0, dt); if (this.x > 0.1) once('creep', () => this.emit('creep')); if (this.x > 0.55) once('roar', () => this.emit('roar'));
      if (f.hot && !f.out && this.since > T.again) { this.since = 0; this.burns++; if (this.burns >= BURNS) this.fail('fire'); else this.emit('burn', { n: this.burns }); }
      if (this.shut && this.x < 1) this.u = Math.max(this.u, this.allowed - 1.6); // the door is shut: no reason to make him wait
      if (this.mission === '6.2' && this.x >= 1 && this.down === null) { if (this.shut) { once('bang', () => { this.emit('bang'); this.t = 0; }); if (this.t > T.hiss) this.go('end'); } else this.fail('blast'); }
      if (f.out && !this.shut) this.hint('slam', 'Shut the hatch. Look at it and press E.');
    }
    return this;
  }
  fail(by) { this.fails++; this.down = 0; for (const k of ['creep', 'roar', 'bang']) this.done.delete(k); this.emit('fail', { by }); }
  act(what, f = {}) {
    if (what === 'insert' && this.mission === '6.1' && this.key === null) { this.key = 0; this.emit('insert'); return true; }
    if (what === 'both' && this.mission === '6.1' && this.inserted && this.hum === null) { this.turning = T.press; return true; }
    if (what === 'slam' && this.mission === '6.2' && f.out && !this.shut && this.down === null) { this.shut = true; this.emit('slam'); return true; }
    return false;
  }
}
