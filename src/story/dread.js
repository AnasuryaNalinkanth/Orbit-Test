// Dread, from causes the story already has: the ring takes 94% of the power, so the lamps sag whenever it draws harder and
// rooms with nobody in them are turned down; once it is off, the falling hull strains and shakes a loose lamp contact.
// Fans carry loose things into view. Nothing here hides a goal, and no light ever flashes more than three times a second.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { lighting } from '../render/materials.js';
const clamp = THREE.MathUtils.clamp, ease = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const FLOOR = 0.24, EMPTY = 0.34; // the darkest a lamp sags to; what is left in a room with nobody in it
/** Where it may happen. The other missions light and shake their rooms themselves, or belong to silence. */
const WHERE = new Set(['1.4', '1.5', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '4.3', '6.1', '7.1', '8.1', '9.2']);
/** Where the emergency lamps are in each room, and how far they reach. */
const LAMPS = { harmony: [[6.0, 0.7, 0.2], 2.3], unity: [[-8.2, 0.6, -0.5], 1.9], tranquility: [[-7.2, 0.3, -4.6], 2.6] };
const SEARCH = new Set(['1.5', '4.3']); // he has to find or steer something here: the light stays kinder
const DRAW = 4.6, BLINKS = [0, 0.46, 1.25]; // seconds of a sag; when a loose contact opens, always over 0.33 s apart

/** When things happen, and how much light is left. No drawing or sound, so it can be tested. */
export class Dread {
  constructor(seed = 7) { this.rng = new RNG(seed); this.reset(); }
  reset() { this.level = 1; this.event = null; this.wait = 9; this.strain = 14; this.drift = 20; this.out = []; }
  /** ring: it is running. on: allowed here. tense: 0 to 1. flicker: the player's setting. */
  update(dt, { on = true, ring = true, tense = 0.3, flicker = true, air = true, depth = 1 } = {}) {
    this.out.length = 0; const r = this.rng, sooner = 1 + 1.2 * tense;
    if (!on) { this.event = null; this.wait = Math.max(this.wait, 6); this.level += (1 - this.level) * (1 - Math.exp(-dt * 3)); return this.out; }
    if (!this.event && (this.wait -= dt * sooner) <= 0 && ring) this.begin('draw');
    if (air && (this.strain -= dt * sooner) <= 0) { this.strain = r.range(24, 46); this.out.push('strain'); if (!ring && !this.event) this.begin('contact'); }
    if ((this.drift -= dt) <= 0) { this.drift = r.range(28, 50); this.out.push('drift'); }
    let want = 1; const e = this.event;
    if (e) {
      e.t += dt;
      if (e.kind === 'draw') { const k = ease(e.t / 0.7) * (1 - ease((e.t - 2.9) / (DRAW - 2.9))); want = 1 - (1 - FLOOR) * e.deep * depth * k * (flicker ? 1 - 0.13 * Math.sin(e.t * 9) : 1); if (e.t > DRAW) this.end(); }
      else { for (const b of BLINKS) { const x = e.t - b; if (x > 0 && x < 0.34) want = Math.min(want, 1 - (flicker ? 0.72 : 0.25) * depth * ease(x / 0.05) * (1 - ease((x - 0.1) / 0.24))); } if (e.t > 2) this.end(); }
      want = Math.max(FLOOR, want);
    }
    this.level += (want - this.level) * (1 - Math.exp(-dt * (flicker ? 40 : 6))); return this.out;
  }
  begin(kind) { this.event = { kind, t: 0, deep: this.rng.range(0.7, 1) }; this.out.push(kind); }
  end() { this.event = null; this.wait = this.rng.range(26, 48); }
}

