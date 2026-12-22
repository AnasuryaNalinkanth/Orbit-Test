// How sound travels through the station: rooms joined by open hatches. Something in another room is
// heard from the hatch on the way there, quieter and duller with every room in between.
const REACH = 0.35; // hatchways leave gaps of up to 0.6 m between rooms

export class Rooms {
  constructor(zones) {
    this.zones = zones; this.links = zones.map(() => []);
    zones.forEach((a, i) => zones.forEach((b, j) => {
      if (i === j) return;
      const lo = [0, 1, 2].map((k) => Math.max(a.min[k], b.min[k]) - REACH), hi = [0, 1, 2].map((k) => Math.min(a.max[k], b.max[k]) + REACH);
      if (lo.every((v, k) => v < hi[k])) this.links[i].push({ to: j, p: lo.map((v, k) => (v + hi[k]) / 2) });
    }));
    this.paths = zones.map((_, i) => this.#from(i));
  }
  /** Nearest room to a point (doorways count as the closer side). */
  at(p) { let best = 0, bd = Infinity; this.zones.forEach((z, i) => { const d = Math.hypot(...[p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]].map((v, k) => Math.max(z.min[k] - v, 0, v - z.max[k]))); if (d < bd) { bd = d; best = i; } }); return best; }
  /** From listener room to source room: { hops, door } where door is the first hatch on the way. */
  path(from, to) { return this.paths[from][to]; }
  #from(i) {
    const out = this.zones.map(() => ({ hops: Infinity, door: null })), q = [i]; out[i] = { hops: 0, door: null };
    while (q.length) { const a = q.shift(); for (const l of this.links[a]) if (out[l.to].hops === Infinity) { out[l.to] = { hops: out[a].hops + 1, door: out[a].door ?? l.p }; q.push(l.to); } }
    return out;
  }
}
/** Loudness and brightness (low-pass cutoff in Hz) after passing through a number of hatches. */
export const through = (hops) => ({ gain: hops ? 0.42 * 0.4 ** (hops - 1) : 1, cutoff: hops ? 1500 / hops : 20000 });
