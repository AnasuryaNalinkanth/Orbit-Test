// Chapter 11, "The gap": what has to happen, in order, with no graphics or sound in it. Same shape as chapter10.js.
// Script: MISSIONS.md, missions 11.1 and 11.2; CUTSCENES.md, "The gap".
export const MISSIONS = ['11.1', '11.2', 'end'];
const GOALS = { '11.1': 'Undo hook 7.', '11.2': null };
export const TURNS = 7, SLIP = 1, WARN = 0.72, COST = 5, NINE = 9; // turns of the bolt; the speed at which the socket slips and at which it says so; seconds a slip costs; the flight
const CREEP = 0.15, AHEAD = 0.053; // the pod, once it is free: metres a second at first, and how much faster each second from the moment he lets go. About 3.5 m in his nine seconds
/** How far the pod has pulled ahead, this long after the hook let go; from: when he pushed off, or null. */
export const ahead = (s, from = null) => { s = Math.max(0, s); const u = from === null ? 0 : Math.max(0, s - from); return CREEP * (s - 0.6 * (1 - Math.exp(-s / 0.6))) + AHEAD / 2 * u * u; };
export const T = { strut: 1.5, fit: 1.3, snap: 2.0, led: 5.0, hint: 4, far: 45, catch: 0.6, late: 1.7, in: 4.0, shut: 1.1, air: 6.5, rest: 4 };

export class Chapter11 {
  constructor(at = '11.1') {
    this.events = []; this.time = 0; this.hinted = new Set(); this.strut = this.socket = null; this.angle = this.speed = 0; this.slips = 0; this.stall = 0; this.warned = false;
    this.clear(); if (at === '11.2' || at === 'end') { this.strut = this.socket = 9; this.angle = TURNS; } if (at === 'end') { this.flight = this.caught = this.inside = this.shut = this.valve = 99; } this.go(MISSIONS.includes(at) ? at : '11.1');
  }
  /** The state just as the hook lets go. */
  clear() { this.loose = 0; this.waited = 0; this.free = false; this.flight = null; this.left = null; this.aim = true; this.counted = 0; this.caught = this.inside = this.shut = this.valve = null; }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get turned() { return Math.min(1, this.angle / TURNS); }
  /** Which part of the crossing it is: 'drag', 'led', 'line', 'push', 'flight', 'rail', 'climb', 'hatch', 'closing', 'valve', 'air'. */
  get phase() { return this.mission !== '11.2' ? null : this.valve !== null ? 'air' : this.shut !== null ? (this.shut < T.shut ? 'closing' : 'valve') : this.inside !== null ? (this.inside < T.in ? 'climb' : 'hatch') : this.caught !== null ? 'rail' : this.flight !== null ? 'flight' : this.free ? 'push' : this.loose < T.snap ? 'drag' : this.loose < T.led ? 'led' : 'line'; }
  /** Air in the cabin, 0 to 1. */
  get air() { return this.valve === null ? 0 : Math.min(1, this.valve / T.air); }

