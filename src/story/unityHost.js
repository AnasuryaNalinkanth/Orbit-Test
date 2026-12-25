// Puts chapter 3 into the game: Ines at the valve, what he takes from her, and the recording.
import * as THREE from 'three';
import { handFrame } from '../game/body.js';
import { Chapter3 } from './chapter3.js';
import { INTERCOM, WHEEL } from './unityProps.js';

const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const START = { 3.1: [[-5.2, 0.1, 0.1], [-9.15, 0.1, -0.6]], 3.2: [[-8.0, 0.2, -0.15], [-8.22, 0.3, -1]], end: [[-8.0, 0.2, -0.1], [-7.2, 0.1, 0.6]] };
const PINCH = { curl: { index: [0.75, 0.75, 0.35], middle: [0.85, 0.85, 0.4], ring: [1.0, 1.0, 0.5], pinky: [1.05, 1.05, 0.5], thumb: [0.55, 0.40, 0.35] } }, HOLD = { curl: { index: [0.55, 0.85, 0.5], middle: [0.6, 0.9, 0.5], ring: [0.66, 0.9, 0.5], pinky: [0.7, 0.9, 0.48], thumb: [0.35, 0.4, 0.35] } };
// how each thing sits in his right hand (hand frame: fingers -Z, back +Y) and how he turns it to look at it
const TAKE = { key: { at: V(-0.012, -0.050, -0.112), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 1.2, 1.4)), grip: PINCH, name: 'Her key', text: 'The ring needs both.' }, mask: { at: V(-0.005, -0.098, -0.090), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 1.35, 0.1)), grip: HOLD, name: 'Spare mask', text: 'Three minutes of air.' } };

