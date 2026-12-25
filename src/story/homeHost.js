// Puts chapter 12 into the game: the engine, weight, the fire at the window, the hand control, three parachutes and the ground. One shot. Rules: chapter12.js.
import * as THREE from 'three';
import { SORE } from '../render/bodyMesh.js';
import { lighting } from '../render/materials.js';
import { handFrame } from '../game/body.js';
import { Chapter12, T } from './chapter12.js';
import { joint } from '../scene/skeleton.js';
import { ENGINE, TOP } from './homeProps.js';
import { SEAT } from './podProps.js';

const V = (...a) => new THREE.Vector3(...a), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, lookQ = (from, to) => Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));
const FIST = { curl: { index: [0.95, 1.25, 0.70], middle: [1.10, 1.30, 0.75], ring: [1.15, 1.30, 0.75], pinky: [1.2, 1.3, 0.75], thumb: [0.50, 0.60, 0.50] } }, POINT = { curl: { index: [0.10, 0.12, 0.08], middle: [1.15, 1.25, 0.7], ring: [1.25, 1.3, 0.75], pinky: [1.3, 1.3, 0.75], thumb: [0.75, 0.6, 0.5] } }, LAX = { curl: { index: [0.30, 0.40, 0.25], middle: [0.36, 0.46, 0.28], ring: [0.42, 0.50, 0.30], pinky: [0.46, 0.50, 0.32], thumb: [0.15, 0.25, 0.20] } };
const PALM = V(0, -0.031, -0.084), TIP = V(-0.030, -0.004, -0.180), GLASS = V(14.95, 0.0, -1.28), BARE = 2.0, F = (n, w = 400) => `${w} ${n}px "Segoe UI", Arial, sans-serif`;
export const START = { 12.1: [[14.88, 0.45, 0.0], [14.7, -0.05, -0.31]] };

