// Puts chapter 1 into the game: lights, sounds, moving parts, hands and checkpoints. What happens when is in chapter1.js.
import { heightAt } from './heights.js';
import { EVEN } from './chapter8.js';
import { TENSE } from '../game/vitals.js';
import { DreadHost } from './dread.js'; import { Leaks } from './leaks.js'; import { HUM } from './chapter6.js'; import { T as T12 } from './chapter12.js';
import * as THREE from 'three';
import { lighting } from '../render/materials.js';
import { WET } from '../render/bodyMesh.js';
import { StaticWorld } from '../sim/physics.js';
import { handFrame } from '../game/body.js';
import { ALARMS, Chapter1 } from './chapter1.js';
import { DOOR_BOX, PLACE } from './harmonyProps.js';
import { blink, drawPanel, RATE, drawGauge } from './panel.js';
import { LabHost, START as LAB_START } from './labHost.js';
import { UnityHost, START as UNITY_START } from './unityHost.js';
import { CONSOLE } from './nodeProps.js';
import { NodeHost, START as NODE_START } from './nodeHost.js';
import { PassHost, START as PASS_START } from './passHost.js';
import { RingHost, START as RING_START } from './ringHost.js';
import { PodHost, START as POD_START } from './podHost.js';
import { AirHost, START as AIR_START } from './airHost.js';
import { GloveHost, START as GLOVE_START } from './gloveHost.js';
import { WalkHost, START as WALK_START } from './walkHost.js';
import { GapHost, START as GAP_START } from './gapHost.js';
import { HomeHost, START as HOME_START } from './homeHost.js';

