// Small motions that make the body read as a living person: springs for what trails behind, breath that follows
// effort, and fingers that close one after another. Kept apart from the posing code so they can be tested alone.
import { FINGERS } from '../scene/skeleton.js';

/** One step of a damped spring on {x, y, z} vectors, in slices short enough to stay stable at any frame rate. */
export function spring(pos, vel, target, stiffness, damping, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.01)), h = Math.min(dt, 0.25) / n;
  for (let i = 0; i < n; i++) for (const k of ['x', 'y', 'z']) { vel[k] += ((target[k] - pos[k]) * stiffness - vel[k] * damping) * h; pos[k] += vel[k] * h; }
}

/** Breathing: slow at rest, quicker and deeper for several seconds after work. */
export class Breath {
  constructor() { this.effort = 0; this.phase = 0; this.value = 0; this.rate = 0.23; this.pace = 1; }
  work(amount) { this.effort = Math.min(1, this.effort + amount); }
  update(dt) {
    this.effort *= Math.exp(-dt / 6);
    this.rate += ((0.23 + 0.32 * this.effort) - this.rate) * (1 - Math.exp(-dt / 1.5)); // breaths per second
    const next = this.phase + this.rate * this.pace * dt; if (next >= 1) this.pace = 0.84 + 0.34 * Math.random(); this.phase = next % 1; // no two breaths take the same time
    // in over the first 40%, out over the next 45%, then a short rest
    const p = this.phase, s = (t) => t * t * (3 - 2 * t); this.value = p < 0.4 ? s(p / 0.4) : p < 0.85 ? 1 - s((p - 0.4) / 0.45) : 0;
    this.depth = 1 + 1.6 * this.effort; return this.value * this.depth;
  }
}

/** How loud each breath is. Calm, most are hardly there and now and then one is deeper; working or afraid, more of them are heard, still never two alike. */
export class BreathSound {
  constructor(random = Math.random) { this.random = random; this.size = 0.4; this.sigh = 6; }
  /** Called as each breath turns. out: breathing out; effort: 0 to 1. Returns { gain, rate, late }. */
  next(out, effort, suited = false) {
    const r = this.random; if (!out) { const heard = r() < 0.38 + 0.45 * effort; this.size = heard ? 0.45 + 0.55 * r() : 0.06 + 0.22 * r(); if (--this.sigh <= 0) { this.size = 1.25; this.sigh = 7 + Math.floor(9 * r()); } }
    const side = out ? 0.8 + 0.4 * r() : 0.45 + 0.45 * r(); return { gain: ((suited ? 0.075 : 0.055) + 0.085 * effort) * this.size * side, rate: 0.9 + 0.2 * r(), late: 0.10 * r() };
  }
}

/** Seconds each finger waits after the palm arrives. The index lands first and the thumb wraps last. */
export const FINGER_DELAY = { index: 0, middle: 0.035, ring: 0.07, pinky: 0.105, thumb: 0.13 };
/** How far ring finger and pinky loosen when a hand has only been keeping station for a while. */
export const slack = (held) => Math.max(0, Math.min(1, (held - 1.4) / 1.6)) * 0.6;

/** Move a grip one step. `since` is the time since the palm arrived (negative while reaching). */
export function closeFingers(grip, from, to, since, held, time, side, dt) {
  const loose = slack(held);
  for (const f of FINGERS) {
    const goal = since < FINGER_DELAY[f] ? from : to, k = 1 - Math.exp(-(goal === to ? 16 : 6) * dt), l = f === 'ring' ? loose * 0.7 : f === 'pinky' ? loose : 0, now = grip.curl[f] ??= [0, 0, 0, 0, 0];
    const drift = 0.03 * Math.sin(time * (0.5 + 0.13 * FINGER_DELAY[f] * 10) + side * 2 + FINGER_DELAY[f] * 40); // resting fingers are never quite still
    for (let j = 0; j < 5; j++) { const a = from.curl[f][j] ?? 0, b = goal.curl[f][j] ?? 0, g = b + (a - b) * l + (j < 3 && !grip.firm ? drift * (1 - 0.5 * j) : 0); now[j] = (now[j] ?? 0) + (g - (now[j] ?? 0)) * k; } // a firm grip does not fidget
  }
  return grip;
}
