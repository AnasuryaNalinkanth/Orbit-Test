// Puts chapter 6 into the game: two keys two metres apart, the hum stopping, and the cracked tank bursting. Rules: chapter6.js.
import * as THREE from 'three';
import { CHILL } from '../render/bodyMesh.js';
import { handFrame } from '../game/body.js';
import { AFTER, Chapter6, HITS, HUM } from './chapter6.js';
import { LOCKS, PANEL_AT } from './labProps.js';
import { CRACK, JETS, RING, inJet } from './burst.js';
import { buildKey } from './unityProps.js';

const V = (...a) => new THREE.Vector3(...a), Z = V(0, 0, 1), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const EYES = V(-3.04, 0.36, -0.30), SEES = V(-2.30, 0.34, 0.02), BRACE = V(-2.56, 0.335, -0.90), OUT = 5.05, TURN = -1.05, TILT = 1.27, LOOK = V(-2.86, 0.10, -0.93), SPAN = [0, 0.25, 0.5, 0.75, 1].map((k) => LOCKS.left.clone().lerp(LOOK, k)); // from Mei's key to where the view settles while he stretches
export const START = { 6.1: [[-4.5, 0.15, 0.15], [-3.0, 0.05, -0.7]], 6.2: [SEES.toArray(), RING.toArray()] };
const PINCH = { curl: { index: [0.75, 0.75, 0.35], middle: [0.85, 0.85, 0.4], ring: [1.0, 1.0, 0.5], pinky: [1.05, 1.05, 0.5], thumb: [0.55, 0.40, 0.35] } }, FLAT = { curl: { index: [0.12, 0.18, 0.1], middle: [0.1, 0.2, 0.1], ring: [0.14, 0.24, 0.12], pinky: [0.2, 0.28, 0.14], thumb: [0.15, 0.2, 0.15] } }, AT = { R: V(-0.012, -0.050, -0.112), L: V(0.012, -0.050, -0.112) };
const lookAt = (eye, to, up = V(0, 1, 0)) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, to, up));

