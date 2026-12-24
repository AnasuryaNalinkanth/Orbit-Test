// Puts chapter 4 into the game: the shutters, the Earth too close and dark, three dead channels, and tying things down.
import * as THREE from 'three';
import { handFrame } from '../game/body.js';
import { Chapter4 } from './chapter4.js';
import { CONSOLE, CRANK, FRAMES } from './nodeProps.js';
import { Units } from './units.js';

const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const START = { 4.1: [[-7.2, 0.1, -2.6], [-7.2, -1.2, -4.5]], 4.2: [[-7.2, -2.05, -4.5], [-7.2, -2.46, -3.6]], 4.3: [[-7.2, 0.0, -4.3], [-7.2, 0.1, -6.5]], end: [[-7.2, 0.0, -4.4], [-7.2, 0.1, -6.5]] };
const FIST = { curl: { index: [0.9, 1.3, 0.8], middle: [0.95, 1.35, 0.8], ring: [1.0, 1.35, 0.8], pinky: [1.05, 1.3, 0.75], thumb: [0.55, 0.55, 0.5] } };
/** Coasts that make a good last view as the Sun goes: latitude, longitude. */
const COASTS = [[31, 31], [38, -9], [27, -81], [41, 15], [36, -121], [35, 139], [13, 79], [36, 23], [50, 0]];

const savedTied = () => { try { return JSON.parse(localStorage.getItem('story-tied')) ?? [0, 1, 2]; } catch { return [0, 1, 2]; } }, saveTied = (t) => { try { localStorage.setItem('story-tied', JSON.stringify(t)); } catch { /* not remembered */ } };

