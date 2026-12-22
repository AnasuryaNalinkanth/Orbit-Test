// Chapter 2, "The burst": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 2.1 to 2.3.
export const MISSIONS = ['2.1', '2.2', '2.3', 'end'];
const GOALS = { 2.1: 'Cross the Lab.', 2.2: 'Get through without touching anything hot.', 2.3: 'Check on Mei.' };
const T = { hint: 8, burnAgain: 1.4, pulse: 5.2, own: 4.2, look: 0.6 };
export const BURNS = 3;

const step = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** How many seconds pass outside for one of Dev's, by where he is: 1 in the other rooms, 10 in the Lab, far more at the ring. */
export function rate(x, y = 0, z = 0) {
  const lab = step(4.75, 4.05, x) * step(-4.75, -4.05, x), heart = step(1.1, 0.25, Math.hypot(x + 0.75, y, z));
  return 1 + 9 * lab + 50 * heart;
}

export class Chapter2 {
  constructor(at = '2.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.burns = 0; this.scorched = 0; this.since = 9; this.seen = { left: 0, right: 0 }; this.pulse = null; this.strapped = false; this.go(MISSIONS.includes(at) ? at : '2.1'); }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; if (mission === '2.2') this.burns = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** He is busy with both hands: the player can look but not move away. */
  get still() { return this.pulse !== null && this.pulse < T.pulse + T.own; }

  /** f: { x: how far along the Lab, hot: is he touching a glowing piece, rail, speed, looksAt: 'left' | 'right' | null } */
  update(dt, f) {
    this.t += dt; this.time += dt; this.since += dt; const t = this.t;
    if (f.x < 4.1 && !this.checked && this.mission === '2.1') { this.checked = true; this.emit('watch'); }
    if (f.hot && this.since > T.burnAgain && this.mission !== 'end') {
      this.since = 0; this.burns++; this.scorched++; this.emit('burn', { n: this.burns });
      if (this.burns >= BURNS) { this.burns = 0; this.emit('back'); }
    }
    switch (this.mission) {
      case '2.1': if (f.x < 1.75) this.go('2.2'); break;
      case '2.2':
        if (f.x < -1.75) this.go('2.3');
        else if (t > T.hint && f.x > 0.9) this.hint('way', 'Dark metal is safe to hold. The way through is low, under the headset.');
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
  act(what) {
    if (what === 'pulse' && this.mission === '2.3' && this.pulse === null) { this.pulse = 0; this.emit('pulse'); return true; }
    if (what === 'strap' && !this.strapped && this.pulse !== null && !this.still) { this.strapped = true; this.emit('strap'); return true; }
    return false;
  }
}
