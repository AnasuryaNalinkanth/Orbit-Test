// Puts chapter 7 into the game: the escape pod, the undocking that fails, and the nine seconds it recorded. Rules: chapter7.js.
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { handFrame } from '../game/body.js';
import { StaticWorld } from '../sim/physics.js';
import { BAD, Chapter7, HOOKS, LINES, REPLAY } from './chapter7.js';
import { CONSOLE, DOOR, MOUTH, SEAT, SIDE } from './podProps.js';

const V = (...a) => new THREE.Vector3(...a), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, OPEN = -1.52;
export const START = { 7.1: [[6.4, 0.1, 0], [10, 0, 0]], 7.2: [SEAT.toArray(), [14.8, 0.02, -0.31]] };
const POINT = { curl: { index: [0.10, 0.12, 0.08], middle: [1.15, 1.25, 0.7], ring: [1.25, 1.3, 0.75], pinky: [1.3, 1.3, 0.75], thumb: [0.75, 0.6, 0.5] } }, TIP = V(-0.030, -0.004, -0.180);
const mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class PodHost {
  constructor(host, props, hatch) {
    this.host = host; this.props = props; this.hatch = hatch; this.on = this.open = false; this.angle = OPEN; this.kick = 0; props.root.visible = false; this.handle = V();
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && !host.gap?.on && f(this.ch), P = props;
    this.items = [
      item({ id: 'pod-door', v: this.handle, label: 'Pod hatch', act: () => this.use('door'), on: at((c) => host.player.pos.x > 13.2 && !c.seated && (c.mission === '7.1' ? !c.shut : c.bent)) }),
      item({ id: 'pod-seat', v: V(15.55, -0.15, SEAT.z), label: 'Seat', verb: 'strap in', act: () => this.use('sit'), on: at((c) => c.mission === '7.1' && c.shut && !c.seated) }),
      item({ id: 'pod-straps', v: V(15.24, -0.46, SEAT.z), label: 'Straps', verb: 'undo', act: () => this.use('stand'), on: at((c) => c.seated && c.bent) }),
      item({ id: 'undock', v: P.undock.at, label: 'UNDOCK', verb: 'press', act: () => this.use('undock'), on: at((c) => c.mission === '7.1' && c.seated && c.run === null && c.told === null) }),
      item({ id: 'hook7', v: P.face[BAD], label: 'Hook 7', verb: 'press', act: () => this.use('red'), on: at((c) => c.mission === '7.2' && c.replay === null) }),
      item({ id: 'pod-side', v: P.leverAt, label: 'Side hatch', verb: 'unlatch', act: () => this.use('side'), on: at((c) => c.bent && !c.seated && c.side === null) }),
    ];
    Object.defineProperty(this.items[0], 'verb', { get: () => (this.ch?.shut ? 'open it' : 'pull it shut') });
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch, I = this.items; if (!c || c.mission === 'end' || this.host.gap?.on) return null; if (c.bent) return c.side !== null ? null : c.seated ? { goal: 'Undo the straps.', v: I[2].v } : { goal: 'Open the side hatch, overhead.', v: I[5].v };
    if (c.mission === '7.2') return c.replay === null ? { goal: 'Press the red light, hook 7.', v: I[4].v } : null; if (!c.shut) return this.host.player.pos.x > 13.2 ? { goal: 'Pull the pod’s hatch shut.', v: this.handle } : { goal: 'Get to the escape pod.', v: this.handle }; return !c.seated ? { goal: 'Strap in.', v: I[1].v } : c.run === null && c.told === null ? { goal: 'Press UNDOCK.', v: I[3].v } : null;
  }
  /** The way into the pod is open from the moment it has power. */
  unlock() { const h = this.host; if (this.open) return; this.open = true; this.props.root.visible = true; this.hatch.visible = false; this.kick = 0; h.player.rails.push(...this.props.rails); this.world(); }
  world() { const h = this.host, base = h.colliders.filter((c) => !(Math.abs(c.c[0] - 11.95) < 0.01 && Math.abs(c.c[1]) < 0.01 && Math.abs(c.c[2]) < 0.01)); this.shell = [...base, ...this.props.boxes]; this.free = new StaticWorld([...this.shell, h.doorBox]); this.sealed = new StaticWorld([...this.shell, h.doorBox, this.props.doorBox]); this.set(); }
  set() { const h = this.host, shut = this.ch?.shut; h.world = shut ? this.sealed : this.free; h.floating.setBoxes([...this.shell, h.doorBox, ...(shut ? [this.props.doorBox] : [])]); }
  begin(at = '7.1') { this.unlock(); this.ch = new Chapter7(at, this.host.ch.call); this.on = true; this.angle = this.ch.shut ? 0 : OPEN; this.lean = this.kick = 0; this.press = null; this.chime = 1.5; this.rings = 0; this.set(); if (at === 'end') this.ch.events.length = 0; if (this.ch.seated) this.sit(true); this.drain(); }
  end() { const h = this.host; this.on = false; this.ch = null; if (!this.open) return; this.open = false; this.props.root.visible = false; this.hatch.visible = true; if (h.body) h.body.sit = h.body.act = null; h.player.locked = null; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null; }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(id) { const c = this.ch; if (!c.act(id)) return; const P = this.props; if (id === 'undock') this.press = { t: 0, at: P.undock.at }; if (id === 'red') this.press = { t: 0, at: P.face[BAD] }; if (id === 'side') this.pull = { t: 0 }; if (id === 'door') this.host.body?.use(this.handle.clone()); this.drain(); }
  sit(on) { const h = this.host; this.props.loose.visible = !on; this.props.done.visible = on; if (h.body) h.body.sit = on ? { q: new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2), hip: 1.42, knee: 1.36 } : null; if (!on) { h.player.locked = null; h.player.vel.set(-0.10, 0.22, 0); } this.settle = on ? 0 : null; }
  event(e) {
    const h = this.host, a = h.audio, P = this.props;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(7); else h.mission(e.mission, e.goal); }
    if (e.type === 'goal') { h.ch.goalText = e.goal; h.showGoal(); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6000);
    if (e.type === 'shut' || e.type === 'open') { this.set(); h.interaction.toast.classList.remove('on'); h.later(() => a.play('hatch', [MOUTH, 0, 0], 0.9), e.type === 'shut' ? 0.55 : 0); }
    if (e.type === 'sit') { this.sit(true); a.play('webbing', null, 0.9); h.later(() => a.play('buckle'), 0.7); h.interaction.toast.classList.remove('on'); }
    if (e.type === 'stand') { this.sit(false); a.play('buckle'); a.play('cloth', null, 1.4); }
    if (e.type === 'undock') { h.later(() => a.play('toggle', P.undock.at.toArray(), 1.2), 0.32); this.motor = a.once('hooks', CONSOLE.toArray(), 0.35); }
    if (e.type === 'light') a.once('tick-wall', P.face[e.i].toArray(), 0.22);
    if (e.type === 'stall') { this.motor?.stop(); a.once('buzz', CONSOLE.toArray(), 0.35); this.kick = e.n === 2 ? 0.8 : 0.45; a.once(`groan-${e.n + 1}`, [13.4, 0, 0], 0.5); h.sound(e.n === 2 ? 'The same groan. One hook is holding' : 'A motor stalls', V(13.4, 0, 0)); }
    if (e.type === 'seven') a.speak('Seven.');
    if (e.type === 'replay') { h.later(() => a.play('button', P.face[BAD].toArray()), 0.3); a.dip(0.35); this.room = a.loopAt('tape-room', P.screen.at.toArray(), 0.5, 'radio'); this.room?.level(1); }
    if (e.type === 'line') a.tape(e.who, e.text, P.screen.at.toArray(), 120);
    if (e.type === 'crash') { this.room?.stop(); a.once('crash', P.screen.at.toArray(), 0.8, 'radio'); h.sound('Everything on board hits a wall'); this.kick = 0.25; }
    if (e.type === 'bent') { a.dip(1); a.once('buzz', CONSOLE.toArray(), 0.2); }
    if (e.type === 'side') h.later(() => a.play('pry', SIDE.toArray(), 1), 0.55);
    if (e.type === 'unlatched') { P.sideLamp.material.color.setRGB(0.1, 1.6, 0.35); a.speak('Don’t go anywhere.'); }
  }
  paint() {
    if (this.host.homeward?.on) return this.host.homeward.paint(this.props);
    const c = this.ch, P = this.props, F = P.F, left = this.host.pass.ch?.left ?? 0, s = c?.screen ?? 'call', call = c?.call ?? this.host.ch.call, pulse = Math.floor(this.host.time * 4);
    const head = (g, t, col = '#c9d3de') => { g.fillStyle = '#141b24'; g.fillRect(0, 0, 1024, 84); g.fillStyle = col; g.font = F(38, 600); g.fillText(t, 36, 44); g.textAlign = 'right'; g.fillStyle = '#ff9d3c'; g.font = F(38, 700); g.fillText(mm(Math.ceil(left)), 988, 44); g.textAlign = 'left'; };
    P.draw(`${s}${Math.ceil(left)}${s === 'call' ? pulse + call : s === 'replay' || s === 'crash' ? Math.floor((c.replay ?? 0) * 12) : ''}`, (g) => {
      if (s === 'call') { head(g, 'POD: POWER ON'); g.fillStyle = '#11202b'; g.fillRect(0, 84, 1024, 492); g.strokeStyle = `rgba(122, 205, 180, ${0.2 + 0.3 * (0.5 + 0.5 * Math.sin(pulse * 0.7))})`; g.lineWidth = 6; g.beginPath(); g.arc(512, 228, 96, 0, 7); g.stroke(); g.fillStyle = '#2f7f6d'; g.beginPath(); g.arc(512, 228, 82, 0, 7); g.fill(); g.fillStyle = '#eafff8'; g.textAlign = 'center'; g.font = F(86, 600); g.fillText('N', 512, 233); g.font = F(48, 600); g.fillText('WAITING FOR NADIA TO JOIN', 512, 402); g.font = F(36); g.fillStyle = '#9fc7bd'; g.fillText(call === 'joined' ? '1 PERSON IN CALL' : 'Family call', 512, 476); g.textAlign = 'left'; }
      if (s === 'failed') { head(g, 'UNDOCK'); g.fillStyle = '#ff5a3c'; g.font = F(92, 700); g.fillText('NOT RELEASED', 36, 210); g.fillStyle = '#c9d3de'; g.font = F(52); g.fillText('11 of 12 hooks open', 36, 330); g.fillStyle = '#8a96a3'; g.font = F(40); g.fillText('Press the red light for its history', 36, 430); }
      if (s === 'replay' || s === 'crash') { const t = Math.min(c.replay, REPLAY + 0.4); head(g, 'HOOK 7: REPLAY'); g.fillStyle = '#eef6f6'; g.font = F(120, 700); g.fillText(`${Math.min(REPLAY, t).toFixed(1)} S`, 36, 200); g.fillStyle = '#22313a'; g.fillRect(36, 400, 952, 3); // the sound as it was recorded
        for (let i = 0; i < 190 * Math.min(1, t / (REPLAY + 0.4)); i++) { const u = i / 190 * (REPLAY + 0.4), say = LINES.some(([a, , w], k) => u > a && u < Math.min(a + w.length * 0.068, (LINES[k + 1]?.[0] ?? REPLAY - 0.8) - 0.1)), v = u > REPLAY ? 130 : say ? 16 + 46 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.61 + 1)) : 3 + 2 * Math.abs(Math.sin(i * 2.3)); g.fillStyle = u > REPLAY ? '#ff5a3c' : '#7accb4'; g.fillRect(36 + i * 5, 401 - v, 3, v * 2); } }
      if (s === 'bent') { head(g, 'HOOK 7'); g.fillStyle = '#ff5a3c'; g.font = F(104, 700); g.fillText('HOOK 7 BENT', 36, 226); g.fillStyle = '#eef6f6'; g.font = F(56, 600); g.fillText('MANUAL RELEASE:', 36, 366); g.fillStyle = '#ff9d3c'; g.font = F(92, 700); g.fillText('OUTSIDE', 36, 468); }
    });
  }

  update(dt) {
    if (!this.open) return; const h = this.host, c = this.ch, P = this.props, pl = h.player, cam = h.camera, a = h.audio, eye = cam.position, t = h.time, inside = eye.x > 12.2; P.root.visible = eye.x > -3; if (!P.root.visible) return;
    if (this.on) { c.update(dt, { inside: pl.pos.x > 14.1 }); this.drain(); if (!this.on) return; }
    const want = c?.shut || h.gap?.on ? 0 : OPEN; this.angle += (want - this.angle) * damp(3.4, dt); P.door.rotation.y = this.angle; P.door.updateMatrixWorld(); this.handle.set(0.06, 0, -0.91).applyMatrix4(P.door.matrixWorld);
    this.paint(); const blink = (t * 1.6) % 1 < 0.55; for (let i = 0; i < HOOKS; i++) { const s = c?.light(i) ?? 'off'; if (s === 'green') P.colour(i, 0.03, 0.62, 0.12); else if (s === 'steady') P.colour(i, 0.95, 0.012, 0.006); else if (s === 'red') P.colour(i, blink ? 1.0 : 0.09, blink ? 0.012 : 0.004, 0.003); else P.colour(i, 0.035, 0.04, 0.045); }
    P.lever.quaternion.copy(P.lever.userData.rest).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -1.5 * ease(c?.lever ?? 0)));

    // cabin lamps: cool and even, the first good light since he woke
    const glow = 0.94 + 0.06 * Math.sin(t * 2.1) * Math.sin(t * 0.7); for (const m of P.lamps) m.material.color.setRGB(1.9 * glow, 2.0 * glow, 2.1 * glow);
    const near = ease((eye.x - 10.6) / 2.6), z = lighting.uPower.value[h.zone('harmony')]; z.lerp(V(0.15, 0.158, 0.17), near); if (eye.x > 7) { h.fire.position.set(14.75, 0.66, 0.0); h.fire.color.setRGB(0.86, 0.93, 1.0); h.fire.distance = 9; h.fire.intensity = 1.5 * glow; }
    if (!inside || !this.on) return this.sounds(dt);

    if (c.seated) { // settles into the seat; leans towards what he presses
      this.settle += dt; const lean = this.press ? Math.sin(Math.PI * clamp(this.press.t / 1.1, 0, 1)) : 0; pl.locked = SEAT.clone().add(V(-0.10 * lean, -0.03 * lean, 0)).toArray(); if (this.settle < 1.6 && h.leads) pl.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(SEAT, V(14.6, 0.0, -0.31), UP)), damp(3.2, dt));
    }
    if (h.leads && c.replay !== null && c.replay < REPLAY + 1.5) pl.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, P.face[BAD].clone().add(V(0, 0.09, 0)), UP)), damp(0.5, dt));
    this.hands(dt); this.kick *= Math.exp(-dt * 2.6); const amp = 0.010 * this.kick * (h.settings.shake ?? 1); if (amp > 1e-5) { const n = (k) => Math.sin(t * (53 + 7 * k) + k * 2.1); cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(n(1) * amp, n(2) * amp, n(3) * amp * 0.6))); cam.updateMatrixWorld(); }
    this.sounds(dt);
  }
  /** One finger on a button; a whole hand on the lever overhead. */
  hands(dt) {
    const h = this.host, b = h.body, P = this.props, cam = h.camera, L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion);
    if (this.ch.seated && b) { const rest = (s) => () => ({ p: V(15.27, -0.60, SEAT.z - s * 0.13), q: handFrame(V(-0.12, 0.99, 0).normalize(), V(-0.99, -0.12, s * 0.12).normalize()) }); b.act = { L: rest(-1), R: rest(1), low: 0.1 }; } else if (b && !this.press && !this.pull) b.act = null; // hands on his thighs, clear of the lights
    if (this.press) { const s = this.press; s.t += dt; const k = ease(s.t / 0.32) * (1 - ease((s.t - 0.55) / 0.45)), into = 0.012 * ease((s.t - 0.24) / 0.08) * (1 - ease((s.t - 0.5) / 0.1)); if (b) { const q = handFrame(V(-0.35, 0.92, -0.05).normalize(), V(-0.90, -0.40, 0.12).normalize()), goal = s.at.clone().addScaledVector(P.undock.push, into - 0.004).sub(TIP.clone().applyQuaternion(q)); this.R = { p: L(0.22, -0.40, -0.18).add(cam.position).lerp(goal, k), q }; b.act = { ...b.act, R: () => this.R, gripR: POINT, close: true }; } if (s.at === P.undock.at) P.undock.cap.position.addScaledVector(P.undock.push, 0).copy((P.undock.rest ??= P.undock.cap.position.clone())).addScaledVector(P.undock.push, into * 0.7); if (s.t > 1.1) this.press = null; }
    if (this.pull) { const s = this.pull; s.t += dt; h.player.locked = s.t < 1.75 ? P.leverAt.clone().add(V(0.30, -0.50, -0.16)).toArray() : null; if (h.leads) h.player.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.position, P.leverAt, UP.clone().applyQuaternion(cam.quaternion))), damp(3, dt)); const end = V(0.165, 0, 0.022).applyMatrix4(P.lever.matrixWorld), k = ease(s.t / 0.35) * (1 - ease((s.t - 1.35) / 0.4)); if (b) { const q = handFrame(V(0.2, -0.25, -1).normalize(), V(-0.25, 0.96, 0).normalize()), at = end.sub(V(-0.004, -0.045, -0.095).applyQuaternion(q)); this.R = { p: L(0.22, -0.40, -0.18).add(cam.position).lerp(at, k), q }; b.act = { R: () => this.R, grip: { curl: { index: [0.9, 1.0, 0.6], middle: [0.95, 1.0, 0.6], ring: [1.0, 1.0, 0.6], pinky: [1.0, 1.0, 0.6], thumb: [0.6, 0.5, 0.4] } }, close: true, low: 0.2 }; } h.player.vel.multiplyScalar(Math.exp(-dt * 5)); if (s.t > 1.8) { this.pull = null; if (b) b.act = null; } }
  }
  sounds(dt) {
    const h = this.host, a = h.audio, c = this.ch; if (!a.live || !h.loops) return; this.loops ??= { fan: a.loopAt('voice-cupola', [15.9, 0.8, 0.6], 1.6, 'ambience', 0.6) }; this.loops.fan?.level(1);
    if (this.on && c.call === 'snoozed' && c.screen === 'call' && c.run === null && (this.chime -= dt) < 0) { this.chime = 8; a.once('call', this.props.screen.at.toArray(), 0.12, 'alarms'); if (this.rings++ < 2) h.sound('The same two cheerful notes', this.props.screen.at); }
  }
}
