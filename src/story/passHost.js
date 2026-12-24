// Puts chapter 5 into the game: the first pass through the top of the air. When things happen is in chapter5.js.
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { Chapter5, PASS } from './chapter5.js';
import { CONSOLE } from './nodeProps.js';

const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const START = { 5.1: [[-7.72, -0.42, -4.38], [-6.9, -1.7, -4.5]] };
const NOSE = V(1, 0, 0), BELOW = V(-7.2, -2.4, -4.5), WALL_HURTS = 0.38, HARD = 0.30, TILT = THREE.MathUtils.degToRad(10);

export class PassHost {
  constructor(host, props) { this.host = host; this.props = props; this.on = false; this.items = [{ kind: 'story', id: 'orbit-read', v: host.node.props.screenAt, label: 'Orbit screen', verb: 'read', act: () => { if (this.ch.act('read')) this.drain(); }, on: () => this.on && this.ch.mission === '5.1' && this.ch.counting }]; this.dark = this.hurt = this.dull = 0; }
  get left() { return this.on && this.ch.counting ? this.ch.left : null; }
  /** Which way everything falls just now, or null. */
  get pull() { return this.on && Math.abs(this.ch.pull) > 1e-3 ? [this.ch.pull, 0, 0] : null; }
  begin(at = '5.1') { this.ch = new Chapter5(at); if (at === 'end') { this.ch.events.length = 0; this.gone = 99; this.props.real.visible = false; } else this.gone = null; this.on = true; this.tilt = this.kick = this.dark = this.hurt = this.dull = 0; this.drain(); }
  end() { this.on = false; this.ch = null; this.props.root.visible = false; this.props.real.visible = true; this.host.floating.pull = null; this.host.player.thrown = false; this.dark = this.hurt = this.dull = 0; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null; }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  hit(by) { if (this.ch.hit(by)) this.drain(); }
  event(e) {
    const h = this.host, a = h.audio, pl = h.player;
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(5); else h.mission(e.mission, e.goal); }
    if (e.type === 'goal') { h.ch.goalText = e.goal; h.showGoal(); }
    if (e.type === 'hint') h.interaction.notify(e.text, 6000);
    if (e.type === 'pencil') { // a loose thing crosses his view and settles on the forward wall
      const f = h.floating, d = V(0, 0, -1).applyQuaternion(h.camera.quaternion), i = f.items.findIndex((x) => /pen/i.test(x.name) && !x.story); if (i >= 0 && f.held !== i) { const p = h.camera.position.clone().addScaledVector(d, 0.75); p.x = clamp(p.x - 0.45, -8.1, -6.4); p.y = clamp(p.y, -0.8, 0.8); f.put(i, p.toArray(), null, [0.16, 0, 0], [0.2, 0.5, 0.3]); }
      h.sound('A low hum, rising');
    }
    if (e.type === 'warn') { a.once(`groan-${Math.min(3, e.n + 1)}`, [-3, 0, -2], 0.5); h.sound(e.n === 3 ? 'Metal tearing' : 'A groan runs down the station', V(8, 0, 0)); }
    if (e.type === 'shake') { a.play('bump', V(-6.2, 0, -4.5), 1.6); this.kick = Math.max(this.kick, 0.35); }
    if (e.type === 'bang') { a.once('wing-off', null, 0.95); this.kick = 1; this.gone = 0; this.props.real.visible = false; this.flash = 1; h.sound('One of the solar wings tears off', V(-7.2, -4, -4.5)); }
    if (e.type === 'quiet') { h.sound('Quiet. A fan'); pl.spin.multiplyScalar(0.3); }
    if (e.type === 'count') a.play('click', CONSOLE);
    if (e.type === 'hurt' || e.type === 'down') { this.hurt = 1; this.kick = Math.max(this.kick, 0.6); a.play('bump', pl.pos, 1.5); a.once('out2', null, 0.4); if (e.type === 'hurt') h.interaction.notify(e.by === 'unit' ? 'Something heavy hit him. Another like that and he is out cold.' : 'He hit the wall hard. Keep hold of a rail.', 4000); }
    if (e.type === 'again') { pl.spawn(...START['5.1']); h.body?.settle(1); h.resetExposure(); this.tilt = 0; h.node.units.list.forEach((u, i) => { if (u.loose) { u.p = [-7.7 + 0.35 * i, 0.1, -6.6 + 0.4 * i]; u.v = [0, 0, 0]; } }); }
  }

  /** After the room's own lamps have been set, before the picture is drawn. */
  update(dt) {
    const h = this.host, P = this.props; P.root.visible = h.active && this.on; if (!this.on) return; const c = this.ch, pl = h.player, cam = h.camera, a = h.audio, eye = cam.position;
    const to = h.node.props.screenAt.clone().sub(eye), looks = to.length() < 1.9 && to.normalize().dot(V(0, 0, -1).applyQuaternion(cam.quaternion)) > 0.87;
    c.update(dt, { rail: !!pl.rail, looks }); this.drain(); if (!this.on) return; const g = c.pull, warn = c.warn, heat = c.heat, t = h.time;
    if (this.gone !== null) this.gone += dt; this.flash = Math.max(0, (this.flash ?? 0) - dt * 1.4);

    // everything loose falls, and so does he unless he is holding on
    pl.thrown = c.down === null && c.t > PASS.weight && c.t < PASS.quiet; h.floating.pull = this.pull; if (g && !pl.rail && !pl.locked && c.down === null) pl.vel.x += g * dt;
    this.fell = g > 0.05 ? 1.5 : Math.max(0, (this.fell ?? 0) - dt); // he may land just after a shake is over
    for (const e of pl.events) if (e.type === 'bump' && e.impact > WALL_HURTS && this.fell > 0 && e.normal.x < -0.5 && c.t < PASS.quiet) this.hit('wall');

    // the view leans with the weight, shakes with the air, and is kicked once
    this.tilt += (clamp(g / HARD, -0.3, 1) * TILT - this.tilt) * (1 - Math.exp(-dt * (c.t > PASS.bang ? 1.1 : 1.9))); this.kick *= Math.exp(-dt * 3.4);
    const rough = c.down === null && c.t < PASS.quiet ? 0.10 * heat + 0.35 * warn * warn + clamp(Math.abs(g) / HARD, 0, 1) * 0.55 : 0, amp = (0.0032 * rough + 0.020 * this.kick) * (h.settings.shake ?? 1), n = (k) => Math.sin(t * (61 + 7 * k) + k * 2.1) * 0.6 + Math.sin(t * (37 + 11 * k) + k) * 0.4;
    cam.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.tilt * (h.settings.shake ?? 1))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(n(1) * amp, n(2) * amp, n(3) * amp * 0.6)));
    cam.position.addScaledVector(NOSE, pl.rail ? 0.05 * clamp(g / HARD, -0.3, 1) : 0).add(V(n(4), n(5), n(6)).multiplyScalar(amp * 0.35)); cam.updateMatrixWorld();
    if (h.leads && this.gone !== null && this.gone > 0.25 && this.gone < 4.8 && eye.y > -1.6) { const look = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, BELOW, V(0, 1, 0))); pl.quat.slerp(look, 1 - Math.exp(-dt * 2.6 * ease((this.gone - 0.25) / 0.4) * ease((4.8 - this.gone) / 0.8))); }

    // lights: they dip before each shake; orange climbs out of the Cupola
    const flick = 0.86 + 0.14 * Math.sin(t * 19) * Math.sin(t * 7.3), dip = 1 - 0.82 * warn * (0.75 + 0.25 * Math.sign(Math.sin(t * 23))) - 0.35 * Math.min(1, this.kick), w = lighting.uPower.value, glow = heat * heat * flick;
    for (const [id, k] of [['tranquility', 0.13], ['cupola', 0.30], ['unity', 0.012]]) { const z = w[h.zone(id)]; z.multiplyScalar(Math.max(0.06, dip)); z.x += k * glow; z.y += k * 0.24 * glow; z.z += k * 0.05 * glow; } h.lamp.intensity *= Math.max(0.05, dip);
    if (eye.x < -5.2) { h.fire.position.set(-7.2 + 0.12 * Math.sin(t * 5), -5.6 + 0.9 * heat, -4.5 + 0.1 * Math.sin(t * 6.1)); h.fire.color.setRGB(1, 0.30, 0.075); h.fire.distance = 16; h.fire.intensity = 34 * glow + 40 * this.flash; }
    P.update(t, heat, this.flash * 0.9, this.gone, eye);

    // ears: dull after the bang, then the fan comes back before anything else
    this.dull = c.t > PASS.bang && c.t < PASS.bang + 7 ? 1 - ease((c.t - PASS.bang - 3.6) / 3) : 0; this.hurt = Math.max(0, this.hurt - dt * 1.3); this.dark = c.down === null ? Math.max(0, this.dark - dt * 1.4) : ease(c.down / 0.5);
    if (a.live) { const at = [-6.4, -0.5, -4.5]; this.loops ??= { hum: a.loopAt('pass-hum', at, 0.55, 'effects', 2), air: a.loopAt('pass-air', [-7.2, -3, -4.5], 0.75, 'effects', 2), buzz: a.loopAt('buzz', [-6.2, 0.4, -4.8], 0.16, 'effects', 1) }; const l = this.loops, on = c.t < PASS.bang + 0.2 && c.down === null ? 1 : 0; l.hum?.rate(0.8 + 0.18 * heat + 0.55 * warn); l.hum?.level(on * (0.35 * ease((c.t - 1.5) / 6) + 0.3 * heat + 0.35 * warn)); l.air?.level(c.t < PASS.quiet ? heat * heat * (0.65 + 0.35 * clamp(Math.abs(g) / HARD, 0, 1)) : 0); l.buzz?.level(on * (ease((c.t - 3) / 5) * 0.35 + clamp(Math.abs(g) / HARD, 0, 1) * 0.65)); }

    const N = h.node.props; if (c.counting) { N.drawOrbit('next', c.left, false); N.drawCount(c.left, 'NEXT PASS'); } else { N.drawOrbit('contact', 0, false); N.drawCount(0); }
  }
}