export class HomeHost {
  constructor(host, props, land, chutes) {
    this.chutes = chutes; this.host = host; this.props = props; this.land = land; this.on = false; this.kick = 0; this.dark = 0;
    const item = (o) => ({ kind: 'story', ...o }), at = (f) => () => this.on && f(this.ch);
    this.items = [item({ id: 'home-seat', v: V(15.55, -0.15, SEAT.z), label: 'Seat', verb: 'strap in', act: () => this.use('sit'), on: at((c) => c.mission === '12.1' && c.sat === null) }), item({ id: 'engine', v: ENGINE, label: 'ENGINE', verb: 'press', act: () => this.use('fire'), on: at((c) => c.mission === '12.1' && c.seated && c.run === null) })];
  }
  begin(at = '12.1') {
    const h = this.host; this.ch = new Chapter12(at); if (at === 'end') this.ch.events.length = 0; this.on = true; this.kick = this.kickV = 0; this.press = null; this.bared = false; this.lean = V(); this.stick = { x: 0, y: 0 }; this.jerk = 0; this.fall = 0; this.props.root.visible = true; this.props.reset(); this.warm = 0; h.pod.sit(false); if (h.body) h.body.sit = null; h.spacewalk.lampOn = false; h.player.locked = null; if (this.ch.sat !== null) { this.bare(); this.belt(); } this.drain();
  }
  end() {
    const h = this.host; if (this.filming) this.film(false, h.camera, h.player.keys, 0); this.props.root.visible = this.land.root.visible = false; SORE.value = 0; h.spacewalk.bare = false; h.podProps.overSuit.visible = false; if (this.lid) this.neck(false); if (!this.on) return; this.on = false; this.ch = null; this.dark = 0; if (h.body) { h.body.sit = h.body.act = null; h.body.setSuit(false); } h.player.locked = null; h.player.eyeOffset.set(0, 0, 0); h.beam.intensity = 0; h.setFov(72); this.zoom = 0; h.pod.sit(false); if (h.body) h.body.sit = null; for (const { o, seen } of this.gone ?? []) o.visible = seen; this.gone = null; for (const l of Object.values(this.loops ?? {})) l?.stop(); this.loops = null;
  }
  /** The next step, for the list and the marker (objectives.js). */
  get guide() {
    const c = this.ch; if (!c || c.mission === 'end') return null; if (c.sat === null) return { goal: 'Strap in.', v: this.items[0].v }; if (c.seated && c.run === null) return { goal: 'Press ENGINE, beside the hand control.', v: ENGINE };
    return c.steering ? { goal: 'W A S D: keep the dot in the middle.', v: null, meter: { label: 'Until the heat fades', p: (c.run - T.steer) / (T.fade - T.steer), text: `${Math.ceil(T.fade - c.run)} s` } } : null;
  }
  drain() { for (const e of this.ch.events.splice(0)) this.event(e); }
  belt() { const h = this.host; h.pod.sit(true); h.podProps.done.visible = false; h.podProps.overSuit.visible = true; }
  use(id) { if (!this.ch.act(id)) return; this.host.interaction.toast.classList.remove('on'); this.drain(); }
  /** Helmet off, gloves off: sore hands and the open neck of the suit. */
  bare() { const h = this.host, M = h.body?.fig.meshes; this.bared = true; h.spacewalk.bare = true; h.spacewalk.helmet = 0; SORE.value = 1; if (M) { M.gloves.visible = M.helmet.visible = false; M.skin.visible = true; this.neck(true); } }
  /** The suit's top is a closed lid under the helmet: take the lid away and put the neck ring there. */
  prepare() {
    const g = this.host.body?.fig.meshes.suit?.geometry; if (!g || this.lid) return; { const i = g.index.array, p = g.attributes.aRest, tint = g.attributes.aTint, keep = [], r = (j) => Math.hypot(p.getX(j), p.getZ(j) - 0.105); for (let j = 0; j < p.count; j++) if (p.getY(j) > -0.25 && r(j) > 0.166) tint.setW(j, 0); tint.needsUpdate = true; /* the old ring's metal also touched the shoulders */  for (let k = 0; k < i.length; k += 3) { let cut = 0; for (let j = 0; j < 3; j++) { const v = i[k + j], y = p.getY(v); if (y > -0.35 && r(v) < (y > -0.236 ? 0.120 : 0.141)) cut++; } if (cut < 3) keep.push(i[k], i[k + 1], i[k + 2]); } this.whole = g.attributes.position; this.open = g.attributes.position.clone(); for (let j = 0; j < p.count; j++) { const q = r(j); if (p.getY(j) > -0.245 && q < 0.167 && q > 0.02) this.open.setXYZ(j, p.getX(j) * 0.167 / q, p.getY(j), 0.105 + (p.getZ(j) - 0.105) * 0.167 / q); } /* cloth folds up against the ring */ this.lid = g.index; this.noLid = new THREE.BufferAttribute(new Uint32Array(keep), 1); }
  }
  neck(on) {
    const g = this.host.body?.fig.meshes.suit?.geometry; if (!g) return; this.prepare();
    g.setIndex(on ? this.noLid : this.lid); g.setAttribute('position', on ? this.open : this.whole); const J = joint('chest'), n = this.props.neck; if (on) { n.position.set(-J[0], -J[1], 0.105 - J[2]); this.host.body.fig.bone.chest.add(n); } else n.removeFromParent();
  }
  event(e) {
    const h = this.host, a = h.audio, say = (t, ms = 6000) => h.interaction.notify(t, ms);
    if (e.type === 'mission') { if (e.mission === 'end') h.chapterDone(12); else h.mission(e.mission, e.goal); }
    if (e.type === 'hint') say(e.text, 6500);
    if (e.type === 'sit') { this.belt(); this.neck(true); this.from = { p: h.player.pos.clone(), q: h.player.quat.clone() }; a.play('webbing'); h.later(() => { if (this.on) { a.play('latch', null, 1.1); h.sound('The helmet comes off'); } }, BARE * 1000 / 1000 - 0.3); h.later(() => { if (this.on) a.play('latch', null, 0.6); }, 2.7); }
    if (e.type === 'fire') { this.press = { t: 0 }; a.speak('Harmony, go.'); h.later(() => { a.play('toggle', ENGINE.toArray(), 1.4); }, 0.74); h.later(() => { if (this.on) { a.once('groan-1', [15.9, 0, 0], 0.35); this.kick = 0.45; h.sound('The engine pushes him into the seat'); } }, 1.0); h.goal.classList.remove('on'); }
    if (e.type === 'cutoff') { a.play('bump', null, 0.8); h.sound('The engine stops'); }
    if (e.type === 'glow') h.sound('A whisper along the hull');
    if (e.type === 'steer') { say('The heat turns the pod. Hold it straight until it fades.', 6000); }
    if (e.type === 'alarm') { this.beeps = 0; h.sound('The pod’s alarm'); } if (e.type === 'lost') this.back();
    if (e.type === 'roar') h.sound('The whisper has become a roar'); if (e.type === 'fading') { h.goal.classList.remove('on'); h.ch.goalText = ''; h.sound('The roar fades'); }
    if (e.type === 'tug') { this.kick = 1.1 - 0.15 * e.n; this.jerk = 1; a.once('blast-door', null, 0.45); a.once('blast-door', [14.0, 0, 0], 0.75); a.play('bump', null, 1.6); a.once(`strap-${e.n}`, SEAT.toArray(), 0.5); h.sound(['A parachute opens', 'The second', 'The third'][e.n - 1]); }
    if (e.type === 'jolt') { this.kick = 1.3; this.jerk = 1; a.once('blast-door', null, 0.45); a.play('bump', null, 2); a.once('strap-2', SEAT.toArray(), 0.6); }
    if (e.type === 'clear') h.sound('Wind');
    if (e.type === 'land') { this.kick = 1.7; this.jerk = 1.4; a.once('blast-door', [15.9, 0, 0], 1.0); a.play('bump', null, 2); a.once('groan-2', [15.9, 0, 0], 0.5); h.sound('The ground'); }
  }
  back() { const h = this.host, f = h.spacewalk.fade; f.classList.add('on'); this.loop(0); h.later(() => { if (!this.on) return; this.props.reset(); this.press = null; this.kick = 0; h.ch.goalText = 'Fire the engine.'; h.showGoal(); }, 0.5); h.later(() => { f.classList.remove('on'); h.interaction.notify('Keep the dot in the middle with W A S D while the window burns.', 6000); }, 1.4); }
  loop() { for (const l of Object.values(this.loops ?? {})) l?.level(0); }
  /** The pod's screen: where the shield points, and what comes next. */
  paint(P) {
    const c = this.ch, s = c.run, steer = c.steering, x = c.x, y = c.y, bad = c.alarm !== null, key = `home${c.seated}${s === null ? 'idle' : steer ? `${(x * 40).toFixed(0)},${(y * 40).toFixed(0)},${bad && Math.floor(this.host.time * 5) % 2}` : s < T.steer ? Math.floor(s) : s < T.tugs[0] ? 'wait' : `t${T.tugs.filter((t) => s > t).length}${s >= T.land}`}`;
    P.draw(key, (g) => {
      g.fillStyle = '#141b24'; g.fillRect(0, 0, 1024, 84); g.fillStyle = '#c9d3de'; g.font = F(38, 600); g.fillText(steer ? 'SHIELD TO THE HEAT' : 'GOING HOME', 36, 44); g.textAlign = 'center';
      if (steer) { const col = bad ? '#ff5a3c' : '#7accb4', X = 512 + x * 150, Y = 330 - y * 150; g.strokeStyle = '#2c3a46'; g.lineWidth = 3; g.beginPath(); g.moveTo(512, 100); g.lineTo(512, 560); g.moveTo(262, 330); g.lineTo(762, 330); g.stroke(); g.strokeStyle = col; g.lineWidth = 7; g.beginPath(); g.arc(512, 330, 150, 0, 7); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(512, 330, 58, 0, 7); g.stroke(); g.fillStyle = bad ? '#ff5a3c' : '#eef6f6'; g.beginPath(); g.arc(X, Y, 24, 0, 7); g.fill(); if (bad && Math.floor(this.host.time * 5) % 2) { g.fillStyle = '#ff5a3c'; g.font = F(52, 700); g.fillText('DRIFTING', 160, 330); g.fillText('DRIFTING', 864, 330); } }
      else { const [a, b] = !c.seated ? ['STRAP IN', ''] : s === null ? ['ENGINE READY', 'Press ENGINE by the hand control'] : s < T.burn ? [`${Math.ceil(T.burn - s)}`, 'ENGINE ON'] : s < T.steer ? ['ENGINE OFF', 'Heat in a moment'] : s < T.tugs[0] ? ['PARACHUTES', 'Hands in, head back'] : s < T.land ? [`${T.tugs.filter((t) => s > t).length} OF 3`, 'PARACHUTES OPEN'] : ['DOWN', '']; g.fillStyle = '#eef6f6'; g.font = F(108, 700); g.fillText(a, 512, 290); g.fillStyle = '#ff9d3c'; g.font = F(48, 600); g.fillText(b, 512, 420); } g.textAlign = 'left'; });
  }