  /** f: { holding: is the turn of the driver held, grip: is a hand trying to close on something } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this;
    if (this.mission === '11.1') {
      if (this.strut !== null) this.strut += dt; if (this.socket !== null) this.socket += dt;
      if (this.strut === null) { if (this.t > 10) this.hint('strut', 'A bent strut lies across the hook. Pull it clear.'); return this; }
      if (this.socket === null) { if (this.t > 10) this.hint('fit', 'Fit the socket to the bolt.'); return this; }
      if (this.socket < T.fit) return this; this.hint('turn', 'Hold E to turn it. Ease off before it slips.');
      this.stall = Math.max(0, this.stall - dt); const hold = f.holding && this.stall === 0; this.speed = Math.max(0, this.speed + (hold ? 0.52 : -1.25) * dt);
      const was = Math.floor(this.angle * 2); this.angle += this.speed * 1.05 * dt; if (Math.floor(this.angle * 2) > was) this.emit('grind', { n: was });
      if (this.speed > WARN && !this.warned) { this.warned = true; this.emit('strain'); this.hint('ease', 'It is starting to slip. Let go for a moment.'); } else if (this.speed < WARN * 0.6) this.warned = false;
      if (this.speed > SLIP) { this.speed = 0; this.stall = 0.8; this.angle = Math.max(0, this.angle - 0.5); this.slips++; this.emit('slip', { cost: COST }); }
      if (this.angle >= TURNS) { this.angle = TURNS; this.speed = 0; this.emit('free'); this.go('11.2'); }
      return this;
    }
    const p = this.phase, before = this.loose; this.loose += dt;
    if (before < T.snap && this.loose >= T.snap) this.emit('snap'); if (before < T.led && this.loose >= T.led) { this.emit('control'); this.waited = 0; }
    if (p === 'line' || p === 'push' || p === 'rail' || p === 'hatch' || p === 'valve') this.waited += dt;
    if (p === 'line' && this.waited > T.hint) this.hint('line', 'The line still holds you. Look at its hook and press E.');
    if (p === 'push' && this.waited > 2.5) this.hint('push', 'Look at the pod and press Space to push off.');
    if ((p === 'line' || p === 'push') && this.loose > T.far) return this.miss();
    if (this.flight !== null && this.caught === null) {
      const was = this.flight; this.flight += dt; while (this.counted < 3 && this.flight >= this.counted + 0.8) this.emit('count', { n: ++this.counted }); void was;
      if (this.flight > NINE * 0.62) this.hint('catch', 'Hold the right mouse button to catch the rail.');
      if (this.aim && f.grip && this.flight >= NINE - T.catch) { this.caught = 0; this.waited = 0; this.emit('caught'); } else if (this.flight > NINE + (this.aim ? T.late : -3)) return this.miss();
    } else if (this.caught !== null) this.caught += dt;
    if (p === 'rail' && this.waited > 5) this.hint('in', 'The side hatch is open. Go in.');
    if (this.inside !== null) { const was = this.inside; this.inside += dt; if (was < T.in && this.inside >= T.in) { this.emit('in'); this.waited = 0; } }
    if (p === 'hatch' && this.waited > 6) this.hint('shut', 'Pull the hatch shut above you.');
    if (this.shut !== null) { const was = this.shut; this.shut += dt; if (was < T.shut && this.shut >= T.shut) { this.emit('closed'); this.waited = 0; } }
    if (p === 'valve' && this.waited > 6) this.hint('valve', 'Open the air valve beside the hatch.');
    if (this.valve !== null) { const was = this.air, v = this.valve; this.valve += dt; for (const [k, at] of [['strap', 0.22], ['fan', 0.62], ['full', 1]]) if (was < at && this.air >= at) this.emit(k); if (v < T.air + T.rest && this.valve >= T.air + T.rest) this.go('end'); }
    return this;
  }
  miss() { this.clear(); this.emit('missed'); this.hinted.delete('catch'); this.hinted.delete('push'); return this; }
  /** what: 'strut', 'socket', 'line', 'push' (f.aim: degrees between his view and the pod), 'in', 'shut', 'valve' */
  act(what, f = {}) {
    const p = this.phase, did = (k) => { this.emit(k); return true; };
    if (this.mission === '11.1') {
      if (what === 'strut' && this.strut === null) { this.strut = 0; this.t = 0; return did('strut'); }
      if (what === 'socket' && this.strut !== null && this.strut >= T.strut && this.socket === null) { this.socket = 0; return did('socket'); }
      return false;
    }
    if (what === 'line' && p === 'line') { this.free = true; this.waited = 0; return did('unhooked'); }
    if (what === 'push' && p === 'push') { this.flight = 0; this.left = this.loose; this.aim = (f.aim ?? 0) < 32; return did('pushed'); }
    if (what === 'in' && p === 'rail') { this.inside = 0; return did('climb'); }
    if (what === 'shut' && p === 'hatch') { this.shut = 0; return did('shut'); }
    if (what === 'valve' && p === 'valve') { this.valve = 0; return did('valve'); }
    return false;
  }
}
