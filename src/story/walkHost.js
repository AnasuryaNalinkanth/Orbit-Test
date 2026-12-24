// Puts chapter 10 into the game: the climb along the outside, the line, dusk, the burning front edge. Rules: chapter10.js.
import * as THREE from 'three';
import { tetherLimit } from '../sim/tether.js';
import { Chapter10, LAST, LINE, STARTS, FLOOR, TEAR } from './chapter10.js';
import { GONE, HOLDS, N, PLACES, on as onHull } from './walkProps.js';

const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const START = { '10.1': [[-7.25, 0.05, 6.55], [-7.0, 0.35, 9.5]] };
const HIGH = 21, LOWEST = 3, SET = -18; // how high the Sun stands behind the station when he comes out, when he reaches the tear, and after it has gone (degrees from level; from this height the horizon lies 14 below)
const top = (r) => r.n[2] > 0.9 && r.n[1] > 0.2 && r.b[0] > GONE[0] && r.a[0] < GONE[1];
// where he waits when he is put back: beside the first rail of each stretch
const BACK = [[[-7.2, 0.1, 6.6], [-7, 0.4, 9]], [onHull(-2.75, 0.05, 2.75).toArray(), onHull(0, 0, 2.5).toArray()], [onHull(4.75, 0.05, 2.9).toArray(), onHull(8, 0, 2.6).toArray()]];

