// Puts chapter 2 into the game: the wrecked Lab, the cracked tank and its jets, and Mei. The wreck itself: burst.js.
import * as THREE from 'three';
import { handFrame } from '../game/body.js';
import { CHILL, DRIED } from '../render/bodyMesh.js';
import { Chapter2, HITS, jetAt } from './chapter2.js';
import { CABLE, CRACK, HOLDS, JETS, RING, RING_R, inJet } from './burst.js';
import { CLOCK, LOCKS } from './labProps.js';

const V = (...a) => new THREE.Vector3(...a), Y = V(0, 1, 0), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, damp = (k, dt) => 1 - Math.exp(-k * dt);
export const START = { 2.1: [[5.5, 0, 0], [4, 0, 0]], 2.2: [[2.3, -0.05, 0.05], [-0.75, -0.1, 0]], 2.3: [[-2.35, -0.05, 0.1], [-3.2, 0, -0.6]] };
const GAUGE = V(-0.36, 0.46, -0.60);
/** What stands still: the ring and its two tanks as boxes. And handholds on the three big pieces, which move. */
export function obstacles(burst) {
  const boxes = [], q = new THREE.Quaternion(); for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * Math.PI * 2, r = RING_R + 0.11; boxes.push({ c: [RING.x, Math.cos(a) * r, Math.sin(a) * r], h: [0.15, 0.11, 0.18], q: q.setFromAxisAngle(V(1, 0, 0), a).toArray() }); }
  boxes.push({ c: [-0.38, 0.02, 0.82], h: [0.15, 0.32, 0.15] }, { c: [-0.36, 0, -0.80], h: [0.15, 0.33, 0.15] }); return { boxes, rails: Object.keys(HOLDS).map((k) => { const [a, b, n] = burst.hold(k); return { a, b, n, module: 'burst', story: true }; }) };
}

