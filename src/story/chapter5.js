// Chapter 5, "The first pass": what has to happen, in order, with no graphics or sound in it. Same shape as chapter1.js.
// Script: MISSIONS.md, mission 5.1. The station flies nose first (+x); when the air slows it, everything loose falls towards +x.
export const MISSIONS = ['5.1', 'end'];
const GOALS = { 5.1: 'Hold on.' };
export const NEXT_PASS = 88 * 60, HITS = 2;
/** Seconds into the pass. Each shake: when it starts, how long it lasts, how hard (m/s²). */
export const PASS = { pencil: 4, weight: 9, warn: 3.2, shakes: [{ at: 21, long: 2.4, hard: 0.20 }, { at: 35, long: 2.6, hard: 0.25 }, { at: 49, long: 2.8, hard: 0.30 }], bang: 63, ease: 0.7, quiet: 67, read: 69.5, back: 14 };
const SWING = { from: 6.2, to: 3.8 }; // before the later shakes, so that everything loose is at the far side when they come
const T = { look: 2.4, hint: 9, grace: 1.6, black: 1.1 }, smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

const G = 0.10; // a hundredth of normal weight: what the air takes off the station at 103 km
/** How hard things fall towards the nose at time t, in m/s². Below zero the station swings back and things float out again. */
export function weight(t) {
  if (t < PASS.weight || t > PASS.bang + PASS.ease) return 0;
  const end = 1 - smooth((t - PASS.bang) / PASS.ease), last = 0.16 * smooth((t - PASS.bang + 3.5) / 3.5);
  for (const [i, s] of PASS.shakes.entries()) { const u = t - s.at; if (u >= 0 && u < s.long) return (i ? 0 : G * (1 - smooth(u / 0.35))) + s.hard * smooth(u / 0.35) * (1 - smooth((u - s.long + 0.5) / 0.5)); if (i && u > -SWING.from && u < -SWING.to) return -0.20 * Math.sin((u + SWING.from) / (SWING.from - SWING.to) * Math.PI); }
  const next = PASS.shakes.find((s) => s.at > t), before = PASS.shakes.some((s) => s.at < t);
  return before ? (next ? 0 : last * end) : G * smooth((t - PASS.weight) / 6);
}
/** 0 to 1: the hum climbing and the lights dipping before each hard shake, and before the bang. */
export function warning(t) { for (const at of [...PASS.shakes.map((s) => s.at), PASS.bang]) if (t > at - PASS.warn && t < at + 0.4) return t < at ? smooth((t - at + PASS.warn) / PASS.warn) : 1 - (t - at) / 0.4; return 0; }
/** 0 to 1: how brightly the air outside glows. */
export function heat(t) { return t > PASS.bang ? 1 - smooth((t - PASS.bang) / 9) : 0.75 * smooth((t - 12) / 30) + 0.25 * smooth((t - 45) / 18); }

export class Chapter5 {
  constructor(at = '5.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.hits = 0; this.safe = 0; this.left = NEXT_PASS; this.down = null; this.seen = 0; this.done = new Set(); this.go(MISSIONS.includes(at) ? at : '5.1'); if (this.mission === 'end') { this.t = PASS.read; this.done = new Set(['pencil', 'bang', 'quiet', 'count']); } }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; if (mission !== 'end') this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get pull() { return this.down === null ? weight(this.t) : 0; }
  get warn() { return this.down === null ? warning(this.t) : 0; }
  get heat() { return heat(this.t); }
  /** The countdown to the second pass runs, once it has been worked out. */
  get counting() { return this.done.has('count'); }

  /** f: { rail: is he holding one, looks: is he reading the orbit screen, rate: how fast time runs where he is } */
  update(dt, f = {}) {
    this.time += dt; if (this.counting) this.left = Math.max(0, this.left - dt); if (this.mission === 'end') { this.t += dt; return this; }
    if (this.down !== null) { this.down += dt; if (this.down >= T.black) { this.down = null; this.hits = 0; this.safe = T.grace; this.t = PASS.back; for (const k of [...this.done]) if (k.startsWith('shake')) this.done.delete(k); this.emit('again'); } return this; }
    this.t += dt; this.safe = Math.max(0, this.safe - dt); const once = (id, at, run) => { if (this.t >= at && !this.done.has(id)) { this.done.add(id); run(); } };
    once('pencil', PASS.pencil, () => this.emit('pencil'));
    if (this.t > PASS.pencil && this.t < PASS.bang && !f.rail) this.hint('hold', 'Hold the right mouse button, or F, to keep hold of a rail. Loose things fall towards the forward wall.');
    PASS.shakes.forEach((s, i) => { once(`shake-warn${i}`, s.at - PASS.warn, () => this.emit('warn', { n: i })); once(`shake${i}`, s.at, () => this.emit('shake', { n: i, hard: s.hard })); });
    once('warn-bang', PASS.bang - PASS.warn, () => this.emit('warn', { n: 3 })); once('bang', PASS.bang, () => this.emit('bang')); once('quiet', PASS.quiet, () => this.emit('quiet')); once('count', PASS.read, () => { this.emit('count'); this.emit('goal', { goal: 'Read the orbit screen.' }); });
    if (this.counting) { if (this.t > PASS.read + T.hint) this.hint('screen', 'The orbit screen is down in the Cupola.'); this.seen = f.looks ? this.seen + dt : Math.max(0, this.seen - dt); if (this.seen > T.look) this.go('end'); }
    return this;
  }
  act(what) { if (what !== 'read' || this.mission !== '5.1' || !this.counting) return false; this.go('end'); return true; }
  /** Something hit him, or he hit a wall, hard enough to hurt. */
  hit(by) { if (this.mission !== '5.1' || this.down !== null || this.safe > 0 || this.t > PASS.quiet) return false; this.hits++; this.safe = T.grace; if (this.hits >= HITS) { this.down = 0; this.emit('down', { by }); } else this.emit('hurt', { by }); return true; }
}
