// Chapter 12, "The fall home": what has to happen, in order, with no graphics or sound in it. Same shape as chapter11.js.
// Script: MISSIONS.md, mission 12.1; CUTSCENES.md, "Coming down". One shot, about two minutes.
export const MISSIONS = ['12.1', 'end'];
const GOALS = { '12.1': 'Fire the engine.' };
/** Seconds after the engine fires. */
export const T = { sit: 3.4, burn: 11, glow: 13, steer: 17, white: 44, fade: 58, grey: 68, jolt: 73, tugs: [74.7, 75.8, 76.9], shot: [73.4, 82.2], clear: 86, land: 112, rest: 7 };
export const IGNORE = 10; // seconds the alarm may ring before it goes wrong
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

export class Chapter12 {
  constructor(at = '12.1') { this.events = []; this.time = 0; this.hinted = new Set(); this.sat = null; this.clear(); if (at === 'end') { this.sat = 99; this.run = T.land + T.rest; } this.go(MISSIONS.includes(at) ? at : '12.1'); }
  /** Seated, with the engine not yet lit. */
  clear() { this.run = null; this.told = new Set(); this.x = this.y = this.vx = this.vy = 0; this.alarm = null; this.waited = 0; this.shut = null; this.skipped = false; }
  emit(type, more) { this.events.push({ type, ...more }); }
  go(mission) { this.mission = mission; this.t = 0; this.emit('mission', { mission, goal: GOALS[mission] ?? null }); }
  hint(id, text) { if (!this.hinted.has(id)) { this.hinted.add(id); this.emit('hint', { text }); } }
  get seated() { return this.sat !== null && this.sat >= T.sit; }
  /** Can the hand control be used now? */
  get steering() { return this.run !== null && this.run >= T.steer && this.run < T.fade; }
  /** Weight, in g: a gentle push while the engine burns, then the air: over 4 at the worst, and 1 for good. */
  get weight() {
    const s = this.run; if (s === null) return 0; if (s >= T.land) return 1;
    const burn = 0.35 * ease((s - 0.9) / 1.0) * (1 - ease((s - T.burn) / 0.8)), air = 4.2 * ease((s - T.glow) / (T.white - T.glow + 4)) * (1 - ease((s - T.white - 6) / (T.grey - T.white - 6))), fall = ease((s - T.white - 8) / 10); return burn + Math.max(air, fall);
  }
  /** The fire outside: 0 to 1, and how far it has gone from orange to white. */
  get heat() { const s = this.run ?? 0; return ease((s - T.glow) / 17) * (1 - ease((s - T.fade) / (T.grey - T.fade))); }
  get white() { const s = this.run ?? 0; return ease((s - 28) / (T.white - 28)); }
  /** Plain cloud at the window: it takes over from the glow, and clears above the ground. */
  get cloud() { const s = this.run ?? 0; return ease((s - T.fade) / (T.grey - T.fade - 1)) * (1 - ease((s - T.clear) / 5)); }
  /** Metres above the ground. */
  get height() { const s = this.run ?? 0; return s >= T.land ? 0 : 7.6 * (T.land - s) + 140 * clamp((T.clear - s) / 20); }
  /** The swing under the parachutes, dying down. */
  get sway() { const s = (this.run ?? 0) - T.tugs[0]; return s < 0 || this.run >= T.land ? 0 : Math.exp(-s / 9) * Math.min(1, s / 0.5); }
  /** Is the camera outside, watching the parachutes? */
  get outside() { return this.run !== null && this.run >= T.shot[0] && this.run < T.shot[1] && !this.skipped; }
  /** How open each parachute is: a quick gulp of air, a little too wide, then settled. */
  get opened() { return T.tugs.map((s) => { const t = (this.run ?? 0) - s; return t < 0 ? 0 : 1 - Math.exp(-t * 3.2) * Math.cos(t * 4.2); }); }
  /** How far the shield is off the heat: 1 is where the alarm starts. */
  get drift() { return Math.hypot(this.x, this.y); }

  /** f: { x, y: the hand control, each -1 to 1 } */
  update(dt, f = {}) {
    this.t += dt; this.time += dt; if (this.mission === 'end') return this;
    if (this.sat === null) { if (this.t > 9) this.hint('sit', 'Strap in, in front of the row of lights.'); return this; }
    const was = this.sat; this.sat += dt; if (was < T.sit && this.sat >= T.sit) { this.emit('seated'); this.waited = 0; } if (!this.seated) return this;
    if (this.run === null) { this.waited += dt; if (this.waited > 7) this.hint('fire', 'The ENGINE button is beside the hand control.'); return this; }
    const before = this.run; this.run += dt; const at = (id, s) => { if (before < s && this.run >= s && !this.told.has(id)) { this.told.add(id); this.emit(id); } };
    at('cutoff', T.burn); at('glow', T.glow); at('steer', T.steer); at('roar', 26); at('white', T.white); at('fading', T.fade); at('grey', T.grey); at('clear', T.clear); at('jolt', T.jolt); T.tugs.forEach((s, i) => { if (before < s && this.run >= s) this.emit('tug', { n: i + 1 }); });
    if (this.steering) {
      // the air pushes the pod over, harder as it thickens, and the control grows heavy
      const load = clamp((this.weight - 0.3) / 3.6), s = this.run, push = 0.055 + 0.085 * load, reach = 0.50 - 0.17 * load;
      this.vx += (push * (Math.sin(s * 0.43) + 0.7 * Math.sin(s * 0.19 + 1)) + 0.10 * load * this.x + reach * clamp(f.x ?? 0, -1, 1)) * dt; this.vy += (push * (Math.sin(s * 0.37 + 2) + 0.7 * Math.sin(s * 0.23 + 4)) + 0.10 * load * this.y + reach * clamp(f.y ?? 0, -1, 1)) * dt;
      const k = Math.exp(-dt * 0.8); this.vx *= k; this.vy *= k; this.x += this.vx * dt; this.y += this.vy * dt; const d = this.drift; if (d > 1.8) { this.x *= 1.8 / d; this.y *= 1.8 / d; this.vx *= 0.5; this.vy *= 0.5; }
      if (this.alarm === null && d > 1) { this.alarm = 0; this.emit('alarm'); this.hint('back', 'Bring the dot back to the middle.'); } else if (this.alarm !== null) { this.alarm += dt; if (d < 0.8) { this.alarm = null; this.emit('steady'); } else if (this.alarm > IGNORE) { this.clear(); this.emit('lost'); return this; } }
    } else { if (this.alarm !== null) { this.alarm = null; this.emit('steady'); } const k = Math.exp(-dt * 0.9); this.x *= k; this.y *= k; this.vx = this.vy = 0; }
    if (before < T.land && this.run >= T.land) this.emit('land'); if (this.run >= T.land + T.rest) this.go('end');
    return this;
  }
  /** what: 'sit', 'fire', 'skip' */
  act(what) {
    if (what === 'skip' && this.outside) { this.skipped = true; return true; }
    if (what === 'sit' && this.sat === null) { this.sat = 0; this.t = 0; this.emit('sit'); return true; }
    if (what === 'fire' && this.seated && this.run === null && this.mission === '12.1') { this.run = 0; this.emit('fire'); return true; }
    return false;
  }
}
