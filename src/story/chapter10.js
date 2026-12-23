// Chapter 10, "The walk": what has to happen, in order, with no graphics or sound in it. Same shape as chapter9.js.
// Script: MISSIONS.md, mission 10.1. Three stretches of rail; between places 4 and 5 the hull is torn open and the line does not reach.
import { Hooks } from './chapter9.js';

export const MISSIONS = ['10.1', 'end'];
export const LINE = 3.4, LAST = 9, TEAR = 4, LOST = 2.6, FLOOR = 480; // metres of line; the last place to hook; the last one before the tear; how far out is too far; seconds the clock never goes below here
const GOALS = { '10.1': 'Reach the pod.' };
/** Where each stretch starts: the place his line is hooked to when he is put back. */
export const STARTS = [0, 4, 6];
const T = { black: 4.5, glow: 9, first: 5, warn: 1.7, every: 8.5, last: 3, scorch: 2.6 };

/** As in the airlock, but across the tear he has to let go of everything. */
export class Line extends Hooks {
  constructor(at) { super(at); this.last = at; }
  can(i) {
    if (this.on.length === 0) return Math.abs(i - this.last) <= 1 && i >= this.last ? 'hook' : null;
    if (this.on.length === 1 && i === TEAR && this.on[0] === TEAR) return 'loose';
    if (this.on.length === 1 && i === TEAR + 1 && this.on[0] === TEAR) return null; // out of reach
    const w = super.can(i); return w === 'hook' && i < this.last ? null : w; // no going back
  }
  use(i) { const w = this.can(i); if (w === 'loose') this.on.length = 0; else if (w === 'hook' && this.on.length === 0) this.on.push(i); else super.use(i); if (w === 'hook') this.last = i; return w; }
}

export class Chapter10 {
  constructor(at = '10.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.line = new Line(0); this.stretch = 0; this.shake = null; this.jolts = 0; this.dusk = null; this.done = null; this.hot = 0; this.lost = 0; this.go(MISSIONS.includes(at) ? at : '10.1'); if (this.mission === 'end') { this.line = new Line(LAST); this.stretch = 2; this.dusk = 99; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** How far along he is, 0 to 1, by the furthest place he has hooked. */
  get along() { return this.line.last / LAST; }
  /** 0: no glow yet, 1: the front edges burn. It takes over a few seconds after the Sun has gone. */
  get glow() { const s = this.dusk === null ? 0 : Math.max(0, Math.min(1, (this.dusk - T.black) / T.glow)); return s * (0.55 + 0.45 * Math.max(0, Math.min(1, (this.line.last - TEAR) / (LAST - TEAR)))); }

  /** f: { hot: is he out of the station's shelter, grip: a hand is on something fixed, away: metres from the nearest thing to hold, out: outside the hatch, dark: the Sun is down } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this; const L = this.line;
    if (this.done !== null) { this.done += dt; if (this.done >= T.last) this.go('end'); return this; }
    if (f.dark && this.dusk === null) { this.dusk = 0; this.emit('dusk'); } else if (this.dusk !== null) { const was = this.dusk; this.dusk += dt; if (was < T.black && this.dusk >= T.black) this.emit('glow'); }
    if (L.on.length === 2) this.hint('let', 'Hooked on. Let go of the one behind you.');
    else if (L.at === TEAR && L.on.length === 1) this.hint('tear', 'The rails are gone and the line is too short. Let go of it, climb across, and hook on again on the far side.');
    else if (L.on.length === 0) this.hint('loose', 'Nothing holds you now. Keep one hand on the pipe.');
    // nothing holds him and he is out of reach of everything: back to the start of this stretch
    if (L.on.length === 0 && (f.away ?? 0) > LOST) { this.lost++; this.line = new Line(STARTS[this.stretch]); this.shake = null; this.emit('lost', { stretch: this.stretch, at: this.line.last }); return this; }
    // the front side burns: a warning first, then he pulls back by himself
    const was = this.hot; this.hot = Math.max(0, Math.min(T.scorch, this.hot + (f.hot && this.glow > 0.3 ? dt : -1.5 * dt))); if (was === 0 && this.hot > 0) { this.emit('hot'); this.hint('hot', 'Too hot. Get back to the sheltered side, close to the hull.'); } if (this.hot >= T.scorch) { this.hot = T.scorch * 0.4; this.emit('scorched'); }
    // the glowing end: the rail trembles, then the station jolts, and whoever is not holding on is thrown off
    if (this.stretch === 2 && this.glow > 0.3) {
      this.shake ??= -T.first; const was = this.shake; this.shake += dt;
      if (was < 0 && this.shake >= 0) { this.emit('tremble', { n: this.jolts }); this.hint('hold', 'The rail is shaking. Hold on.'); }
      if (this.shake >= T.warn) { this.shake = T.warn - T.every; this.emit('jolt', { n: this.jolts++ }); if (!f.grip) this.emit('thrown'); }
    }
    return this;
  }
  act(what, f = {}) {
    if (what !== 'line' || this.mission === 'end' || this.done !== null) return false; const did = this.line.use(f.i); if (!did) return false;
    this.emit({ hook: 'hooked', free: 'freed', loose: 'loose' }[did], { i: f.i });
    if (did === 'hook') { const s = f.i >= STARTS[2] ? 2 : f.i > TEAR ? 1 : f.i >= STARTS[1] ? 1 : 0; if (s > this.stretch) { this.stretch = s; this.emit('stretch', { n: s }); if (s === 2) this.hint('shelter', 'The front of the station is burning. Stay on this side, close to the hull.'); } }
    if (this.line.at === LAST && this.line.on.length === 1) { this.done = 0; this.emit('there'); }
    return true;
  }
}
