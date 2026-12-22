// Puts chapter 2 into the game: slow time in the Lab, the hanging explosion, burns, the watch, and Mei.
import * as THREE from 'three';
import { handFrame } from '../game/body.js';
import { DRIED, SCORCH } from '../render/bodyMesh.js';
import { BURNS, Chapter2, rate } from './chapter2.js';
import { HOLDS, PATH, RING, RING_R } from './burst.js';
import { CLOCK, LOCKS } from './labProps.js';

const V = (...a) => new THREE.Vector3(...a), Y = V(0, 1, 0), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, damp = (k, dt) => 1 - Math.exp(-k * dt);
export const START = { 2.1: [[5.5, 0, 0], [4, 0, 0]], 2.2: [[2.3, -0.05, 0.05], [-0.75, -0.1, 0]], 2.3: [[-2.35, -0.05, 0.1], [-3.2, 0, -0.6]] };
const WINDOW = V(2.6, -1.9, 0), SWEEP = 15, ORBIT = 5560;

/** Boxes and handholds for everything in the burst that is big enough to matter. Fixed: in here nothing gives. */
export function obstacles(burst, s = 0) { // s: how far the explosion has come (burst.js, progress)
  const boxes = [], rails = [], q = new THREE.Quaternion(), arr = (v) => v.toArray(), M = burst.movers, NAMES = ['door', 'pipe', 'lid'], spun = M.map((m) => m.o.quaternion.clone().multiply(m.q.clone().invert()));
  const moved = (i, v) => v.clone().sub(M[i].p).applyQuaternion(spun[i]).add(M[i].p).addScaledVector(M[i].v, s), hold = (n) => { const i = NAMES.indexOf(n), [a, b] = HOLDS[n]; return [moved(i, a), moved(i, b), HOLDS[n][2].clone().applyQuaternion(spun[i])]; };
  for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * Math.PI * 2, r = RING_R + 0.11; boxes.push({ c: [RING.x, Math.cos(a) * r, Math.sin(a) * r], h: [0.15, 0.11, 0.18], q: q.setFromAxisAngle(V(1, 0, 0), a).toArray() }); }
  const bar = (a, b, r) => { const d = b.clone().sub(a), l = d.length(); boxes.push({ c: arr(a.clone().lerp(b, 0.5)), h: [r, l / 2, r], q: q.setFromUnitVectors(Y, d.divideScalar(l)).toArray() }); };
  { const [a, b] = hold('pipe'); bar(a, b, 0.03); } for (const [i, y, h] of [[0, -0.02, [0.25, 0.3, 0.03]], [2, 0.05, [0.22, 0.05, 0.22]]]) { const o = M[i].o; boxes.push({ c: arr(o.position.clone().add(V(0, y, 0).applyQuaternion(o.quaternion))), h, q: o.quaternion.toArray() }); }
  boxes.push({ c: [-0.38, 0.02, 0.82], h: [0.15, 0.32, 0.15] });
  for (const [a, b, n] of Object.keys(HOLDS).map(hold)) rails.push({ a, b, n: n.clone().normalize(), module: 'burst', story: true });
  for (const p of burst.pieces) {
    const here = p.p.clone().addScaledVector(p.v, s); if (!p.hot) boxes.push({ c: arr(here), h: [p.size * 0.6, p.size * 0.6, p.size * 0.3], q: p.q.toArray() });
    if (p.hot || p.size < 0.085) continue;
    let best = null, bd = 9; for (let i = 1; i < PATH.length; i++) { const w = new THREE.Line3(PATH[i - 1], PATH[i]).closestPointToPoint(p.p, true, V()), d = w.distanceTo(p.p); if (d < bd) { bd = d; best = w; } }
    if (bd > 0.85) continue; const n = best.sub(p.p).normalize(), t = V(1, 0, 0).addScaledVector(n, -n.x).normalize().multiplyScalar(p.size * 0.6); rails.push({ a: here.clone().sub(t), b: here.clone().add(t), n, module: 'burst', story: true });
  }
  return { boxes, rails };
}
/** Is a body here touching something hot? Returns where it is, or null. */
export function touching(burst, p, r = 0.22, s = 0) {
  for (const h of burst.pieces) if (h.hot) { const at = s ? h.p.clone().addScaledVector(h.v, s) : h.p; if (at.distanceTo(p) < h.size * 0.85 + r) return at; }
  for (const c of burst.clouds) { const at = s ? c.p.clone().addScaledVector(c.v, s * 0.5) : c.p; if (at.distanceTo(p) < c.r * (1 + 2.2 * s) * 0.7 + r) return at; } return null;
}

