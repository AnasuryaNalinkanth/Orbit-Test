// Puts chapter 8 into the game: Ines's spare mask, the Lab with no air in it, and the wind at Unity's hatch. Rules: chapter8.js.
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { handFrame } from '../game/body.js';
import { StaticWorld } from '../sim/physics.js';
import { AIR, Chapter8, EQUAL, LATE, THIN } from './chapter8.js';
import { GRAB, INLET, VALVE } from './airProps.js';
import { obstacles } from './labHost.js';

const V = (...a) => new THREE.Vector3(...a), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const START = { 8.1: [[5.75, 0.1, 0.05], [4.4, 0, 0]], 8.2: [[-3.1, 0.06, -0.02], [-4.4, 0, -0.2]] };
const STAND = V(-3.36, 0.07, -0.02), DOOR = { c: [-4.47, 0, 0], h: [0.05, 0.55, 0.55], q: [0, 0, 0, 1] }, LOOSE = /pen|sock|juice/i;
const FIST = { curl: { index: [1.1, 1.25, 0.7], middle: [1.15, 1.3, 0.7], ring: [1.2, 1.3, 0.7], pinky: [1.2, 1.3, 0.7], thumb: [0.75, 0.6, 0.5] } }, RIM = { curl: { index: [0.85, 1.0, 0.6], middle: [0.9, 1.05, 0.6], ring: [0.95, 1.1, 0.6], pinky: [1.0, 1.1, 0.6], thumb: [0.6, 0.5, 0.4] } }, CUP = { curl: { index: [0.5, 0.7, 0.4], middle: [0.55, 0.75, 0.45], ring: [0.6, 0.8, 0.45], pinky: [0.65, 0.8, 0.45], thumb: [0.4, 0.4, 0.3] } };
const PALM = V(0, -0.032, -0.085);

