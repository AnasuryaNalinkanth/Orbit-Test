// Puts chapter 6 into the game: two keys two metres apart, the hum that is Mei, and the explosion finishing. Rules: chapter6.js.
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { SCORCH } from '../render/bodyMesh.js';
import { handFrame } from '../game/body.js';
import { StaticWorld } from '../sim/physics.js';
import { AFTER, BURNS, Chapter6, HUM } from './chapter6.js';
import { obstacles, touching } from './labHost.js';
import { LOCKS, PANEL_AT } from './labProps.js';
import { RING } from './burst.js';
import { buildKey } from './unityProps.js';

const V = (...a) => new THREE.Vector3(...a), Z = V(0, 0, 1), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const EYES = V(-3.04, 0.36, -0.30), SEES = V(-2.30, 0.34, 0.02), BRACE = V(-2.56, 0.335, -0.90), OUT = 5.05, TURN = -1.05, TILT = 1.27;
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
  begin(at = '6.1') { this.ch = new Chapter6(at); this.on = true; this.s = this.spin = 0; this.dark = this.hurt = this.kick = this.k = 0; this.rest = 0; this.built = 0; this.host.lab.stopped = at !== '6.1'; if (at === 'end') { this.ch.events.length = 0; this.close(true); this.host.pass.ch.left = AFTER; } this.drain(); }
  end() { if (!this.on) return; const h = this.host; this.on = false; this.ch = null; this.key.visible = false; h.lab.stopped = false; h.burst.progress(0); this.move(0); if (h.body) h.body.reach = h.body.act = null; h.player.locked = null; h.setFov(72); h.audio.dip(1); this.voice?.stop(); this.voice = null; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null; this.dark = this.hurt = this.kick = 0; }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id) { const h = this.host; if (this.ch.act(id, { out: h.player.pos.x > OUT })) this.drain(); }
  /** The hatch between him and the Lab. */
  close(now = false) { const h = this.host; h.want = 0; if (now) h.angle = 0; h.world = h.closed; h.floating.setBoxes([...h.colliders, DOOR]); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(6); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6500);
    if (e.type === 'sure') a.speak('Sure.');
    if (e.type === 'inserted') { a.play('latch', LOCKS.right, 0.7); h.sound('The key slides home', LOCKS.right); }
    if (e.type === 'reach') a.once('in2', null, 0.3);
    if (e.type === 'spring') { a.play('latch', LOCKS.right); h.interaction.notify('The key springs back. Hold on until both have turned.', 3500); }
    if (e.type === 'turned') { a.play('latch', LOCKS.left, 1.4); a.play('latch', LOCKS.right, 1.4); this.voice = a.approach('hum-voice', RING.toArray(), 0.42); }
    if (e.type === 'climb') h.sound('The hum rises');
    if (e.type === 'shape') h.sound('It sounds like a voice', RING);
    if (e.type === 'voice') a.onLine?.('Mei', '...anybody on the other key?');
    if (e.type === 'stop') { h.lab.stopped = true; a.onLine?.(null); h.sound('Silence'); }
    if (e.type === 'answer') a.speak('Yeah. I’ve got it.');
    if (e.type === 'creep') h.sound('A knock. Then another', RING);
    if (e.type === 'roar') h.sound('The knocks run together into a roar', RING);
    if (e.type === 'burn') { SCORCH.value = Math.min(3, e.n); a.once('sear', null, 0.5); this.hurt = 1; pl.vel.copy(pl.pos.clone().sub(this.hot ?? RING).normalize().multiplyScalar(0.7)); pl.rail = null; h.sound('His sleeve burns'); h.interaction.notify(`Burned. ${BURNS - e.n === 2 ? 'Two more' : 'One more'} and he will not make it.`, 3500); }
    if (e.type === 'slam') { h.interaction.toast.classList.remove('on'); this.shutAt = 0; this.close(); h.body?.use(V(4.5, 0.05, 0.1)); h.later(() => a.play('hatch', [4.4, 0, 0], 1.4), 0.3); h.pass.ch.left = Math.min(h.pass.ch.left, AFTER + 2); }
    if (e.type === 'bang') { h.pod.unlock(); a.once('blast-door', [4.3, 0, 0], 0.95); this.kick = 1; pl.vel.set(0.22, 0.02, 0.03); h.sound('One enormous bang, then air hissing out', V(4.3, 0, 0)); }
    if (e.type === 'fail') { this.kick = 1; this.hurt = 1; a.once('blast-door', null, 0.8); }
    if (e.type === 'again') { pl.spawn(...START['6.2']); h.body?.settle(1); h.resetExposure(); SCORCH.value = 0; this.spin = 0; this.move(0); }
  }
  /** Every piece to its place, and what can be held or hit along with it. */
  move(s) {
    const h = this.host; h.burst.progress(s); this.s = s; const now = obstacles(h.burst, s); now.rails.forEach((r, i) => { const o = h.lab.o.rails[i]; o.a.copy(r.a); o.b.copy(r.b); o.n.copy(r.n); });
    if (Math.abs(s - (this.built ?? 0)) > 0.012 || s === 0) { this.built = s; const was = h.open; h.lab.o.boxes = now.boxes; h.open = new StaticWorld([...h.colliders, ...now.boxes, ...h.bodies]); if (h.world === was) h.world = h.open; }
  }

  update(dt) {
    if (!this.on) return; const h = this.host, c = this.ch, pl = h.player, cam = h.camera, a = h.audio, P = pl.pos, dir = V(0, 0, -1).applyQuaternion(cam.quaternion), t = h.time;
    const to = PANEL_AT.clone().sub(cam.position), d = to.length(), focus = h.interaction.focus?.id, holding = pl.keys.has('KeyE') && (focus === 'both' || c.turn > 0) || (h.settings.pressOnce && c.turn > 0);
    this.hot = c.mission === '6.2' && !c.shut ? touching(h.burst, P, 0.2, this.s) : null;
    c.update(dt, { holding, looks: d < 1.7 && to.divideScalar(d).dot(dir) > 0.93, hot: !!this.hot, out: P.x > OUT, way: clamp((P.x + 2.3) / 7.3, 0, 1) }); this.drain(); if (!this.on) return;
    const pass = h.pass.ch; if (c.mission !== 'end') pass.left = Math.max(pass.left, AFTER);
    this.keys(dt); this.hum(dt);
    if (c.mission === '6.2') { if (c.down === null) this.move(c.spread); } else if (c.mission === 'end') h.burst.root.visible = false;
    if (c.hum !== null && c.hum > HUM.stop) { this.spin += dt * (0.10 + 0.5 * c.x); h.burst.headset.rotateY(this.spin); }
    if (c.shut && h.angle < 0.03) h.burst.root.visible = false; else if (h.burst.root.visible) h.burst.update(cam.position);
    h.labProps.drawRing({ key: c.key === null ? 'NO KEY' : c.turn >= 1 ? 'TURNED' : 'READY', stopped: !c.running, left: pass.left });

    if (c.shut && c.mission === '6.2') { // both hands on the door until the bang throws him back; then three seconds of plain grey
      this.shutAt += dt; if (!c.done.has('bang')) { pl.vel.copy(V(5.32, 0.02, 0.02).sub(P).multiplyScalar(2.5)).clampLength(0, 0.9); pl.spin.multiplyScalar(Math.exp(-dt * 6)); }
      if (h.settings.guided && this.shutAt < 3.5) pl.quat.slerp(lookAt(cam.position, V(4.45, 0, 0)), damp(2.4 * ease((3.5 - this.shutAt) / 0.8), dt)); }

    // the fire grows behind him, and his shadow runs ahead
    const x = c.mission === '6.2' ? clamp(c.x, 0, 1.1) : 0, grow = x * x, flick = 0.88 + 0.12 * Math.sin(t * 23) * Math.sin(t * 8.7); this.heat = c.shut ? 0 : grow * flick;
    if (x) { h.fire.intensity *= 1 + 16 * this.heat; h.fire.distance = 5 + 5 * x; const w = lighting.uPower.value[h.zone('destiny')]; w.x += 0.16 * this.heat; w.y += 0.045 * this.heat; w.z += 0.012 * this.heat; if (!c.shut) { const n = lighting.uPower.value[h.zone('harmony')]; n.x += 0.05 * this.heat; n.y += 0.013 * this.heat; } }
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
    const posed = c.mission === '6.1' && c.inserted && (c.turn > 0 && c.hum === null || c.hum !== null && c.hum < HUM.lead[0]), lead = c.hum !== null && c.hum >= HUM.lead[0] && c.hum < HUM.answer; this.k += ((posed ? 1 : 0) - this.k) * damp(posed ? 5 : 4, dt);
    pl.locked = posed ? EYES.toArray() : lead ? EYES.clone().lerp(SEES, ease((c.hum - HUM.lead[0]) / 2.6)).toArray() : this.wasPosed ? null : pl.locked; this.wasPosed = posed || lead;
    if (h.settings.guided && (posed || lead)) { const free = c.hum !== null && c.hum > 3 && posed, look = lead ? lookAt(cam.position, RING) : lookAt(EYES, V(-2.86, 0.10, -0.93), V(-0.30, 1, 0).normalize()); if (!lead || c.hum < HUM.lead[1]) pl.quat.slerp(look, damp(lead ? 1.9 * ease((c.hum - HUM.lead[0]) / 0.8) : free ? 0.35 : 4.5, dt)); }
    this.close1 = (this.close1 ?? 0) + ((lead ? 1 : 0) - (this.close1 ?? 0)) * damp(1.1, dt); h.setFov(72 + 12 * ease(this.k) - 16 * this.close1);
    if (lead || this.close1 > 0.02) { const l = h.beam, k = (c.hum > HUM.over ? 0 : ease((c.hum - HUM.lead[0]) / 2.4)); this.found = (this.found ?? 0) + (k - (this.found ?? 0)) * damp(2.5, dt); l.position.set(-1.75, 0.92, 0.55); l.target.position.copy(RING); l.angle = 0.17; l.penumbra = 0.9; l.distance = 4; l.decay = 0; l.color.set(0xdfeaff); l.intensity = 6 * this.found; l.target.updateMatrixWorld(); } else if (this.found) { this.found = 0; h.beam.intensity = 0; h.beam.color.set(0xfff1dd); }
    if (!b) return;
    if (posed) { const q = handFrame(V(-0.25, 0.93, 0.25).normalize(), V(-0.16, -0.10, -0.98).normalize()), at = LOCKS.left.clone().setZ(PANEL_AT.z + 0.1075); this.L = { p: at.sub(AT.L.clone().applyQuaternion(q)), q }; const qr = handFrame(V(-0.1, 0.45, 0.9).normalize(), V(0.35, -0.75, -0.55).normalize()); this.B = { p: BRACE.clone().sub(V(0, -0.02, -0.12).applyQuaternion(qr)), q: qr }; b.act = { L: () => this.L, R: () => this.B, grip: PINCH, gripR: FLAT, close: true };
      const roll = ease(c.turn), toe = home.clone().add(V(-0.022 * Math.cos(roll) , 0.022 - 0.030 * roll, 0.012)), fwd = V(0.80, -0.10 * roll, -0.60).normalize(), top = V(-0.6, 0.25, -0.8).addScaledVector(fwd, -fwd.dot(V(-0.6, 0.25, -0.8))).normalize(), back = fwd.clone().negate(), x = V().crossVectors(top, back);
      b.reach = { q: new THREE.Quaternion().setFromAxisAngle(Z, TILT), foot: { p: toe.addScaledVector(fwd, -0.205).addScaledVector(top, 0.055), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, top, back)) } };
    } else if (b.reach) { b.reach = b.act = null; }
  }
  /** The hum climbs, everything else gets out of its way, and it narrows to one place. */
  hum(dt) {
    const h = this.host, c = this.ch, a = h.audio; if (c.hum === null || c.mission !== '6.1') { if (c.mission !== '6.1') a.dip(1); return; }
    a.dip(1 - 0.85 * ease((c.hum - 1) / 6) * (1 - ease((c.hum - HUM.answer - 1) / 2))); this.voice?.aim(ease((c.hum - 6) / 7)); h.loops?.ring?.level(Math.max(0, 1 - c.hum / 1.5)); void dt;
  }
  sounds(dt, x) {
    const h = this.host, a = h.audio, c = this.ch; if (!a.live || !h.loops) return; if (!c.running) h.loops.ring?.level(0);
    this.loops ??= { roar: a.loopAt('pass-air', RING.toArray(), 0.55, 'effects', 1.6), crackle: a.loopAt('sizzle', RING.toArray(), 0.8, 'effects', 1.2) }; const live = c.mission === '6.2' && !c.shut && c.down === null;
    this.loops.roar?.level(live ? ease((x - 0.45) / 0.55) : 0); this.loops.crackle?.level(live ? ease((x - 0.2) / 0.5) : 0);
    if (live && (this.knock = (this.knock ?? 1.2) - dt) < 0) { this.knock = 0.09 + 3.6 * Math.max(0, 1 - x * 1.12) ** 2.2 * (0.7 + 0.6 * Math.random()); a.once('slow-blast', RING.toArray(), 0.2 + 0.35 * x); }
  }
}
const DOOR = { c: [4.47, 0, 0], h: [0.05, 0.55, 0.55], q: [0, 0, 0, 1] };