export class NodeHost {
  constructor(host, props) {
    this.host = host; this.props = props; this.on = false; this.unitAt = props.units.map(() => V()); this.crankAt = CRANK.clone(); this.angle = 0; const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && f(this.ch);
    this.items = [
      item({ id: 'crank', v: this.crankAt, label: 'Shutters', verb: 'wind open (hold)', act: () => this.use('wind'), on: at((c) => c.mission === '4.1' && c.open < 1) }),
      item({ id: 'orbit-low', v: props.screenAt, label: 'Orbit screen', verb: 'wake', act: () => this.use('wake'), on: at((c) => c.mission === '4.2' && !c.awake) }),
      ...props.channels.map((r, i) => item({ id: `radio${i + 1}`, v: r.at, label: `Radio channel ${i + 1}`, verb: 'call', act: () => this.use(`radio${i + 1}`), on: at((c) => c.canCall && !c.tried.includes(i + 1)) })),
      ...props.units.map((_, i) => item({ id: `unit${i}`, v: this.unitAt[i], label: 'Heavy unit', verb: 'take hold', unit: i, act: () => this.touch(i), on: at((c) => c.mission === '4.3' && this.units.list[i].loose && (!this.units.held || this.units.held.id === i)) })),
    ];
    for (const it of this.items) if (it.unit !== undefined) Object.defineProperty(it, 'verb', { get: () => this.verb(it.unit) }); // changes while he holds it
  }
  verb(i) { const u = this.units; return u?.held?.id !== i ? 'take hold' : u.frame() < 0 ? 'let go' : u.slow() ? 'strap it down' : 'let go (too fast to strap)'; }
  begin(at = '4.1') {
    this.ch = new Chapter4(at); if (at === 'end') this.ch.events.length = 0; this.on = true; this.units = new Units({ min: [-8.0, -0.78, -7.55], max: [-6.4, 0.78, -2.1] }, FRAMES.map((f) => f.p)); this.q = FRAMES.map((f) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), f.n * Math.PI / 2)); this.home = this.q.map((q) => q.clone()); if (at === 'end') this.recall(); else if (at !== '4.3') saveTied([]); this.lay(); this.wind = null; this.drain();
    if (at >= '4.2') at === '4.2' ? this.toCoast(60, 14) : this.toCoast(-40, -20); else this.placed = false;
  }
  /** Back at a later checkpoint: what was tied down in chapter 4 still is. */
  recall() { const tied = savedTied(); this.units.list.forEach((u, i) => { if (tied[i] !== undefined && tied[i] !== null) u.tied = tied[i]; }); this.units.shake(); this.units.list.forEach((u, i) => { if (u.loose) { u.p = [-7.4 + 0.2 * i, 0.2, -6.5 + 0.5 * i]; u.v = [0.02, 0, 0]; } else { u.p = this.units.homes[u.tied].slice(); this.q[i].copy(this.home[u.tied]); } }); }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch, u = this.units; if (!c || c.mission === 'end') return null;
    if (c.mission === '4.1') return c.open < 1 ? { goal: 'Wind the shutters open, down in the Cupola.', v: this.crankAt } : { goal: 'Look outside.', v: null };
    if (c.mission === '4.2') { const n = 3 - c.tried.length, call = n === 3 ? 'Call Houston. Try each channel.' : n ? `Call Houston. ${n} ${n > 1 ? 'channels' : 'channel'} left.` : 'Listen for an answer.'; if (!c.awake) return { goal: 'Check the orbit screen.', v: this.props.screenAt }; const r = c.canCall && this.items.find((i) => i.id === `radio${[1, 2, 3].find((n) => !c.tried.includes(n))}`); return r ? { goal: call, v: r.v } : c.told ? { goal: call, v: null } : null; }
    const p = this.host.player.pos, near = (l) => l.sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0], left = u.list.filter((b) => b.tied === null).length;
    if (!left) return { goal: 'Everything is tied down.', v: null }; const v = near(u.held ? FRAMES.filter((_, i) => !u.list.some((b) => b.tied === i)).map((f) => V(...f.p)) : u.list.filter((b) => b.tied === null).map((b) => V(...b.p)));
    return { goal: u.held ? `Bring it to the marked frame, slow down and press E. ${left} left.` : `Tie down the heavy units. ${left} left.`, v };
  }
  end() { this.on = false; this.ch = null; this.host.clock.sunHeight = null; this.units = null; this.props.setShutters(0); this.props.drawCount(null); this.wind = null; }
  use(id) { if (this.ch.act(id)) this.drain(); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  /** Over a coast that can be recognised in this many seconds, with the Sun at this height. */
  toCoast(seconds, sun) {
    const h = this.host, c = h.clock, from = c.t; let best = from, bd = 1e9; c.timeScale = 1; c.sunHeight = sun;
    for (let t = from; t < from + 9 * 5300; t += 15) { c.setTime(t); const o = c.out; for (const [la, lo] of COASTS) { const d = Math.hypot(o.subLat - la, (((o.subLon - lo + 540) % 360) - 180) * Math.cos(la / 57.3)); if (d < bd) { bd = d; best = t; } } }
    h.setTime(best - seconds); h.resetExposure(); this.placed = true;
  }
  touch(i) {
    const u = this.units, a = this.host.audio; if (u.held?.id !== i) { if (u.grab(u.list[i])) { a.play('grab'); this.sinceGrab = 0; } return; }
    const f = u.frame(); if (f >= 0 && u.slow()) { u.tie(f); saveTied(u.list.map((b) => b.tied)); this.host.interaction.hide(); this.release(); a.once('strap-1', FRAMES[f].p, 0.4); this.host.later(() => a.play('latch', V(...FRAMES[f].p)), 0.45); this.use('tie'); } else { u.drop(); this.release(); a.play('release'); }
  }
  stir() { const h = this.host, a = h.audio; this.units.shake(); this.props.units.forEach((_, i) => h.later(() => a.live && a.play('bump', V(...FRAMES[i].p)), 0.2 + i * 0.35)); h.sound('Something heavy has come loose', V(-7.2, 0, -5.5)); }
  release() { if (this.host.body) this.host.body.act = null; }
  event(e) {
    const h = this.host, a = h.audio;
    if (e.type === 'mission') {
      if (e.mission === 'end') { h.chapterDone(4); if (this.units.held) { this.units.drop(); this.release(); } } else h.mission(e.mission, e.goal);
      if (e.mission === '4.3' && !this.units.list.some((u) => u.loose)) this.stir();
    }
    if (e.type === 'stir') { this.stir(); const u = this.units.list[3]; u.p = [-7.78, -0.52, -4.5]; u.v = [0.30, 0.01, 0]; u.w = [0.1, 0.25, 0.2]; } // across the opening above him: seen in the glass
    if (e.type === 'goal') { h.ch.goalText = e.goal; h.showGoal(); }
    if (e.type === 'hint') h.interaction.notify(e.text, 7000);
    if (e.type === 'say') a.speak(e.text);
    if (e.type === 'click') a.once('ratchet', CRANK.toArray(), 0.22 + 0.05 * Math.sin(e.at * 90));
    if (e.type === 'opened') { a.play('latch', CRANK); this.release(); }
    if (e.type === 'wake') { a.play('click'); h.body?.use(this.props.screenAt); }
    if (e.type === 'call') { a.play('click'); h.body?.use(this.props.channels[e.n - 1].at); a.speak(e.text); h.later(() => h.sound(['Static', 'Static, thinner', 'Static, and nothing under it'][this.ch?.tried.length - 1] ?? 'Static', CONSOLE), 1.6); }
    if (e.type === 'dead') a.play('click');
  }

  update(dt) {
    const h = this.host, P = this.props; P.root.visible = h.active; if (!this.on) return; const c = this.ch, pl = h.player, eye = h.camera.position, near = eye.distanceTo(CRANK) < 1.15;
    if (!this.placed && eye.y < -0.9) this.toCoast(75, 18); // set while the shutters are still shut
    const holding = c.mission === '4.1' && c.open < 1 && near && h.interaction.task([this.crankAt], 0.14, c.open, h.settings.pressOnce).on; c.update(dt, { holding, atWindow: eye.y < -1.3 }); this.drain(); if (!this.on) return;
    // the crank turns with his hand on it
    const turn = c.mission === '4.1' && c.turning > 0 && c.open < 1; if (turn) this.angle += dt * 6.4; P.turnCrank(this.angle); P.crank.updateMatrixWorld(true); const k = P.knobAt(); this.crankAt.copy(CRANK); P.setShutters(ease(c.open));
    if (turn && h.body) { this.wind = { p: k, t: 0.5 }; } if (this.wind) { this.wind.t -= dt; const out = V(0, 0.55, 1).normalize(), q = handFrame(V(0.86, 0.30, 0.42).normalize(), V(-0.42, 0.35, -0.84).normalize()), p = k.clone().sub(V(0, -0.030, -0.085).applyQuaternion(q)); void out; h.body.act = { R: () => ({ p, q }), grip: FIST, low: 0.34 }; pl.vel.multiplyScalar(Math.exp(-dt * 3)); if (this.wind.t < 0) { this.wind = null; this.release(); } }
    // evening comes quickly, but never in a jump
    if (c.mission >= '4.2' && this.placed && h.active) { const k = h.clock; k.sunHeight = Math.max(k.sunHeight > -20 ? -20 : -45, k.sunHeight - dt * (c.awake && k.sunHeight > -20 ? 0.95 : k.sunHeight > 9 || k.sunHeight <= -20 ? 0.065 : 0)); }
    // the Cupola is small: with no key pressed he settles where he can reach the crank, the screen and the radio
    if (!turn && (c.mission <= '4.2' || (h.pass.on && h.pass.ch.counting && h.pass.ch.mission === '5.1')) && eye.y < -1.75 && !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyC'].some((q) => pl.keys.has(q))) pl.vel.addScaledVector(V(-7.2, -2.32, -4.56).sub(pl.pos).multiplyScalar(1.6).addScaledVector(pl.vel, -2.0), Math.min(dt, 0.05));
    const asleep = !c.awake, later = h.pass.on; if (!later) P.drawOrbit(asleep ? 'asleep' : c.mission === '4.2' ? 'awake' : 'contact', c.contact, asleep && h.time % 1.6 < 0.8); if (!later) P.drawCount(c.mission >= '4.3' ? c.contact : null);
    P.channels.forEach((r, i) => { const n = i + 1, live = c.calling?.n === n, done = c.tried.includes(n) && !live, ready = c.canCall && !done, b = live ? 1 : ready && h.time % 1 < 0.5 ? 1 : 0; r.lamp.material.color.setRGB(done ? 0.9 : 0.03 + 1.4 * b * (live ? 0.2 : 1), done ? 0.05 : 0.03 + (live ? 1.4 : 0.6) * b, 0.02); });
    const a = h.audio; if (a.live && h.loops) for (const n of [1, 2, 3]) { const key = `static${n}`; h.loops[key] ??= a.loopAt(`static-${n}`, CONSOLE.toArray(), 0.16, 'radio', 0.5); const on = c.calling?.n === n && c.calling.t > 1.7 && !(c.tried.length === 3 && c.calling.t > 5.2); h.loops[key]?.level(on ? 1 : 0); }
    this.move(dt);
  }

  /** The four units: carried by two hands, drifting, knocking. */
  move(dt) {
    const h = this.host, u = this.units, pl = h.player, cam = h.camera, L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), want = u.held ? L(0, -0.10, -0.62).add(cam.position) : null; this.sinceGrab = (this.sinceGrab ?? 9) + dt;
    if (!u.list.some((b) => b.loose || b.tied !== null)) { this.lay(); return; }
    const dock = want ? u.aim(want.toArray()) : null, f = dock ? FRAMES.findIndex((q) => q.p === dock) : -1; if (f >= 0) { const s = V(...dock).add(V(FRAMES[f].n * 0.80, 0.08, 0)).sub(pl.pos); pl.vel.addScaledVector(s.multiplyScalar(3.2).addScaledVector(pl.vel, -3.4), Math.min(dt, 0.05)); } // he braces in front of the frame
    const dev = { p: pl.pos.toArray(), v: pl.vel.toArray() }, n = Math.max(1, Math.ceil(dt * 90)); for (let i = 0; i < n; i++) u.step(dt / n, want && u.aim(want.toArray()), dev, h.pass.pull); pl.vel.fromArray(dev.v);
    for (const e of u.events.splice(0)) { if (e.dev > 0.40) h.pass.on && h.pass.hit('unit'); if (e.type === 'slip') { this.release(); h.audio.play('release'); } if (e.type === 'knock' && (this.quiet = this.quiet ?? {})[e.u.id] !== Math.floor(h.time * 4)) { this.quiet[e.u.id] = Math.floor(h.time * 4); h.audio.live && h.audio.play('bump', V(...e.u.p), clamp(0.4 + e.hard * 2.5, 0.4, 1.4)); } }
    u.list.forEach((b, i) => { // turn: freely, or towards the frame it is being brought to, or square to him
      const q = this.q[i]; if (b.tied !== null) { q.slerp(this.home[b.tied], 1 - Math.exp(-dt * 6)); return; } if (!b.loose) return; const w = V(...b.w), s = w.length(); if (s > 1e-5) q.premultiply(new THREE.Quaternion().setFromAxisAngle(w.divideScalar(s), s * dt)).normalize();
      if (b === u.held) { const f = u.frame(b), to = f >= 0 ? this.home[f] : new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.position, V(...b.p), L(0, 1, 0))); q.slerp(to, 1 - Math.exp(-dt * (f >= 0 ? 2.2 : 1.6))); }
    });
    this.lay(); if (u.held && h.body) this.carry(u.held);
  }
  lay() { const u = this.units, P = this.props; u.list.forEach((b, i) => { P.units[i].position.fromArray(b.p); P.units[i].quaternion.copy(this.q[i]); this.unitAt[i].fromArray(b.p); }); FRAMES.forEach((_, i) => { const full = u.list.some((b) => b.tied === i); P.tight[i].visible = full; P.loose[i].visible = !full; P.marks[i].material.color.setRGB(...(full ? [0.04, 0.9, 0.12] : u.free(i) && this.host.time % 1 < 0.6 ? [1.6, 0.62, 0.05] : [0.12, 0.05, 0.01])); }); }
  /** Both hands on its handles, whichever side of it is towards him. */
  carry(b) {
    const h = this.host, P = this.props, q = this.q[b.id], cam = h.camera, sides = [1, -1].map((s) => V(s * P.handle, 0, P.front).applyQuaternion(q).add(V(...b.p))), right = V(1, 0, 0).applyQuaternion(cam.quaternion), [R, L] = sides[0].dot(right) > sides[1].dot(right) ? sides : [sides[1], sides[0]], ahead = V(0, 0, -1).applyQuaternion(cam.quaternion), up = V(0, 1, 0).applyQuaternion(cam.quaternion);
    const hand = (p, e) => { const back = right.clone().multiplyScalar(e * 0.92).addScaledVector(up, 0.30).addScaledVector(ahead, -0.2).normalize(), qh = handFrame(back, ahead.clone().addScaledVector(up, 0.25).addScaledVector(right, -e * 0.25)); return { p: p.clone().sub(V(0, -0.030, -0.085).applyQuaternion(qh)), q: qh }; }, r = hand(R, 1), l = hand(L, -1); h.body.act = { R: () => r, L: () => l, grip: FIST };
  }
}