export class AirHost {
  constructor(host, props) {
    this.host = host; this.props = props; this.on = false; this.breath = 0; this.effort = 0; this.pressure = null; props.root.visible = false; this.handle = V();
    this.maskModel = host.ines.spare.clone(true); this.maskModel.visible = false; props.root.parent.add(this.maskModel);
    this.view = document.createElement('div'); this.view.className = 'mask'; this.view.innerHTML = '<i></i><svg viewBox="-60 -60 120 120"><circle r="52"/><path class="arc"/><path class="low"/><line y1="8" y2="-40"/><text y="30"></text></svg>'; host.hud.prepend(this.view); const arc = (a, b, r = 44) => { const p = (t) => `${(Math.sin(t) * r).toFixed(2)} ${(-Math.cos(t) * r).toFixed(2)}`; return `M${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}`; }; this.view.querySelector('.arc').setAttribute('d', arc(-2.2, 2.2)); this.view.querySelector('.low').setAttribute('d', arc(-2.2, -2.2 + 4.4 * LATE / AIR)); this.needle = this.view.querySelector('line'); this.digits = this.view.querySelector('text');
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && f(this.ch);
    this.items = [
      item({ id: 'mask-on', v: V(4.55, 0, 0), label: 'Ines’s mask', verb: 'put it on', act: () => this.use('mask'), on: at((c) => c.mission === '8.1' && c.mask === null && host.player.pos.x > 4.6) }),
      item({ id: 'lab-hatch', v: V(4.55, 0, 0), label: 'Hatch to the Lab', verb: 'open it', act: () => this.use('open'), on: at((c) => c.mission === '8.1' && c.level && !c.open && host.player.pos.x > 4.6) }),
      item({ id: 'lab-valve', v: INLET.clone().add(V(0.12, 0, 0)), label: 'Valve', verb: 'let Harmony’s air into the Lab', act: () => this.use('let'), on: at((c) => c.mission === '8.1' && c.mask > 1.7 && c.even === null && host.player.pos.x > 4.6) }),
      item({ id: 'air-valve', v: VALVE, label: 'Valve', verb: 'wind it open (hold)', act: () => {}, on: at((c) => c.mission === '8.2' && !c.free) }),
      item({ id: 'unity-hatch', v: V(-4.4, 0, 0.12), label: 'Hatch to Unity', verb: 'push it open', act: () => this.use('pull'), on: at((c) => c.free && !c.way) }),
      item({ id: 'unity-seal', v: this.handle, label: 'Hatch', verb: 'shut it', act: () => this.use('seal'), on: at((c) => c.way && !c.shut && host.player.pos.x < -4.95) }),
      item({ id: 'ines-belt', v: host.ines.maskAt, label: 'Ines', verb: 'clip the mask back on her belt', act: () => this.clip(), on: at((c) => c.mission === 'end' && !host.ines.spare.visible) }),
    ];
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch; if (!c || c.mission === 'end' || c.down !== null) return null; const to = (id) => this.items.find((i) => i.id === id).v;
    if (c.mission === '8.1') return c.mask === null ? { goal: 'Put on Ines’s mask, at the hatch to the Lab.', v: to('mask-on') } : c.even === null ? { goal: 'Open the valve beside the hatch.', v: to('lab-valve') } : !c.level ? { goal: 'Wait for the air to even out.', v: null } : { goal: c.open ? 'Glide through the Lab to Unity.' : 'Open the hatch to the Lab.', v: to(c.open ? 'unity-hatch' : 'lab-hatch') };
    return !c.free ? { goal: 'Hold E on the valve until the wind drops.', v: VALVE } : !c.way ? { goal: 'Push the hatch to Unity open.', v: to('unity-hatch') } : !c.shut ? { goal: 'Go through and shut the hatch behind you.', v: this.handle } : null;
  }
  begin(at = '8.1') {
    const h = this.host; this.ch = new Chapter8(at); this.on = true; this.props.root.visible = true; this.angle = this.want = 0; this.rush = null; this.kick = 0; this.hold = false; this.sat ??= h.grade.quad.material.uniforms.uSat.value; this.gust = 0; this.grey = this.thin();
    this.shown = new Map(h.burst.root.children.map((o) => [o, o.visible])); for (const o of h.burst.root.children) o.visible = o.name === 'meridian-ring'; // everything else has gone through the walls
    this.kept ??= { rails: h.lab.o.rails.map((r) => r.a.y), boxes: h.lab.o.boxes }; for (const r of h.lab.o.rails) { r.a.y -= 200; r.b.y -= 200; } this.ring = obstacles(h.burst).boxes.slice(0, 16); this.made = 0; this.pierce(); this.place(); this.props.drift(0, 0);
    if (this.ch.open) { this.openLab(true); } this.drain(); this.mask(this.ch.breathing);
  }
  end() {
    const h = this.host; if (!this.on) return; this.on = false; this.ch = null; this.props.root.visible = this.maskModel.visible = false; for (const [o, v] of this.shown) o.visible = v; h.lab.o.rails.forEach((r, i) => { const d = this.kept.rails[i] - r.a.y; r.a.y += d; r.b.y += d; }); h.lab.o.boxes = this.kept.boxes; this.kept = null; this.pressure = null; h.grade.quad.material.uniforms.uSat.value = this.sat; this.mask(false); this.view.style.opacity = 0; if (h.body) h.body.act = null; h.player.locked = null; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null;
  }
  /** 0 to 1: how far the colour has gone out of things as the air thins. */
  thin() { const p = this.ch.pressure; return p > EQUAL + 0.02 ? 0 : clamp(0.35 + 0.65 * (EQUAL - p) / (EQUAL - THIN), 0, 1); }
  pierce() { const h = this.host, s = h.body?.solid; if (this.made || (h.body && !s)) return; this.made = this.props.pierce(s ? (o, d) => s.raycast(o, d, 6) : (o, d) => h.closed.raycast(o, d, 6)); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id) { const h = this.host; if (!this.ch.act(id, { west: h.player.pos.x < -4.95 })) return; if (id === 'pull') h.body?.use(V(-4.4, 0, 0.15)); if (id === 'seal') h.body?.use(this.handle.clone()); if (id === 'open') h.body?.use(V(4.5, 0, -0.42)); if (id === 'let') h.body?.use(INLET.clone().add(V(0.13, 0, 0))); this.drain(); }
  clip() { const h = this.host; h.ines.spare.traverse((o) => { const c = o.material?.isMeshBasicMaterial && o.material.map?.image; if (!c?.getContext) return; const g = c.getContext('2d'), s = Math.ceil(this.ch.air); g.fillStyle = '#050708'; g.fillRect(0, 0, 256, 118); g.fillStyle = '#69e58f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 104px "Segoe UI", system-ui, sans-serif'; g.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 128, 74); o.material.map.needsUpdate = true; }); h.ines.spare.visible = true; h.body?.use(h.ines.maskAt); h.audio.play('latch', h.ines.maskAt.toArray(), 0.4); }
  /** The Lab as it is now: the ring's hoop, and Unity's hatch while it is shut. */
  place() { const h = this.host, c = this.ch, boxes = [...this.ring, ...(c.way && !c.shut ? [] : [DOOR])]; h.lab.o.boxes = boxes; const all = [...h.pod.shell, ...boxes, ...h.bodies]; h.open = new StaticWorld(all); if (this.through) { h.world = h.open; h.floating.setBoxes(all); } }
  openLab(now = false) { const h = this.host; h.want = Math.PI / 2; this.through = now; if (now) { h.angle = Math.PI / 2; h.swing = 2; } this.place(); }
  mask(on) { this.masked = on; this.view.style.opacity = on ? 1 : 0; this.view.classList.toggle('on', on); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(8); else h.mission(e.mission, e.goal); if (e.mission === '8.2') h.sound('The hatch has shut itself'); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6500);
    if (e.type === 'mask') { this.wear = { t: 0, on: true }; a.play('rubber'); h.later(() => a.play('buckle', null, 0.5), 1.0); h.sound('Rubber, then his own breath'); }
    if (e.type === 'sealed') this.mask(true);
    if (e.type === 'open') { this.openLab(); a.play('hatch', [4.4, 0, 0], 1.2); }
    if (e.type === 'let') { this.rush = 0; a.play('wheel', INLET.toArray(), 0.9); a.once('rush-out', INLET.toArray(), 0.7); h.sound('Air roars into the Lab', INLET); }
    if (e.type === 'level') { this.mask(true); a.play('latch', [4.5, 0, -0.4], 0.8); h.sound('The roar dies away. The hatch is free', V(4.5, 0, 0)); }
    if (e.type === 'tick') a.once('tick-wall', null, this.ch.air < LATE ? 0.20 : 0.08, 'radio');
    if (e.type === 'fail') { a.once('in3', null, 0.4, 'radio'); }
    if (e.type === 'again') this.restart();
    if (e.type === 'wind') { this.kick = 1; a.once('blast-door', [-4.4, 0, 0], 0.35); h.sound('Wind roars into the Lab', V(-4.4, 0, 0)); }
    if (e.type === 'blown') { this.kick = 1; pl.locked = null; pl.rail = null; pl.vel.set(3.3, 0.22, 0.12); pl.spin.set(0.4, 0.9, 0.3); a.once('rush-out', null, 0.3); h.interaction.notify('Blown back. Hold on until the wind drops.', 4500); }
    if (e.type === 'calm') { a.play('thud', VALVE.toArray(), 0.5); h.sound('The wind drops. There is air'); pl.locked = null; pl.vel.set(0, 0, 0); h.interaction.toast.classList.remove('on'); }
    if (e.type === 'way') { this.want = 1; a.play('hatch', [-4.4, 0, 0], 1); h.later(() => this.on && this.place(), 0.9); }
    if (e.type === 'seal') { this.want = 0; this.place(); h.later(() => a.play('hatch', [-4.4, 0, 0], 1), 0.6); h.interaction.toast.classList.remove('on'); this.wear = { t: -0.9, on: false }; }
  }
  /** Out of air: back to the checkpoint, with the air back in Harmony if that is where it was. */
  restart() { const h = this.host, m = this.ch.mission; h.player.spawn(...START[m]); h.body?.settle(1); h.resetExposure(); this.rush = null; this.want = this.angle = 0; if (m === '8.1') { h.want = 0; h.angle = 0; this.through = false; h.pod.set(); } this.place(); h.player.locked = null; }

  update(dt) {
    if (!this.on) return; const h = this.host, c = this.ch, P = this.props, pl = h.player, cam = h.camera, eye = cam.position, a = h.audio, t = h.time; this.pierce();
    const at = c.mission === '8.2' && !c.free && (this.hold || pl.pos.distanceTo(STAND) < 0.9) ? h.interaction.task([VALVE], 0.12, c.wind === null ? c.turn : 1, h.settings.pressOnce) : null; this.hold = !!at?.held; const away = this.hold && !at.on && c.wind === null; // once the wind is up it is about hanging on, wherever he looks
    const push = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyC', 'Space'].some((k) => pl.keys.has(k)); this.effort += ((push || this.hold ? 1 : 0.25 + 0.5 * c.edge) - this.effort) * damp(0.8, dt); this.breath += dt * Math.PI / (1.5 - 0.6 * this.effort) * 0.62;
    if (!this.through && c.open && h.angle > 0.8) { this.through = true; this.place(); }
    c.update(dt, { work: push, speed: pl.vel.length(), near: pl.pos.x < -2.75, holding: this.hold && !away && pl.pos.distanceTo(STAND) < 0.9, away, west: pl.pos.x < -4.95 }); this.drain(); if (!this.on) return;
    this.pressure = c.mission === 'end' || c.even === null ? null : c.pressure; this.grey += (this.thin() - this.grey) * damp(c.wind !== null ? 1.6 : 1.1, dt); h.grade.quad.material.uniforms.uSat.value = this.sat * (1 - 0.72 * this.grey);

    // Harmony's air goes through the valve, and draws him and whatever is loose towards it
    if (this.rush !== null && c.down === null) { this.rush += dt; const k = c.level ? 0 : 1 - this.rush / 6; if (k > 0) { if (!pl.rail) pl.vel.addScaledVector(INLET.clone().add(V(0.7, 0.05, 0.35)).sub(pl.pos).clampLength(0, 1), 0.55 * k * dt); this.kick = Math.max(this.kick, 0.10 * k); if (!this.flung) { this.flung = true; h.floating.items.forEach((it, i) => { if (it.story && LOOSE.test(it.name)) h.floating.put(i, [pl.pos.x + 0.5 + 0.25 * (i % 3), 0.28 - 0.2 * (i % 4), 0.3 - 0.28 * (i % 3)], null, [-0.8 - 0.1 * (i % 3), -0.05, -0.18], [2, 3, 1]); }); } } else { this.rush = null; this.flung = false; } }

    // the Lab: still, holed, and dark but for the stars
    const inLab = eye.x < 6 && eye.x > -6; h.burst.root.visible = c.open && eye.x < 6.5 && eye.x > -5.6 || (c.mission === '8.1' && h.angle > 0.03) || h.warm; P.root.visible = eye.x < 6.6; this.gust += ((c.wind !== null && !c.free ? 1 - 0.75 * ease((c.wind - 5) / 2) : 0) - this.gust) * damp(c.wind !== null ? 5 : 1.4, dt); if (inLab) { P.drift(dt, this.gust); P.gale(dt, this.gust); }
    if (eye.x < 7) h.fire.intensity = 0; // it burned out long ago
    const w = lighting.uPower.value; w[h.zone('destiny')].set(0.0130, 0.0165, 0.0225); if (c.open && !c.free) w[h.zone('harmony')].multiplyScalar(1 - 0.5 * this.grey);
    this.angle += (this.want - this.angle) * damp(3.2, dt); P.hatch.rotation.y = Math.PI - 1.5 * this.angle; P.hatch.updateMatrixWorld(); this.handle.set(0, 0, -0.97).applyMatrix4(P.hatch.matrixWorld);
    P.wheel.rotation.z = -c.turn * 9; P.inletWheel.rotation.z = c.even === null ? 0 : -7 * ease(c.even / 1.1);
    this.view.style.setProperty('--e', c.edge.toFixed(3)); if (this.masked) { const k = c.air / AIR; this.needle.setAttribute('transform', `rotate(${((-2.2 + 4.4 * k) * 57.2958).toFixed(1)})`); const s = Math.ceil(c.air), txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (this.digits.textContent !== txt) this.digits.textContent = txt; this.view.classList.toggle('late', c.air < LATE); }

    this.valve(dt); this.wearing(dt); this.sounds(dt); this.kick *= Math.exp(-dt * 2.4); this.dark = c.down === null ? Math.max(0, (this.dark ?? 0) - dt * 1.2) : ease(c.down / 1.4);
    const amp = (0.022 * this.kick + 0.0065 * this.gust) * (h.settings.shake ?? 1); if (amp > 1e-5) { const n = (k) => Math.sin(t * (47 + 7 * k) + k * 2.1) * 0.6 + Math.sin(t * (29 + 11 * k) + k) * 0.4; cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(n(1) * amp, n(2) * amp, n(3) * amp * 0.8))); cam.updateMatrixWorld(); }
  }
  /** Right hand on the little wheel, left on the bar, and in the gale his body streams out behind him. */
  valve(dt) {
    const h = this.host, c = this.ch, b = h.body, pl = h.player, busy = this.hold && c.down === null && pl.pos.distanceTo(STAND) < 0.95;
    // as he is drawn in to the wheel the view turns with it, so what he was looking at stays under the cursor
    const aim = VALVE.clone().sub(h.camera.position).normalize(); if (busy && c.wind === null && this.aimed) pl.quat.premultiply(new THREE.Quaternion().setFromUnitVectors(this.aimed, aim)); this.aimed = busy && c.wind === null ? aim : null;
    if (busy) { const out = this.gust; pl.locked = STAND.clone().add(V(0.10 * out, 0.04 * out, 0)).toArray(); if (h.leads && c.wind !== null) pl.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(h.camera.position, V(-4.3, 0.0, -0.16), UP)), damp(2.2, dt));
      if (b) { const turn = Math.sin(c.turn * 18) * 0.55, qr = handFrame(V(0.93, 0.30, -0.12).normalize(), V(-0.30, 0.90, 0.30 + 0.4 * turn).normalize()), ql = handFrame(V(0.72, 0.05, 0.68).normalize(), V(-0.66, 0.05, 0.72).normalize()), qd = handFrame(V(0.93, 0.30, -0.12).normalize(), V(0.10, -0.60, -0.75 + 0.4 * turn).normalize()), qs = handFrame(V(0.93, 0.30, -0.12).normalize(), V(-0.10, -0.15 + 0.4 * turn, -0.98).normalize()), qu = handFrame(V(0.72, 0.05, 0.68).normalize(), V(0.66, 0.05, -0.72).normalize()), on = (at) => (q) => ({ q, p: at.clone().sub(PALM.clone().applyQuaternion(q)) }); this.R = b.easiest('R', [qr, qs, qd].map(on(VALVE.clone().add(V(0.012, -0.045, 0.03 * turn))))); this.L = b.easiest('L', [ql, qu].map(on(GRAB))); b.act = { R: () => this.R, L: () => this.L, gripR: RIM, gripL: FIST, bar: 'LR', close: true, low: 0.1 }; b.sit = out > 0.2 ? { q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05 * out, Math.PI / 2, 0, 'YXZ')), hip: 0.15, knee: 0.35 } : null; }
    } else if (this.busy) { pl.locked = null; if (b) b.act = b.sit = null; }
    this.busy = busy;
  }
  /** The mask comes up to his face, or away from it. */
  wearing(dt) {
    const s = this.wear, h = this.host, m = this.maskModel; if (!s) return; s.t += dt; if (s.t < 0) return; const cam = h.camera, b = h.body, L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), k = s.on ? ease((s.t - 0.35) / 1.2) : 1 - ease(s.t / 1.0);
    if (!s.on && this.masked) { this.mask(false); h.audio.play('rubber'); } const from = L(0.13, -0.24, -0.42), to = L(0, -0.01, -0.105); m.visible = s.on ? s.t > 0.1 && s.t < 1.7 : s.t < 2.1; m.position.copy(from).lerp(to, k).add(cam.position); if (!s.on && s.t > 1.4) m.position.add(L(0.12, -0.35, 0.1).multiplyScalar(ease((s.t - 1.4) / 0.6))); m.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75 * (1 - k), Math.PI * (s.on ? 0 : 0) + 0.5 * (1 - k), 0)));
    if (b) { const q = handFrame(L(0.55, -0.35, -0.75).normalize(), L(-0.45, 0.85, -0.25).normalize()); this.H = { p: m.position.clone().add(L(0.045, -0.085, -0.055)).sub(V(0, -0.045, -0.09).applyQuaternion(q)), q }; b.act = { R: () => this.H, grip: CUP, close: true }; }
    if (s.t > (s.on ? 1.75 : 2.1)) { this.wear = null; m.visible = false; if (b) b.act = null; }
  }
  sounds(dt) {
    const h = this.host, a = h.audio; if (!a.live || !h.loops) return; void dt; this.loops ??= { wind: a.loopAt('pass-air', [-4.2, 0, -0.3], 1.1, 'effects', 2.2), hiss: a.loopAt('sizzle', VALVE.toArray(), 0.5, 'radio', 0.6), leak: a.loopAt('gas-thin', [0.5, 0, 0], 0.30, 'effects', 2.5), inlet: a.loopAt('pass-air', INLET.toArray(), 0.9, 'effects', 1.4) };
    const q = this.ch; this.loops.leak?.level(q.open && !q.shut ? 0.35 : 0); this.loops.inlet?.level(q.even !== null && !q.level ? 1 - q.even / 6 : 0);
    this.loops.wind?.level(this.gust); this.loops.hiss?.level(this.hold && this.ch.wind === null ? 0.25 + 0.5 * this.ch.turn : 0);
  }
}