/** Puts it into the game. Runs after every chapter has set its own light. */
export class DreadHost {
  constructor(story, vitals) { Object.assign(this, { h: story, vitals, d: new Dread(), near: [], close: 0, pooled: 0 }); this.base = null; }
  uniforms() { return this.h.grade.quad.material.uniforms; }
  end() { if (this.base) { const u = this.uniforms(); u.uVignette.value = this.base.v; u.uGrain.value = this.base.g; u.uSat.value = this.base.s; } this.d.reset(); this.near.length = 0; this.close = 0; this.pooled = 0; for (const p of lighting.uPool.value) p.w = 0; }
  update(dt) {
    const h = this.h, d = this.d, mission = (h.chapters.find((c) => c.on && c.ch)?.ch ?? h.ch)?.mission, eye = h.camera.position, flicker = h.settings.flicker !== false;
    const inside = !h.spacewalk.walk?.suited && !h.walk.on, ring = !(h.ring.on && h.ring.ch.hum !== null) && !h.pod.on && !h.cross.on && !h.glove.on, on = WHERE.has(mission) && !h.quiet, air = inside && (h.labAir > 20 || Math.abs(eye.x) > 4.4); // the Lab loses its air, the rooms beside it keep theirs
    for (const e of d.update(dt, { on, ring, tense: h.tension, flicker, depth: SEARCH.has(mission) ? 0.5 : 1, air })) this.happen(e, eye);

    // rooms: he brings the light with him, a second late, and it dies away behind him
    const w = lighting.uPower.value;
    h.station.zones.forEach((z, i) => { const o = Math.hypot(...z.min.map((m, k) => Math.max(m - eye.getComponent(k), eye.getComponent(k) - z.max[k], 0))), want = !on || o < 0.5 ? 1 : EMPTY; this.near[i] ??= want; this.near[i] += (want - this.near[i]) * (1 - Math.exp(-dt * (want > this.near[i] ? 1.5 : 0.7))); w[i].multiplyScalar(this.near[i] * d.level); });
    // only the emergency lamps by the work places still run, so the far ends of the rooms go dark
    this.pooled += ((on ? 1 : 0) - this.pooled) * (1 - Math.exp(-dt * 0.7)); for (const [id, [p, r]] of Object.entries(LAMPS)) lighting.uPool.value[h.zone(id)]?.set(...p, this.pooled / (r * r) * (SEARCH.has(mission) ? 0.4 : 1));
    h.lamp.intensity *= 0.35 + 0.65 * d.level; // the chapter's own lamp hangs on the same wires, but always leaves enough to see by

    // the picture closes in as his heart races, a little more on each beat
    const u = this.uniforms(), a = inside ? this.vitals.v.arousal : 0, beat = Math.exp(-this.vitals.v.phase * 7) * a; this.base ??= { v: u.uVignette.value, g: u.uGrain.value, s: u.uSat.value };
    this.close += (a - this.close) * (1 - Math.exp(-dt * 1.2)); const k = this.close;
    u.uVignette.value = this.base.v + 0.42 * k + 0.07 * beat * (h.settings.shake ?? 1); u.uGrain.value = this.base.g + 0.016 * k; if (!h.cross.on) u.uSat.value = this.base.s * (1 - 0.16 * k);
  }
  happen(e, eye) {
    const h = this.h, a = h.audio;
    if (e === 'draw') { a.play('relay', eye.clone().add(new THREE.Vector3(1.2, -0.7, 0.5)).toArray(), 0.8); a.once('buzz', eye.clone().add(new THREE.Vector3(0, 0.8, 0)).toArray(), 0.05); return; }
    if (e === 'contact') { if (h.settings.flicker !== false) a.play('lamp', eye.clone().add(new THREE.Vector3(0.6, 0.8, 0)).toArray()); return; }
    if (e === 'drift') return this.drift(eye);
    if (e !== 'strain') return;
    // out of sight: the end of the station behind him
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(h.camera.quaternion), far = h.station.zones.map((z) => new THREE.Vector3(...z.min).add(new THREE.Vector3(...z.max)).multiplyScalar(0.5)).filter((c) => c.distanceTo(eye) > 3).sort((p, q) => q.clone().sub(eye).normalize().dot(back) - p.clone().sub(eye).normalize().dot(back))[0]; if (!far) return;
    const p = eye.clone().add(far.sub(eye).setLength(3.2)), r = this.d.rng; if (r.range(0, 1) < 0.35) a.once('groan-1', p.toArray(), 0.16); else a.play('creak', p.toArray(), 1.5);
    h.later(() => { if (h.active && !h.quiet) a.play('tick', p.lerp(h.camera.position, 0.45).toArray(), 1.1); }, r.range(1.1, 2.4)); // the strain runs along the hull, towards him
    if (h.captionLeft <= 0) h.sound('The hull strains, somewhere behind', p);
  }
  /** The fans bring something loose slowly past him, from outside his view. */
  drift(eye) {
    const h = this.h, f = h.floating, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(h.camera.quaternion), side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(); let best = -1, score = Infinity;
    f.items.forEach((it, i) => { if (i === f.held || it.story || it.liquid || i === h.shears || !it.object.visible) return; const to = it.object.position.clone().sub(eye), l = to.length(); if (l < 0.8 || l > 3.2 || to.dot(dir) / l > 0.35) return; if (l < score) { score = l; best = i; } });
    if (best < 0) return; const p = f.items[best].object.position, s = Math.sign(p.clone().sub(eye).dot(side)) || 1;
    f.nudge(best, eye.clone().addScaledVector(dir, 1.5).addScaledVector(side, 0.55 * s).sub(p).setLength(0.13));
  }
}
