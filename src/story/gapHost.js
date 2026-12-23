// Puts chapter 11 into the game: hook 7, the pod drifting off, nine seconds with nothing attached, the hatch and the air. Rules: chapter11.js.
import * as THREE from 'three';
import { handFrame } from '../game/body.js';
import { StaticWorld } from '../sim/physics.js';
import { ahead, Chapter11, NINE, T, TURNS } from './chapter11.js';
import { A7, BOLT, OUT, RAIL, ROUND, VALVE } from './gapProps.js';
import { SIDE } from './podProps.js';
import { LAST } from './chapter10.js';
import { PLACES } from './walkProps.js';

const V = (...a) => new THREE.Vector3(...a), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, lookQ = (from, to, up = UP) => Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, up));
const ring = (x, r, s = 0) => V(x, 0, 0).addScaledVector(OUT, r).addScaledVector(ROUND, s), polar = (x, a, r) => V(x, Math.cos(a) * r, Math.sin(a) * r);
const STAND = ring(13.10, 1.66, 0.04), CLIP = PLACES[LAST][0], TAUT = CLIP.clone().add(V(1.75, 0, 0)).addScaledVector(OUT, 2.4), CLOSE = CLIP.clone().add(V(0.34, 0, 0)).addScaledVector(OUT, 0.74), HANG = polar(14.62, 0.52, 2.02), ABOVE = V(14.80, 2.16, 0.10), INSIDE = V(14.98, 0.36, 0.04), REACH = V(14.95, 0.62, 0.02);
const FIST = { curl: { index: [1.0, 1.15, 0.65], middle: [1.05, 1.2, 0.65], ring: [1.1, 1.2, 0.65], pinky: [1.15, 1.2, 0.65], thumb: [0.6, 0.55, 0.45] } }, OPEN = { curl: { index: [0.15, 0.25, 0.15], middle: [0.18, 0.28, 0.16], ring: [0.22, 0.32, 0.18], pinky: [0.28, 0.34, 0.2], thumb: [0.1, 0.2, 0.15] } }, PALM = V(0, -0.045, -0.092);
const TOOL = { at: V(0, -0.036, -0.092), q: Q().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)) }; // the driver in his fist, as he took it off Tomas's chest
export const START = { 11.1: [[12.35, 1.42, 1.42], BOLT.toArray()], 11.2: [STAND.toArray(), BOLT.toArray()] };

