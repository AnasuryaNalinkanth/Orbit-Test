// When the tension music plays and how much of it. Four layers share one length and one key, so they can come and go
// at any moment: a drone, low strings that rub against each other, a pulse, and a thin high edge.
export const LAYERS = ['drone', 'strings', 'pulse', 'edge'], LEVELS = [0.55, 0.70, 0.85, 0.16];
const SPAN = [[0.27, 0.44], [0.37, 0.62], [0.54, 0.72], [0.68, 0.92]];
const rise = ([a, b], x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Score {
  constructor() { this.level = 0; this.time = 0; this.gains = [0, 0, 0, 0]; }
  /** base: how tense the mission is; shock: what has just happened to him; hush: 0 to 1, how much is left while someone speaks or the moment needs quiet. */
  update(dt, { base = 0, shock = 0, hush = 1 } = {}) {
    this.time += dt; const goal = base > 0 ? Math.min(1, base + 0.55 * shock) : 0;
    this.level += (goal - this.level) * (1 - Math.exp(-dt / (goal > this.level ? 1.8 : 7))); // rises with the danger, and takes its time to leave
    const wander = 0.62 + 0.38 * Math.sin(this.time * 2 * Math.PI / 80), calm = 1 - rise([0.45, 0.65], this.level); // between scares it drifts in and out, so it never becomes wallpaper
    for (let i = 0; i < 4; i++) this.gains[i] = LEVELS[i] * rise(SPAN[i], this.level) * (1 + calm * (wander - 1)) * hush;
    return this.gains;
  }
}
