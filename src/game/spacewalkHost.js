// Connects the spacewalk's rules (eva.js) to the game: prompts, tether, worksite, jetpack, orbit timing, sounds.
import * as THREE from 'three';
import { LOCK, Spacewalk } from './eva.js';
import { ANCHORS, FOOT, HATCH } from '../scene/evaRoute.js';
import { Rope } from '../sim/tether.js';
import { SPACEWALK } from '../audio/radioScript.js';

const START = { hatch: 'hatch', inner: 'grab', suit: 'drawer', unit: 'drawer', slot: 'drawer' }, DONE = { ring: 'hook', plug: 'latch', feet: 'latch', slot: 'latch', bracket: 'latch' };

const el = (cls, parent, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; parent.appendChild(d); return d; };
const SIDES = 7;

/** A tube mesh whose centre line can be rewritten every frame. */
export class Cord {
  constructor(n, radius, material) {
    this.n = n; this.r = radius;
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * SIDES * 2), 2));
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SIDES; k++) { const a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES; idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
    g.setIndex(idx); this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  set(p) {
    const g = this.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, t = new THREE.Vector3(), u = new THREE.Vector3(0.3, 1, 0.2).normalize(), v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(this.n - 1, i + 1) * 3; t.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize();
      u.addScaledVector(t, -u.dot(t)); if (u.lengthSq() < 1e-6) u.set(t.y, t.z, t.x).cross(t); u.normalize(); v.crossVectors(t, u);
      for (let k = 0; k < SIDES; k++) { const c = Math.cos(k / SIDES * 6.2832), s = Math.sin(k / SIDES * 6.2832), o = (i * SIDES + k) * 3; for (const [j, ax] of ['x', 'y', 'z'].entries()) { N[o + j] = u[ax] * c + v[ax] * s; P[o + j] = p[i * 3 + j] + N[o + j] * this.r; } }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
}

const OPEN = Math.PI / 2 - 0.03; // how far a hatch swings

export class SpacewalkHost {
  constructor({ scene, camera, grade, player, sys, clock, audio, hud, site, places, cordMaterial, setTime, body, interaction, hangSuit, doors }) {
    Object.assign(this, { camera, grade, player, sys, clock, audio, site, setTime, body, interaction, hangSuit, doors });
    this.walk = new Spacewalk({ sys, places });
    this.task = el('task', hud); this.ring = el('hold', hud, '<i></i><span></span>'); this.fade = el('fade', document.body);
    this.rope = new Rope(30, 4.4); this.cord = new Cord(30, 0.0055, cordMaterial); this.reelRope = new Rope(44, 8); this.reelCord = new Cord(44, 0.004, cordMaterial);
    // helmet lamps: always present so shaders never recompile, dark until switched on
    this.lamp = new THREE.SpotLight(0xf2f6ff, 0, 14, 0.62, 0.75, 2); this.lampOn = false; this.power = 9; this.look = new THREE.Vector3(0, 0, -1); this.helmet = 0; this.breath = 0;
    scene.add(this.cord.mesh, this.reelCord.mesh, this.lamp, this.lamp.target);
    addEventListener('keydown', (e) => { if (!player.enabled || e.repeat) return; if (e.code === 'KeyT') this.hookKey(); if (e.code === 'KeyL' && this.walk.suited) { this.lampOn = !this.lampOn; audio.play('toggle'); } if (e.code === 'KeyJ' && this.walk.outside) this.jet(!player.jet); });
  }
  get busy() { return !this.story && !!this.walk.target; }
  jet(on) { this.player.jet = on; this.audio.play('click'); this.interaction.notify(on ? `Emergency jetpack on: ${(this.player.propellant * 3).toFixed(1)} m/s left. WASD, R and C to thrust.` : 'Jetpack stowed.', 3500); }
  hookKey() { if (this.walk.outside && this.walk.moveHook(this.player.pos) === null) this.interaction.notify('No tether ring within reach.', 2000); }

  /** Pick an orbit time so that night falls about four minutes after the hatch opens (the orbit runs 5 times faster outside). */
  timeSunset() {
    const want = 1200, c = this.clock; let t = c.t;
    for (let i = 0; i < 4; i++) {
      const n = c.nextTransition(); if (!Number.isFinite(n.seconds)) return;
      if (n.event === 'sunset' && n.seconds >= want - 200) { t += n.seconds - want; break; }
      t += n.seconds + 20; c.setTime(t);
    }
    this.setTime(t);
  }

  /** E held, or pressed once if that is the setting; the press ends with the task. */
  holds() {
    const down = this.player.enabled && this.player.keys.has('KeyE'), w = this.walk; if (!this.settings?.pressOnce) return down;
    if (down && !this.pressed) this.latch = !this.latch; this.pressed = down; const now = w.target?.id; if (this.latch && this.latchedOn && now !== this.latchedOn) this.latch = false; this.latchedOn = this.latch ? now : null; return !!this.latch;
  }
  update(dt) {
    const w = this.walk, p = this.player, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const clear = this.makeWay(dt);
    if (this.story) { if (p.eva) w.outer = w.hatchOpen ? 0 : 1; w.doors(dt, clear); } // the story says when the outer hatch opens; it swings here all the same
    if (!this.story) w.update(dt, { clear, pos: p.pos, vel: p.vel, dir, holding: this.holds(), outside: p.eva });
    this.near = Math.abs(p.pos.x - HATCH.x) < 1.6 && p.pos.z > 1.7; // in the airlock
    this.swing();
    if (!this.story) p.locked = w.locked ? FOOT.eye : null;
    if (this.body) { if (w.hold) this.body.press ??= { p: new THREE.Vector3(...w.target.p), t: 0, keep: true }; if (this.body.press?.keep && !w.hold) this.body.press.keep = false; }
    for (const e of w.events.splice(0)) this.on(e);
    if (!w.hold && this.work) { this.work.stop(); this.work = null; } // let go halfway: the ratchet stops too

    // ropes: a short hook line to the last ring, and the long reel back to the hatch
    const out = !this.story && w.outside && w.reel, waist = out && new THREE.Vector3(0.14, -0.62, -0.12).applyQuaternion(this.body?.frame ?? p.quat).add(this.camera.position).toArray();
    this.cord.mesh.visible = out && w.hook >= 0; this.reelCord.mesh.visible = out;
    if (this.cord.mesh.visible) { const a = ANCHORS[w.hook]; this.rope.step(Math.min(dt, 1 / 30), [a[0], a[1] + 0.03, a[2] + 0.01], waist, Math.min(4.4, Math.hypot(...a.map((v, i) => v - waist[i])) + 0.5)); this.cord.set(this.rope.p); } else this.rope.fresh = true;
    if (out) { const a = ANCHORS[0]; this.reelRope.step(Math.min(dt, 1 / 30), a, waist, Math.hypot(...a.map((v, i) => v - waist[i])) * 1.06 + 0.25); this.reelCord.set(this.reelRope.p); } else this.reelRope.fresh = true;

    // the unit in your hands
    const hand = w.carry && new THREE.Matrix4().compose(new THREE.Vector3(0, -0.3, -0.78).applyQuaternion(this.camera.quaternion).add(this.camera.position), this.camera.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)), new THREE.Vector3(1, 1, 1));
    this.site.sync(w, hand);
    if (this.body) this.body.grab = hand ? Object.fromEntries([['R', 0.2], ['L', -0.2]].map(([s, z]) => [s, new THREE.Vector3(-0.245, 0, z).applyMatrix4(hand)])) : null; // its two handles

    // helmet: edge of the opening, breath on the glass that follows effort, lamps on the brow
    const dark = this.clock.out.sunVisible < 0.5 && w.outside; if (dark && !this._dark && !this.lampOn) { this.lampOn = true; this.interaction.notify('Sunset. Helmet lamps on (L).', 4000); } if (!dark && this._dark) this.lampOn = false; this._dark = dark;
    this.lamp.intensity += ((w.suited && this.lampOn ? this.power : 0) - this.lamp.intensity) * Math.min(1, dt * 12);
    this.lamp.position.copy(this.camera.position).add(new THREE.Vector3(0.09, 0.16, -0.05).applyQuaternion(this.camera.quaternion)); this.lamp.target.position.copy(this.camera.position).addScaledVector(dir, 2).add(new THREE.Vector3(0, -0.1, 0).applyQuaternion(this.camera.quaternion));
    this.lamp.updateMatrixWorld(); this.lamp.target.updateMatrixWorld();
    this.helmet += ((w.suited && !this.bare ? 1 : 0) - this.helmet) * Math.min(1, dt * 2.5);
    const effort = Math.min(1, p.vel.length() * 0.5 + (w.hold ? 0.5 : 0) + (p.rail ? 0.15 : 0)); this.effort = (this.effort ?? 0) + (effort - (this.effort ?? 0)) * Math.min(1, dt * 0.3); this.breath += dt * (1.3 + 1.8 * this.effort);
    const u = this.grade.quad.material.uniforms, turn = dir.clone().sub(this.look).applyQuaternion(this.camera.quaternion.clone().invert()); this.look.lerp(dir, Math.min(1, dt * 7));
    u.uHelmet.value = this.helmet; u.uFog.value = this.helmet * (0.25 + 0.75 * this.effort) * Math.max(0, Math.sin(this.breath)) ** 2; u.uSway.value.set(THREE.MathUtils.clamp(turn.x * 0.12, -0.03, 0.03), THREE.MathUtils.clamp(turn.y * 0.12, -0.03, 0.03));

    // drifting off without a tether: brought back to the hatch
    const lost = w.outside && !w.reel && Math.hypot(p.pos.x - HATCH.x, p.pos.y, p.pos.z - HATCH.z) > 60;
    if (lost) this.rescue();
    this.show();
  }
  /** Float clear of a hatch that is swinging, before it moves. */
  makeWay(dt) {
    const w = this.walk, p = this.player, inner = w.inner !== (w.innerShut ? 1 : 0), outer = w.outer !== (w.hatchOpen ? 0 : 1), clear = { inner: true, outer: true }; if (p.eva || p.pos.z < LOCK - 0.6 || !inner && !outer) return clear;
    const to = inner ? 6.2 : 5.95, off = inner ? to - p.pos.z : p.pos.z - to; if (off > 0) { p.rail = null; p.vel.multiplyScalar(Math.max(0, 1 - dt * 6)); p.pos.z += Math.sign(to - p.pos.z) * Math.min(off, dt * 0.8); p.pos.x += (-7.2 - p.pos.x) * Math.min(1, dt * 2); } clear[inner ? 'inner' : 'outer'] = off < 0.12; return clear;
  }
  /** Hang both hatches where they are in their swing. Chapter 9 has its own inner one; once the outer one is open in the story, the inner one is shut. */
  swing() {
    const w = this.walk, D = this.doors, ease = (t) => t * t * (3 - 2 * t); if (!D) return;
    D.outer.rotation.y = Math.PI / 2 - OPEN * (1 - ease(w.outer));
    D.inner.visible = !this.story || w.hatchOpen && !D.own(); D.inner.rotation.y = 0.03 - Math.PI + OPEN * (this.story ? 1 : ease(w.inner)); /* the leaf lies along its own -z */ D.inner.updateMatrixWorld(); D.outer.updateMatrixWorld(); const h = new THREE.Vector3(0, 0, -0.97).applyMatrix4(D.inner.matrixWorld); w.places.inner = h.toArray();
    this.sys.lock = this.story ? null : { inner: w.innerShut ? (w.inner === 1 ? 'LOCKED' : 'CLOSING') : w.inner === 0 ? 'OPEN' : 'OPENING', outer: w.hatchOpen ? (w.outer === 0 ? 'OPEN' : 'OPENING') : w.outer < 1 ? 'CLOSING' : this.sys.airlock < 1 ? 'UNLOCKED' : 'LOCKED' };
  }
  /** Back indoors in station clothes with air in the lock, whatever was going on: the story starts from here. */
  reset() {
    const w = this.walk, fresh = new Spacewalk({ sys: this.sys, places: w.places }); Object.assign(w, fresh); this.sys.airlock = this.sys.airlockTarget = 101.3; w.events.length = 0;
    this.wear(false); this.work?.stop(); this.work = null; this.lampOn = false; this.helmet = 0; this.player.locked = null; this.player.jet = false; this.clock.timeScale = 1; this.fade.classList.remove('on');
  }
  wear(on) { this.body?.setSuit(on); this.hangSuit(!on); }
  rescue() {
    const p = this.player; this.fade.classList.add('on');
    p.pos.set(HATCH.x + 0.5, 0.5, HATCH.z + 0.6); p.vel.set(0, 0, 0); p.spin.set(0, 0, 0); p.propellant = 1; p.jet = false;
    this.walk.reel = true; this.walk.hook = 0; if (this.walk.step === 'clip') this.walk.go('travel');
    setTimeout(() => this.fade.classList.remove('on'), 1500); this.interaction.notify('The crew brought you back to the hatch. Your tether is hooked on again.', 6000);
  }
  on(e) {
    const say = (t, ms = 5000) => this.interaction.notify(t, ms), a = this.audio;
    if (e.type === 'start') this.work = a.play(e.id.startsWith('bolt') ? 'bolt' : START[e.id] ?? 'grab');
    if (e.type === 'did') { this.work = null; a.play(DONE[e.id] ?? 'click'); if (e.id === 'panel') a.play('depress'); if (e.id === 'suit') this.wear(true); }
    if (e.type === 'swung') { const at = e.door === 'inner' ? [-7.2, 0, 5.03] : [HATCH.x, 0, HATCH.z]; a.play(e.shut ? 'latch' : 'bump', at); }
    if (e.type === 'step') {
      if (e.step === 'sealing' || e.step === 'unsealing') a.play('hatch', [-7.2, 0, 5.03]); if (e.step === 'closing') a.play('hatch', [HATCH.x, 0, HATCH.z]);
      if (SPACEWALK[e.step] && !(this.heard ??= new Set()).has(e.step)) { this.heard.add(e.step); a.say(SPACEWALK[e.step]); }
      if (e.step === 'clip') a.music('hatch');
      if (e.step === 'hatch' && !this.walk.repaired) this.timeSunset();
      if (e.step === 'clip' || e.step === 'free') this.clock.timeScale = 5;
      if (e.step === 'close') this.clock.timeScale = 1;
      if (e.step === 'repress') { this.clock.timeScale = 1; a.play('repress'); this.player.jet = false; }
      if (e.step === 'done') { this.wear(false); this.player.propellant = 1; say(this.walk.repaired ? 'You are back inside and the station has its power again. Use the panel to go out whenever you like.' : 'You are back inside. The power unit still needs replacing: use the panel to go out again.', 8000); }
      if (e.step === 'travel') say('Hooked on. The tether holds you even if you let go.', 5000);
    }
    if (e.type === 'hook') { a.play('hook'); say('Hook moved.', 1500); }
    if (e.type === 'tug') a.play('bump');
    if (e.type === 'power') { this.sys.fault = false; a.play('chime'); say('The unit is alive. Power is climbing.', 5000); }
  }
  show() {
    const w = this.walk, near = !this.story && (w.step !== 'suitup' && w.step !== 'done' || (w.step === 'suitup' && this.near));
    const pressure = w.step.startsWith('venting') || w.step === 'repress' ? ` <b>${this.sys.airlock.toFixed(0)} kPa</b>` : '';
    const html = near ? w.text + pressure : ''; if (html !== this._html) { this.task.innerHTML = this._html = html; this.task.classList.toggle('on', !!html); }
    const t = this.story ? null : w.target; this.ring.classList.toggle('on', !!t);
    if (t) { this.ring.style.setProperty('--p', w.progress); const l = `Hold E: ${t.label}`; if (l !== this._l) this.ring.lastChild.textContent = this._l = l; }
  }
}