export class GapHost {
  constructor(host, props, tomas) {
    this.host = host; this.props = props; this.on = false; this.gap = 0; this.home = true; this.kick = 0; this.tool = tomas.tools.socket.clone(); this.tool.visible = false; props.root.add(this.tool); this.empty = new StaticWorld([]); this.hatchAt = V(); this.clip = CLIP.clone();
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && f(this.ch);
    this.items = [
      item({ id: 'strut', v: ring(13.40, 1.07), label: 'Bent strut', verb: 'pull it clear', act: () => this.use('strut'), on: at((c) => c.mission === '11.1' && c.strut === null) }),
      item({ id: 'bolt', v: BOLT, label: 'Hook 7', verb: 'fit the socket', act: () => this.use('socket'), on: at((c) => c.mission === '11.1' && c.strut >= T.strut && c.socket === null) }),
      item({ id: 'clip', v: this.clip, label: 'Safety line', verb: 'let go of this hook', act: () => this.use('line'), on: at((c) => c.phase === 'line') }),
      item({ id: 'way-in', v: this.hatchAt, label: 'Side hatch', verb: 'go in', reach: 3, act: () => this.use('in'), on: at((c) => c.phase === 'rail') }),
      item({ id: 'side-shut', v: SIDE, label: 'Side hatch', verb: 'pull it shut', act: () => this.use('shut'), on: at((c) => c.phase === 'hatch') }),
      item({ id: 'air-on', v: VALVE, label: 'Air valve', verb: 'open', act: () => this.use('valve'), on: at((c) => c.phase === 'valve') }),
    ];
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch; if (!c || c.mission === 'end') return null;
    if (c.mission === '11.1') return c.strut === null ? { goal: 'Pull the bent strut off hook 7.', v: ring(13.40, 1.07) } : c.socket === null ? { goal: 'Fit the socket to the bolt.', v: BOLT } : { goal: 'Hold E to turn the bolt. Ease off before it slips.', v: null };
    return { line: { goal: 'Unhook your safety line.', v: this.clip }, push: { goal: 'Look at the pod and press Space.', v: this.pod(HANG) }, flight: { goal: 'Hold the right mouse button to catch the pod.', v: this.pod(HANG) }, rail: { goal: 'Go in through the side hatch.', v: this.hatchAt }, hatch: { goal: 'Pull the hatch shut.', v: SIDE }, valve: { goal: 'Open the air valve.', v: VALVE }, air: { goal: 'Let the air back in.', v: null, meter: { label: 'Air in the pod', p: c.air, text: `${Math.round(100 * c.air)} %` } } }[c.phase] ?? null;
  }
  /** Air in the pod for the sound, or null where this chapter has no say. */
  get pressure() { return this.on && !this.host.outside() ? this.ch.air : null; }
  begin(at = '11.1') {
    const h = this.host, c = (this.ch = new Chapter11(at)); if (at === 'end') c.events.length = 0; this.on = true; this.home = true; this.gap = 0; this.kick = 0; this.swing = 0; this.holding = false; this.fled = null; this.act = null; this.props.show(true); h.pod.angle = 0; h.spacewalk.lampOn = true;
    this.moving ??= h.stationGroups.map((o) => ({ o, x: o.position.x }));
    if (at === 'end') { h.spacewalk.lampOn = false; this.enter(true); this.props.hatch(0); this.props.valve(1); this.gap = 60; this.home = false; this.shift(); return; }
    if (!h.outside()) h.setEva(true); if (at === '11.2') this.loosen(); this.drain();
  }
  end() {
    const h = this.host, P = this.props; P.show(false); P.hatch(0); this.tool.visible = false; this.gap = 0; this.home = true; this.shift(); if (!this.on) return; this.on = false; this.ch = null; h.player.locked = null; h.player.eyeOffset.set(0, 0, 0); if (h.body) h.body.act = h.body.sit = null; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null;
  }
  /** The pod and the station slide apart. Until he holds the pod it is the pod that is moved; from then on the station is, so that the pod's cabin stays where its light was worked out. */
  shift() { const h = this.host, d = this.home ? this.gap : 0; h.podProps.root.position.x = h.podHull.position.x = d; for (const { o, x } of this.moving ?? []) { o.position.x = x - (this.home ? 0 : this.gap); if (!o.matrixAutoUpdate) o.updateMatrix(); } }
  pod(p) { return p.clone().add(V(this.home ? this.gap : 0, 0, 0)); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id, f) { if (!this.ch.act(id, f)) return; this.host.interaction.toast.classList.remove('on'); this.drain(); }
  put(p) { const h = this.host, pl = h.player; pl.pos.copy(p); pl.vel.set(0, 0, 0); pl.locked = null; h.camera.position.copy(p).add(pl.eyeOffset); h.camera.updateMatrixWorld(); }
  look(to, k, dt, up) { const h = this.host; if (!h.settings.guided && !this.forced) return; h.player.quat.slerp(lookQ(h.player.pos, to, up), damp(k, dt)); }
  /** Nothing holds him and nothing is near: no rails, no walls. */
  loosen() { const h = this.host, pl = h.player; pl.world = this.empty; pl.setRails([]); pl.locked = null; pl.vel.set(0, 0, 0); this.from = null; this.tool.visible = false; this.props.strut.visible = false; if (h.body) h.body.act = null; }
  /** Into the cabin: indoors again, with the pod where it always was. */
  enter(quiet) { const h = this.host, pl = h.player; if (h.outside()) h.setEva(false); h.pod.ch.shut = true; h.pod.set(); pl.setRails(h.podProps.rails); pl.rail = null; if (quiet) pl.pos.copy(INSIDE); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player, c = this.ch, say = (t, ms = 6000) => h.interaction.notify(t, ms);
    if (e.type === 'mission') { if (e.mission === 'end') { if (h.body) h.body.act = h.body.sit = null; h.chapterDone(11); } else h.mission(e.mission, e.goal); if (e.mission === '11.2') this.loosen(); }
    if (e.type === 'hint') say(e.text, 6500);
    if (e.type === 'strut') h.later(() => a.play('latch', null, 0.9), 0.5);
    if (e.type === 'socket') { h.later(() => a.play('hook', null, 1), T.fit * 0.8); }
    if (e.type === 'grind') { a.play('latch', null, 0.22 + 0.2 * c.speed); this.kick = Math.max(this.kick, 0.05); }
    if (e.type === 'strain') { a.play('click', null, 1); this.kick = 0.18; }
    if (e.type === 'slip') { a.play('bump', null, 1.2); a.play('latch', null, 1.4); this.kick = 0.55; this.slipped = 1; h.pass.ch.left = Math.max(60, h.pass.ch.left - e.cost); say('It slipped. Five seconds gone.', 3500); }
    if (e.type === 'free') { a.play('hook', null, 1.8); a.play('bump', null, 1.8); a.once('groan-1', null, 0.5, 'radio'); this.kick = 1; h.sound('One deep thump'); }
    if (e.type === 'snap') { a.play('bump', null, 1.8); a.play('hook', null, 1.4); this.kick = 0.9; }
    if (e.type === 'unhooked') { a.play('click', null, 1); h.walk.ch.line.on = []; }
    if (e.type === 'pushed') { a.play('push'); this.from = { p: pl.pos.clone(), t: 0, v: V(0, 0, -1).applyQuaternion(pl.quat) }; this.quiet = 1; h.body && (h.body.act = null); }
    if (e.type === 'count') a.speak(['One.', 'Two.', 'Three.'][e.n - 1]);
    if (e.type === 'caught') this.caught();
    if (e.type === 'missed') this.back();
    if (e.type === 'climb') { this.from = { p: pl.pos.clone(), q: pl.quat.clone() }; a.play('grab'); }
    if (e.type === 'in') { this.enter(); a.play('hands'); h.later(() => { if (this.on) { h.spacewalk.lampOn = false; a.play('click'); } }, 0.5); }
    if (e.type === 'closed') { a.play('hatch', SIDE.toArray(), 1.2); a.play('latch', SIDE.toArray(), 1); this.kick = 0.25; }
    if (e.type === 'valve') h.later(() => { a.play('latch', VALVE.toArray(), 0.7); h.sound('A hiss, growing', VALVE); }, 0.5);
    if (e.type === 'strap') h.sound('A strap begins to rattle');
    if (e.type === 'fan') h.sound('The fan comes back');
  }
  /** One hand on the pod's rail. From this moment the pod stands still and the station moves away. */
  caught() { const h = this.host, pl = h.player; h.audio.play('grab', null, 1.6); h.audio.play('bump', null, 1.1); this.kick = 0.7; pl.pos.x -= this.gap; this.home = false; this.shift(); this.from = { p: pl.pos.clone() }; h.camera.position.x -= this.gap; h.camera.updateMatrixWorld(); this.hang(0); h.body?.settle(1); }
  /** He missed: a fade, and the hook lets go once more. */
  back() {
    const h = this.host, f = h.spacewalk.fade; f.classList.add('on'); this.fled = this.from; this.ch.loose = -1.6; h.later(() => { if (!this.on) return; this.from = this.fled = null; this.gap = 0; this.home = true; h.walk.ch.line.on = [LAST]; for (const l of h.glove.lines) l.rope.fresh = true; h.player.pos.copy(STAND); h.player.quat.copy(lookQ(STAND, BOLT)); h.player.spin.set(0, 0, 0); }, 0.6);
    h.later(() => { f.classList.remove('on'); h.interaction.notify('Unhook, look at the pod, push off. Then hold the right mouse button to catch it.', 6000); }, 1.5);
  }

