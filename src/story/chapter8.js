// Chapter 8, "Three minutes": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, missions 8.1 and 8.2.
export const MISSIONS = ['8.1', '8.2', 'end'];
const GOALS = { 8.1: 'Get to Unity.', 8.2: 'Let the air through.' };
export const AIR = 180, LATE = 30, WIND = 7, WIND_UP = 3, LOST = 40, SLIP = 0.35, EVEN = 6; // EVEN: seconds for the two rooms to even out
export const EQUAL = 0.415, THIN = 0.19; // of normal pressure: just after they have, and when the mask is no longer enough
const T = { mask: 1.7, off: 2.2, down: 1.8, hint: 14 };

export class Chapter8 {
  constructor(at = '8.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.air = AIR; this.mask = null; this.open = false; this.even = null; this.turn = 0; this.wind = null; this.slip = 0; this.free = false; this.way = false; this.shut = false; this.off = null; this.down = null; this.fails = this.blown = 0; this.tick = 1; this.go(MISSIONS.includes(at) ? at : '8.1'); this.from(this.mission); }
  from(m) { if (m === '8.2') { this.mask = this.even = 99; this.open = true; this.air = 120; } if (m === 'end') { this.mask = this.even = 99; this.open = this.free = this.way = this.shut = true; this.off = 99; } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  /** Harmony's air has been shared with the Lab, and is leaking away through the holes. */
  get level() { return this.even !== null && this.even >= EVEN; }
  /** Breathing from the mask, because the air round it is too thin. */
  get breathing() { return this.level && this.off === null; }
  /** The air in the room he is in, 0 to 1. */
  get pressure() { if (this.even === null || this.shut || this.free) return 1; if (!this.level) return 1 - (1 - EQUAL) * (1 - (1 - this.even / EVEN) ** 2); const p = THIN + (EQUAL - THIN) * this.air / AIR; return this.wind === null ? p : p + (1 - p) * Math.min(1, this.wind / 2.5); }
  /** 0: clear. 1: the last of it. */
  get edge() { return this.breathing ? Math.min(1, Math.max(0, 1 - this.air / LATE)) : 0; }

  /** f: { work: pushing or pulling now, speed, near: at Unity's hatch, holding: the valve or the handle, away: E is down but he looks elsewhere, so the valve waits, west: through the hatch } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this;
    if (this.down !== null) { this.down += dt; if (this.down >= T.down) this.again(); return this; }
    if (this.mask !== null && this.mask < T.mask) { this.mask += dt; if (this.mask >= T.mask) this.emit('sealed'); }
    if (this.even !== null && !this.level) { this.even += dt; if (this.level) { this.t = 0; this.emit('level'); } }
    if (this.breathing && !this.free) {
      this.air = Math.max(0, this.air - dt * (f.work ? 1.9 : 0.75 + 0.25 * Math.min(1, f.speed ?? 0))); if ((this.tick -= dt) <= 0) { this.tick = this.air < LATE ? 0.22 + 0.78 * this.air / LATE : 1; this.emit('tick'); }
      if (this.air < LATE) this.hint('late', 'Thirty seconds of air.'); if (this.air <= 0) { this.down = 0; this.fails++; this.emit('fail'); return this; }
    }
    if (this.mission === '8.1') { if (!this.open) { if (this.t > T.hint) this.hint('hatch', this.mask === null ? 'Put Ines’s mask on first.' : this.even === null ? 'The Lab is empty. Open the valve beside the hatch to let some air in.' : 'Open the hatch to the Lab.'); } else { if (this.t > 5) this.hint('glide', 'Push once and glide. Working hard uses the air faster.'); if (f.near) this.go('8.2'); } return this; }
    if (this.wind !== null && !this.free) {
      this.wind += dt; this.slip = f.holding ? 0 : this.slip + dt;
      if (this.slip > SLIP) { this.wind = null; this.turn = 0; this.slip = 0; this.blown++; this.air = Math.max(6, this.air - LOST); this.emit('blown'); } else if (this.wind >= WIND) { this.free = true; this.emit('calm'); }
    } else if (!this.free) {
      if (f.holding) { this.hint('hold', 'Hold on. Do not let go of E until the wind drops.'); this.turn = Math.min(1, this.turn + dt / WIND_UP); if (this.turn >= 1) { this.wind = 0; this.slip = 0; this.emit('wind'); } } else { if (!f.away) this.turn = Math.max(0, this.turn - dt * 0.4); if (this.t > T.hint) this.hint('valve', 'The small valve is on the right of the hatch.'); }
    } else if (!this.shut) { if (this.way && f.west) this.hint('seal', 'Shut the hatch behind you.'); }
    else if (this.off !== null) { this.off += dt; if (this.off >= T.off) this.go('end'); }
    return this;
  }
  act(what, f = {}) {
    if (this.down !== null) return false;
    if (what === 'mask' && this.mission === '8.1' && this.mask === null) { this.mask = 0; this.emit('mask'); return true; }
    if (what === 'let' && this.mission === '8.1' && this.mask >= T.mask && this.even === null) { this.even = 0; this.t = 0; this.emit('let'); return true; }
    if (what === 'open' && this.mission === '8.1' && this.level && !this.open) { this.open = true; this.t = 0; this.emit('open'); return true; }
    if (what === 'pull' && this.free && !this.way) { this.way = true; this.emit('way'); return true; }
    if (what === 'seal' && this.way && !this.shut && f.west) { this.shut = true; this.off = 0; this.emit('seal'); return true; }
    return false;
  }
  again() { this.down = null; this.air = this.mission === '8.2' ? 120 : AIR; this.turn = 0; this.wind = null; this.slip = 0; this.hinted.delete('late'); if (this.mission === '8.1') { this.open = false; this.even = null; this.mask = 99; } this.t = 0; this.emit('again'); }
}
