// Puts chapter 9 into the game: Tomas and the glove, the one cut into the suit, the hooks and the way out. Rules: chapter9.js.
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { handFrame } from '../game/body.js';
import { Cord } from '../game/spacewalkHost.js';
import { Rope } from '../sim/tether.js';
import { StaticWorld } from '../sim/physics.js';
import { Chapter9, CUT, LED, SUITED, WAIT } from './chapter9.js';
import { AXIS, PANE, RINGS } from './gloveProps.js';
import { GLOVE } from './tomas.js';

const V = (...a) => new THREE.Vector3(...a), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, lookQ = (from, to) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));
export const START = { 9.1: [[-7.2, 0.1, 0.9], [-6.95, 0.2, 4.0]], 9.2: [[-7.55, 0.24, 3.95], GLOVE.toArray()] };
export const SHUT = { c: [-7.2, 0, 5.03], h: [0.56, 0.56, 0.05], q: [0, 0, 0, 1] }; // the airlock's inner hatch, shut
const SUN = 21, MARK = V(-7.52, 0.26, 4.02), LOCK = 5.15, PEEK = PANE.clone().addScaledVector(AXIS, -0.36), OUTER = V(-7.2, 0, 7.12), TOMAS = [{ c: [-6.66, 0, 3.22], h: [0.24, 0.9, 0.36], q: [0, 0, 0, 1] }];
const PINCH = { curl: { index: [0.75, 0.75, 0.35], middle: [0.85, 0.85, 0.4], ring: [1.0, 1.0, 0.5], pinky: [1.05, 1.05, 0.5], thumb: [0.55, 0.40, 0.35] } }, FIST = { curl: { index: [1.0, 1.15, 0.65], middle: [1.05, 1.2, 0.65], ring: [1.1, 1.2, 0.65], pinky: [1.15, 1.2, 0.65], thumb: [0.6, 0.55, 0.45] } }, OPEN = { curl: { index: [0.10, 0.16, 0.10], middle: [0.12, 0.18, 0.12], ring: [0.16, 0.22, 0.14], pinky: [0.2, 0.26, 0.16], thumb: [0.0, 0.1, 0.1] } }, WRAP = { curl: { index: [0.62, 0.85, 0.5], middle: [0.66, 0.9, 0.5], ring: [0.7, 0.9, 0.5], pinky: [0.74, 0.9, 0.48], thumb: [0.4, 0.4, 0.35] } };
const TAKE = { socket: { at: V(0, -0.036, -0.092), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), grip: FIST, name: 'Socket driver', text: 'It fits the docking hooks.' }, hook: { at: V(-0.012, -0.050, -0.118), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 1.2, 1.4)), grip: PINCH, name: 'Safety line', text: 'Two hooks, so one is always on.' } };