export class LabHost {
  constructor(host, lab) {
    this.host = host; this.lab = lab; this.o = obstacles(host.burst); this.on = false; this.dark = 0; this.clock = 0; this.steady = 0; this.energy = 0;
    const item = (o) => ({ kind: 'story', ...o }), at2 = (m) => () => this.on && !host.ring?.on && this.ch.mission >= m;
    this.items = [
      item({ id: 'pulse', v: host.mei?.wrist ?? V(-3.1, 0, -0.6), label: 'Mei', verb: 'take her wrist', act: () => this.use('pulse'), on: () => at2('2.3')() && this.ch.pulse === null }),
      item({ id: 'strap', v: host.mei?.belt ?? V(-3.2, -0.3, -0.6), label: 'Mei', verb: 'strap her in place', act: () => this.use('strap'), on: () => at2('2.3')() && this.ch.pulse !== null && !this.ch.still && !this.ch.strapped }),
      item({ id: 'left-lock', v: LOCKS.left, label: 'Left lock', verb: 'look', act: () => { this.use('left'); host.interaction.show('Left lock', 'Her key, still turned.', 4000); }, on: at2('2.3') }),
      item({ id: 'right-lock', v: LOCKS.right, label: 'Right lock', verb: 'look', act: () => { this.use('right'); host.interaction.show('Right lock', 'No key.', 4000); }, on: at2('2.3') }),
    ];
  }
  /** Chapter 2 begins, or is picked up at one of its checkpoints. */
  /** The next step, for the list and the marker (objectives.js). */
  get guide() { const c = this.ch, m = this.host.mei; return !m || c?.mission !== '2.3' || c.still ? null : c.pulse === null ? { goal: 'Check on Mei.', v: m.wrist } : !c.strapped ? { goal: 'Strap Mei in place.', v: m.belt } : c.unread ? { goal: 'Look at the two locks beside her.', v: LOCKS[c.unread] } : null; }
  begin(at = '2.1') { this.ch = new Chapter2(at); this.on = true; if (at === 'end') { this.ch.events.length = 0; this.ch.pulse = 99; } if (at >= '2.3') DRIED.value = 1; this.chill(0); this.clock = 0; this.host.burst.settle(); this.host.mei?.reset(at === 'end'); this.drain(); }
  end() { this.on = false; this.ch = null; DRIED.value = 0; this.pulse = null; this.dark = 0; this.host.fire.intensity = this.host.beam.intensity = 0; this.chill(0); this.host.burst.settle(); const pl = this.host.player; pl.rails = pl.rails.filter((r) => !r.story); pl.lockedView = false; }
  use(id) { if (this.ch.act(id)) this.drain(); }
  chill(n) { CHILL.value = Math.min(n, 3); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(2); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6000);
    if (e.type === 'tank') a.speak('You stay like that.');
    if (e.type === 'chill') { this.chill(CHILL.value + 1); this.struck(); h.sound(['The cold catches his arm', 'The cold again', 'Too much cold'][e.n - 1]); if (e.n < HITS) h.interaction.notify(e.n === 1 ? 'Cold enough to burn. Two more and he has to go back.' : 'One more and he has to go back.', 3500); }
    if (e.type === 'back') this.back = 0;
    if (e.type === 'pulse' || e.type === 'own') this.pulse = { t: 0, own: e.type === 'own', from: this.pulse };
    if (e.type === 'done') { this.pulse = null; if (h.body) h.body.act = null; h.later(() => a.once('in2', null, 0.32), 0.5); h.later(() => a.once('out2', null, 0.3), 2.1); h.sound('He breathes again'); }
    if (e.type === 'strap') { a.play('webbing', h.mei?.belt?.toArray() ?? null); h.mei?.strap(); h.body?.use(h.mei.belt); h.sound('A strap pulled snug'); }
  }

  /** Thrown back by the jet, the way it blows and away from the ring's middle. */
  struck() { const h = this.host, pl = h.player; h.audio.once('sear', null, 0.5); this.hurt = 1; pl.rail = null; pl.vel.copy(this.dir).multiplyScalar(0.35).add(V(pl.pos.x > CRACK.x ? 0.75 : -0.75, 0.05, 0)); pl.spin.add(V(0.2, 0.35, 0.3)); }

  /** seen: 0 to 1, how much of the Lab can be seen at all (through the hatch before it opens fully). */
  update(dt, seen) {
    const h = this.host, cam = h.camera, eye = cam.position, B = h.burst; B.root.visible = seen > 0; this.tellTime(); if (seen > 0 && eye.x > -6 && eye.x < 7 && !h.cross?.on) this.wreck(dt, seen); else { this.fire = this.warn = 0; } this.sounds(dt, seen);
    if (!this.on) return; const c = this.ch, pl = h.player, P = pl.pos, dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    if (!pl.eva && !pl.rails.includes(this.o.rails[0])) pl.rails.push(...this.o.rails);
    const near = (s) => { const d = LOCKS[s].clone().sub(eye), l = d.length(); return l < 1.7 && d.divideScalar(l).dot(dir) > 0.972; };
    c.update(dt, { x: P.x, jet: this.fire > 0 && this.back === undefined && inJet(P, this.dir), gauge: (() => { const d = GAUGE.clone().sub(eye), l = d.length(); return l < 5.2 && d.divideScalar(l).dot(dir) > 0.985; })(), looksAt: near('left') ? 'left' : near('right') ? 'right' : null }); this.drain();
    DRIED.value = Math.min(1, DRIED.value + dt / 240);
    if (this.pulse && this.ch) this.takePulse(dt);
    if (this.back !== undefined) { this.back += dt; if (this.back > 0.7 && !this.moved) { this.moved = true; pl.spawn(...START['2.2']); h.body?.settle(1); h.resetExposure(); } if (this.back > 1.7) { this.back = undefined; this.moved = false; } }
    this.hurt = Math.max(0, (this.hurt ?? 0) - dt * 1.6); this.dark = this.back === undefined ? 0 : this.back < 0.7 ? ease(this.back / 0.5) : 1 - ease((this.back - 0.9) / 0.8);
    h.mei?.update(dt); if (h.mei) h.mei.group.visible = P.x < 1.5 || h.warm; // out of sight behind the wreck until then
    if (this.pulse && h.mei) { const to = h.mei.wrist.clone().add(V(0.24, 0.16, 0.50)).sub(P); pl.vel.copy(to.multiplyScalar(2.2)).clampLength(0, 0.4); } else if (c.still) { pl.vel.multiplyScalar(Math.exp(-dt * 5)); pl.spin.multiplyScalar(Math.exp(-dt * 5)); }
  }

  /** One hour for everybody: the clock on the wall and his watch show the same. */
  tellTime() { const day = (this.host.clock.epochMs / 1000) % 86400; this.lab.clock.set(day); this.lab.watch.userData.hands.set(Math.floor(day)); }
  /** The loose things, the tank and its vapour. Chapter 6 sets steady (the jet no longer stops), energy, quiet, fog and press. */
  wreck(dt, seen) {
    const h = this.host, B = h.burst, pl = h.player, r = h.ring, six = r.on && r.ch?.mission === '6.2'; this.clock += dt; const j = six ? { warn: 0, fire: r.jet } : r.on && !r.ch.running ? { warn: 0, fire: 0 } : jetAt(this.clock); this.warn = j.warn; this.fire = j.fire; this.dir = six ? JETS.high : JETS.low;
    const inside = !pl.eva && pl.pos.x < 5 && pl.pos.x > -5, { hit, spat, flash } = B.stir(dt, { him: inside ? pl.pos : null, his: pl.vel, jet: this.fire, dir: this.dir, energy: six ? r.energy : 0 }); this.flash = flash; this.spat = spat;
    if (hit) { const [b, v] = hit; h.audio.impact(b.at.toArray(), (b.size ? 0.15 : 0.5) * v, 'wrench'); if (!b.size) { const n = pl.pos.clone().sub(b.at).normalize(); pl.vel.addScaledVector(n, Math.min(0.12, v * 0.3)); } } // what he pushes pushes him
    B.press(six || r.on && !r.ch.running ? r.press : 0.80, h.time); B.lend(h.fire, seen); const base = B.vapour.lit.value.set(0.080, 0.092, 0.108).multiplyScalar(h.dread?.d.level ?? 1); if (flash > 0) base.addScalar(0.05 * flash);
    B.vapour.update(dt, { crack: CRACK, dir: this.dir, fire: this.fire, warn: this.warn, fog: six ? r.fog : 0, idle: !r.on || r.ch.running || six ? 0.6 : 0, ring: RING, him: inside ? pl.pos : null, his: pl.vel });
    ['door', 'pipe', 'lid'].forEach((n, i) => { const [a, b, f] = B.hold(n), o = this.o.rails[i]; o.a.copy(a); o.b.copy(b); o.n.copy(f); });
  }
  /** Two fingers on her wrist; then on his own, to check that he is doing it right. */
  takePulse(dt) {
    const s = this.pulse, h = this.host, cam = h.camera; s.t += dt; if (!h.body) return; const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion);
    if (!s.own) { const m = h.mei; if (!m) return; s.R = m.touch.from(h.body.hands.R.shoulder); h.body.act = { R: () => s.R, grip: m.touch.grip }; }
    else { s.L = { p: L(-0.06, -0.17, -0.36).add(cam.position), q: handFrame(L(0.1, -0.75, -0.65), L(0.45, 0.35, -0.8)) }; { const q = handFrame(L(0.2, 0.75, 0.6), L(-0.72, 0.35, -0.6)); s.R = { q, p: L(-0.052, -0.158, -0.352).add(cam.position).sub(V(0, -0.045, -0.142).applyQuaternion(q)) }; } h.body.act = { L: () => s.L, R: () => s.R, grip: h.mei?.touch.grip }; }
  }
  sounds(dt, seen) {
    const h = this.host, a = h.audio; if (!a.live || !h.loops) return; const p = h.camera.position, d = p.distanceTo(RING), r = h.ring, going = !r.on || r.ch.running, here = seen >= 1 && p.x > -6 && p.x < 6;
    const L = (this.loops ??= {}); if (L.owner !== h.loops) { L.owner = h.loops; h.loops.cable = a.loopAt('sizzle', CABLE.toArray(), 0.55, 'effects', 0.5); h.loops.pumps = a.loopAt('pumps', [-0.75, -0.8, 0.4], 0.30, 'effects', 1.1); }
    const near = ease((3.6 - d) / 3.2); h.loops.ring?.at(d < 4.5 ? RING.toArray() : [3.2, 0, 0]); h.loops.ring?.rate(1 - 0.22 * near); h.loops.pumps?.level(going && seen > 0.5 && p.x < 9 && p.x > -6 ? (here ? 1 : 0.35) : 0); h.loops.cable?.level(here && !(r.on && r.ch.shut) ? Math.max(0.08, this.flash ?? 0) : 0); if (!here) return;
    // each jet: a hiss that rises for a second, then a hard rush
    if (this.warn > 0 && !this.hissed) { this.hissed = true; a.once('jet', CRACK.toArray(), 0.62); if (!this.told) { this.told = true; h.sound('A hiss, rising', CRACK); } } else if (!this.warn && !this.fire) this.hissed = false;
    // the wall clock, up close; wreckage knocking about
    this.tick = (this.tick ?? 0) - dt; if (this.tick < 0) { this.tick += 1; if (p.distanceTo(CLOCK) < 2.5) a.once('tick-wall', CLOCK.toArray(), 0.10); }
    const e = r.on ? r.energy ?? 0 : 0; if ((this.knock = (this.knock ?? 3) - dt) < 0 && !(r.on && r.ch.shut)) { this.knock = (3 + 6 * Math.random()) / (1 + 14 * e); const b = h.burst.pieces[Math.floor(Math.random() * h.burst.pieces.length)]; a.impact([b.at.x, Math.sign(b.at.y) * 0.95, b.at.z], 0.02 + 0.10 * e, 'wrench'); }
  }
}
