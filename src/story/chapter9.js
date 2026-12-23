// Chapter 9, "The glove": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 9.1 and 9.2.
export const MISSIONS = ['9.1', '9.2', 'end'];
const GOALS = { 9.1: 'Get a spacesuit.', 9.2: 'Get into the suit.' };
export const WAIT = 1200, SUITED = 840, CUT = 1.35, LED = 4, PUMP = 26, LAST = 2; // seconds left before and after getting dressed; the cut; how long the pumps take; the last hook's number
const T = { say: 0.8, next: 3.4, hint: 16, outer: 4.6 };

/** Two short lines and a row of places to hook them. The rule: hook onto the next, then let go of the last. */
export class Hooks {
  constructor(at = 0) { this.on = [at]; }
  get at() { return this.on.at(-1); }
  /** What pressing E at place i would do: 'hook', 'free' or null. */
  can(i) { return this.on.length === 1 ? (Math.abs(i - this.on[0]) === 1 ? 'hook' : null) : i === this.on[0] ? 'free' : null; }
  use(i) { const w = this.can(i); if (w === 'hook') this.on.push(i); if (w === 'free') this.on.shift(); return w; }
}

export class Chapter9 {
  constructor(at = '9.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.has = new Set(); this.said = null; this.cut = null; this.suited = false; this.hooks = null; this.inner = false; this.air = 1; this.outer = null; this.go(MISSIONS.includes(at) ? at : '9.1'); this.from(this.mission); }
  from(m) { if (m >= '9.2') { this.has.add('socket').add('hook'); this.said = 99; } if (m === 'end') { this.cut = 99; this.suited = this.inner = true; this.hooks = new Hooks(LAST); this.air = 0; this.outer = 99; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** The game leads his hands and eyes. */
  get led() { return this.cut !== null && this.cut < LED; }

  /** f: { near: beside Tomas, window: looking out along the hull, lock: inside the crew lock, clear of the inner hatch } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this;
    if (this.mission === '9.1') {
      if (f.window && !this.seen) { this.seen = true; this.emit('seen'); }
      if (this.said !== null) { const was = this.said; this.said += dt; if (was < T.say && this.said >= T.say) this.emit('say', { text: 'You were already on it.' }); if (this.said >= T.next) this.go('9.2'); }
      else if (this.t > T.hint && !f.near) this.hint('where', 'The airlock is the opening on the right of Unity.'); else if (f.near && this.t > T.hint) this.hint('tools', 'Two tools are clipped to his chest.');
      return this;
    }
    if (this.cut === null) { if (this.t > 6) this.hint('glove', 'Reach for the floating glove.'); return this; }
    const was = this.cut; this.cut += dt; if (was < CUT && this.cut >= CUT) { this.suited = true; this.hooks = new Hooks(0); this.emit('cut'); } if (was < LED && this.cut >= LED) this.emit('free');
    if (this.led) return this;
    const H = this.hooks; if (H.on.length === 2) this.hint('let', 'Now let go of the last one.'); else if (H.at === 0) this.hint('hook', 'Your line is hooked beside the inner hatch. Go through, and hook onto the rail inside.');
    else if (!this.inner) { if (f.lock) this.hint('inner', 'Pull the inner hatch shut, so the pumps can start.'); } else if (H.at < LAST) this.hint('again', 'Once more: the next rail, then let go of the last.');
    if (this.inner && this.air > 0) { this.air = Math.max(0, this.air - dt / PUMP); if (this.air === 0) this.emit('empty'); }
    if (this.inner && this.air === 0 && H.at === LAST && H.on.length === 1 && this.outer === null) this.hint('outer', 'Open the outer hatch.');
    if (this.outer !== null) { this.outer += dt; if (this.outer >= T.outer) this.go('end'); }
    return this;
  }
  act(what, f = {}) {
    if (this.led) return false;
    if (this.mission === '9.1' && (what === 'socket' || what === 'hook') && !this.has.has(what)) { this.has.add(what); this.emit('take', { what }); if (this.has.size === 2) this.said = -2.6; return true; } // the second one is looked at first
    if (what === 'glove' && this.mission === '9.2' && this.cut === null) { this.cut = 0; this.emit('reach'); return true; }
    if (what === 'line' && this.hooks && this.outer === null) { const did = f.i === 1 || this.inner || f.i === 0 ? this.hooks.use(f.i) : null; if (did) this.emit(did === 'hook' ? 'hooked' : 'freed', { i: f.i }); return !!did; }
    if (what === 'inner' && this.hooks && !this.inner && this.hooks.on.length === 1 && this.hooks.at === 1 && f.lock) { this.inner = true; this.emit('inner'); return true; }
    if (what === 'outer' && this.inner && this.air === 0 && this.hooks.on.length === 1 && this.hooks.at === LAST && this.outer === null) { this.outer = 0; this.emit('outer'); return true; }
    return false;
  }
}