export class WalkHost {
  constructor(host, props) {
    this.host = host; this.props = props; this.on = false; this.kick = 0; this.sun = HIGH; this.dark = 0;
    const line = (i) => { const it = { kind: 'story', id: `place-${i}`, v: PLACES[i][0], label: 'Safety line', act: () => this.use(i), on: () => this.on && !this.host.gap?.on && this.ch.done === null && (i === 0 || this.host.outside()) && !!this.ch.line.can(i) }; it.reach = 2.2; Object.defineProperty(it, 'verb', { get: () => ({ hook: 'hook on', loose: 'let go of the line' })[this.ch?.line.can(i)] ?? '' }); return it; };
    this.items = PLACES.map((_, i) => line(i));
  }
  begin(at = '10.1') {
    const h = this.host, G = h.glove; this.ch = new Chapter10(at); if (at === 'end') this.ch.events.length = 0; this.on = true; this.kick = 0; h.spacewalk.power = 2.4; this.sun = at === '10.1' ? HIGH : SET; this.quake = 0; G.walking = true; this.ch.time = 0; this.ready = false; this.was = h.outside();
    for (const o of [...G.lines.map((l) => l.cord.mesh), ...G.props.hooks]) this.props.root.add(o); this.rails(true); this.drain(); for (const l of G.lines) l.rope.fresh = true; h.pass.ch.left = Math.max(FLOOR, h.pass.ch.left);
  }
  end() {
    const h = this.host, G = h.glove; this.props.tear(false); this.props.update(0, 0, h.camera.position); if (!this.on) return; this.on = false; this.ch = null; this.dark = 0; h.spacewalk.power = 9; G.walking = false; this.rails(false); this.hum?.level(0); h.player.eyeOffset.set(0, 0, 0); for (const p of this.props.parts) { p.t = null; p.g.visible = false; }
    for (const o of [...G.lines.map((l) => l.cord.mesh), ...G.props.hooks]) { o.visible = false; G.props.root.add(o); } for (const l of G.lines) l.cord.mesh.material = G.props.cord; if (h.outside()) h.setEva(false); h.spacewalk.lampOn = false;
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch; if (!c || c.mission === 'end' || c.done !== null) return null; const L = c.line, at = (i) => PLACES[Math.min(LAST, i)][0];
    if (!L.on.length) return { goal: 'Climb across the torn hull and hook on.', v: at(TEAR + 1) }; if (L.on.length === 1 && L.at === TEAR) return { goal: 'Let go of the line. It is too short to cross.', v: at(TEAR) };
    return { goal: L.at === 0 ? 'Go out and hook on to the first ring.' : L.at <= TEAR && L.on[0] < TEAR ? `Climb from ring to ring. ${L.at} of ${LAST} done.` : `Follow the rings to the pod. ${L.at} of ${LAST} done.`, v: at(L.at + 1) };
  }
  /** Asked for once, from chapter 9 on. */
  warm() { if (this.warmed) return; this.warmed = true; this.host.warmOutside(); } // main.js already does this while loading
  /** The hull is torn and some of its rails are gone, but only in the story. */
  rails(on) { const h = this.host, S = h.station; S.whole ??= S.evaRails; this.props.tear(on); const left = S.tearRails(on ? top : null); S.evaRails = on ? [...left, ...HOLDS] : S.whole; if (h.outside()) h.player.setRails(S.evaRails); }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  use(i) { if (!this.ch.act('line', { i })) return; if (PLACES[i][0].distanceTo(this.host.camera.position) < 1.8) this.host.body?.use(PLACES[i][0].clone()); this.drain(); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player, L = h.glove.lines, say = (t, ms = 6000) => h.interaction.notify(t, ms);
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(10); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') say(e.text, 7000);
    if (e.type === 'hooked') { a.play('hook'); h.interaction.toast.classList.remove('on'); } if (e.type === 'freed') { a.play('click'); h.interaction.toast.classList.remove('on'); }
    if (e.type === 'loose') a.play('click'); if (['hooked', 'freed', 'loose'].includes(e.type)) for (const l of L) l.rope.fresh = true;
    if (e.type === 'dusk') { h.spacewalk.lampOn = false; h.sound('The Sun is gone'); }
    if (e.type === 'glow') h.later(() => { if (this.on) { h.spacewalk.lampOn = true; a.play('click'); } }, 1.2);
    if (e.type === 'tremble') this.quake = 0.001;
    if (e.type === 'jolt') { this.quake = 0; this.kick = 1; a.play('bump'); a.play('wing', null, 0.25); this.shed(e.n); if (pl.rail) pl.vel.add(V(-0.25, 0.1, 0)); }
    if (e.type === 'thrown') { pl.vel.add(V(-0.9, 0.95, 0.75)); pl.spin.add(V(0.5, 0.3, -0.7)); this.reel = 6; say('Hold the right mouse button to pull yourself in along the line.', 6000); }
    if (e.type === 'scorched') { a.play('bump'); this.kick = Math.max(this.kick, 0.35); pl.rail = null; const near = PLACES[this.ch.line.last][0]; pl.vel.copy(near.clone().sub(pl.pos).setLength(1.1)); pl.spin.multiplyScalar(0.3); }
    if (e.type === 'lost') this.back(e.stretch);
  }
  /** Fade, and he is at the start of this stretch again with his line hooked on. */
  back(n) {
    const h = this.host, pl = h.player, f = h.spacewalk.fade; f.classList.add('on'); h.later(() => { if (!this.on) return; const [p, look] = BACK[n], q = h.camera.clone(); q.position.set(...p); q.up.set(0, 1, 0); q.lookAt(...look); pl.pos.set(...p); pl.quat.copy(q.quaternion); pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); pl.rail = null; h.setEva(n > 0); for (const l of h.glove.lines) l.rope.fresh = true; }, 0.55);
    h.later(() => { f.classList.remove('on'); h.interaction.notify('Keep the line hooked on, or one hand on something.', 5000); }, 1.5); h.pass.ch.left = Math.max(FLOOR, h.pass.ch.left - 20);
  }
  /** Out of the station's shadow in the stream of hot air: past the Lab and round the far side, or too far from the hull. */
  exposed() { const p = this.host.player.pos, r = Math.hypot(p.y, p.z); return p.x > 5 && (r > 3.6 || r > 1.5 && (p.y * N.y + p.z * N.z) / r < 0.25); }
  /** Something at the front comes off and slides back past him, in silence. */
  shed(n) { const h = this.host, p = this.props.parts[n % this.props.parts.length], s = n % 2 ? 1 : -1, x = h.player.pos.x; p.t = 0; p.from = onHull(Math.max(13.4, x + 4.5), s * (0.75 + 0.2 * (n % 3)), 2.35); p.v = V(-1.6, 0.05, 0.03); p.w = V(0.7 * s, 1.1, 0.5 + 0.3 * (n % 3)); p.g.visible = true; p.g.position.copy(p.from); }

  update(dt) {
    const h = this.host; if (!this.on) return; const c = this.ch, pl = h.player, eye = h.camera.position, out = pl.eva, G = h.glove;
    // the Sun goes down along the way, mostly while he crosses the tear
    const want = c.mission === 'end' || c.dusk !== null ? SET : c.line.last > 4 ? SET : HIGH - (HIGH - LOWEST) * ease(Math.max(c.along * 2.25, (eye.x + 5) / 3.5)), rate = want === SET ? 1.7 : 0.9; this.sun += clamp(want - this.sun, -rate * dt, rate * dt); h.clock.sunHeight = this.sun;
    if (out && c.stretch === 2 && c.done === null && !pl.rail) pl.vel.x += 0.10 * c.glow * dt; // the station is being slowed, he is not
    c.update(dt, { hot: out && this.exposed(), grip: !!pl.rail, away: out ? Math.hypot(pl.pos.y, pl.pos.z) - 2.3 : 0, out, dark: this.sun < -8 && h.clock.out.sunVisible < 0.03 }); this.drain(); if (!this.on) return;
    if (c.mission !== 'end') h.pass.ch.left = Math.max(FLOOR, h.pass.ch.left); if (out && !this.was) pl.vel.clampLength(0, 0.4); this.was = out; // he slows himself on the hatch's rim as he comes out
    if (out) { for (const o of [h.labProps.root, h.burst.root, h.unityProps.root, h.mei?.group, h.ines.group, h.nodeProps.root]) if (o) o.visible = false; if (h.pass.props.root.visible && !h.pass.ch?.live) h.pass.props.root.visible = false; }
    if (c.hot > 0) { if ((this.beep = (this.beep ?? 0) - dt) <= 0) { this.beep = 0.42; h.audio.play('suitbeep'); } this.lamp ??= h.spacewalk.lampOn; h.spacewalk.lampOn = Math.sin(h.time * 15) > 0; } else if (this.lamp != null) { h.spacewalk.lampOn = this.lamp; this.lamp = null; }
    this.line(dt); this.shaking(dt); this.falling(dt); this.props.root.visible = true; this.props.update(h.time, out ? c.glow : 0, eye); if (c.time < 0.5) { this.props.glow.visible = true; for (const p of this.props.parts.slice(0, 4)) p.g.visible = true; } else if (!this.ready) { this.ready = true; for (const p of this.props.parts) if (p.t === null) p.g.visible = false; } // drawn once unseen, so nothing stalls later
  }
  /** The line from his waist to where it is hooked: it holds him, and he can pull himself in along it. */
  line(dt) {
    const h = this.host, c = this.ch, G = h.glove, pl = h.player, on = c.line.on, mat = pl.eva ? G.props.cordOut : G.props.cord; for (const l of G.lines) l.cord.mesh.material = mat; G.string(on, PLACES.map((p) => p[0]), dt, LINE);
    if (!on.length) return; const a = PLACES[on[0]][0], jerk = tetherLimit(pl.pos, pl.vel, a.toArray(), LINE); if (jerk > 0.25) h.audio.play('bump');
    const d = a.clone().sub(pl.pos), far = d.length(), pull = (pl.mouse.right || pl.keys.has('KeyF')) && !pl.rail && far > 0.9 && (pl.reach ?? 9) > 1.0; if (pull) { pl.vel.lerp(d.multiplyScalar(0.8 / far), damp(1.4, dt)); pl.spin.multiplyScalar(Math.exp(-dt * 2)); if ((this.haul = (this.haul ?? 0) + dt) > 0.7) { this.haul = 0; h.audio.play('hands'); } }
  }
  /** What comes up through the rail: a faint tremble that grows, then a jolt. In the vacuum it is felt, not heard. */
  shaking(dt) {
    const h = this.host, c = this.ch, pl = h.player, t = h.time, hold = pl.rail ? 1 : 0.15; if (this.quake > 0) this.quake = Math.min(1, this.quake + dt / 1.7); this.kick *= Math.exp(-dt * 3.2);
    const s = hold * (0.0011 * c.glow + 0.0050 * this.quake ** 2) + 0.030 * this.kick * (pl.rail ? 1 : 0.2); pl.eyeOffset.set(Math.sin(t * 61) + 0.6 * Math.sin(t * 97 + 1), Math.sin(t * 73 + 2) + 0.6 * Math.sin(t * 113), Math.sin(t * 53 + 4)).multiplyScalar(s * 0.6);
    if (h.audio.live) { this.hum ??= h.audio.loopAt('pass-hum', [0, 0, 0], 0.5, 'effects', 400); this.hum?.rate(0.55 + 0.25 * this.quake); this.hum?.level(hold * (0.10 * c.glow + 0.5 * this.quake ** 1.5 + 0.7 * this.kick)); }
  }
  falling(dt) { for (const p of this.props.parts) { if (p.t === null) continue; p.t += dt; p.v.x -= 1.5 * dt; p.g.position.addScaledVector(p.v, dt); p.g.rotation.x += p.w.x * dt; p.g.rotation.y += p.w.y * dt; p.g.rotation.z += p.w.z * dt; if (p.t > 9) { p.t = null; p.g.visible = false; } } }
}
export { STARTS, LAST };
