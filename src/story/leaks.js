// Every place gas really gets out or in: Unity's frosted valve, the Lab's holes, the valves Dev opens. Each has its own
// thread of vapour and its own sound: a soft body heard across the room, and a sharp, spitting detail only up close.
import * as THREE from 'three';
import { Vapour } from './vapour.js';
import { CRACK } from './burst.js';
import { INLET, VALVE as HATCH_VALVE } from './airProps.js';
import { VALVE as POD_VALVE } from './gapProps.js';
const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, ease = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** How clearly the close detail of a leak is heard from d metres, 0 to 1. */
export const close = (d) => 1 - ease((d - 0.35) / 1.25);
export const FROST = V(-9.06, 0.02, -0.70), PIPE = V(-9.06, -0.34, -0.70), NEAREST = 5;

export class Leaks {
  constructor(story, scene, noise) {
    this.h = story; this.gas = new Vapour(noise, { count: 320, walls: [[-9.4, -0.95, -0.95], [16, 0.95, 0.95]], seed: 41 }); this.gas.lit.value.set(0.055, 0.062, 0.072); scene.add(this.gas.mesh); this.wisps = []; this.loops = null;
    const jet = V(-0.55, -0.1, 0.85).normalize();
    /** k: how hard it blows now. body, near: [sound, loudness]. */
    this.list = [
      { id: 'tank', at: CRACK, k: () => { const l = story.lab, r = story.ring; return l.on && !(r.on && !r.ch.running && r.ch.mission !== '6.2') && !(r.on && r.ch.shut) && !story.pod.on ? 0.35 + 0.65 * Math.max(l.fire ?? 0, l.warn ?? 0) : 0; }, body: ['gas-thin', 0.40], near: ['gas-spit', 0.70] },
      { id: 'frost', at: FROST, k: () => (story.unity.on && !story.cross.on ? 1 : 0), draw: (g, dt, k) => { g.seep('frost', dt, FROST, V(0.75, -0.35, 0.45), k * 1.5, 1.7); g.seep('frost2', dt, PIPE, V(0.8, -0.2, 0.5), k * 0.8, 1.4); }, body: ['gas-frost', 0.60], near: ['gas-spit', 0.22] },
      { id: 'inlet', at: INLET, k: () => { const c = story.cross.on && story.cross.ch; return c && c.even !== null && !c.level ? 1 - ease(c.even / 6) : 0; }, draw: (g, dt, k) => { if (story.camera.position.x > 4.2) this.inward('inlet', dt, INLET, 0.75, k * 46, 1.5); }, near: ['gas-spit', 0.85] },
      { id: 'hatch', at: HATCH_VALVE, k: () => { const c = story.cross.on && story.cross.ch; return c && story.cross.hold && c.wind === null ? c.turn : c && c.wind !== null && !c.free ? 0.8 : 0; }, draw: (g, dt, k) => g.blow('hatch', dt, HATCH_VALVE, V(0.9, 0.1, 0.35).normalize(), k * 0.55, 0.45), near: ['gas-spit', 0.85] },
      { id: 'pod', at: POD_VALVE, k: () => { const c = story.gap.on && story.gap.ch; return c && c.valve !== null ? ease((c.valve - 0.5) / 0.6) * (1 - ease((c.air - 0.7) / 0.3)) : 0; }, draw: (g, dt, k) => g.blow('pod', dt, POD_VALVE, V(1, -0.12, 0.05).normalize(), k * 0.6, 0.5), near: ['gas-spit', 0.75] },
      ...Array.from({ length: NEAREST }, (_, i) => ({ id: `hole${i}`, hole: i, at: V(0, 0, 0), k: () => (this.holes ? this.air() : 0), body: i < 2 ? ['gas-whistle', 0.32] : null, near: i < 2 ? ['gas-spit', 0.40] : null })),
    ]; void jet;
  }
  /** Air still in the Lab to leak out, 0 to 1. */
  air() { const c = this.h.cross.on && this.h.cross.ch; return c && c.open && !c.shut && this.h.camera.position.x < 4.6 && this.h.camera.position.x > -4.6 ? clamp(this.h.labAir / 42, 0, 1) : 0; }
  /** Thin fog drawn in from all round and swallowed by a hole. */
  inward(key, dt, at, reach, rate, draw, n = null) {
    const g = this.gas, R = g.rng; g.every(key, rate, dt, () => { const o = g.any(1).normalize(); if (n && o.dot(n) < 0) o.negate(); const p = at.clone().addScaledVector(o, reach * R.range(0.45, 1)); g.add(p, o.clone().cross(g.any(1)).multiplyScalar(0.12).addScaledVector(o, -0.10), R.range(0.07, 0.12), 0.012, R.range(1.1, 1.9), 0.24, 0.5, { sink: at, draw: 0.05 * draw, curl: 0.10 }); });
  }
  end() { this.gas.clear(); for (const l of this.loops ?? []) { l.body?.stop(); l.near?.stop(); } this.loops = null; }
  update(dt) {
    const wide = this.h.gap.on ? 1.6 : 0.95, [lo, hi] = this.gas.walls; lo[1] = lo[2] = -wide; hi[1] = hi[2] = wide; // the pod is wider than the station's rooms
    const lit = this.h.gap.on ? 0.60 : this.h.unity.on && !this.h.cross.on ? 0.17 : 0.034; this.gas.lit.value.set(lit * 0.9, lit, lit * 1.12); // Unity's work lamp falls right on the frosted valve; the Lab has only the stars and what comes through its holes
    const h = this.h, a = h.audio, eye = h.camera.position, pl = h.player, spots = h.cross.props?.spots;
    if (this.air() > 0 && spots?.length) { if ((this.sort = (this.sort ?? 0) - dt) < 0) { this.sort = 0.5; this.holes = [...spots].sort((p, q) => p.p.distanceToSquared(eye) - q.p.distanceToSquared(eye)).slice(0, NEAREST); } } else this.holes = null;
    if (a.live && !this.loops) this.loops = this.list.map((l) => ({ body: l.body && a.loopAt(l.body[0], l.at.toArray(), 1, 'effects', 0.55), near: l.near && a.loopAt(l.near[0], l.at.toArray(), 1, 'effects', 0.4) }));
    this.list.forEach((l, i) => {
      if (l.hole !== undefined && this.holes?.[l.hole]) l.at.copy(this.holes[l.hole].p); const k = l.k(), d = eye.distanceTo(l.at), s = this.loops?.[i];
      if (k > 0.01 && d < 6) { if (l.hole !== undefined) this.inward(l.id, dt, l.at, 0.30, (l.hole < 2 ? 34 : 16) * k, 0.8, this.holes[l.hole].n); else l.draw?.(this.gas, dt, k); }
      if (s && (k > 0.01 || l.was)) { const c = close(d); if (l.hole !== undefined) { s.body?.at(l.at); s.near?.at(l.at); s.body?.rate((0.86 + 0.13 * l.hole) * (0.9 + 0.1 * k)); } s.body?.level(l.body?.[1] * k); s.near?.level(l.near?.[1] * k * c); } l.was = k > 0.01;
    });
    this.gas.move(dt, pl.eva ? null : pl.pos, pl.vel);
  }
}