  update(dt) {
    if (!this.on) return; const h = this.host, c = this.ch, P = this.props, pl = h.player, cam = h.camera, t = h.time, b = h.body, K = pl.keys, down = (k) => (K.has(k) ? 1 : 0), want = c.steering ? { x: down('KeyD') - down('KeyA'), y: down('KeyW') - down('KeyS') } : { x: 0, y: 0 };
    const load = clamp(c.weight / 4, 0, 1), k = damp(9 - 5.5 * load, dt); this.stick.x += (want.x - this.stick.x) * k; this.stick.y += (want.y - this.stick.y) * k; // the heavier it gets, the slower his hand
    c.update(dt, this.stick); this.drain(); if (!this.on) return; const s = c.run, w = c.weight, heat = c.heat, white = c.white;
    if (!this.gone) this.gone = h.stationGroups.map((o) => ({ o, seen: o.visible })); for (const { o } of this.gone) if (o !== h.props.root) o.visible = false; h.walk.props.root.visible = false; lighting.uBurn.value = 0;

    // ---- outside. The land is built and drawn once, far out of sight, right at the start: no stop later
    this.warm++; if (this.warm === 4) { this.land.build(); this.prepare(); this.props.neck.position.set(0, -400, 0); this.props.root.add(this.props.neck); if (h.body) h.body.fig.meshes.skin.visible = true; /* his bare hands too, unseen inside the gloves */ } if (this.warm === 9 && c.sat === null) { this.props.neck.removeFromParent(); if (h.body) h.body.fig.meshes.skin.visible = false; }
    const sway = c.sway, lean = [0.24 * sway * Math.sin(t * 1.25) + 0.012 * Math.sin(t * 0.8), 0.20 * sway * Math.sin(t * 1.02 + 1)], turn = s === null ? 0 : -0.55 * (1 - ease((s - T.clear) / (T.land - T.clear - 3))); this.fall += dt * (s !== null && s > T.fade ? 26 - 18 * ease((s - T.tugs[0]) / 8) : 0);
    this.land.set({ time: t, heat, white, cloud: c.cloud, open: this.warm > 4 && this.warm < 9 ? 0.02 : s === null ? 0 : ease((s - T.fade - 4) / 6), fall: this.fall, height: this.warm < 9 ? 9e4 : c.height + 1.75, turn, lean: s >= T.land ? [0.035, -0.02] : lean, tip: [c.y, c.x] });

    // ---- light: the lamps give up as the fire comes; then the cabin is lit by its windows alone
    const flick = 0.80 + 0.13 * Math.sin(t * 23) * Math.sin(t * 7.1) + 0.12 * Math.sin(t * 41 + 1), lamps = s === null ? 1 : 1 - 0.965 * ease((s - T.glow - 2) / 5) * (1 - 0.35 * ease((s - T.tugs[0]) / 4)), day = s === null ? 0 : ease((s - T.fade - 2) / 8), F2 = heat * heat;
    for (const m of h.podProps.lamps) m.material.color.multiplyScalar(lamps); lighting.uPower.value[h.zone('harmony')].multiplyScalar(0.10 + 0.90 * lamps); const hot = new THREE.Color(1, 0.30, 0.14).lerp(new THREE.Color(1, 0.80, 0.60), white), grey = new THREE.Color(0.80, 0.90, 1.0), glow = hot.multiplyScalar(F2 * flick * (1 + 2.0 * white)).add(grey.multiplyScalar(0.55 * day)), power = Math.max(glow.r, glow.g, glow.b);
    h.beam.position.set(14.74, 0.10, -2.15); h.beam.target.position.set(15.35, -0.12, 0.05); h.beam.angle = 0.42; h.beam.penumbra = 0.7; h.beam.distance = 7; h.beam.decay = 1; h.fire.decay = 2; h.beam.color.copy(glow).multiplyScalar(1 / Math.max(power, 1e-4)); h.beam.intensity = 9 * power; h.beam.updateMatrixWorld(); h.beam.target.updateMatrixWorld();
    if (lamps < 0.5) { h.fire.position.set(14.95, 0.02, 0.98); h.fire.color.copy(h.beam.color); h.fire.distance = 5; h.fire.intensity = 0.55 * power; } else h.fire.position.set(15.62, 0.42, -0.42).lerp(V(15.0, 0.78, 0.30), ease((c.sat ?? 0) / 1.6)), h.fire.intensity *= 0.35 + 0.65 * ease((c.sat ?? 0) / 1.6);
    this.props.red.emissiveIntensity = c.seated && s === null ? 0.7 + 0.6 * Math.sin(t * 4) : s !== null && s < T.burn ? 1.6 : 0.1;

    // ---- his head and seat
    if (c.sat !== null && c.sat < T.sit) { const u = c.sat; pl.locked = null; pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); pl.pos.copy(this.from.p).lerp(SEAT, ease(u / 1.5)); const flat = lookQ(SEAT, V(14.6, 0.02, -0.31)), belt = lookQ(SEAT, V(14.95, -0.35, -0.31)); pl.quat.copy(this.from.q).slerp(belt, ease(u / 1.4)).slerp(flat, ease((u - 2.4) / 0.9)); if (u > BARE && !this.bared) this.bare(); }
    else if (c.sat !== null) { const dir = V(0, 0, -1).applyQuaternion(pl.quat), side = ease((-dir.z - 0.60) / 0.28) * (c.weight > 2.6 ? 0.35 : 1); this.lean.lerp(V(-0.24 * side, -0.035 * side, -0.38 * side), damp(2.0, dt)); this.zoom = (this.zoom ?? 0) + (side - (this.zoom ?? 0)) * damp(1.8, dt); h.setFov(72 - 20 * this.zoom); pl.locked = null; pl.vel.set(0, 0, 0); pl.spin.set(0, 0, 0); const to = SEAT.clone().add(this.lean).add(V(0.028 * Math.min(1, w / 3), 0, 0)); pl.pos.copy(to); cam.position.copy(to); cam.position.y += 0.002 * Math.sin(t * 1.5); /* the belts hold him: nothing pushes him about */ }
    if (h.leads && s !== null) { if (s > T.glow - 0.5 && s < T.glow + 2.6) pl.quat.slerp(lookQ(cam.position, GLASS.clone().add(V(0, -0.05, 0))), damp(0.9, dt)); if (s > T.clear - 2 && s < T.clear + 1.5) pl.quat.slerp(lookQ(cam.position, GLASS), damp(1.0, dt)); }
    if (!this.bared || !b) { if (b && c.sat !== null) b.act = null; } else { b.fig.meshes.gloves.visible = false; b.fig.meshes.skin.visible = true; }
    this.hands(dt, w);
    P.drop(dt, t, s === null ? 0 : w, (name, p, v) => { h.audio.play(name === 'metal' ? 'latch' : 'click', p.toArray(), 0.25 + 0.1 * v); });