export class GloveHost {
  constructor(host, props, tomas) {
    this.host = host; this.props = props; this.tomas = tomas; this.on = false; this.dark = 0; this.zoom = 0; this.handle = V(); props.root.visible = false;
    this.lines = [0, 1].map(() => ({ rope: new Rope(22, 1.5), cord: new Cord(22, 0.0048, props.cord) })); for (const l of this.lines) props.root.add(l.cord.mesh);
    this.clockView = document.createElement('div'); this.clockView.className = 'suitclock'; host.hud.prepend(this.clockView);
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && !this.ch.led && f(this.ch), line = (i) => item({ id: `line-${i}`, v: RINGS[i], label: 'Safety line', act: () => this.use('line', { i }), on: at((c) => !!c.hooks?.can(i) && c.outer === null && (i !== 2 || c.inner)) });
    this.items = [
      item({ id: 'tomas-socket', v: tomas.home.socket.p, label: 'Socket driver', verb: 'take', act: () => this.use('socket'), on: at((c) => c.mission === '9.1' && !c.has.has('socket') && !this.hand) }),
      item({ id: 'tomas-hook', v: tomas.home.hook.p, label: 'Safety line', verb: 'take', act: () => this.use('hook'), on: at((c) => c.mission === '9.1' && !c.has.has('hook') && !this.hand) }),
      item({ id: 'pane', v: PANE, label: 'Window', verb: 'look along the hull', act: () => { this.peek = { t: 0 }; }, on: at((c) => c.mission !== 'end' && !c.suited && !this.peek && !this.hand) }),
      item({ id: 'glove', v: tomas.glove.position, label: 'Glove', verb: 'reach for it', act: () => this.use('glove'), on: at((c) => c.mission === '9.2' && c.cut === null && !this.peek) }),
      line(0), line(1), line(2),
      item({ id: 'inner', v: this.handle, label: 'Inner hatch', verb: 'pull it shut', act: () => this.use('inner'), on: at((c) => c.suited && !c.inner && c.hooks.on.length === 1 && c.hooks.at === 1 && host.player.pos.z > LOCK) }),
      item({ id: 'outer', v: OUTER, label: 'Outer hatch', verb: 'open', act: () => this.use('outer'), on: at((c) => c.inner && c.air === 0 && c.hooks.at === 2 && c.hooks.on.length === 1 && c.outer === null) }),
    ];
    for (const i of [0, 1, 2]) Object.defineProperty(this.items.find((o) => o.id === `line-${i}`), 'verb', { get: () => 'hook on' });
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch, k = c?.step; if (c?.mission === '9.2' && c.cut === null && !this.peek) return { goal: 'Reach for the floating glove.', v: this.tomas.glove.position }; if (c?.mission === '9.1' && c.has.size === 1 && !this.hand) { const left = c.has.has('socket') ? 'hook' : 'socket'; return { goal: 'Take the other tool from his chest.', v: this.items.find((i) => i.id === `tomas-${left}`).v }; } if (!k) return null; const meter = c.inner ? { label: 'Airlock pressure', p: c.air, text: c.air > 0 ? `${Math.ceil(101 * c.air)} kPa` : 'Empty' } : null;
    return { in: { goal: 'Go through the hatch and hook your line inside.', v: RINGS[1] }, inner: { goal: 'Pull the inner hatch shut.', v: this.handle }, on: { goal: 'Hook your line beside the outer hatch.', v: RINGS[2], meter }, pump: { goal: 'Wait for the pump to empty the airlock.', v: null, meter }, outer: { goal: 'Open the outer hatch.', v: OUTER, meter } }[k];
  }
  /** Tomas is there for the whole story, whether or not Dev has come this far. */
  present(on) { const h = this.host; this.tomas.group.visible = this.props.root.visible = this.props.out.visible = on; if (on) { h.hanging.hang(0, false); h.floating.items.forEach((it, i) => { const o = i * 16, S = h.floating.state; if (!it.story && Math.abs(S[o] + 7.2) < 1.1 && S[o + 2] > 1.6 && S[o + 2] < 5) h.floating.put(i, [-7.75, -0.55, 6.1 + 0.25 * (i % 3)]); }); } h.hanging.hang(1, !on); const H = this.hoses ??= ['a', 'b'].map((n) => h.scene.getObjectByName(`hose-suit-${n}`)); H[0].visible = !on; H[1].visible = true; if (on && !this.on) this.tomas.set({}); }
  begin(at = '9.1') {
    const h = this.host; this.ch = new Chapter9(at); if (at === 'end') this.ch.events.length = 0; this.on = true; this.peek = this.hand = this.lead = null; this.zoom = 0; this.swing = this.ch.inner ? 1 : 0; h.pass.ch.left = this.ch.suited ? SUITED : Math.max(WAIT, h.pass.ch.left); this.tomas.set({ taken: [...this.ch.has], laid: this.ch.suited });
    if (this.ch.suited) this.dress(); this.place(); this.drain(); for (const l of this.lines) l.rope.fresh = true;
  }
  end() {
    const h = this.host; this.zoom = 0; this.clockView.classList.remove('on'); this.present(false); if (!this.on) return; this.on = false; this.ch = null; this.hand = this.peek = this.lead = null; h.setFov(72); if (h.body) h.body.act = null; h.player.locked = null; h.sys.airlock = h.sys.airlockTarget = 101.3; h.spacewalk.walk.suited = h.spacewalk.walk.hatchOpen = false; h.spacewalk.wear(false); for (const l of this.lines) l.cord.mesh.visible = false; for (const o of this.props.hooks) o.visible = false;
  }
  dress() { const h = this.host, w = h.spacewalk; this.hoses[1].visible = false; w.walk.suited = true; w.body?.setSuit(true); w.helmet = 1; h.sys.airlock = h.sys.airlockTarget = 101.3 * this.ch.air; }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id, f = {}) { const h = this.host; if (!this.ch.act(id, { lock: h.player.pos.z > LOCK, ...f })) return; if (id === 'inner') h.body?.use(this.handle.clone()); if (id === 'outer') h.body?.use(V(-7.05, 0, 7.16)); if (id === 'line') h.body?.use(RINGS[f.i].clone()); this.drain(); }
  /** The walls as they are now: Tomas, and whichever hatches are shut. */
  place() { const h = this.host, c = this.ch, out = c.outer !== null, box = [...h.pod.shell, ...h.lab.o.boxes, ...h.bodies, ...TOMAS, ...(c.inner ? [SHUT] : [])].filter((b) => !(out && b === h.outerBox)); h.open = h.world = new StaticWorld(box); h.floating.setBoxes(box); h.spacewalk.walk.hatchOpen = out; }
  event(e) {
    const h = this.host, a = h.audio, c = this.ch;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(9); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6500);
    if (e.type === 'seen') h.interaction.notify('Hook 7, at the pod. A bent strut is jammed over it.', 5000);
    if (e.type === 'take') { a.play('buckle', null, 0.7); this.hand = { t: 0, what: e.what }; h.interaction.hide(); }
    if (e.type === 'say') a.speak(e.text);
    if (e.type === 'reach') { this.lead = { t: 0 }; h.interaction.toast.classList.remove('on'); h.goal.classList.remove('on'); h.player.vel.set(0, 0, 0); h.player.spin.set(0, 0, 0); }
    if (e.type === 'cut') { this.dress(); this.tomas.set({ laid: true }); a.play('toggle', null, 1.4); a.play('latch', null, 1.4); h.pass.ch.left = SUITED; h.sound('The wrist lock clicks'); for (const l of this.lines) l.rope.fresh = true; }
    if (e.type === 'free') { this.lead = null; if (h.body) h.body.act = null; h.player.locked = null; h.showGoal(); }
    if (e.type === 'hooked' || e.type === 'freed') { a.play(e.type === 'hooked' ? 'hook' : 'click', RINGS[e.i].toArray()); h.interaction.toast.classList.remove('on'); this.lines.forEach((l) => { l.rope.fresh = true; }); }
    if (e.type === 'inner') { this.place(); h.later(() => a.play('hatch', [-7.2, 0, 5.03], 1), 0.7); h.later(() => a.play('depress'), 1.6); h.sound('The pumps start'); }
    if (e.type === 'empty') h.sound('Silence. Only breath and heartbeat');
    if (e.type === 'outer') { this.place(); a.play('hatch', [-7.2, 0, 7.3], 0.5); } // it swings in and lies along the wall (spacewalkHost.js)
    void c;
  }

  update(dt) {
    const h = this.host, eye = h.camera.position; h.spacewalk.story = true; this.tomas.group.visible = this.props.root.visible = eye.x < -5.5 && eye.z > -1.6 || h.warm; this.tomas.drift(h.time); this.warm(h.warm); if (!this.on) return;
    const c = this.ch, pl = h.player, dir = V(0, 0, -1).applyQuaternion(h.camera.quaternion), w = lighting.uPower.value, off = c.air; h.clock.sunHeight = SUN;
    c.update(dt, { near: eye.distanceTo(GLOVE) < 1.9, window: eye.distanceTo(PANE) < 1.3 && dir.dot(AXIS) > 0.985 && eye.clone().sub(PANE).cross(AXIS).length() < 0.10, lock: pl.pos.z > LOCK }); this.drain(); if (!this.on) return;
    if (c.mission === '9.1' || c.cut === null) h.pass.ch.left = Math.max(WAIT, h.pass.ch.left); h.sys.airlock = h.sys.airlockTarget = 101.3 * c.air;
    w[h.zone('quest')].set(0.0150, 0.0165, 0.0185); w[h.zone('crewlock')].set(0.030, 0.0145, 0.0062).multiplyScalar(c.inner ? 0.75 + 0.25 * Math.sin(h.time * 3) * off : 1); // amber while the pumps run
    // the inner hatch swings from the wall of the crew lock across the way they came
    this.swing += ((c.inner ? 1 : 0) - this.swing) * damp(3.4, dt); const D = this.props.inner; D.rotation.y = 0.03 - Math.PI + (Math.PI / 2 - 0.03) * this.swing; /* the leaf lies along its own -z */ D.updateMatrixWorld(); this.handle.set(0, 0, -0.97).applyMatrix4(D.matrixWorld);
    this.look(dt); if (this.hand) this.take(dt); if (this.lead) this.dressing(dt); this.tie(dt);
    const left = h.pass.ch.left, show = c.suited && !!h.spacewalk.helmet; this.clockView.classList.toggle('on', show); if (show) { const s = Math.ceil(left), t = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (t !== this.told) this.clockView.textContent = this.told = t; this.clockView.classList.toggle('low', s < 120); }
  }
  /** Drawn once, unseen, as the chapter opens, so that the cut does not stop the picture: the blanket, and his own suit. */
  warm(now) { const T = this.tomas, M = this.host.body?.fig.meshes; if (now && !this.warming) { this.warming = { rest: T.rest.visible, own: ['suit', 'gloves'].filter((n) => M && !M[n].visible) }; T.rest.visible = true; for (const n of this.warming.own) M[n].visible = true; } else if (!now && this.warming) { T.rest.visible = this.warming.rest; for (const n of this.warming.own) M[n].visible = this.host.body.suit; this.warming = null; } }
  /** E at the window: he puts his face to the glass and looks along the hull. */
  look(dt) {
    const h = this.host, pl = h.player, p = this.peek; if (p) { p.t += dt; const k = damp(4.5, dt); if (p.t < 4.2) { pl.locked = PEEK.toArray(); pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); pl.quat.slerp(lookQ(PEEK, PANE), k); } else { this.peek = null; pl.locked = null; pl.vel.set(-0.18, 0, -0.05); } }
    const want = p && p.t > 0.7 && p.t < 3.7 ? 1 : 0; if (!want && this.zoom < 1e-3) { this.zoom = 0; return; } this.zoom += (want - this.zoom) * damp(2.8, dt); h.setFov(72 - 53 * ease(this.zoom)); h.maxExposure = 7 - 6.1 * ease(this.zoom); if (p && want) { h.camera.position.lerp(PEEK, ease(this.zoom)); h.camera.quaternion.slerp(lookQ(PEEK, PANE), ease(this.zoom)); h.camera.updateMatrixWorld(); }
  }
  /** He takes a tool off Tomas's chest, looks at it, and puts it away. */
  take(dt) {
    const s = this.hand, h = this.host, cam = h.camera, T = TAKE[s.what], obj = this.tomas.tools[s.what], pl = h.player; s.t += dt; s.home ??= obj.position.clone(); s.q0 ??= obj.quaternion.clone();
    const to = s.home.clone().add(V(-0.46, 0.18, 0.04)).sub(pl.pos); if (s.t < 1.1) pl.quat.slerp(lookQ(cam.position, s.home), damp(5, dt)); pl.spin.multiplyScalar(Math.exp(-dt * 6)); pl.vel.copy(to.multiplyScalar(s.t < 1 ? 2.4 : 0.4)).clampLength(0, 0.45);
    if (h.body) {
      const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), view = { p: L(0.09, -0.10, -0.36).add(cam.position), q: handFrame(L(0.45, 0.70, 0.45), L(-0.62, 0.42, -0.60)) }, rest = L(0.24, -0.42, -0.20).add(cam.position), d = s.home.clone().sub(cam.position).normalize(), qr = handFrame(V(0.2, 0.9, -0.25).addScaledVector(d, -d.dot(V(0.2, 0.9, -0.25))).normalize(), d), reach = s.home.clone().sub(T.at.clone().applyQuaternion(qr));
      const a = ease(s.t / 0.75), b = ease((s.t - 0.95) / 0.7), c = ease((s.t - 2.05) / 0.55); s.p = rest.clone().lerp(reach, a).lerp(view.p, b).lerp(rest, c); s.q = qr.clone().slerp(view.q, b);
      h.body.act = { R: () => ({ p: s.p, q: s.q }), grip: s.t < 0.7 ? { curl: Object.fromEntries(Object.entries(T.grip.curl).map(([f, v]) => [f, v.map((x) => x * 0.45)])) } : T.grip };
      if (s.t > 0.8) { obj.position.copy(T.at).applyQuaternion(s.q).add(s.p); obj.quaternion.copy(s.q0).slerp(s.q.clone().multiply(T.q), ease((s.t - 0.8) / 0.6)); }
    }
    if (s.t > 0.8 && !s.got) { s.got = true; h.audio.once(s.what === 'socket' ? 'latch' : 'strap-1', s.home.toArray(), 0.14); h.interaction.notify(`${T.name}. ${T.text}`, 3200); }
    if (s.t > 2.6) { obj.visible = false; this.hand = null; if (h.body) h.body.act = null; pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); }
  }
  /** Bare fingers into the glove; on the push, the one cut: the same hands in the same place, and the suit is on. */
  dressing(dt) {
    const s = this.lead, h = this.host, pl = h.player, cam = h.camera; s.t += dt; const t = s.t, G = this.tomas.glove, late = ease((t - 2.55) / 0.9); s.from ??= { p: pl.pos.clone(), q: pl.quat.clone() }; s.glove ??= G.position.clone();
    pl.locked = MARK.toArray(); pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); pl.quat.copy(s.from.q).slerp(lookQ(MARK, s.glove.clone().add(V(0, 0.02, -0.06))), ease(t / 0.7)); if (late > 0) pl.quat.slerp(lookQ(MARK, V(-6.72, 0.66, 3.24)), late * ease((LED - t) / 0.2 + 1));
    if (!h.body) return; const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), wrist = s.glove.clone().add(V(0, 0, -0.02)), k = ease((t - 0.10) / 0.75), push = ease((t - 0.85) / (CUT - 0.85)), after = ease((t - CUT) / 0.55), twist = Math.sin(Math.min(1, Math.max(0, t - CUT) / 0.5) * Math.PI) * 0.35;
    const q = handFrame(V(-0.34, 0.92, 0.10).normalize(), V(0.10, -0.06, 1).normalize()), start = L(-0.26, -0.36, -0.22).add(cam.position), entry = wrist.clone().add(V(-0.02, 0.0, -0.205)); this.L = { p: start.lerp(entry, k).lerp(wrist, push).add(V(0, -0.30 * late, -0.05 * late)), q };
    const qr = handFrame(V(-0.62, 0.70, -0.30).applyAxisAngle(V(0, 0, 1), twist).normalize(), V(0.88, 0.30, 0.36).normalize()), hold = wrist.clone().add(V(-0.095, 0.050, -0.045)), away = L(0.30, -0.42, -0.20).add(cam.position); this.R = { p: away.clone().lerp(hold, ease((t - 0.55) / 0.7)).lerp(away, late), q: qr };
    h.body.act = { L: () => this.L, R: () => this.R, gripL: push < 1 ? OPEN : after < 1 ? OPEN : WRAP, gripR: WRAP, close: true };
    if (t < CUT) { G.position.copy(s.glove).add(V(0, 0, 0.012 * push)); G.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, Math.PI, 0.34, 'YXZ')), damp(6, dt)); if (push > 0.05 && !s.brushed) { s.brushed = true; h.audio.once('strap-1', s.glove.toArray(), 0.10); } }
  }
  /** Two short lines from his waist to whatever they are hooked to. */
  tie(dt) {
    const c = this.ch, h = this.host, on = c.suited ? c.hooks.on : []; if (this.walking) return; this.string(on, RINGS, dt);
    // one short line holds him: he cannot go further than it reaches
    if (on.length && !c.led) { const a = RINGS[on[0]], p = h.player.pos, d = p.clone().sub(a), l = d.length(); if (l > 2.5) { d.divideScalar(l); p.addScaledVector(d, 2.5 - l); const v = h.player.vel.dot(d); if (v > 0) { h.player.vel.addScaledVector(d, -v * 1.2); if (v > 0.25) h.audio.play('bump'); } } }
  }
  /** Draws them from his waist to the places in `at` they are hooked to. */
  string(on, at, dt, most = 9) {
    const h = this.host, waist = [1, -1].map((s) => V(0.13 * s, -0.62, -0.13).applyQuaternion(h.body?.frame ?? h.player.quat).add(h.camera.position));
    this.lines.forEach((l, i) => { const r = on[i], H = this.props.hooks[i], m = l.cord.mesh; m.visible = H.visible = r !== undefined; if (r === undefined) { l.rope.fresh = true; return; } const a = at[r], d = waist[i].clone().sub(a).normalize(); H.position.copy(a).addScaledVector(d, 0.036); H.quaternion.setFromUnitVectors(V(0, -1, 0), d); const e = a.clone().addScaledVector(d, 0.155); l.rope.step(Math.min(dt, 1 / 30), e.toArray(), waist[i].toArray(), Math.min(most, e.distanceTo(waist[i]) + 0.22 + (most < 9 ? 0.25 : 0))); l.cord.set(l.rope.p); });
  }
  /** Which part the story's one lamp plays here, if any: [from, towards, power, colour, angle]. */
  get light() { const h = this.host, e = h.camera.position; return e.x > -5.5 || e.z < (this.on && Math.abs(e.x + 7.2) < 0.95 ? 0.35 : 1.15) ? null : e.z > 4.9 ? [V(-7.75, 0.66, 5.35), V(-7.1, -0.1, 6.9), 0.9, this.ch?.inner && this.ch.air > 0 ? 0xffb46a : 0xf1ecff, 1.0] : [V(-7.85, 0.86, 4.05), this.ch?.suited ? V(-6.75, 0.45, 3.45) : V(-6.75, 0.10, 3.75), this.ch?.suited ? 1.9 : this.hand ? 1.5 : 1.25, 0xfff0dc, 0.95]; }
}