export class UnityHost {
  constructor(host, props, ines) {
    this.host = host; this.props = props; this.ines = ines; this.on = false; const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && f(this.ch);
    this.items = [
      item({ id: 'ines-key', v: ines.keyAt, label: 'Ines’s key', verb: 'take', act: () => this.use('key'), on: at((c) => !c.has.has('key') && !c.taking) }),
      item({ id: 'ines-mask', v: ines.maskAt, label: 'Spare mask', verb: 'unclip', act: () => this.use('mask'), on: at((c) => !c.has.has('mask') && !c.taking) }),
      item({ id: 'ines-strap', v: ines.belt, label: 'Ines', verb: 'strap her in place', act: () => this.use('strap'), on: at((c) => c.has.size === 2 && !c.taking && !c.strapped) }),
      item({ id: 'tape', v: V(INTERCOM.x + 0.105, INTERCOM.y - 0.058, INTERCOM.z + 0.05), label: 'Intercom', verb: 'play', act: () => this.use('play'), on: at((c) => c.blinking) }),
      item({ id: 'tape-off', v: V(INTERCOM.x + 0.105, INTERCOM.y - 0.058, INTERCOM.z + 0.05), label: 'Intercom', verb: 'turn off', act: () => this.use('stop'), on: at((c) => c.playing && c.mission === 'end') }),
    ];
    const g = document.createElement('canvas'); g.width = g.height = 128; const c = g.getContext('2d'), f = c.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, 'rgba(255,255,255,0.8)'); f.addColorStop(0.5, 'rgba(255,255,255,0.28)'); f.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = f; c.fillRect(0, 0, 128, 128);
    this.breath = Array.from({ length: 3 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(g), transparent: true, opacity: 0, depthWrite: false, color: new THREE.Color(0.10, 0.11, 0.125) })); m.visible = false; props.root.add(m); return { m, t: 9, v: V() }; }); this.puff = 1.5;
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch, I = this.ines; if (!c || c.mission === 'end' || c.taking) return null;
    if (c.mission === '3.1') return !c.has.has('key') ? { goal: 'Check on Ines, in the next room.', v: I.keyAt } : !c.has.has('mask') ? { goal: 'Take the spare mask from her belt.', v: I.maskAt } : null;
    return c.playing ? { goal: 'Listen.', v: null } : c.blinking ? { goal: 'Play the last recording on the intercom.', v: this.items[3].v } : null;
  }
  begin(at = '3.1') { this.ch = new Chapter3(at); if (at === 'end') { this.ch.events.length = 0; this.ch.stopped = true; } this.on = true; this.recorded = 4326; this.ines.reset(this.ch.has.size === 2); this.drain(); }
  end() { this.on = false; this.ch = null; this.hand = null; }
  use(id) { if (this.ch.act(id)) this.drain(); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  event(e) {
    const h = this.host, a = h.audio;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(3); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6000);
    if (e.type === 'take') { a.play('cloth', null, 1.4); h.later(() => a.play(e.what === 'key' ? 'hook' : 'buckle', null, 0.6), 0.75); this.hand = { t: 0, what: e.what, from: null }; h.interaction.hide(); }
    if (e.type === 'taken') { this.ines[e.what === 'key' ? 'key' : 'spare'].visible = false; this.hand = null; if (h.body) h.body.act = null; h.player.vel.set(0, 0, 0); h.player.spin.set(0, 0, 0); }
    if (e.type === 'play') { a.play('button'); this.down = 1; h.body?.use(V(INTERCOM.x + 0.105, INTERCOM.y - 0.058, INTERCOM.z + 0.05)); this.told = 0; h.sound('The recording starts', INTERCOM); }
    if (e.type === 'line') a.tape(e.who, e.text, INTERCOM.toArray());
    if (e.type === 'stop') { a.play('button'); this.down = 1; h.sound('The recording stops'); }
    if (e.type === 'strap') { a.play('webbing', this.ines.belt.toArray()); this.ines.strap(); h.sound('A strap pulled snug'); }
  }

  update(dt) {
    const h = this.host, P = this.props; P.root.visible = h.camera.position.x < 1.5 || h.warm; if (!this.on) return; const c = this.ch, pl = h.player, eye = h.camera.position;
    c.update(dt, { far: eye.distanceTo(INTERCOM) }); this.drain(); if (this.hand) this.take(dt);
    // the intercom: its light blinks until pressed, then stays on while the tape runs
    this.recorded += dt; const lit = c.playing ? 1 : c.blinking ? (h.time % 1.1 < 0.55 ? 1 : 0) : c.mission === '3.1' ? (h.time % 2.2 < 0.4 ? 0.5 : 0) : 0; P.lens.material.color.setRGB(0.05 + 2.3 * lit, 0.02 + 0.95 * lit, 0.01 + 0.12 * lit); this.down = Math.max(0, (this.down ?? 0) - dt * 3); P.button.position.z = INTERCOM.z + 0.040 - 0.006 * Math.min(1, this.down);
    c.tape === null ? P.drawTape('RECORDING', this.recorded) : P.drawTape(c.playing ? 'PLAYING' : 'STOPPED', c.tape);
    if (c.playing && c.mission === 'end' && c.tape > 26 && !this.told) { this.told = 1; h.sound('A fan. A drip. An empty room', INTERCOM); }
    const a = h.audio; if (a.live && h.loops) { h.loops.tape ??= a.loopAt('tape-room', INTERCOM.toArray(), 0.32, 'effects', 0.5); h.loops.tape?.level(c.playing ? 1 : 0); }
    this.breathe(dt, eye.distanceTo(WHEEL));
    if (this.hand) { const s = this.hand, to = s.home.clone().add(s.what === 'key' ? V(0.44, 0.20, -0.02) : V(0.46, 0.20, 0.10)).sub(pl.pos); if (s.t < 1.1) pl.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, s.home, V(0, 1, 0))), 1 - Math.exp(-dt * 5)); pl.spin.multiplyScalar(Math.exp(-dt * 6)); pl.vel.copy(to.multiplyScalar(s.t < 1 ? 2.4 : 0.4)).clampLength(0, 0.45); }
  }

  /** He reaches for the thing, closes his fingers on it, brings it up to look at, and puts it away. */
  take(dt) {
    const s = this.hand, h = this.host, cam = h.camera, T = TAKE[s.what], obj = s.what === 'key' ? this.ines.key : this.ines.spare; s.t += dt; s.home ??= obj.position.clone(); if (!h.body) return;
    const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), view = { p: L(0.09, -0.10, -0.36).add(cam.position), q: handFrame(L(0.45, 0.70, 0.45), L(-0.62, 0.42, -0.60)) }, rest = L(0.24, -0.42, -0.20).add(cam.position);
    const dir = s.home.clone().sub(cam.position).normalize(), qr = handFrame(V(0.25, 0.9, 0.2).addScaledVector(dir, -dir.dot(V(0.25, 0.9, 0.2))).normalize(), dir), reach = s.home.clone().sub(T.at.clone().applyQuaternion(qr));
    const a = ease(s.t / 0.75), b = ease((s.t - 0.95) / 0.7), c = ease((s.t - 2.05) / 0.55); s.p = rest.clone().lerp(reach, a).lerp(view.p, b).lerp(rest, c); s.q = qr.clone().slerp(view.q, b);
    h.body.act = { R: () => ({ p: s.p, q: s.q }), grip: s.t < 0.7 ? { curl: Object.fromEntries(Object.entries(T.grip.curl).map(([f, v]) => [f, v.map((x) => x * 0.45)])) } : T.grip };
    if (s.t > 0.8) { if (!s.got) { s.got = true; s.q0 = obj.quaternion.clone(); h.audio.once(s.what === 'key' ? 'latch' : 'strap-1', s.home.toArray(), 0.14); h.interaction.notify(`${T.name}. ${T.text}`, 3200); } const k = ease((s.t - 0.95) / 0.7), mask = s.what === 'mask', X = L(mask ? 0.25 : -0.2, 0.25, mask ? 1 : -1).normalize(), Y = L(0, 1, 0).addScaledVector(X, -X.dot(L(0, 1, 0))).normalize(); // turned so that its face is towards him
      obj.position.copy(T.at).applyQuaternion(s.q).add(s.p).addScaledVector(L(-0.004, 0.012, 0.03), mask ? 0 : k); if (mask) obj.position.lerp(V(0, -0.050, -0.098).applyQuaternion(s.q).add(s.p).add(L(-0.052, 0.006, 0.006)), k); /* its rim between his fingers and thumb */ obj.quaternion.copy(s.q0).slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, V().crossVectors(X, Y))), k); }
  }

  /** It is cold enough here to see his breath. */
  breathe(dt, d) {
    const cold = ease((2.8 - d) / 1.6), cam = this.host.camera; if ((this.puff -= dt) < 0) { this.puff = 4.2; if (cold > 0.05) this.breath.forEach((b, i) => { b.t = -i * 0.22; b.m.position.copy(V(0.01 * (i - 1), -0.10, -0.14).applyQuaternion(cam.quaternion).add(cam.position)); b.v.copy(V(0.02 * (i - 1), -0.05, -0.30 + 0.04 * i).applyQuaternion(cam.quaternion)); }); }
    for (const b of this.breath) { if (b.t > 2.6) { b.m.visible = false; continue; } b.t += dt; if (b.t < 0) continue; b.v.multiplyScalar(Math.exp(-dt * 1.5)); b.m.position.addScaledVector(b.v, dt); b.m.scale.setScalar(0.05 + 0.16 * Math.sqrt(b.t)); b.m.material.opacity = 0.10 * cold * ease(b.t / 0.3) * ease((2.6 - b.t) / 2.0); b.m.visible = true; }
  }
}