    // ---- shaking: the air's tremble with the heat, blows from the parachutes and the ground, and the slow swing
    this.kick *= Math.exp(-dt * 2.6); this.jerk *= Math.exp(-dt * 3.4); const rough = 0.0035 * heat ** 1.5 + 0.0016 * (s !== null && s < T.burn ? w / 0.35 : 0) + (c.alarm !== null ? 0.006 : 0) * (0.5 + heat), amp = (rough + 0.030 * this.kick) * (h.settings.shake ?? 1), n = (q) => Math.sin(t * (41 + 9 * q) + q * 2.1) * 0.6 + Math.sin(t * (67 + 5 * q) + q) * 0.4, roll = 0.5 * lean[1] * (s < T.land ? 1 : 0) + 0.06 * c.x * (c.steering ? 1 : 0);
    if (s !== null) { cam.quaternion.multiply(Q().setFromEuler(new THREE.Euler(n(1) * amp - 0.16 * this.jerk * this.kick, n(2) * amp, n(3) * amp * 0.8 + 0.12 * roll))); cam.position.x += 0.03 * this.jerk; cam.updateMatrixWorld(); }
    this.film(c.outside, cam, K, dt); this.sounds(dt);
  }
  /** The camera leaves him for the parachutes, and comes back when the cloud fills the picture. A press of a key ends it early. */
  film(on, cam, K, dt) {
    const h = this.host, C = this.chutes, b = h.body, press = ['Space', 'KeyE', 'Enter'].some((k) => K.has(k));
    if (on !== !!this.filming) { this.filming = on; C.root.visible = on; h.hud.classList.toggle('shot', on); if (b) b.away = on; if (h.rays) { if (on) { this.raysOn = h.rays.on; h.rays.on = false; } else h.rays.on = this.raysOn; } h.podHull.traverse((o) => { const m = o.material; if (!m?.color || m.isShaderMaterial) return; if (on) { m.userData.clean ??= m.color.clone(); m.color.copy(m.userData.clean).multiplyScalar(0.5); } else if (m.userData.clean) m.color.copy(m.userData.clean); }); if (on) { this.aside = []; const hide = (o) => { if (o.visible && !o.isLight) { this.aside.push(o); o.visible = false; } }; for (const o of h.scene.children) if (![h.podHull, h.podProps.root, C.root].includes(o) ) o.getObjectsByProperty('isLight', true).length ? o.traverse((q) => { if (q.isMesh) hide(q); }) : hide(o); for (const r of [h.podHull, h.podProps.root]) r.traverse((o) => { if (/^(vehicle-shed|pod-tunnel|pod-side-frame|hook-keeper)$/.test(o.name) && !o.isMesh) hide(o); }); } else for (const o of this.aside.splice(0)) o.visible = true; h.resetExposure(); this.pressed = press; this.shown = 0; if (on) h.interaction.notify('Space to skip', 2600); else h.interaction.toast.classList.remove('on'); }
    if (!on) return; for (const o of this.aside) o.visible = false; /* some switch themselves on again */ this.shown += dt; if (press && !this.pressed && this.shown > 0.5 && this.ch.act('skip')) return this.film(false, cam, K, 0); this.pressed = press;
    this.land.root.visible = false; h.setFov(56); C.set(this.ch.run - T.shot[0], h.time, this.ch.opened, cam);
    h.beam.position.set(15.1, 0, 0).addScaledVector(C.sun, 14); h.beam.target.position.set(15.1, 0, 0); h.beam.angle = 0.3; h.beam.penumbra = 0.3; h.beam.distance = 0; h.beam.decay = 0; h.beam.color.set(0xfff0da); h.beam.intensity = 1.5; h.beam.updateMatrixWorld(); h.beam.target.updateMatrixWorld(); h.fire.position.set(15.1, 0, 0).add(C.side.clone().sub(V(15.1, 0, 0)).setLength(7)); h.fire.color.set(0x9db8e0); h.fire.distance = 14; h.fire.intensity = 9;
  }
  /** Bare hands: floating in front of him, then sinking to his lap; the right one goes to the button and the hand control. */
  hands(dt, w) {
    const h = this.host, b = h.body, c = this.ch, P = this.props, t = h.time, cam = h.camera; P.lean(this.stick.x, this.stick.y); if (!b || c.sat === null ) return; const s = c.run, shaky = 0.0016 * clamp(w - 1, 0, 3), tr = (k) => shaky * Math.sin(t * (38 + 5 * k) + k);
    if (c.sat < T.sit) { const L = (x) => () => ({ p: V(15.24, -0.40 + 0.03 * Math.sin(t * 6 + x), SEAT.z - x * 0.075), q: handFrame(V(-0.35, 0.92, -0.10 * x).normalize(), V(-0.55, -0.20, x * 0.80).normalize()) }); b.act = { L: L(-1), R: L(1), grip: LAX, low: 0.05 }; return; }
    const sink = ease(this.sunk = (this.sunk ?? 0) + ((clamp(w * 3.2, 0, 1)) - (this.sunk ?? 0)) * damp(s === null ? 1.2 : 1.6, dt)), float = (x) => V(15.02 + 0.012 * Math.sin(t * 0.6 + x), -0.16 + 0.016 * Math.sin(t * 0.47 + 2 * x), SEAT.z - x * 0.235), lap = (x) => V(15.25 + tr(x), -0.47, SEAT.z - x * 0.12);
    const rest = (x) => { const q0 = handFrame(V(-0.05, 0.80, -x * 0.60).normalize(), V(-0.92, 0.10, x * 0.25).normalize()), q1 = handFrame(V(-0.30, 0.95, 0).normalize(), V(-0.93, -0.28, x * 0.22).normalize()); return { p: float(x).lerp(lap(x), sink), q: q0.slerp(q1, sink) }; };
    this.Lh = rest(-1); const r = rest(1), act = { L: () => this.Lh, R: () => this.Rh, gripL: LAX, gripR: LAX, low: 0.05 }; this.Rh = r;
    if (this.press) { const u = (this.press.t += dt), k = ease(u / 0.5) * (1 - ease((u - 1.15) / 0.6)), into = 0.007 * ease((u - 0.68) / 0.08) * (1 - ease((u - 1.0) / 0.1)), q = handFrame(V(-0.30, 0.94, -0.10).normalize(), V(-0.92, -0.36, 0.10).normalize()), at = ENGINE.clone().add(V(0, 0.002 - into, 0)).sub(TIP.clone().applyQuaternion(q)); P.cap.position.y = TOP + 0.004 - into; this.Rh = { p: r.p.clone().lerp(at, k), q: r.q.clone().slerp(q, k) }; act.gripR = POINT; act.close = true; if (u > 1.8) this.press = null; }
    const on = s === null ? 0 : ease((s - T.steer + 3.4) / 1.3) * (1 - ease((s - T.fade - 1.5) / 1.6)); if (on > 0 && !this.press) { const q = handFrame(V(0.10 - 0.2 * this.stick.y, 0.10 + 0.24 * this.stick.x, -1).normalize(), V(-0.96, -0.12, -0.10).normalize()), at = P.grip().sub(PALM.clone().applyQuaternion(q)).add(V(tr(3), tr(4), tr(5))); this.Rh = { p: r.p.clone().lerp(at, on), q: r.q.clone().slerp(q, on) }; act.gripR = on > 0.85 ? FIST : LAX; act.close = true; }
    // later, once: he lifts a hand against his own weight to look at it, and the fingers tremble
    const up = s === null ? 0 : ease((s - 66) / 1.8) * (1 - ease((s - 70.6) / 1.1)); if (up > 0) { const L = (x, y, z) => V(x, y, z).applyQuaternion(cam.quaternion), q = handFrame(L(0.10, 0.25, 0.96).normalize(), L(0.35, 0.93, -0.12).normalize()), at = L(-0.10, -0.20, -0.36).add(cam.position).add(V(0.004 * Math.sin(t * 31), 0.005 * Math.sin(t * 27 + 1), 0.004 * Math.sin(t * 36 + 2))); this.Lh = { p: this.Lh.p.clone().lerp(at, up), q: this.Lh.q.clone().slerp(q, up) }; }
    b.act = act;
  }
  sounds(dt) {
    const h = this.host, a = h.audio, c = this.ch, s = c.run; if (!a.live || !h.loops) return; this.loops ??= { engine: a.loopAt('pass-hum', [15.9, 0, 0], 1.0, 'effects', 2.5), air: a.loopAt('pass-air', [14.7, 0, -1.2], 0.9, 'effects', 2.5), roar: a.loopAt('fire-roar', [15.6, 0, 0], 1.3, 'effects', 3), buzz: a.loopAt('buzz', [15.2, 0.9, 0.3], 0.25, 'effects', 1.5), wind: a.loopAt('wind', [14.7, 0.2, -1.4], 0.9, 'effects', 2.5) };
    const L = this.loops, run = s ?? 0, heat = c.heat; L.engine?.level(s !== null && s < T.burn ? ease(s / 0.8 - 0.6) : 0.35 * heat ** 2); L.engine?.rate?.(s !== null && s < T.burn ? 1.15 : 0.7); L.air?.level(0.75 * ease((run - T.glow) / 7) * (1 - ease((run - T.tugs[0]) / 2)) * (1 - 0.5 * heat)); L.roar?.level(heat ** 1.7); L.buzz?.level(0.8 * heat ** 2 + (c.alarm !== null ? 0.6 : 0)); L.wind?.level(s === null ? 0 : c.outside ? 9 * (0.45 + 0.55 * (1 - ease((run - T.shot[0]) / 4))) : 0.8 * ease((run - T.tugs[2] - 0.6) / 4) * (run > T.land ? 0.75 : 1));
    if (c.alarm !== null && (this.beeps = (this.beeps ?? 0) - dt) < 0) { this.beeps = 0.5; a.once('call', h.podProps.screen.at.toArray(), 0.10, 'alarms'); }
    if (run > T.tugs[0] && run < T.land + 4 && (this.creak = (this.creak ?? 1.2) - dt) < 0) { this.creak = 1.1 + 1.7 * Math.random() * (1.4 - c.sway); a.once(Math.random() < 0.6 ? 'strap-1' : 'strap-2', [14.1, 0.2, 0], 0.10 + 0.25 * c.sway); if (Math.random() < 0.4) a.play('creak', [14.2, 0.4, 0], 0.4); }
  }
}