export class LabHost {
  constructor(host, lab) {
    this.host = host; this.lab = lab; this.o = obstacles(host.burst); this.on = false; this.outside = 0; this.dark = 0;
    const item = (o) => ({ kind: 'story', ...o }), at2 = (m) => () => this.on && !host.ring?.on && this.ch.mission >= m;
    this.items = [
      item({ id: 'pulse', v: host.mei?.wrist ?? V(-3.1, 0, -0.6), label: 'Mei', verb: 'take her wrist', act: () => this.use('pulse'), on: () => at2('2.3')() && this.ch.pulse === null }),
      item({ id: 'strap', v: host.mei?.belt ?? V(-3.2, -0.3, -0.6), label: 'Mei', verb: 'strap her in place', act: () => this.use('strap'), on: () => at2('2.3')() && this.ch.pulse !== null && !this.ch.still && !this.ch.strapped }),
      item({ id: 'left-lock', v: LOCKS.left, label: 'Left lock', verb: 'look', act: () => host.interaction.show('Left lock', 'Her key, still turned.', 4000), on: at2('2.3') }),
      item({ id: 'right-lock', v: LOCKS.right, label: 'Right lock', verb: 'look', act: () => host.interaction.show('Right lock', 'No key.', 4000), on: at2('2.3') }),
    ];
  }
  /** Chapter 2 begins, or is picked up at one of its checkpoints. */
  begin(at = '2.1') { this.ch = new Chapter2(at); this.on = true; if (at === 'end') { this.ch.events.length = 0; this.ch.pulse = 99; } if (at >= '2.3') DRIED.value = 1; this.scorch(0); this.host.mei?.reset(); this.drain(); }
  end() { this.on = false; this.ch = null; DRIED.value = 0; this.wrist = this.pulse = null; this.dark = 0; this.host.clock.timeScale = 1; this.host.fire.intensity = this.host.beam.intensity = 0; this.scorch(0); const pl = this.host.player; pl.rails = pl.rails.filter((r) => !r.story); pl.lockedView = false; }
  use(id) { if (this.ch.act(id)) this.drain(); }
  scorch(n) { SCORCH.value = Math.min(n, 3); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(2); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6000);
    if (e.type === 'watch') { this.wrist = { t: 0 }; this.sweep = 0; h.sound('The wall clock ticks far too fast', CLOCK); }
    if (e.type === 'burn') { this.scorch(this.ch.scorched); a.once('sear', null, 0.5); this.hurt = 1; const away = pl.pos.clone().sub(this.hot ?? RING).normalize(); pl.vel.copy(away.multiplyScalar(0.75)); pl.rail = null; pl.spin.add(V(0.2, 0.35, 0.3)); h.sound(['His sleeve burns', 'Burned again', 'Too many burns'][e.n - 1]); if (e.n < BURNS) h.interaction.notify(`Burned. ${BURNS - e.n} more and he has to go back.`.replace('2 more', 'Two more').replace('1 more', 'One more'), 3500); }
    if (e.type === 'back') this.back = 0;
    if (e.type === 'pulse' || e.type === 'own') this.pulse = { t: 0, own: e.type === 'own', from: this.pulse };
    if (e.type === 'done') { this.pulse = null; if (h.body) h.body.act = null; h.later(() => a.once('in2', null, 0.32), 0.5); h.later(() => a.once('out2', null, 0.3), 2.1); h.sound('He breathes again'); }
    if (e.type === 'strap') { a.once('strap-1', h.mei?.belt ?? null, 0.25); h.mei?.strap(); h.sound('A strap pulled snug'); }
  }

  /** seen: 0 to 1, how much of the Lab can be seen at all (through the hatch before it opens fully). */
  update(dt, seen) {
    const h = this.host, cam = h.camera, eye = cam.position, a = h.audio; h.burst.root.visible = seen > 0; h.burst.update(eye); h.burst.lend(h.fire, seen);
    this.tellTime(dt); this.sounds(dt, seen); this.sun(dt);
    if (!this.on) return; const c = this.ch, pl = h.player, P = pl.pos, dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    if (!pl.eva && !pl.rails.includes(this.o.rails[0])) pl.rails.push(...this.o.rails);
    this.hot = h.ring.on ? null : touching(h.burst, P); const near = (s) => { const d = LOCKS[s].clone().sub(eye), l = d.length(); return l < 1.7 && d.divideScalar(l).dot(dir) > 0.972; };
    c.update(dt, { x: P.x, hot: !!this.hot && this.back === undefined, looksAt: near('left') ? 'left' : near('right') ? 'right' : null }); this.drain();
    DRIED.value = Math.min(1, DRIED.value + dt / 45); // his hand, an hour later by the wall clock
    if (this.wrist) this.lookAtWatch(dt); if (this.pulse && this.ch) this.takePulse(dt);
    if (this.back !== undefined) { this.back += dt; if (this.back > 0.7 && !this.moved) { this.moved = true; pl.spawn(...START['2.2']); h.body?.settle(1); h.resetExposure(); } if (this.back > 1.7) { this.back = undefined; this.moved = false; } }
    this.hurt = Math.max(0, (this.hurt ?? 0) - dt * 1.6); this.dark = this.back === undefined ? 0 : this.back < 0.7 ? ease(this.back / 0.5) : 1 - ease((this.back - 0.9) / 0.8);
    if (h.mei) h.mei.group.visible = P.x < 1.5 || h.warm; // out of sight behind the burst until then
    if (this.pulse && h.mei) { const to = h.mei.wrist.clone().add(V(0.24, 0.16, 0.50)).sub(P); pl.vel.copy(to.multiplyScalar(2.2)).clampLength(0, 0.4); } else if (c.still) { pl.vel.multiplyScalar(Math.exp(-dt * 5)); pl.spin.multiplyScalar(Math.exp(-dt * 5)); }
  }

  /** The station's clock runs ahead while he is near the ring; his own watch does not. */
  tellTime(dt) {
    const h = this.host, p = h.camera.position, r = this.on && !this.stopped ? rate(p.x, p.y, p.z) : 1; this.rate = r; this.outside += dt * r; if (h.active) h.clock.timeScale = r;
    const day = (h.clock.epochMs / 1000) % 86400; this.watchTime ??= day; this.watchTime += dt; this.lab.clock.set(day); this.lab.watch.userData.hands.set(Math.floor(this.watchTime));
  }
  /** He turns his wrist to look at the watch, low on the right, with the wall clock on the left. */
  lookAtWatch(dt) {
    const w = this.wrist, h = this.host, cam = h.camera; w.t += dt; if (w.t > 5 || !h.body) { this.wrist = null; if (h.body && !this.pulse) h.body.act = null; return; }
    const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion); w.p = L(0.13, -0.10, -0.34).add(cam.position); w.q = handFrame(L(-0.1, 0.25, 1), L(-0.86, 0.46, -0.22)); h.body.act ??= { R: () => ({ p: w.p, q: w.q }) };
  }
  /** Two fingers on her wrist; then on his own, to check that he is doing it right. */
  takePulse(dt) {
    const s = this.pulse, h = this.host, cam = h.camera; s.t += dt; if (!h.body) return; const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion);
    if (!s.own) { const m = h.mei; if (!m) return; s.R = { p: m.touch.p, q: m.touch.q }; h.body.act = { R: () => s.R, grip: m.touch.grip }; }
    else { s.L = { p: L(-0.06, -0.17, -0.36).add(cam.position), q: handFrame(L(0.1, -0.75, -0.65), L(0.62, 0.35, -0.6)) }; s.R = { p: L(0.115, -0.115, -0.30).add(cam.position), q: handFrame(L(0.35, 0.8, 0.5), L(-0.95, -0.22, -0.3)) }; h.body.act = { L: () => s.L, R: () => s.R, grip: h.mei?.touch.grip }; }
  }
  /** A patch of sunlight crosses the Lab once each time the station goes round. */
  sun(dt) {
    const b = this.host.beam; if (this.sweep === undefined || this.sweep === null) { b.intensity = 0; if (this.on && this.outside > ORBIT) this.sweep = 0; return; }
    if (this.sweep === 0) this.outside = 0; this.sweep += dt; const k = this.sweep / SWEEP; if (k >= 1) { this.sweep = null; return; }
    const t = 0.08 + 1.12 * k; b.position.copy(WINDOW); b.target.position.copy(WINDOW).add(V(-Math.sin(t), Math.cos(t), 0.12)); b.angle = 0.13; b.penumbra = 0.25; b.distance = 9; b.decay = 0; b.intensity = 5 * ease(k * 6) * ease((1 - k) * 5); b.target.updateMatrixWorld();
  }
  sounds(dt, seen) {
    const h = this.host, a = h.audio; if (!a.live || !h.loops) return; const p = h.camera.position, d = p.distanceTo(RING);
    const L = (this.loops ??= {}); if (L.owner !== h.loops) { L.owner = h.loops; h.loops.sizzle = a.loopAt('sizzle', [0, 0, 0], 0.5, 'effects', 0.25); }
    const near = ease((3.6 - d) / 3.2); h.loops.ring?.at(d < 4.5 ? RING.toArray() : [3.2, 0, 0]); h.loops.ring?.rate(1 - 0.42 * near); if (seen < 1) return;
    let hot = null, hd = 1.6; for (const q of h.burst.pieces) if (q.hot) { const l = q.p.distanceTo(p); if (l < hd) { hd = l; hot = q.p; } } if (hot) h.loops.sizzle?.at(hot.toArray()); h.loops.sizzle?.level(hot ? 0.5 + 0.5 * (1 - hd / 1.6) : 0);
    // the clock and the watch, both heard in the hatchway
    this.tick = (this.tick ?? 0) - dt * Math.min(this.rate, 12); if (this.tick < 0) { this.tick += 1; if (p.distanceTo(CLOCK) < 4) a.once('tick-wall', CLOCK.toArray(), 0.16); }
    this.tock = (this.tock ?? 0) - dt; if (this.tock < 0) { this.tock += 1; if (this.wrist || (p.x < 5 && p.x > 3.4)) a.once('tick-watch', null, 0.05); }
    // the explosion, slowed down: a crackle that becomes one deep knock, then nothing for a while
    if (!h.ring.on && d < 4.6 && (this.knock = (this.knock ?? 2.5) - dt) < 0) { this.knock = 7 + 6 * Math.random(); a.once('slow-blast', RING.toArray(), 0.55); if (!this.told) { this.told = true; h.sound('A crackle, then one deep knock', RING); } }
  }
}
