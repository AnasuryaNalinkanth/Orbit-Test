// Dev's heart and breath. What happens to him (shocks), how tense the moment is (base) and how hard he works (effort)
// set one number, arousal; heart rate, breathing and the meter on screen all follow from it.
const REST = 64, TOP = 158, SHOW = 7;

/** How tense each mission is by itself, 0 to 1. */
export const TENSE = { 1.1: 0.30, 1.2: 0.35, 1.3: 0.38, 1.4: 0.30, 1.5: 0.30, 2.1: 0.40, 2.2: 0.45, 2.3: 0.42, 3.1: 0.18, 3.2: 0.18, 4.1: 0.18, 4.2: 0.20, 4.3: 0.25, 5.1: 0.50, 6.1: 0.45, 6.2: 0.75, 7.1: 0.40, 7.2: 0.35, 8.1: 0.45, 8.2: 0.70, 9.1: 0.35, 9.2: 0.40, 10.1: 0.48, 11.1: 0.50, 11.2: 0.70, 12.1: 0.45 };
/** What sudden things do to him. */
export const SHOCK = { hand: 0.65, jam: 0.35, open: 0.15, chill: 0.6, tank: 0.2, seen: 0.4, own: 0.3, pulse: 0.35, dead: 0.5, shake: 0.4, hurt: 0.7, reach: 0.15, red: 0.6, scream: 0.6, slam: 0.5, bang: 0.8, bent: 0.3, crash: 0.8, level: 0.2, wind: 0.8, blown: 0.8, hot: 0.4, scorched: 0.7, jolt: 0.55, tremble: 0.25, thrown: 0.8, lost: 0.8, stretch: 0.15, snap: 0.75, slip: 0.6, missed: 0.85, free: 0.4, alarm: 0.5, fire: 0.7, tug: 0.35 };

export class Vitals {
  constructor() { this.bpm = 72; this.shock = 0; this.effort = 0; this.arousal = 0; this.phase = 0; this.left = 0; this.beat = false; this.gasp = false; this.time = 0; }
  /** Something happened. Small things on top of a big one add little. */
  feel(type) { const s = SHOCK[type]; if (!s) return; if (s >= 0.5 && this.shock < 0.3) this.gasp = true; this.shock = Math.min(1, Math.max(this.shock, s) + 0.15 * Math.min(this.shock, s)); if (s >= 0.3) this.left = SHOW; }
  work(amount) { this.effort = Math.min(1, this.effort + amount); }
  update(dt, base = 0) {
    this.time += dt; this.shock *= Math.exp(-dt / 8); this.effort *= Math.exp(-dt / 7);
    const goal = Math.min(1, 0.62 * base + 0.75 * this.shock + 0.32 * this.effort); this.arousal += (goal - this.arousal) * (1 - Math.exp(-dt / (goal > this.arousal ? 0.9 : 5)));
    const want = REST + (TOP - REST) * goal + 1.6 * Math.sin(this.time * 0.9) + 1.1 * Math.sin(this.time * 0.37); // a heart is never perfectly even
    this.bpm += (want - this.bpm) * (1 - Math.exp(-dt / (want > this.bpm ? 2.0 : 9))); // up fast, down slowly
    this.phase += dt * this.bpm / 60; this.beat = this.phase >= 1; this.phase %= 1;
    if (this.bpm > 106) this.left = Math.max(this.left, 4); this.left = Math.max(0, this.left - dt);
  }
  get shown() { return this.left > 0; }
}

/** The line a heart monitor draws, for a point x (0 to 1) of one beat. */
export function trace(x) { const g = (c, w, a) => a * Math.exp(-(((x - c) / w) ** 2)); return g(0.18, 0.035, 0.12) + g(0.285, 0.011, -0.14) + g(0.31, 0.013, 1) + g(0.34, 0.013, -0.28) + g(0.55, 0.05, 0.2); }

/** The meter, the sound of the heart, and the breath that goes with it. */
export class VitalsHost {
  constructor({ hud, audio, player }) {
    Object.assign(this, { audio, player, v: new Vitals() }); const d = (this.el = document.createElement('div')); d.className = 'vitals';
    d.innerHTML = '<canvas width="240" height="72"></canvas><b>72</b><i>BPM</i>'; hud.append(d); this.c = d.querySelector('canvas').getContext('2d'); this.num = d.querySelector('b'); this.line = new Float32Array(240); this.at = 0; this.acc = 0;
  }
  /** story: { base } while one is played. body, spacewalk and mask breathe along. */
  update(dt, { base = 0, breathers = [] } = {}) {
    const v = this.v, pl = this.player;
    for (const e of pl.events ?? []) if (e.type === 'hands') v.work(0.05); else if (e.type === 'push') v.work(0.10); else if (e.type === 'bump') v.work(Math.min(0.3, 0.3 * (e.impact ?? 0.4)));
    if (pl.charging) v.work(0.2 * dt); v.update(dt, base);
    for (const b of breathers) if (b) b.effort = Math.max(b.effort ?? 0, v.arousal);
    if (v.beat) this.audio.heart(Math.max(0, (v.bpm - 92) / 60)); if (v.gasp) { v.gasp = false; this.audio.gasp(); }
    if (v.shown !== this.on) { this.on = v.shown; this.el.classList.toggle('on', this.on); if (this.on) this.line.fill(0); }
    if (!this.on) return;
    for (this.acc += dt; this.acc >= 1 / 90; this.acc -= 1 / 90) { this.line[this.at] = trace((v.phase - this.acc * v.bpm / 60 + 1) % 1); this.at = (this.at + 1) % 240; }
    const n = String(Math.round(v.bpm)); if (n !== this.num.textContent && (this.tick = (this.tick ?? 0) - dt) <= 0) { this.num.textContent = n; this.tick = 0.4; this.el.classList.toggle('high', v.bpm > 125); }
    const c = this.c; c.clearRect(0, 0, 240, 72); c.lineWidth = 2.6; c.lineJoin = 'round'; c.strokeStyle = v.bpm > 125 ? '#ff6a4d' : '#8fe3b0'; // drawn from left to right with a gap ahead of the pen, as on a monitor
    c.beginPath(); let up = true; for (let i = 0; i < 240; i++) { if ((i - this.at + 240) % 240 < 14) { up = true; continue; } const y = 50 - 40 * this.line[i]; if (up) c.moveTo(i, y); else c.lineTo(i, y); up = false; } c.stroke();
  }
}