export class RingHost {
  constructor(host, mats) {
    this.host = host; this.on = false; this.dark = this.hurt = this.kick = 0; this.key = buildKey(mats); this.key.visible = false; host.labProps.root.add(this.key);
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && this.ch.mission === '6.1' && this.ch.hum === null && f(this.ch);
    this.items = [
      item({ id: 'insert', v: LOCKS.right, label: 'Right lock', verb: 'put Ines’s key in', act: () => this.use('insert'), on: at((c) => c.key === null) }),
      item({ id: 'far', v: LOCKS.right, label: 'Ines’s key', verb: 'look', act: () => host.interaction.show('Ines’s key', 'Two metres from the other one. One hand will not reach both.', 4500), on: at((c) => c.inserted && c.turn === 0) }),
      item({ id: 'both', v: LOCKS.left, label: 'Mei’s key', verb: 'hold it and stretch for the other (hold)', act: () => this.use('both'), on: at((c) => c.inserted) }),
      item({ id: 'slam', v: V(4.52, 0.05, 0.30), label: 'Hatch', verb: 'slam it', act: () => this.use('slam'), on: () => this.on && this.ch.mission === '6.2' && !this.ch.shut && host.player.pos.x > OUT }),
    ];
  }
  begin(at = '6.1') { this.ch = new Chapter6(at); this.on = true; this.dark = this.hurt = this.kick = this.k = 0; if (at === 'end') { this.ch.events.length = 0; this.close(true); this.host.pass.ch.left = AFTER; } this.drain(); }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch; if (!c || c.mission === 'end') return null; if (c.mission === '6.1') return c.key === null ? { goal: 'Put Ines’s key in the ring’s panel, beside Mei.', v: LOCKS.right } : c.inserted && c.hum === null ? { goal: 'Hold Mei’s key and stretch for the other.', v: LOCKS.left } : null;
    return c.shut ? null : this.host.player.pos.x > OUT ? { goal: 'Slam the hatch!', v: this.items[3].v } : { goal: 'Get back to Harmony!', v: this.items[3].v };
  }
  end() { if (!this.on) return; const h = this.host; this.on = false; this.ch = null; this.key.visible = false; h.burst.power(1); h.burst.settle(); if (h.body) h.body.reach = h.body.act = null; h.player.locked = null; h.setFov(72); for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null; this.dark = this.hurt = this.kick = 0; }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id) { const h = this.host; if (this.ch.act(id, { out: h.player.pos.x > OUT })) this.drain(); }
  /** What the wreck is doing, for labHost: the jet that no longer stops, how wildly things fly, the fog and the needle. */
  get live() { return this.ch.mission === '6.2' && !this.ch.shut && this.ch.down === null; }
  get jet() { return this.live && this.ch.u > 0.6 ? 1 : 0; }
  get energy() { return this.live ? 0.12 + 0.88 * ease(this.ch.x) : 0; }
  get fog() { return this.live ? ease(this.ch.x * 4) : 0; }
  get press() { return this.ch.press; }
  /** The hatch between him and the Lab. */
  close(now = false) { const h = this.host; h.want = 0; if (now) h.angle = 0; h.world = h.closed; h.floating.setBoxes([...h.colliders, DOOR]); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(6); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6500);
    if (e.type === 'sure') a.speak('Sure.');
    if (e.type === 'inserted') { a.play('key', LOCKS.right); h.sound('The key slides home', LOCKS.right); }
    if (e.type === 'reach') a.once('in2', null, 0.3);
    if (e.type === 'spring') { a.play('turnkey', LOCKS.right, 0.6); h.interaction.notify('The key springs back. Hold on until both have turned.', 3500); }
    if (e.type === 'turned') { a.play('turnkey', LOCKS.left, 1.4); a.play('turnkey', LOCKS.right, 1.4); }
    if (e.type === 'fall') h.sound('The hum slides down', RING);
    if (e.type === 'stop') h.sound('Silence. The pumps have stopped too');
    if (e.type === 'answer') a.speak('Yeah. I’ve got it.');
    if (e.type === 'red') { a.play('tick', CRACK.toArray(), 1.4); h.later(() => { if (this.live) { a.play('warning'); h.sound('A warning tone. The tank’s hiss climbs', CRACK); } }, 0.9); h.interaction.notify('Cooling is off and the tank is about to burst. Back through the ring!', 5000); }
    if (e.type === 'scream') { a.play('warning'); h.sound('The hiss is a scream now', CRACK); }
    if (e.type === 'chill') { h.lab.chill(CHILL.value + 1); h.lab.struck(); this.hurt = 1; h.sound('The cold catches him'); h.interaction.notify(`Cold enough to burn. ${HITS - e.n === 2 ? 'Two more' : 'One more'} and he will not make it. Stay low.`, 3500); }
    if (e.type === 'slam') { h.interaction.toast.classList.remove('on'); this.shutAt = 0; this.close(); h.body?.use(V(4.5, 0.05, 0.1)); h.later(() => a.play('hatch', [4.4, 0, 0], 1.4), 0.3); h.pass.ch.left = Math.min(h.pass.ch.left, AFTER + 2); }
    if (e.type === 'bang') { h.pod.unlock(); a.once('blast-door', [4.3, 0, 0], 0.95); this.kick = 1; pl.vel.set(0.22, 0.02, 0.03); h.sound('One enormous bang, then air hissing out', V(4.3, 0, 0)); }
    if (e.type === 'fail') { this.kick = 1; this.hurt = 1; a.once('blast-door', null, 0.8); }
    if (e.type === 'again') { pl.spawn(...START['6.2']); h.body?.settle(1); h.resetExposure(); h.lab.chill(0); h.burst.settle(); }
  }
  update(dt) {
    if (!this.on) return; const h = this.host, c = this.ch, pl = h.player, cam = h.camera, a = h.audio, P = pl.pos, dir = V(0, 0, -1).applyQuaternion(cam.quaternion), t = h.time;
    const to = PANEL_AT.clone().sub(cam.position), d = to.length(), at = c.mission === '6.1' && c.inserted && c.hum === null && P.distanceTo(EYES) < 1.4 ? h.interaction.task(SPAN, 0.13, c.turn, h.settings.pressOnce) : null, holding = !!at?.on; this.away = !!at?.held && !at.on;
    c.update(dt, { holding, away: this.away, looks: d < 1.7 && to.divideScalar(d).dot(dir) > 0.93, jet: this.jet > 0 && inJet(P, JETS.high), out: P.x > OUT, way: clamp((P.x + 2.3) / 7.3, 0, 1) }); this.drain(); if (!this.on) return;
    const pass = h.pass.ch; if (c.mission !== 'end') pass.left = Math.max(pass.left, AFTER);
    this.keys(dt); this.hum(dt);
    h.burst.power(c.left);
    if (c.mission === 'end' || c.shut && h.angle < 0.03) h.burst.root.visible = false;
    h.labProps.drawRing({ key: c.key === null ? 'NO KEY' : c.turn >= 1 ? 'TURNED' : 'READY', stopped: !c.running, hot: c.mission === '6.2' && c.done.has('red'), left: pass.left });

    if (c.shut && c.mission === '6.2') { // both hands on the door until the bang throws him back; then three seconds of plain grey
      this.shutAt += dt; if (!c.done.has('bang')) { pl.vel.copy(V(5.32, 0.02, 0.02).sub(P).multiplyScalar(2.5)).clampLength(0, 0.9); pl.spin.multiplyScalar(Math.exp(-dt * 6)); }
      if (h.leads && this.shutAt < 3.5) pl.quat.slerp(lookAt(cam.position, V(4.45, 0, 0)), damp(2.4 * ease((3.5 - this.shutAt) / 0.8), dt)); }

    const x = c.mission === '6.2' ? clamp(c.x, 0, 1.1) : 0, grow = x * x;
    this.sounds(dt, x);
    this.hurt = Math.max(0, this.hurt - dt * 1.6); this.dark = c.down === null ? Math.max(0, this.dark - dt * 1.4) : ease(c.down / 0.35); this.kick *= Math.exp(-dt * 3.2);
    const shake = h.settings.shake ?? 1, amp = (0.034 * this.kick + (c.shut || c.down !== null ? 0 : 0.0022 * grow * x)) * shake; if (amp > 1e-5) { const n = (k) => Math.sin(t * (57 + 7 * k) + k * 2.1) * 0.6 + Math.sin(t * (35 + 11 * k) + k) * 0.4; cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(n(1) * amp, n(2) * amp, n(3) * amp * 0.6))); cam.updateMatrixWorld(); }
  }

  /** Ines's key goes in by hand; then a hand on one key and a foot on the other. */
  keys(dt) {
    const h = this.host, c = this.ch, cam = h.camera, pl = h.player, b = h.body, L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), home = LOCKS.right.clone().setZ(PANEL_AT.z + 0.0937);
    this.key.visible = c.key !== null; this.key.position.copy(home); this.key.quaternion.setFromAxisAngle(Z, TURN * ease(c.turn));
    if (c.key !== null && !c.inserted && b) { // out of his pocket, up to the lock, in
      const q = handFrame(V(0.25, 0.9, 0.3).normalize(), V(-0.1, 0.12, -1).normalize()), goal = home.clone().sub(AT.R.clone().applyQuaternion(q)), k = ease(c.key / 1.0), push = 0.032 * (1 - ease((c.key - 1.0) / 0.35)); this.R = { p: L(0.24, -0.42, -0.18).add(cam.position).lerp(goal.add(V(0, 0, push)), k), q };
      b.act = { R: () => this.R, grip: PINCH }; this.key.position.copy(AT.R).applyQuaternion(q).add(this.R.p); const want = V(home.x - 0.12, home.y + 0.16, -0.42).sub(pl.pos); pl.vel.copy(want.multiplyScalar(2)).clampLength(0, 0.5); this.placing = true;
    } else if (this.placing) { this.placing = false; if (b) b.act = null; }
    const posed = c.mission === '6.1' && c.inserted && (c.turn > 0 && c.hum === null || c.hum !== null && c.hum < HUM.lead[0]), lead = c.hum !== null && c.hum >= HUM.lead[0] && c.hum < HUM.free; this.k += ((posed ? 1 : 0) - this.k) * damp(posed ? 5 : 4, dt);
    pl.locked = posed ? EYES.toArray() : lead ? EYES.clone().lerp(SEES, ease((c.hum - HUM.lead[0]) / 2.6)).toArray() : this.wasPosed ? null : pl.locked; this.wasPosed = posed || lead;
    if (h.leads && (posed && !this.away || lead)) { const look = lead ? lookAt(cam.position, RING) : lookAt(EYES, V(-2.86, 0.10, -0.93), V(-0.30, 1, 0).normalize()); if (!lead || c.hum < HUM.lead[1]) pl.quat.slerp(look, damp(lead ? 1.9 * ease((c.hum - HUM.lead[0]) / 0.8)  : 4.5, dt)); }
    this.close1 = (this.close1 ?? 0) + ((lead ? 1 : 0) - (this.close1 ?? 0)) * damp(1.1, dt); h.setFov(72 + 12 * ease(this.k) - 10 * this.close1);
    if (!b) return;
    if (posed) { const strain = 0.010 * Math.sin(h.time * 34) * (c.turn > 0 && c.turn < 1 ? 1 : 0), q = new THREE.Quaternion().setFromAxisAngle(Z, 0.30 - 0.75 * ease(c.turn) + strain).multiply(handFrame(V(-0.25, 0.93, 0.25).normalize(), V(-0.16, -0.10, -0.98).normalize())), at = LOCKS.left.clone().setZ(PANEL_AT.z + 0.1075); this.L = { p: at.sub(AT.L.clone().applyQuaternion(q)), q }; const qr = handFrame(V(-0.1, 0.45, 0.9).normalize(), V(0.35, -0.75, -0.55).normalize()); this.B = { p: BRACE.clone().sub(V(0, -0.02, -0.12).applyQuaternion(qr)), q: qr }; b.act = { L: () => this.L, R: () => this.B, grip: PINCH, gripR: FLAT, close: true };
      const roll = ease(c.turn), toe = home.clone().add(V(-0.022 * Math.cos(roll) , 0.022 - 0.030 * roll, 0.012)), fwd = V(0.80, -0.10 * roll, -0.60).normalize(), top = V(-0.6, 0.25, -0.8).addScaledVector(fwd, -fwd.dot(V(-0.6, 0.25, -0.8))).normalize(), back = fwd.clone().negate(), x = V().crossVectors(top, back);
      b.reach = { q: new THREE.Quaternion().setFromAxisAngle(Z, TILT), foot: { p: toe.addScaledVector(fwd, -0.205).addScaledVector(top, 0.055), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, top, back)) } };
    } else if (b.reach) { b.reach = b.act = null; }
  }
  /** The hum slides down, below hearing, and is gone. */
  hum(dt) { const h = this.host, c = this.ch; void dt; if (c.hum === null && c.mission === '6.1') return; h.loops?.ring?.rate(0.32 + 0.68 * c.left); h.loops?.ring?.level(c.left ** 0.6); }
  sounds(dt, x) {
    const h = this.host, a = h.audio, c = this.ch; if (!a.live || !h.loops) return; if (!c.running) h.loops.ring?.level(0);
    this.loops ??= { scream: a.loopAt('scream', CRACK.toArray(), 0.55, 'effects', 0.9), rush: a.loopAt('pass-air', CRACK.toArray(), 0.6, 'effects', 1.2) }; const live = this.live && c.u > 0.6;
    this.loops.rush?.level(live ? 0.5 + 0.5 * x : 0); this.loops.scream?.level(live ? 0.10 + 0.9 * ease(x * 1.1) : 0); this.loops.scream?.rate(0.6 + 0.9 * x);
    if (live && (this.warned = (this.warned ?? 7) - dt) < 0) { this.warned = 7; a.play('warning'); }
  }
}
const DOOR = { c: [4.47, 0, 0], h: [0.05, 0.55, 0.55], q: [0, 0, 0, 1] };