const V = (...a) => new THREE.Vector3(...a), X = V(1, 0, 0), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = (k, dt) => 1 - Math.exp(-k * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const el = (cls, parent) => { const d = document.createElement('div'); d.className = cls; parent.append(d); return d; };
const AJAR = 0.2, NAMES = { power: 'power', air: 'air', orbit: 'orbit' }, CALL_EVERY = 4.6;
const GAP = V(4.36, 0, -0.52), STRAP = V(4.36, 0, -0.515), VENT = V(...PLACE.vent), PANEL = V(...PLACE.panel);
// where each checkpoint puts the player: position, what he looks at
const START = { '1.1': [[9.78, 0.0, 0.8], [9.78, 0.0, 1.1]], '1.2': [[9.78, 0.0, 0.8], [9.2, 0.0, 0.2]], '1.3': [[8.4, 0.3, -0.2], [7.17, 0.5, -1.1]], '1.4': [[6.6, 0, 0], [4.5, 0, 0]], '1.5': [[5.4, 0, 0], [6.6, 0.1, 0.5]], end: [[5.6, 0, 0], [4, 0, 0]] };

// Mei and Ines are there: nobody drifts through them (centre, half size)
const BODIES = [{ c: [-2.95, -0.25, -0.56], h: [0.45, 0.16, 0.13] }, { c: [-9.15, 0.12, -0.28], h: [0.17, 0.46, 0.13] }, { c: [-9.15, -0.62, -0.42], h: [0.16, 0.32, 0.12] }, { c: [-9.15, 0.02, -1.0], h: [0.33, 0.75, 0.035] }, { c: [-8.22, 0.30, -0.985], h: [0.18, 0.12, 0.03] }].map((b) => ({ ...b, q: [0, 0, 0, 1] }));
const at0 = (m) => LAB_START[m] ?? UNITY_START[m] ?? NODE_START[m] ?? PASS_START[m] ?? RING_START[m] ?? POD_START[m] ?? AIR_START[m] ?? GLOVE_START[m] ?? WALK_START[m] ?? GAP_START[m] ?? HOME_START[m];
const LOW = 145, DARK_CITIES = 0; // kilometres up: far too close; and nobody down there with a light on
export const saved = () => { try { return localStorage.getItem('story'); } catch { return null; } };
/** What he did about his sister's call in chapter 1, for the pod in chapter 7: 'joined', 'snoozed' or null. */
export const savedCall = () => { try { return localStorage.getItem('story-call'); } catch { return null; } };
const saveCall = (c) => { try { localStorage.setItem('story-call', c); } catch { /* not remembered */ } };
/** The furthest chapter he has reached, so that any chapter up to it can be played again. */
export const furthest = () => { const n = (k) => { try { return parseInt(localStorage.getItem(k), 10) || 1; } catch { return 1; } }; return Math.min(12, Math.max(n('story'), n('story-far'))); };
export const CHAPTERS = ['The vent', 'The ring', 'The valve', 'The fall', 'The first pass', 'Two keys', 'Hook 7', 'Three minutes', 'The glove', 'The walk', 'The gap', 'The fall home'];
const save = (m) => { try { localStorage.setItem('story-far', Math.max(furthest(), parseInt(m, 10))); localStorage.setItem('story', m); } catch { /* private window: not remembered */ } };

export class StoryHost {
  constructor(deps) {
    Object.assign(this, deps); this.active = false; this.power = lighting.uPowerOn; this.maxExposure = 14; this.settings = { guided: true, captions: true };
    this.goal = el('goal', this.hud); this.caption = el('caption', this.hud); this.ended = el('ended', this.hud); this.props.root.visible = false;
    this.shears = this.floating.items.findIndex((i) => i.name === 'medical shears'); this.kit = this.floating.items.map((it, i) => (it.story ? i : -1)).filter((i) => i >= 0); this.stow();
    const act = (id) => () => this.use(id), P = this.props, item = (o) => ({ kind: 'story', ...o });
    this.items = [
      ...P.keys.map((k) => item({ id: k.id, v: k.at, label: `${k.id[0].toUpperCase() + k.id.slice(1)} alarm`, verb: 'silence', act: act(k.id), on: () => this.ch.mission !== '1.1' && !this.ch.muted.has(k.id) })),
      ...['join', 'snooze'].map((id) => item({ id, v: P.callAt[id], label: 'Call from Nadia', verb: id, act: act(id), on: () => this.ch.ringing })),
      item({ id: 'hatch', v: V(4.5, 0, -0.42), label: 'Hatch to the Lab', verb: 'pull', act: act('hatch'), on: () => !this.ch.freed && this.ch.mission > '1.2' && this.ch.cuts < 3 }),
      item({ id: 'pod', v: V(11.7, 0, 0), label: 'Escape pod', verb: 'look', act: () => this.interaction.show('Escape pod', 'Docked. Hatch closed. No power.', 5000), on: () => !this.pod.open }),
    ];
    this.lab = new LabHost(this, this.labProps); this.unity = new UnityHost(this, this.unityProps, this.ines); this.node = new NodeHost(this, this.nodeProps); this.pass = new PassHost(this, this.passProps); this.bodies = BODIES; this.doorBox = DOOR_BOX; this.ring = new RingHost(this, this.mats); this.pod = new PodHost(this, this.podProps, this.vehicleHatch); this.cross = new AirHost(this, this.airProps); this.outerBox = this.colliders.at(-1); this.glove = new GloveHost(this, this.gloveProps, this.tomas); this.walk = new WalkHost(this, this.walkProps); this.gap = new GapHost(this, this.gapProps, this.tomas); this.homeward = new HomeHost(this, this.homeProps, this.landProps, this.chuteProps); this.items.push(...this.walk.items, ...this.gap.items, ...this.homeward.items); this.items.push(...this.lab.items, ...this.unity.items, ...this.node.items, ...this.pass.items, ...this.ring.items, ...this.pod.items, ...this.cross.items, ...this.glove.items);
    this.hatchItem = this.items.find((i) => i.id === 'hatch');
    addEventListener('keydown', (e) => { if (this.active && e.code === 'Tab') { e.preventDefault(); this.showGoal(); } });
  }
  /** The room he counts as being in where the station's own list has none: the pod belongs to Harmony. */
  room(p) { return this.active && this.pod.open && p.x > 10 && p.x < 16.2 && Math.hypot(p.y, p.z) < 2 ? 'harmony' : null; }
  /** The first moments after a checkpoint: what is further on is drawn once now, so it does not stop the picture later. */
  get warm() { return this.time < 0.4; }
  /** Beyond the Lab the story keeps its own walls. */
  get whole() { return this.active && (this.pod.open || this.ring.on && this.ring.ch.shut); }
  /** May the story turn his head now? Not if that is switched off, and not while the player is turning it. */
  get leads() { return this.settings.guided && performance.now() - (this.player.turned ?? -1e4) > 1000; }
  later(run, seconds) { (this.timers ??= []).push(setTimeout(run, seconds * 1000)); }
  zone(id) { return this.station.zones.findIndex((z) => z.id === id); }
  /** Story items wait out of sight, far below, until they are needed. */
  stow() { this.kit.forEach((i, k) => { this.floating.items[i].object.visible = false; this.floating.put(i, [k * 2, -60, 0]); }); }

  start(at = '1.1') {
    this.stop(); this.active = true; const n = parseInt(at, 10), later = n >= 2; this.ch = new Chapter1(later ? 'end' : at, savedCall()); if (later) this.ch.events.length = 0; this.walk.warm(); const m = this.ch.mission, pl = this.player, P = this.props; this.time = 0; this.pulse = 0; this.glow = 0; this.swing = this.drawn = this.nudged = this.waited = 0; this.moment = this.cutting = this.lookedAt = this.part = this.tone = null; this.dropped = this.toldAlarms = false; this.angle = this.want = this.ch.freed ? Math.PI / 2 : this.ch.pulled ? AJAR : 0; this.shake = 0; this.sinceCall = 0;
    P.root.visible = true; lighting.uPowerOn.value = 1; this.floating.dropMat.envMapIntensity = 0.05; this.keep = this.interaction.items; this.interaction.items = this.items; this.interaction.story = true; document.getElementById('help')?.classList.add('off'); this.interaction.useHeld = (o, dir) => this.useHeld(o, dir); this.interaction.hide();
    this.closed = new StaticWorld([...this.colliders, DOOR_BOX]); this.open = new StaticWorld([...this.colliders, ...this.lab.o.boxes, ...BODIES]); this.world = this.ch.freed ? this.open : this.closed; this.floating.setBoxes([...this.colliders, ...this.lab.o.boxes, ...BODIES, ...(this.ch.freed ? [] : [DOOR_BOX])]);
    for (const i of this.kit) { const it = this.floating.items[i]; it.object.visible = true; this.floating.put(i, it.p, it.q, [-0.012 + 0.006 * (i % 4), 0.008 - 0.005 * (i % 3), -0.01], [0.3 - 0.1 * (i % 5), 0.25, 0.1 * (i % 3)]); }
    P.turns.forEach((t, i) => { t.visible = i >= this.ch.cuts; }); P.knot.visible = false; WET.value = m > '1.2' ? 1 : 0; P.bead.forEach((b, i) => { if (i >= 12) b.waiting = true; });
    this.kept ??= { altitude: this.clock.el.altitudeKm, cities: this.cities.value }; this.clock.el.altitudeKm = LOW; this.clock.el.heightKm = undefined; this.cities.value = DARK_CITIES; this.nodeProps.setShutters(0); this.toNight(); const [p, look] = later ? at0(at) : START[m]; pl.spawn(p, look); pl.eyeOffset.set(0, 0, 0); pl.held = m === '1.1'; pl.propellant = 1; this.home = pl.pos.clone(); this.away = m > '1.2';
    if (m === '1.1') { pl.eyeOffset.set(0, 0, 0.122); pl.assist = false; pl.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.26)); }
    this.labProps.root.visible = this.labProps.watch.visible = true; this.unityProps.root.visible = false; this.glove.present(true); if (n >= 3) { this.lab.begin('end'); [this.unity, this.node, this.pass, this.ring, this.pod, this.cross, this.glove, this.walk, this.gap, this.homeward].forEach((c, i) => { if (n >= i + 3) c.begin(n > i + 3 ? 'end' : at); }); } else if (later) this.lab.begin(at);
    this.lamps(1e3); this.body?.settle(1); this.resetExposure();
  }
  stop() {
    if (!this.active) return; this.active = false; this.dread?.end(); this.leaks?.end(); this.clock.el.heightKm = undefined; this.spacewalk.story = false; this.homeward.end(); this.gap.end(); this.walk.end(); this.glove.end(); this.lab.end(); this.unity.end(); this.node.end(); this.cross.end(); this.pod.end(); this.ring.end(); this.pass.end(); this.nodeProps.root.visible = false; if (this.kept) { this.clock.el.altitudeKm = this.kept.altitude; this.cities.value = this.kept.cities; this.kept = null; this.setTime(this.clock.t); } this.unityProps.root.visible = false; this.labProps.root.visible = this.labProps.watch.visible = false; this.timers?.forEach(clearTimeout); this.timers = []; this.audio.hush(); this.floating.held = this.kit.includes(this.floating.held) ? -1 : this.floating.held; const pl = this.player, u = this.grade.quad.material.uniforms;
    this.props.root.visible = false; lighting.uPowerOn.value = 0; this.floating.dropMat.envMapIntensity = 2.5; this.interaction.items = this.keep; this.interaction.story = false; this.interaction.useHeld = this.interaction.reachOut = null; this.world = null; this.floating.setBoxes(this.colliders); this.stow();
    pl.held = false; pl.assist = true; pl.eyeOffset.set(0, 0, 0); if (this.body) this.body.act = null; u.uLids.value = 1; u.uSoft.value = 0; this.audio.dull = 0; WET.value = 0; this.lamp.color.set(0xf2f6ff); this.lamp.angle = 0.62; this.lamp.distance = 14; this.lamp.intensity = 0; this.moment = this.cutting = null;
    for (const s of Object.values(this.loops ?? {})) s?.stop(); this.loops = null; for (const e of [this.goal, this.caption, this.ended]) e.classList.remove('on');
  }
  toNight() { const c = this.clock; c.timeScale = 1; const n = c.nextTransition(); if (Number.isFinite(n.seconds)) { if (n.event === 'sunset') this.setTime(c.t + n.seconds + 700); else if (n.seconds < 1500) { c.setTime(c.t + n.seconds + 20); const s = c.nextTransition(); this.setTime(c.t + s.seconds + 700); } } }

  /** The dread needs his heart, which is made after the story. */
  feels(vitals) { this.dread = new DreadHost(this, vitals); }

  /** How tense the mission being played is (vitals.js). */
  get chapters() { return [this.homeward, this.gap, this.walk, this.glove, this.cross, this.pod, this.ring, this.pass, this.node, this.unity, this.lab]; }
  get tension() { const c = this.chapters.find((h) => h.on && h.ch); return TENSE[(c?.ch ?? this.ch)?.mission] ?? 0.2; }

  /** Moments that belong to silence: no tension music at all (SOUND.md, "Tension music"). */
  get quiet() {
    const c = (this.chapters.find((h) => h.on && h.ch)?.ch ?? this.ch); switch (c?.mission) {
      case '2.3': return true; // Mei
      case '6.1': return c.hum !== null && c.hum >= HUM.stop - 0.6; // the hum has stopped
      case '6.2': return c.t < 1.5 && c.fails === 0;
      case '7.1': case '7.2': return c.screen !== 'call'; // hook 7 stays red, and the nine seconds of what happened to it
      case '9.1': return true; // Tomas
      case '11.2': return c.phase === 'flight'; // the gap, once the tether is open
      case '12.1': return c.run !== null && c.run > T12.fade; // the station is gone, and the way down
    } return false;
  }

  /** The pressure in the Lab in kPa: ordinary, until the explosion holes its walls; then nothing, until he lets some in. */
  get labAir() { const c = this.cross.on ? this.cross.ch : null; if (c) return c.even === null || c.mission === 'end' ? 0 : c.level ? 101.3 * c.pressure : 42 * (1 - (1 - c.even / EVEN) ** 2); const r = this.ring.on ? this.ring.ch : null; return this.pod.on || this.glove.on || this.walk.on || r && (r.mission === 'end' || r.shut && r.x >= 1) ? 0 : 101; }

  /** A mission starts: its goal is shown and it becomes the checkpoint. over: the name of the chapter that has just ended, if nothing follows it yet. */
  mission(id, goal, over = null) {
    this.interaction.toast.classList.remove('on'); this.ch.goalText = goal; this.goal.classList.remove('on'); if (goal) this.showGoal(); if (id && id !== '1.1') save(id);
    if (over) { this.ended.innerHTML = `<b>End of ${over}</b><span>The next chapter is not built yet. Look around, or press Esc.</span>`; this.ended.classList.add('on'); }
  }
  /** A chapter has been played to its end: the next one begins. */
  chapterDone(n) { if (n === 2) this.unity.begin(); else if (n === 3) this.node.begin(); else if (n === 4) this.pass.begin(); else if (n === 5) this.ring.begin(); else if (n === 6) this.pod.begin(); else if (n === 7) this.cross.begin(); else if (n === 8) this.glove.begin(); else if (n === 9) this.walk.begin(); else if (n === 10) this.gap.begin(); else if (n === 11) this.homeward.begin(); else this.mission(null, null, `chapter ${n}`); }
  use(id) {
    const f = { holding: this.floating.held === this.shears }; if (!this.ch.act(id, f)) return;
    const it = this.items.find((i) => i.id === id); if (!f.holding) this.body?.use(it.v);
  }
  /** With something in hand: the shears work on the strap. */
  useHeld(o, dir) {
    if (this.floating.held !== this.shears || this.ch.mission !== '1.5' || this.ch.cuts >= 3 || this.cutting || !this.nearHatch) return null;
    const to = STRAP.clone().sub(o); return to.normalize().dot(dir) > 0.8 ? { label: 'Strap', verb: 'cut', v: STRAP, act: () => this.use('hatch') } : null;
  }
  showGoal() { const g = this.ch.goalText; if (!g) return; this.goal.textContent = g; this.goal.classList.add('on'); this.goalLeft = 7; }
  /** Words for a sound that matters, with an arrow towards it. */
  sound(text, p = null) {
    if (!this.settings.captions) return; let arrow = '';
    if (p) { const d = V().copy(p).sub(this.camera.position).applyQuaternion(this.camera.quaternion.clone().invert()); arrow = d.z < 0 && Math.abs(d.x) < -d.z * 0.7 ? '' : d.x < 0 ? '← ' : '→ '; }
    this.caption.textContent = `${arrow}${text}`; this.caption.classList.add('on'); this.captionLeft = Math.min(9, Math.max(5, 3 + text.length * 0.09));
  }

  on(e) {
    this.vitals?.feel(e.type); const a = this.audio, P = this.props;
    if (e.type === 'mission') {
      if (e.mission === 'end') this.lab.begin(); else this.mission(e.mission, e.goal);
      if (e.mission === '1.2') { this.player.held = false; this.home.copy(this.player.pos); }
    }
    if (e.type === 'goal') { this.ch.goalText = e.goal; if (e.goal) this.showGoal(); else this.goal.classList.remove('on'); }
    if (e.type === 'say') this.later(() => a.speak(e.text), e.after ?? 0);
    if (e.type === 'hint') this.interaction.notify(e.text, 6000);
    if (e.type === 'adrift') { this.player.spin.add(V(0.1, 0.5, 0.22)); this.player.assist = true; }
    if (e.type === 'hand') { this.interaction.toast.classList.remove('on'); this.goal.classList.remove('on'); }
    if (e.type === 'hand') this.moment = { t: 0, q: this.player.quat.clone() };
    if (e.type === 'mute') { a.play('button', null, 1.2); this.loops?.[e.what]?.level(0); this.sound(`The ${NAMES[e.what]} alarm stops`); P.keys.find((k) => k.id === e.what).down = 1; }
    if (e.type === 'snooze') { if (!e.byItself) a.play('button'); saveCall('snoozed'); this.sound('The call goes quiet'); }
    if (e.type === 'join') { a.play('button'); saveCall('joined'); this.sound('An open line, nobody on it'); }
    if (e.type === 'jam') { a.play('pry', GAP); this.later(() => a.play('bump', GAP), 0.42); this.want = AJAR; this.shake = 1; this.sound('The hatch jams', GAP); }
    if (e.type === 'rattle') { a.play('latch', GAP, 0.7); this.shake = 0.6; }
    if (e.type === 'cut') { this.cutting = { t: 0, n: e.n }; a.once(`strap-${e.n}`, STRAP, 0.5); this.sound(['The blades rasp', 'The strap rips', 'The strap snaps'][e.n - 1]); }
    if (e.type === 'open') { this.want = Math.PI / 2; a.play('hatch', GAP); this.sound('A low hum from the Lab', GAP); }
  }

  /** Before the picture is drawn, after the player and the spacewalk have moved. */
  /** What cannot be seen from Tranquility or the Cupola is not drawn from there. */
  hideFar() { const e = this.camera.position, west = e.x < -5.5, deep = west && (e.z < -4.1 || e.y < -1.2); this.labProps.root.visible = !(west && e.z < -1.7); if (west && e.z < -1.7) { this.burst.root.visible = false; if (this.mei) this.mei.group.visible = false; } if (west && e.z > 2.4) { this.labProps.root.visible = this.burst.root.visible = this.unityProps.root.visible = false; if (this.mei) this.mei.group.visible = false; } if (deep) this.unityProps.root.visible = false; this.ines.group.visible = !deep && this.unityProps.root.visible; if (this.nodeProps.root.visible) this.nodeProps.root.visible = e.x < -4.5; }
  update(dt) {
    if (!this.active) return; const c = this.ch, pl = this.player, cam = this.camera, P = this.props, a = this.audio, dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    if (this.time === 0 && !a.live && a.started && (this.waited = (this.waited ?? 0) + dt) < 6) { this.grade.quad.material.uniforms.uLids.value = 0; return; } // the sounds are still being made
    { const N = this.node, el = this.clock.el, want = heightAt({ contact: N?.on ? N.ch?.contact : undefined, passing: !!this.pass?.on, left: this.pass?.left ?? null }); el.heightKm = el.heightKm === undefined ? want : el.heightKm + (want - el.heightKm) * (1 - Math.exp(-dt * 0.25)); }
    this.time += dt; this.nearHatch = cam.position.x < 5.7; const gap = GAP.clone().setY(cam.position.y * 0.5).sub(cam.position), far = gap.length();
    if (pl.pos.distanceTo(this.home) > 0.55) this.away = true;
    c.update(dt, { offVent: THREE.MathUtils.radToDeg(dir.angleTo(V(0, 0, 1))), looked: (this.lookedAt ??= dir.clone()).angleTo(dir) > 0.12, speed: pl.vel.length(), rail: !!pl.rail, pushed: this.away || pl.events.some((e) => e.type === 'push'), holding: this.floating.held === this.shears, nearHatch: this.nearHatch, throughGap: far < 1.05 && gap.normalize().dot(dir) > 0.95 });
    for (const e of c.events.splice(0)) this.on(e);

    // eyes and ears waking up; the face comes away from the vent
    const u = this.grade.quad.material.uniforms, waking = c.mission === '1.1'; u.uLids.value = Math.min(c.lids, 1 - this.lab.dark, 1 - this.pass.dark, 1 - this.ring.dark, 1 - (this.cross.dark ?? 0)); u.uSoft.value = waking ? 0.03 * (1 - ease((c.t - 8.5) / 3.5)) : 0.02 * Math.max(this.lab.hurt ?? 0, this.pass.hurt, this.ring.hurt); a.dull = Math.max(c.dull ?? 0, this.pass.dull);
    if (!waking && pl.eyeOffset.lengthSq() > 1e-7) pl.eyeOffset.multiplyScalar(Math.exp(-dt * (c.mission === '1.2' && !this.away ? 0 : 2.5)));
    this.waking = waking;

    if (this.moment) this.redHand(dt); this.lamps(dt); this.sounds(dt); this.door(dt); this.lab.update(dt, c.freed ? 1 : c.pulled ? 0.6 : 0); this.unity.update(dt); this.node.update(dt); this.pass.update(dt); this.ring.update(dt); this.pod.update(dt); this.cross.update(dt); this.glove.update(dt); this.hideFar(); this.walk.update(dt); this.gap.update(dt); this.homeward.update(dt); this.dread?.update(dt); (this.leaks ??= new Leaks(this, this.scene, this.burst.noise)).update(dt); this.beads(dt); this.keepShears(dt);
    P.fan.rotation.z -= dt * 17; P.keys.forEach((k) => { k.down = Math.max(c.muted.has(k.id) ? 0.35 : 0, k.down - dt * 3); k.group.position.z = 0.0695 - 0.007 * k.down; k.lamp.visible = !c.muted.has(k.id) && (this.time * RATE[k.id]) % 1 < 0.5; });
    { const k = Math.round(this.labAir), g = P.gauge; if (g && k !== this.gauged) { this.gauged = k; drawGauge(g.ctx, k); g.tex.needsUpdate = true; } }
    const left = this.ring.on ? this.pass.ch.left : null, face = left !== null ? (this.camera.position.x < 3.5 ? this.drawn : `left${Math.ceil(left)}`) : `${[...c.muted]}${c.ringing ? `${Math.floor(this.time * 8)}${this.interaction.focus?.id}` : ALARMS.map((id) => !c.muted.has(id) && blink(id, this.time))}${c.call}`; if (face !== this.drawn) { this.drawn = face; drawPanel(P.screen.ctx, { muted: c.muted, calling: c.calling, call: c.call, aim: this.interaction.focus?.id, time: this.time, left }); P.screen.tex.needsUpdate = true; }
    if (this.goalLeft > 0 && (this.goalLeft -= dt) <= 0) this.goal.classList.remove('on'); if (this.captionLeft > 0 && (this.captionLeft -= dt) <= 0) this.caption.classList.remove('on');
  }

  /** His hand goes to the back of his head and comes back dark; the panel's white light turns it red. */
  redHand(dt) {
    const m = this.moment, cam = this.camera, pl = this.player, D = 5.4; m.t += dt; m.q.slerp(cam.quaternion, damp(6, dt)); const t = m.t; if (t > D || !this.body) { this.moment = null; if (this.body) this.body.act = null; return; }
    const local = (v) => v.applyQuaternion(m.q), back = V(-0.1, 0.03, 0.15), front = V(-0.085, -0.185, -0.33), k = ease((t - 1.35) / 1.0);
    const p = local(back.lerp(V(-0.26, -0.16, -0.12), Math.min(1, k * 2)).lerp(front, Math.max(0, k * 2 - 1))).add(cam.position); m.hand = p;
    const along = V(0.46, 0.58, -0.70), show = handFrame(local(V(-0.22, -0.30, -0.93)), local(along.clone())), toPanel = PANEL.clone().sub(p).normalize(), lit = handFrame(toPanel.negate().addScaledVector(local(V(-0.22, -0.30, -0.93)), 5).normalize(), local(along.clone().add(V(0.05, 0.04, -0.02))));
    const q = handFrame(local(V(-0.5, 0.2, 0.85)), local(V(0.6, 0.75, 0.2))).slerp(show, ease(k * 2.1)).slerp(lit, ease((t - 2.9) / 1.2)); this.body.act ??= { L: () => ({ p: m.hand, q: m.turn }) }; m.turn = q;
    if (t > 1.0) WET.value = Math.min(1, WET.value + dt * 4);
    if (t > 1.9 && !m.beads) { m.beads = true; const w = local(V(0, 0, -1)); this.props.bead.forEach((b, i) => { if (i < 12) return; b.waiting = false; b.p.copy(p).add(local(V((i % 5) * 0.05 - 0.02, ((i * 7) % 5) * 0.035 - 0.06, (i % 3) * 0.05 - 0.02))); b.v.copy(w).multiplyScalar(-0.02).add(V(0.01 * (i % 3), 0.006 * ((i % 4) - 1.5), 0)); }); }
    if (this.leads && t > 0.2 && t < D - 0.7) { // the view eases round until the panel's light comes from the left, across the palm; the mouse still turns it a little
      const to = PANEL.clone().sub(cam.position).applyAxisAngle(UP, -0.95).setY(0.05), look = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), to, UP)); pl.quat.slerp(look, damp(1.8 * ease((t - 0.2) / 0.8) * ease((D - 0.7 - t) / 0.5), dt));
    }
  }

  /** Harmony turns red with the alarms and settles to a low amber once they stop; the Lab stays dark. */
  lamps(dt) {
    const c = this.ch, P = this.props, on = ALARMS.filter((id) => !c.muted.has(id)), w = lighting.uPower.value, L = c.awake ? 1 : 0;
    let beat = 0; for (const id of on) beat += 0.5 + 0.5 * Math.sin(6.2832 * RATE[id] * this.time); beat = on.length ? beat / on.length : 0; this.pulse += (beat - this.pulse) * damp(9, dt);
    const red = on.length / 3, k = damp(1.6, dt), target = V(0.030 + 0.200 * (1 - red), 0.0022 + 0.128 * (1 - red), 0.0016 + 0.086 * (1 - red)).addScaledVector(V(0.19, 0.0065, 0.0045), red * (0.45 + 0.75 * this.pulse)).multiplyScalar(L);
    this.tone ??= target.clone(); this.tone.lerp(target, dt > 10 ? 1 : on.length ? damp(12, dt) : k); this.station.zones.forEach((_, i) => w[i].set(0.0004, 0.0004, 0.0006)); w[this.zone('harmony')].copy(this.tone); w[this.zone('destiny')].set(0.016, 0.0062, 0.0034); w[this.zone('tranquility')].set(0.044, 0.030, 0.020).multiplyScalar(this.ambient ?? 1); w[this.zone('cupola')].set(0.0030, 0.0022, 0.0016).multiplyScalar(this.ambient ?? 1); w[this.zone('unity')].set(0.115, 0.125, 0.145).multiplyScalar(this.ambient ?? 1);
    P.beacons.forEach((d, i) => { const s = on.length ? 0.25 + 9 * this.pulse * (0.7 + 0.3 * Math.sin(i * 2 + this.time)) : 0.12; d.material.color.setRGB(s, s * 0.035, s * 0.02); });
    // the panel's white work lamp is the only white light in the room
    // (one lamp in the scene plays each of these parts in turn, going dark in between)
    if (c.mission === 'end' && this.lampLent?.()) return;
    const hand = this.moment?.hand && V(0, 0, -0.095).applyQuaternion(this.moment.turn).add(this.moment.hand), bench = PANEL.clone().add(V(0, 0.186, 0.11)), exit = V(...PLACE.exit), inNode = this.camera.position.z < -1.4 && this.camera.position.x < -5.5, blast = this.ring.on && this.ring.ch.mission === '6.2' && !this.ring.ch.shut, there = this.glove.light, part = there ? 'glove' : this.unity.hand?.p || this.cross.wear?.t > 0 ? 'take' : this.cross.on && this.cross.ch.way && this.camera.position.x <= -4.4 && this.camera.position.x > -6.8 ? 'home' : this.cross.on && this.cross.ch.open && this.camera.position.x < 4.4 && this.camera.position.x > -4.4 ? (this.camera.position.x < -2.2 ? 'seal' : 'stars') : this.pod.open && this.camera.position.x > 11.5 ? 'pod' : blast ? 'blast' : this.ring.k > 0.3 ? 'keys' : inNode ? (this.camera.position.y < -1.2 ? 'console' : 'node') : this.unity.on && this.camera.position.x < -4.4 ? (this.unity.ch.mission === '3.1' ? 'valve' : 'tape') : this.lab.on && this.camera.position.x < -1.5 ? 'mei' : c.mission === '1.1' ? 'vent' : hand && this.moment.t > 1 ? 'hand' : c.mission >= '1.4' && this.want < 1 && this.camera.position.x < 5.75 ? 'hatch' : this.want > 1 && this.swing > 0.6 && this.camera.position.x < 5.75 || this.camera.position.x < 4.3 ? 'lab' : 'panel';
    const near = hand && this.camera.position.clone().sub(hand).setLength(0.42).addScaledVector(bench.clone().sub(hand).normalize(), 0.62).add(hand);
    const [from, aim, power, colour, angle] = there ?? { home: [V(-7.1, 0.85, 0.40), V(-4.7, -0.05, 0.0), 1.5, 0xdfe6ff, 0.75], stars: [V(2.4, 0.92, 0.35), V(-2.2, -0.35, -0.1), 1.7, 0x9fbcff, 0.95], seal: [V(-2.5, 0.85, 0.30), V(-4.3, -0.05, -0.1), 0.8, 0xb9ccff, 0.85], pod: [V(14.55, 0.92, 0.42), V(15.05, -0.45, -0.38), 1.5, 0xe9f1ff, 0.95], blast: [V(-1.15, 0.42, 0.25), V(4.4, -0.1, -0.1), 1.5, 0xc4d8ff, 0.85], keys: [V(-2.5, 0.92, 0.45), V(-2.45, 0.08, -0.95), 1.9, 0xffd2a4, 0.95], vent: [V(9.5, 0.3, 0.72), VENT, 0.17 * (0.5 + 0.7 * this.pulse), 0xff2a14, 0.62], hand: [near, hand, 0.14 * ease(((this.moment?.t ?? 0) - 2.2) / 1.6), 0xf2f6ff, 0.36], hatch: [V(4.84, 0.4, -0.16), V(4.37, -0.03, -0.49), this.ring.on ? 0.55 : 0.14, 0xffe2c0, 0.5], take: [V(0.25, 0.30, 0.05).applyQuaternion(this.camera.quaternion).add(this.camera.position), this.unity.hand?.p ?? this.cross.maskModel.position, 0.75, 0xf4f2ff, 0.55], node: [V(-7.2, 0.95, -2.15), V(-7.2, -0.25, -5.6), 3.2, 0xffcf9e, 1.0], console: [V(-7.05, -1.75, -4.35), CONSOLE, 0.16, 0xfff0dc, 0.42], valve: [V(-8.15, 0.92, 0.10), V(-9.16, 0.10, -0.78), 2.6, 0xf0f2ff, 0.50], tape: [V(-8.0, 0.95, 0.30), V(-8.72, 0.12, -0.85), 2.2, 0xf0f2ff, 0.66], mei: [V(-2.35, 0.86, 0.35), V(-3.32, -0.02, -0.72), 1.1, 0xffc896, 0.5], lab: [V(3.5, 0.90, 0.40), V(-0.9, -0.16, -0.12), 3.4, 0xffdcb8, 0.62], panel: [bench, V(7.3, 0.1, 0.4), 0.85, 0xf2f6ff, 0.62] }[part];
    const l = this.lamp, k2 = damp(9, Math.min(dt, 1)); this.part ??= part; if (part !== this.part) { this.glow *= 1 - k2; if (this.glow < 0.004) { this.part = part; this.glow = 0; } } else { l.position.copy(from); l.target.position.copy(aim); l.color.set(colour); l.angle = angle; l.distance = part === 'hand' ? 1.2 : 14; this.glow += (power * 0.45 * L - this.glow) * k2; }
    l.intensity = this.glow;
    l.updateMatrixWorld(); l.target.updateMatrixWorld(); this.maxExposure = 7;
  }

  sounds(dt) {
    const a = this.audio, c = this.ch; if (!a.live) return;
    this.loops ??= { ...Object.fromEntries(ALARMS.map((id) => [id, a.loopAt(`alarm-${id}`, PLACE.panel, { power: 0.2, air: 0.13, orbit: 0.085 }[id], 'alarms')])), fan: a.loopAt('voice-harmony', PLACE.vent, 2.4, 'ambience', 0.35), ring: a.loopAt('ring', [3.2, 0, 0], 0.5, 'ambience', 1.2), line: a.loopAt('line', PLACE.panel, 0.05, 'effects') };
    for (const id of ALARMS) this.loops[id]?.level(c.muted.has(id) ? 0 : c.alarmLevel); this.loops.fan?.level(1); this.loops.line?.level(c.call === 'joined' ? 1 : 0); this.loops.ring?.level(c.freed ? 1 : c.pulled ? 0.18 : 0);
    if (c.mission === '1.1' && c.t > 5.6 && !this.toldAlarms) { this.toldAlarms = true; this.sound('Three alarms, out of step'); }
    if (c.mission >= '1.3' && !c.call && (this.sinceCall -= dt) < 0) { this.sinceCall = CALL_EVERY; a.once('call', PLACE.panel, [0.03, 0.05, 0.09, 0.2][c.muted.size], 'alarms'); if (c.calling) this.sound('A cheerful two-note call', PANEL); }
  }

  door(dt) {
    const P = this.props, speed = this.want > 1 ? 0.75 : 5; this.angle += (this.want - this.angle) * damp(speed * ease((this.swing = this.want > 1 ? (this.swing ?? 0) + dt : 0) / 1.4 + (this.want > 1 ? 0 : 1)), dt); this.shake = Math.max(0, this.shake - dt * 2.2);
    P.door.rotation.y = this.angle + 0.006 * this.shake * Math.sin(this.time * 46); if (this.angle > 1.1 && this.world !== this.open) { this.world = this.open; this.floating.setBoxes([...this.colliders, ...this.lab.o.boxes, ...BODIES]); }
    for (const t of P.turns) t.scale.setScalar(1); // taut until cut
    const cut = this.cutting, I = this.interaction;
    if (cut) {
      cut.t += dt; const y = [0.055, 0, -0.055][cut.n - 1]; I.reachOut = { p: V(4.375, y, -0.5), tip: [0, 0.012, -0.125], k: Math.sin(Math.PI * clamp(cut.t / 0.8, 0, 1)) ** 0.7 };
      if (cut.t > 0.42) P.turns[cut.n - 1].visible = false;
      if (cut.t > 0.42 && cut.n === 3 && !P.knot.visible) { P.knot.visible = true; P.knot.position.set(4.46, 0.02, -0.46); P.knot.rotation.set(0.3, 0.2, 1.1); this.knot = V(0.16, 0.035, 0.1); }
      if (cut.t > 0.8) { this.cutting = I.reachOut = null; }
    }
    if (P.knot.visible) { P.knot.position.addScaledVector(this.knot, dt); this.knot.multiplyScalar(Math.exp(-dt * 0.16)); P.knot.rotation.x += dt * 0.35; P.knot.rotation.y += dt * 0.22; if (P.knot.position.x > 9.9) this.knot.set(0, 0, 0); }
  }

  /** Blood keeps its own slow way back to the vent. */
  beads(dt) {
    const P = this.props, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(), goal = VENT.clone().add(V(0, 0, -0.072));
    P.bead.forEach((b, i) => {
      if (!b.stuck && !b.waiting) { const d = goal.clone().sub(b.p), l = d.length(); b.v.addScaledVector(d.multiplyScalar(1 / Math.max(l, 0.05)), dt * 0.035).clampLength(0, 0.13); if (l > 0.12) b.p.addScaledVector(b.v, dt); }
      const w = b.stuck ? 0 : 0.1 * Math.sin(this.time * 7 + i); s.set(b.r * (1 + w), b.r * (1 - w * 0.5), b.stuck ? b.r * 0.72 : b.r); P.beads.setMatrixAt(i, m.compose(b.waiting ? s.clone().multiplyScalar(0).add(V(0, -50, 0)) : b.p, q, s));
    }); P.beads.instanceMatrix.needsUpdate = true;
  }

  /** The shears drift slowly round the middle of the room; dropped, they end up at the vent like everything else. */
  keepShears(dt) {
    const f = this.floating; if (f.held === this.shears) { this.dropped = true; return; } if ((this.nudged = (this.nudged ?? 0) + dt) < 0.1) return; const d = this.nudged; this.nudged = 0;
    const o = this.shears * 16, p = V(f.state[o], f.state[o + 1], f.state[o + 2]), v = V(f.state[o + 3], f.state[o + 4], f.state[o + 5]), t = this.time * 0.12;
    const goal = this.dropped ? VENT.clone().add(V(-0.1, 0.12, -0.14)) : V(7.0 + 0.7 * Math.cos(t), 0.15 + 0.2 * Math.sin(t * 1.7), 0.42 + 0.2 * Math.sin(t)), want = goal.sub(p), l = want.length(); want.multiplyScalar(Math.min(0.22, l * 0.5) / Math.max(l, 1e-3));
    f.nudge(this.shears, want.sub(v).multiplyScalar(Math.min(1, d * 0.9)));
  }
}
