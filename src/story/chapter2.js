// Chapter 2, "The ring": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 2.1 to 2.3.
export const MISSIONS = ['2.1', '2.2', '2.3', 'end'];
const GOALS = { 2.1: 'Cross the Lab.', 2.2: 'Get through the ring.', 2.3: 'Check on Mei.' };
const T = { hint: 8, again: 1.4, say: 0.5, pulse: 5.2, own: 4.2, look: 0.6 };
export const HITS = 3;

/** The cracked tank: seconds of quiet, of warning, and of a jet across the way through; over and over, while the ring's pumps still cool it. */
export const JET = { quiet: 3.2, warn: 1.0, fire: 1.7 }, CYCLE = JET.quiet + JET.warn + JET.fire;
/** warn: 0 to 1 as it builds; fire: 1 while it blows. */
export function jetAt(t) { const u = t % CYCLE - JET.quiet; return { warn: u > 0 && u < JET.warn ? u / JET.warn : 0, fire: u >= JET.warn ? 1 : 0 }; }

export class Chapter2 {
  constructor(at = '2.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.hits = 0; this.since = 9; this.saw = 0; this.seen = { left: 0, right: 0 }; this.pulse = null; this.strapped = false; this.go(MISSIONS.includes(at) ? at : '2.1'); }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; if (mission === '2.2') this.hits = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** He is busy with both hands: the player can look but not move away. */
  get still() { return this.pulse !== null && this.pulse < T.pulse + T.own; }

  /** f: { x: how far along the Lab, jet: is he in the way of the cold jet, gauge: is he looking at the tank's gauge, looksAt: 'left' | 'right' | null } */
  update(dt, f) {
    this.t += dt; this.time += dt; this.since += dt; const t = this.t;
    if (this.mission < '2.3' && !this.told) { if (f.gauge) this.saw += dt; if (this.saw > T.say || f.x < 2.1) { this.told = true; this.emit('tank'); } }
    if (f.jet && this.since > T.again && this.mission === '2.2') {
      this.since = 0; this.hits++; this.emit('chill', { n: this.hits });
      if (this.hits >= HITS) { this.hits = 0; this.emit('back'); }
    }
    switch (this.mission) {
      case '2.1': if (f.x < 1.75) this.go('2.2'); break;
      case '2.2':
        if (f.x < -1.75) this.go('2.3');
        else if (t > T.hint && f.x > 0.9) this.hint('way', 'Go in low, along the pipe. Wait for the jet to stop, then move.');
        break;
      case '2.3':
        if (this.pulse !== null) { const was = this.pulse; this.pulse += dt; if (was < T.pulse && this.pulse >= T.pulse) this.emit('own'); if (was < T.pulse + T.own && this.pulse >= T.pulse + T.own) { this.emit('done'); this.t = 0; } }
        if (!this.still) for (const s of ['left', 'right']) if (this.seen[s] < T.look) { this.seen[s] = f.looksAt === s ? this.seen[s] + dt : 0; if (this.seen[s] >= T.look) this.emit('seen', { what: s }); }
        if (this.pulse > T.pulse + T.own && this.seen.left >= T.look && this.seen.right >= T.look) this.go('end');
        else if (this.t > T.hint) this.pulse === null ? this.hint('wrist', 'Look at Mei’s wrist and press E.') : !this.still && this.hint('locks', 'Look at the panel beside her. It has a lock at each end.');
        break;
    }
    return this;
  }
  /** The lock he has not looked at yet, or null. */
  get unread() { return ['left', 'right'].find((s) => this.seen[s] < T.look) ?? null; }
  act(what) {
    if (what === 'left' || what === 'right') { if (this.mission !== '2.3' || this.still || this.seen[what] >= T.look) return false; this.seen[what] = T.look; this.emit('seen', { what }); return true; }
    if (what === 'pulse' && this.mission === '2.3' && this.pulse === null) { this.pulse = 0; this.emit('pulse'); return true; }
    if (what === 'strap' && !this.strapped && this.pulse !== null && !this.still) { this.strapped = true; this.emit('strap'); return true; }
    return false;
  }
}