  update(dt) {
    if (!this.on) return; const h = this.host, c = this.ch, P = this.props, pl = h.player, eye = h.camera.position, keys = pl.keys, t = h.time, grip = pl.mouse.right || keys.has('KeyF');
    this.holding = c.mission === '11.1' && c.socket >= T.fit && h.interaction.task([BOLT], 0.13, c.angle / TURNS, h.settings.pressOnce).on;
    const push = c.phase === 'push' && (keys.has('Space') || keys.has('KeyW')); if (push && !this.pushed) { const to = this.pod(HANG).sub(pl.pos), d = V(0, 0, -1).applyQuaternion(pl.quat); const aim = THREE.MathUtils.radToDeg(to.angleTo(d)); if (aim > 38) h.interaction.notify('Turn to face the pod first.', 2500); else this.use('push', { aim: 0 }); } this.pushed = push || (c.phase === 'line' && (keys.has('Space') || keys.has('KeyW')));
    c.update(dt, { holding: this.holding, grip }); this.drain(); if (!this.on) return;

    if (c.mission !== '11.1') { if (this.fled) this.gap += 0.6 * dt; else { const g = ahead(c.loose, c.left); this.gap = this.home ? g : Math.max(g, this.gap); } this.shift(); }
    const want = c.mission === '11.1' || c.loose < 0.3 ? 0 : c.shut !== null ? 0 : 1; if (c.shut !== null) this.swing = 1 - ease(c.shut / T.shut); else this.swing += (want - this.swing) * damp(1.7, dt); P.hatch(this.swing); this.hatchAt.set(14.80, 1.40, 0);
    const off = c.mission === '11.1' ? 0 : ease((c.loose + 0.15) / 0.4); P.seven(c.turned, c.angle, off); P.valve(c.valve === null ? 0 : ease((c.valve - 0.45) / 0.8)); P.flutter(t, c.valve === null ? 0 : ease((c.valve - 0.9) / 0.8) * (1 - 0.92 * ease((c.air - 0.7) / 0.3)));
    if (!this.home && !h.outside()) h.fire.position.set(15.62, 0.42, -0.42); else if (this.home && h.fire && eye.x > 7) h.fire.position.x += this.gap; if (!this.home && h.outside()) h.walk.props.glow.position.x += this.gap;

    if (c.mission === '11.1') this.work(dt); else if (c.phase) this.cross(dt);
    this.sounds(dt); this.kick *= Math.exp(-dt * 3); const amp = 0.028 * this.kick * (h.settings.shake ?? 1); if (amp > 2e-5) { const n = (k) => Math.sin(t * (49 + 7 * k) + k * 2.1); h.camera.quaternion.multiply(Q().setFromEuler(new THREE.Euler(n(1) * amp, n(2) * amp, n(3) * amp * 0.7))); h.camera.updateMatrixWorld(); }
  }
  /** At the hook: the strut comes away in his right hand, then the driver goes on and turns. The left hand never leaves the rail. */
  work(dt) {
    const h = this.host, c = this.ch, P = this.props, pl = h.player, b = h.body, cam = h.camera, L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion).add(cam.position), rest = L(0.26, -0.44, -0.22); void PALM;
    if (c.strut === null) { P.strut.visible = true; P.strut.position.copy(P.lie.p); P.strut.quaternion.copy(P.lie.q); this.tool.visible = false; return; }
    pl.locked = STAND.toArray(); if (c.strut < 1.2 || c.socket !== null && c.socket < T.fit) this.look(BOLT, 3.5, dt);
    // the strut: a tug, it scrapes free, and he sends it off to the side
    const s = c.strut, tug = 0.02 * ease((s - 0.45) / 0.15) + 0.26 * ease((s - 0.62) / 0.5), gone = Math.max(0, s - 1.1); P.strut.visible = s < 14; P.strut.position.copy(P.lie.p).addScaledVector(OUT, tug + 0.28 * gone).add(V(-0.10 * tug - 0.42 * gone, 0, 0)).addScaledVector(ROUND, 0.35 * gone); P.strut.quaternion.copy(P.lie.q).multiply(Q().setFromEuler(new THREE.Euler(0.5 * tug + 0.5 * gone, 0.7 * gone, -0.9 * tug - 0.3 * gone)));
    if (!b) return; const ql = handFrame(polar(0, 0.80, 1), polar(0, 0.80 - Math.PI / 2, 1)), bar = polar(12.84, 0.80, 0.938 + 0.080); this.L = { p: bar.sub(PALM.clone().applyQuaternion(ql)), q: ql };
    const act = { L: () => this.L, gripL: FIST, close: true };
    if (c.socket === null) { if (s < T.strut) { const q = handFrame(OUT.clone().add(V(0.25, 0, 0)).normalize(), V(-0.42, 0, 0).addScaledVector(ROUND, -0.9).normalize()), on = V(0.06, 0.04, 0.06).applyQuaternion(P.strut.quaternion).add(P.strut.position).sub(PALM.clone().applyQuaternion(q)); this.R = { p: rest.clone().lerp(on, ease(s / 0.42) * (1 - ease((s - 1.12) / 0.35))), q }; act.R = () => this.R; act.gripR = s > 0.36 && s < 1.12 ? FIST : OPEN; } b.act = act; this.tool.visible = false; return; }
    // the driver: its bar lies across his palm; his wrist works to and fro while the bolt only ever goes one way
    this.slipped = Math.max(0, (this.slipped ?? 0) - dt * 2.2); const u = c.socket, on = ease((u - 0.35) / 0.8), wrist = 0.52 * Math.sin(c.angle * 5.2) + 0.5 * this.slipped, d = ROUND.clone().multiplyScalar(-Math.cos(wrist)).add(V(Math.sin(wrist), 0, 0)), qt = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d.clone().cross(OUT), d, OUT));
    const seat = ring(13.36, 1.172 + 0.010 * c.turned + 0.05 * this.slipped), pt = L(0.20, -0.26, -0.42).lerp(seat.clone().addScaledVector(OUT, 0.10 * (1 - ease((u - 0.8) / 0.4))), on), qh = qt.clone().multiply(TOOL.q.clone().invert()); this.tool.visible = true; this.tool.position.copy(pt); this.tool.quaternion.copy(qt); this.R = { p: pt.clone().sub(TOOL.at.clone().applyQuaternion(qh)), q: qh }; b.act = { ...act, R: () => this.R, gripR: FIST };
  }
  /** From the thump to the air valve. He is moved by hand only where the story moves him; his head is free wherever he has control. */
  cross(dt) {
    const h = this.host, c = this.ch, pl = h.player, b = h.body, p = c.phase, t = h.time; pl.spin.set(0, 0, 0);
    if (c.loose < 0) { if (this.fled) this.fly(dt); return; }
    if (p === 'drag') { const k = c.loose / T.snap; this.put(STAND.clone().lerp(TAUT, k * k * 0.35 + 0.65 * k)); this.look(this.pod(SIDE), 2.6, dt); } // the pod slides back, dead centre
    if (p === 'led') { const k = (c.loose - T.snap) / (T.led - T.snap); this.put(TAUT.clone().lerp(CLOSE, 1 - (1 - k) ** 2.4)); this.look(CLIP.clone().add(V(-0.22, 0.1, 0)), 2.4, dt); } // the line snaps tight and swings him back to its hook
    if (p === 'line' || p === 'push') this.put(CLOSE.clone().add(V(0.012 * Math.sin(t * 0.7), 0.016 * Math.sin(t * 0.53), 0.010 * Math.sin(t * 0.61))));
    if (p === 'led' || p === 'line') { if (b && c.loose > T.snap + 1.2) { const q = handFrame(PLACES[LAST][1].clone(), V(-0.45, 0.80, -0.35).normalize()), near = CLIP.clone().add(V(0.13, -0.02, 0.05)).addScaledVector(OUT, 0.06); this.L = { p: near.sub(PALM.clone().applyQuaternion(q)), q }; b.act = { L: () => this.L, gripL: OPEN }; } } // his glove beside the hook
    else if (p === 'push' && b) b.act = null;
    if (p === 'flight') this.fly(dt);
    if (b) b.sit = ['climb', 'hatch', 'closing', 'valve', 'air'].includes(p) ? { q: pl.quat.clone(), hip: 0.35, knee: 0.55 } : null; // in there his body turns with his head
    if (p === 'rail') this.hang(dt);
    if (p === 'climb') { // head first through the hatch, then over onto his back to look up at it
      const k = c.inside / T.in, a = ease(k / 0.36), d = ease((k - 0.30) / 0.45), e = ease((k - 0.62) / 0.38); this.put(this.from.p.clone().lerp(ABOVE, a).lerp(V(14.82, 0.72, 0.05), d).lerp(INSIDE, e)); const q0 = this.from.q, q1 = lookQ(ABOVE, V(14.86, 0, 0.06), V(-1, 0, 0)), q2 = lookQ(INSIDE, V(13.9, 0.30, 0.0)), q3 = lookQ(INSIDE, V(14.84, 1.3, 0.0), V(1, 0, 0)); pl.quat.copy(q0).slerp(q1, a).slerp(q2, ease((k - 0.5) / 0.28)).slerp(q3, ease((k - 0.74) / 0.26)); if (b) { const L = (s) => () => ({ p: V(0.27 * s, -0.40, -0.30).applyQuaternion(h.camera.quaternion).add(h.camera.position), q: handFrame(V(0.25 * s, 0.93, 0.2).applyQuaternion(h.camera.quaternion).normalize(), V(-0.15 * s, 0.25, -0.95).applyQuaternion(h.camera.quaternion).normalize()) }); b.act = { L: L(-1), R: L(1), grip: OPEN }; }
    }
    if (p === 'closing') { const k = c.shut / T.shut; this.put(INSIDE.clone().lerp(REACH, Math.sin(Math.PI * clamp(k * 0.8, 0, 1)))); this.forced = true; this.look(SIDE, 5, dt, V(1, 0, 0)); this.forced = false; if (b) { const q = handFrame(V(0.2, -0.25, -1).normalize(), V(-0.25, 0.96, 0).normalize()), at = this.props.onHatch(h.podProps.leverAt).sub(V(-0.004, -0.045, -0.095).applyQuaternion(q)); this.R = { p: at, q }; b.act = { R: () => this.R, grip: FIST, close: true }; } }
    if (p === 'valve' && b && c.waited < 0.1) { b.act = null; pl.locked = INSIDE.clone().add(V(0.02, 0.14, -0.02)).toArray(); }
    if (p === 'air') { this.look(VALVE, 2.2, dt, V(1, 0, 0)); pl.locked = V(14.88, 0.50, -0.02).toArray(); if (b) { const m = this.props.bar(ease((c.valve - 0.45) / 0.8)), q = handFrame(m.n, m.side), at = m.p.clone().sub(PALM.clone().applyQuaternion(q)), k = ease(c.valve / 0.45) * (1 - ease((c.valve - T.air) / 1.2)), rest = V(0.24, -0.42, -0.24).applyQuaternion(h.camera.quaternion).add(h.camera.position); this.R = { p: rest.lerp(at, k), q }; b.act = { R: () => this.R, grip: c.valve > 0.35 ? FIST : OPEN, close: true }; } }
  }
  /** Nothing attached. A straight line at one speed, a slow roll, and the pod coming up. */
  fly(dt) {
    const h = this.host, c = this.ch, pl = h.player, f = this.from, b = h.body; if (!f) return; f.t += dt; if (!f.goal) { f.goal = HANG.clone().add(V(ahead(c.left + NINE, c.left), 0, 0)); f.speed = f.goal.distanceTo(f.p) / NINE; if (c.aim) f.v = f.goal.clone().sub(f.p).normalize(); }
    this.put(f.p.clone().addScaledVector(f.v, f.speed * f.t)); pl.quat.multiply(Q().setFromAxisAngle(V(0, 0, 1), -0.020 * dt * Math.min(1, f.t))); const near = c.aim ? ease((f.t - NINE + 2.6) / 1.7) : 0;
    if (b && near > 0 && c.caught === null) { const n = polar(0, 0.40, 1), q = handFrame(n, V(0, Math.sin(0.40), -Math.cos(0.40))), at = this.pod(RAIL).add(V(-0.12, 0, 0)).addScaledVector(n, 0.05).sub(PALM.clone().applyQuaternion(q)), rest = V(-0.26, -0.34, -0.34).applyQuaternion(h.camera.quaternion).add(h.camera.position); this.L = { p: rest.lerp(at, near * 0.85), q }; b.act = { L: () => this.L, gripL: OPEN }; }
  }
  /** Hanging from the pod's rail by one hand: a small jolt, then level. */
  hang(dt) {
    const h = this.host, c = this.ch, pl = h.player, b = h.body, k = c.caught, sway = Math.exp(-k * 1.5) * Math.sin(k * 5.0); this.put(this.from.p.clone().lerp(HANG, ease(k / 1.1)).add(V(0.10 * sway, 0.05 * sway, 0.03 * sway))); if (k < 1.6) this.look(V(14.86, 1.32, 0.35), 2.2, dt);
    if (b) { const n = polar(0, 0.40, 1), along = V(0, Math.sin(0.40), -Math.cos(0.40)); this.L = b.easiest('L', [along, along.clone().negate()].map((d) => { const q = handFrame(n, d); return { q, p: RAIL.clone().add(V(-0.12, 0, 0)).sub(PALM.clone().applyQuaternion(q)) }; })); b.act = { L: () => this.L, gripL: FIST, bar: 'L', close: true }; }
  }
  sounds() {
    const h = this.host, a = h.audio, c = this.ch; if (!a.live || !h.loops) return; this.loops ??= { hiss: a.loopAt('sizzle', VALVE.toArray(), 0.9, 'effects', 0.7), air: a.loopAt('pass-air', VALVE.toArray(), 0.5, 'effects', 0.8) };
    const flow = c.valve === null ? 0 : ease((c.valve - 0.5) / 0.6) * (1 - 0.95 * ease((c.air - 0.75) / 0.25)); this.loops.hiss?.level(flow); this.loops.air?.level(0.6 * flow); if (flow > 0.15 && Math.sin(h.time * 23) > 0.9 && !this.flap) { this.flap = true; a.once('strap-1', [15.0, 1.1, -0.4], 0.10 * flow); } else if (Math.sin(h.time * 23) < 0) this.flap = false;
  }
}
void A7;
