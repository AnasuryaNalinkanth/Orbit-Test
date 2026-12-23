// The player's own body, seen in first person. The eyes are the camera; everything else follows:
//  - the torso turns after the head, leans back in tight spaces and keeps the legs out of the walls,
//  - each hand looks for something to do (rail, wall, held object, button), reaches for it, stays
//    planted in the world while the body moves past, and lets go when the arm runs out.
import * as THREE from 'three';
import { EYE, LENGTH, joint } from '../scene/skeleton.js';
import { HAND_BASIS, GRIPS, mixGrip, poseFingers } from './pose.js';
import { Breath, closeFingers, spring } from './alive.js';
import { createFigure, filled, tinted } from '../render/bodyMesh.js';
import { createChestUnit } from '../render/chestUnit.js';
import { packColour } from '../render/raytrace.js';
import GRASPS from './grasps.json' with { type: 'json' };
import { HOW } from './holds.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), UP = V(0, 1, 0);
const REACH = LENGTH.upper + LENGTH.fore;
const STRETCH = 1.12, SHRUG = 0.12, FAR = REACH * STRETCH + SHRUG - 0.02; // hands reach a little further than a real arm, so they meet in view
const TIP = V(-0.03, 0, -0.178); // contact points in the hand frame
const RAIL_OUT = 0.05;    // the bar stands this far off the points that define a rail (see stationBuilder.js)
const HOLD = 0.35;        // hands are this far apart when climbing along a rail
const ease = (t) => t * t * (3 - 2 * t), clamp = THREE.MathUtils.clamp, damp = (r, dt) => 1 - Math.exp(-r * dt);

/** Rotation whose -Z is `fingers` and whose +Y is as near as possible to `back`. */
export function handFrame(back, fingers, out = Q()) {
  const z = fingers.clone().negate().normalize(), x = V().crossVectors(back, z);
  if (x.lengthSq() < 1e-6) x.crossVectors(Math.abs(z.y) < 0.9 ? UP : X, z);
  x.normalize();
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z));
}
/** How a hand holds something (grasps.json): where it lies in the hand's frame, and the finger angles. The left hand mirrors the right. */
const holds = new Map();
export function holdOf(name, glove = false, side = 'R') {
  const key = name + glove + side; if (holds.has(key)) return holds.get(key); const g = GRASPS[name]?.[glove ? 'glove' : 'skin']; if (!g) return null; const e = side === 'R' ? 1 : -1;
  const curl = Object.fromEntries(Object.entries(g.curl).map(([k, c]) => [k, c.slice()])), ready = Object.fromEntries(Object.entries(curl).map(([k, c]) => [k, k === 'thumb' ? [c[0] - 0.25, c[1] * 0.5, c[2] * 0.4, c[3], c[4]] : [c[0] * 0.55, c[1] * 0.45, c[2] * 0.4, c[3], 0]]));
  const h = { p: V(g.p[0] * e, g.p[1], g.p[2]), q: new THREE.Quaternion(g.q[0], g.q[1] * e, g.q[2] * e, g.q[3]), curl, ready: { curl: ready } }; h.inv = h.q.clone().invert(); holds.set(key, h); return h;
}
/** The hand (wrist position and rotation) that has the held thing at p, turned by q. */
const handFor = (h, p, q) => { const hq = q.clone().multiply(h.inv); return { p: p.clone().sub(h.p.clone().applyQuaternion(hq)), q: hq }; };
/** Hand rotation from the way the fingers point and the way the thumb's side faces. */
const facing = (fingers, thumb, e = 1) => { const z = V(...fingers).negate().normalize(), x = V(...thumb).multiplyScalar(-e); x.addScaledVector(z, -x.dot(z)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); };
const DROPLET = { p: V(-0.012, -0.06, -0.105), q: Q(), inv: Q(), curl: GRIPS.hold.curl, ready: GRIPS.relaxed }, CARRY = { at: [0.1, -0.12, -0.42], fingers: [-0.5, 0.3, -0.8], thumb: [-0.1, 0.9, 0.4] };
const basis = (d, h) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, h, V().crossVectors(d, h)));

const REST = Object.fromEntries(['R', 'L'].map((s) => {
  const dir = V(...joint('fore' + s)).sub(V(...joint('upper' + s))).normalize(), hinge = V().crossVectors(dir, V(0, 0, -1)).normalize();
  return [s, { dir, inv: basis(dir, hinge).invert(), hand: HAND_BASIS[s].clone().invert() }];
}));

/** Elbow position and joint rotations (world) for an arm from s to wrist w. pole: where the elbow points. */
export function solveArm(side, s, w, pole, stretch = 1) {
  const d = w.clone().sub(s), l1 = LENGTH.upper * stretch, l2 = LENGTH.fore * stretch, len = clamp(d.length(), 0.09, (l1 + l2) * 0.9985);
  d.normalize();
  const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = pole.clone().addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-6) p.set(0, -1, 0).addScaledVector(d, d.y); p.normalize();
  const elbow = s.clone().addScaledVector(d, a).addScaledVector(p, h), wrist = s.clone().addScaledVector(d, len);
  const u = elbow.clone().sub(s).normalize(), f = wrist.clone().sub(elbow).normalize(), hinge = V().crossVectors(d, p).negate().normalize();
  return { elbow, wrist, upper: basis(u, hinge).multiply(REST[side].inv), fore: basis(f, hinge).multiply(REST[side].inv) };
}

/** How far, in degrees, a wrist is past what a person can do. S, elbow, wrist: the arm; q: the hand. The same rules as dev/wrist.js. */
export function wristStrain(side, S, elbow, wrist, q) {
  const e = side === 'L' ? -1 : 1, f = wrist.clone().sub(elbow).normalize(), fingers = V(0, 0, -1).applyQuaternion(q), palm = V(0, -1, 0).applyQuaternion(q), thumb = V(-e, 0, 0).applyQuaternion(q), deg = 180 / Math.PI, on = f.dot(fingers);
  const bend = Math.atan2(-f.dot(palm), on) * deg, dev = Math.atan2(-f.dot(thumb), on) * deg, biceps = S.clone().sub(elbow); biceps.addScaledVector(f, -biceps.dot(f)).normalize();
  const pn = palm.addScaledVector(f, -palm.dot(f)), turn = Math.atan2(pn.dot(biceps), pn.dot(V().crossVectors(biceps, f).multiplyScalar(e))) * deg, past = (x, lo, hi) => Math.max(0, x - hi, lo - x);
  return past(bend, -62, 72) + 1.5 * past(dev, -32, 18) + (pn.length() > 0.3 ? past(turn, -82, 88) : 0);
}

export function createBodyMaterials(patch) {
  const std = (o, opt) => tinted(patch(new THREE.MeshPhysicalMaterial(o), { probes: true, smudge: 0, ...opt }));
  const cloth = (color, sheen, kind) => { const m = patch(new THREE.MeshPhysicalMaterial({ color, roughness: 0.88, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(sheen) }), { probes: true, smudge: 0, detailStrength: 0 }); m.userData.kind = kind; return tinted(m); };
  // ior 1.4 gives the 2.8% white reflection measured for skin
  const skin = std({ color: 0xc09c88, roughness: 0.5, ior: 1.4, sheen: 0.12, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.5, 0.4, 0.35) }, { detailStrength: 0.0 }); skin.userData.kind = 'skin';
  // the head only casts a shadow: the camera sits inside it
  const head = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // white suit cloth, once for the cabin's light and once for sun and Earth
  const suit = (exterior) => { const m = patch(new THREE.MeshPhysicalMaterial({ color: 0xc9c9c4, roughness: 0.82, sheen: 0.25, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.35, 0.35, 0.36) }), { probes: true, exterior, smudge: 0, detailStrength: 0.16 }); m.userData.kind = 'metalMask'; return tinted(m); };
  const suitIn = suit(false), suitOut = suit(true);
  // hard parts of the chest unit, in both lights
  const unit = (exterior) => {
    const p = (o, opt) => { const m = patch(new THREE.MeshPhysicalMaterial(o), { probes: true, exterior, smudge: 0.2, detailStrength: 0.03, ...opt }); return exterior ? filled(m) : m; };
    return { metal: p({ color: 0xb4b7ba, roughness: 0.4, metalness: exterior ? 0.45 : 0.9 }) /* outside there is mostly black to reflect */, dark: p({ color: 0x1b1c1f, roughness: 0.48 }), red: p({ color: 0x9c1b14, roughness: 0.42 }), printed: (map) => p({ map, roughness: 0.55 }), screen: (map) => p({ color: 0x050505, roughness: 0.12, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: exterior ? 14 : 1.6 }) };
  };
  return { suit: suitIn, gloves: suitIn, helmet: head, suitOut, unitIn: unit(false), unitOut: unit(true), skin, shirt: cloth(0x3c4a62, 0x4c5a6c, 'knit'), trousers: cloth(0x7d7462, 0x6a6457, 'twill'), socks: cloth(0x9a9b9c, 0x777777, 'knit'), head };
}

const hex = (h) => packColour(...new THREE.Color(h).toArray()), LIMB = { suit: hex(0xc9c9c4), shirt: hex(0x47566d), skin: hex(0xc09c88), trousers: hex(0x776d58), socks: hex(0x9a9b9c) };
const SUIT_PARTS = ['suit', 'gloves', 'helmet'];
// Nothing pulls a body down here, so it lies whichever way there is room: these are the ways to try, as the bend of the
// neck (how far the torso leans on from the gaze), the roll of the torso and [hip, knee]. Comfortable ones are cheap.
const NECK = [0.4, 0.8, 0.05, 1.15, -0.25, 1.45], ROLL = [0, 0.4, -0.4], LEGS = [[0.7, 1.2], [0.3, 0.6], [1.35, 1.9], [0.1, 0.2], [1.8, 2.3], [1.0, 2.1]];
const euler = new THREE.Euler();

/** A figure as rounded limbs, for the live reflections. own: colours that differ from the player's. */
export function limbsOf(fig, suit = false, own = {}) {
  const B = fig.bone, C = { ...LIMB, ...own }, at = (n) => new THREE.Vector3().setFromMatrixPosition(B[n].matrixWorld).toArray(), k = suit ? 1.5 : 1, c = suit ? C.suit : null;
  const out = [[at('pelvis'), at('chest'), 0.15 * k, c ?? C.shirt], [at('head'), at('head'), 0.1 * k, c ?? C.skin]];
  for (const s of ['R', 'L']) out.push([at('upper' + s), at('fore' + s), 0.045 * k, c ?? C.shirt], [at('fore' + s), at('hand' + s), 0.034 * k, c ?? C.skin], [at('hand' + s), at('middle1' + s), 0.032 * k, c ?? C.skin], [at('thigh' + s), at('shin' + s), 0.075 * k, c ?? C.trousers], [at('shin' + s), at('foot' + s), 0.05 * k, c ?? C.trousers], [at('foot' + s), at('toe' + s), 0.04 * k, c ?? C.socks]);
  return out;
}

const EYES = V(...EYE);
export class Body {
  constructor(parts, materials, { player, camera, floating }) {
    Object.assign(this, { player, camera, floating, materials });
    this.fig = createFigure(parts, materials);
    this.root = this.fig.root;
    if (materials.unitIn) this.unit = createChestUnit(this.fig.bone.chest, materials.unitIn, materials.unitOut);
    this.frame = Q(); this.torso = Q(); this.legs = [0.7, 1.2]; this.goal = null; this.tries = 0; this.seed = 7;
    this.sway = V(); this.swing = V(); this.lean = V(); this.give = V(); this.giveVel = V(); this.lastVel = V(); this.turn = 0; this.breath = new Breath(); this.air = 0; this.time = 0; this.started = false;
    this.next = 'R'; this.press = null; this.fold = 0; this.solid = null; this.item = null; this.leanTo = V();
    this.hands = Object.fromEntries(['R', 'L'].map((s) => [s, {
      s, e: s === 'R' ? 1 : -1, mode: 'idle', t: 1, dur: 0.3, from: { p: V(), q: Q() }, target: { p: V(), q: Q() }, p: V(), q: Q(), lift: V(),
      grip: { curl: {} }, gripTo: GRIPS.relaxed, age: 0, shoulder: V(), out: V(), swing: 0,
    }]));
    this.setSuit(false);
    for (const h of Object.values(this.hands)) mixGrip(h.grip, GRIPS.relaxed, GRIPS.relaxed, 0);
  }

  /** Station clothes or the spacesuit. */
  setSuit(on) { this.suit = on; for (const [n, m] of Object.entries(this.fig.meshes)) m.visible = SUIT_PARTS.includes(n) === on; if (this.unit) this.unit.group.visible = on; }

  /** Rounded limbs for the ray tracer: [start, end, radius, colour]. */
  limbs() { return limbsOf(this.fig, this.suit); }

  /** Use the right hand to press something at world position p. */
  use(p) { this.press = { p: p.clone(), t: 0 }; }

  /** Jump straight to the pose for the current camera (after a teleport, or for a still picture). */
  settle(seconds = 2) { this.started = false; for (let i = 0; i < seconds * 30; i++) this.update(1 / 30); }

  /** What hands and limbs may not pass through: the drawn shapes if known, else the rough boxes. */
  get touch() { return this.solid ?? this.player.world; }

  /** The suit's look in sunlight or under the cabin's lamps. */
  wearOutside(on) { for (const n of ['suit', 'gloves']) if (this.fig.meshes[n]) this.fig.meshes[n].material = on ? this.materials.suitOut : this.materials.suit; this.unit?.outside(on); }

  update(dt) {
    if (this.away) { this.root.visible = false; return; } // the camera is not in his eyes just now
    this.root.visible = this.suit || (!this.player.eva && !this.outside); // no bare skin in space
    if (this.suit) this.wearOutside(!!this.player.eva);
    if (this.suit && dt > 0) { this.worn = (this.worn ?? 0) + dt / 60; this.unit?.set({ oxygen: 1 - this.worn / 420, power: 1 - this.worn / 450, minutes: Math.max(0, 390 - this.worn) }); } // supplies for about seven hours
    if (!this.root.visible || dt <= 0) { this.item = null; return; }
    this.time += dt;
    this.#living(dt);
    const t0 = performance.now(); this.#torso(dt);
    for (const s of ['R', 'L']) this.#hand(this.hands[s], dt);
    this.root.updateMatrixWorld(true);
    this.#carry(dt); this.ms = (this.ms ?? 0) * 0.98 + 0.02 * (performance.now() - t0); this.msMax = Math.max((this.msMax ?? 0) * 0.999, performance.now() - t0);
  }

  /** Effort, breath, and the body carrying on a little when the hands or a wall stop it. */
  #living(dt) {
    const pl = this.player, ev = pl.events ?? [];
    for (const e of ev) if (e.type === 'hands') this.breath.work(0.10); else if (e.type === 'push' || e.type === 'bump') this.breath.work(0.18);
    if (pl.charging) this.breath.work(0.25 * dt);
    this.air = this.breath.update(dt);
    const stop = this.lastVel.clone().sub(pl.vel); if (stop.length() > 3) stop.set(0, 0, 0); // a teleport is not a stop
    this.lastVel.copy(pl.vel); this.giveVel.addScaledVector(stop, 0.32); this.giveVel.clampLength(0, 0.45);
    spring(this.give, this.giveVel, { x: 0, y: 0, z: 0 }, 60, 9, dt);
  }

  // ---------------------------------------------------------------- torso and legs
  #torso(dt) {
    const cam = this.camera, f = V(0, 0, -1).applyQuaternion(cam.quaternion), u = UP.clone().applyQuaternion(cam.quaternion);
    const fwd = f.clone().addScaledVector(u, -clamp(f.y, -1, 1)); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1).applyQuaternion(this.frame).setY(0);
    { const y = Math.atan2(fwd.x, fwd.z), d = Math.atan2(Math.sin(y - (this.yaw ?? y)), Math.cos(y - (this.yaw ?? y))); this.yaw = y; this.turn += (clamp(d / dt, -3, 3) - this.turn) * damp(8, dt); }
    const R = this.reach ?? this.sit ?? null; this.#choosePose(); const G = R ? { q: R.q, hip: R.hip ?? 0.5, knee: R.knee ?? 1.0, tight: true } : this.goal; // sit: { q, hip, knee }; // reach: { q, foot: { p, q } }, stretched out to something with one foot
    if (!this.started) { this.torso.copy(G.q); this.legs = [G.hip, G.knee]; this.started = true; }
    const now = { q: this.torso.clone(), hip: this.legs[0], knee: this.legs[1] }; this.#cost(now); const quick = now.hit > 0.01 ? 15 : G.tight ? 6 : 2.8; this.torso.slerp(G.q, damp(quick + 6 * this.#strain(this.torso), dt)); // the neck gives way first, then the body follows
    const ease0 = cam.quaternion.clone().multiply(Q().setFromAxisAngle(X, -0.5)); for (let i = 0; !R && i < 14 && this.#strain(this.torso) > 0.12; i++) this.torso.slerp(ease0, 0.12); // but it only bends so far: a quick turn takes the body along
    if (!R) this.#shove(now, dt); this.step = clamp((this.step ?? 0) + (R?.foot ? dt / 0.7 : -dt / 0.5), 0, 1); if (R?.foot) this.stepTo = R.foot;
    this.legs[0] += (G.hip - this.legs[0]) * damp(quick, dt); this.legs[1] += (G.knee - this.legs[1]) * damp(quick, dt);
    this.frame.copy(this.torso).multiply(Q().setFromAxisAngle(X, 0.4));
    const down = Math.max(0, -f.y);
    // legs trail behind the movement a little
    const v = this.player.vel.clone().applyQuaternion(this.frame.clone().invert());
    v.clampLength(0, 1.2); v.x += this.turn * 0.22; spring(this.sway, this.swing, v, 14, 2.6, dt); // they swing past when he stops or turns
    const q = this.torso.clone().multiply(Q().setFromAxisAngle(V(0, 0, 1), -this.sway.x * 0.09));
    this.root.quaternion.copy(q);
    // a bowed head moves the eyes forward of the neck, so the chest moves back
    const eye = V(...EYE).applyQuaternion(q);
    this.root.position.copy(cam.position).sub(eye).add(V(0, -0.01, 0.035 * down).applyQuaternion(this.frame)).add(this.lean).add(this.give);
    if (!R) this.#keepClear(dt);
    const B = this.fig.bone, t = this.time, set = (n, x, y = 0, z = 0) => B[n].quaternion.setFromEuler(new THREE.Euler(x, y, z));
    const breath = this.air * 2 - 1;
    set('spine', 0.05); set('chest', 0.06 + 0.012 * breath); { const base = q.clone().multiply(B.spine.quaternion).multiply(B.chest.quaternion), rel = base.invert().multiply(cam.quaternion); B.neck.quaternion.identity().slerp(rel, 0.45); B.head.quaternion.copy(B.neck.quaternion).invert().multiply(rel); }
    for (const [s, e] of [['R', 1], ['L', -1]]) {
      const drift = Math.sin(t * 0.55 + e) * 0.05, z = this.sway.z * (0.15 + 0.03 * e);
      const hip = this.legs[0] + drift + z, knee = this.legs[1] + drift * 1.4 - z, out = e * (0.07 + 0.02 * Math.sin(t * 0.4 + e * 2)) - this.sway.x * 0.10 + 0.03 * this.sway.x * e, m = this.#tuck(e, q, hip, knee, out, dt);
      set('thigh' + s, hip + m[0], 0, out + m[2]); set('shin' + s, -Math.max(0.05, knee + m[1])); set('foot' + s, -0.55 + 0.06 * Math.sin(t * 0.7 + e)); set('toe' + s, -0.12);
    }
    if (this.step > 0 && this.stepTo) this.#stretch(ease(this.step), this.stepTo, q);
  }
  /** The right leg reaches for a place: hip and knee worked out so that the foot is exactly there. */
  #stretch(k, foot, q) {
    const B = this.fig.bone, H = B.thighR.getWorldPosition(V()); this.root.updateMatrixWorld(true); B.thighR.getWorldPosition(H); const d = foot.p.clone().sub(H), a = LENGTH.thigh, b = LENGTH.shin, l = clamp(d.length(), 0.25, (a + b) * 0.998), y = d.normalize().negate(), z = V(0, 0, 1).applyQuaternion(q); z.addScaledVector(y, -z.dot(y)).normalize();
    const hip = Math.acos(clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1)), knee = Math.PI - Math.acos(clamp((a * a + b * b - l * l) / (2 * a * b), -1, 1)), thigh = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z)).multiply(Q().setFromAxisAngle(X, hip)), shin = thigh.clone().multiply(Q().setFromAxisAngle(X, -knee));
    const up = B.thighR.parent.getWorldQuaternion(Q()).invert(); this.short = foot.p.distanceTo(H) - (a + b); B.thighR.quaternion.slerp(up.multiply(thigh), k); B.shinR.quaternion.slerp(thigh.clone().invert().multiply(shin), k); B.footR.quaternion.slerp(shin.clone().invert().multiply(foot.q), k); B.toeR.quaternion.slerp(Q().setFromAxisAngle(X, -0.25), k);
  }
  /** Shoulders and chest give way to a wall that is closer than they are wide. */
  #keepClear(dt) {
    const W = this.touch, c = this.camera.position, o = c.toArray(), want = V(), k = this.suit ? 1.35 : 1; this.root.updateMatrixWorld(true); const chest = this.fig.bone.chest;
    for (const [x, y, z, r] of [[0.2, 0.2, -0.03, 0.075], [-0.2, 0.2, -0.03, 0.075], [0, 0.12, 0.0, 0.13], [0, -0.3, 0.02, 0.13], [0.11, -0.42, 0.02, 0.1], [-0.11, -0.42, 0.02, 0.1]]) {
      const p = chest.localToWorld(V(x, y, z)).sub(this.lean).add(want), d = p.clone().sub(c), l = d.length(); d.divideScalar(l);
      const R = r * k, h = W.raycast(o, d.toArray(), l + R); if (!h?.n) continue; const n = V(...h.n), into = Math.max(0.25, -n.dot(d)), deep = (l - h.t) * into + R; if (deep > 0) want.addScaledVector(n, Math.min(deep, 0.35));
    }
    want.clampLength(0, 0.4); this.leanTo.copy(want); const was = this.lean.clone(); this.lean.lerp(want, damp(want.lengthSq() > this.lean.lengthSq() ? 14 : 4, dt)); this.root.position.add(this.lean.clone().sub(was));
  }
  /** How far past comfortable the neck is bent with the torso turned to q, in radians. */
  #strain(q) { const e = euler.setFromQuaternion(this.camera.quaternion.clone().invert().multiply(q), 'YZX'), over = (v, lo, hi) => Math.max(0, v - hi, lo - v); this.bend = [-e.x, e.y, e.z]; return over(-e.x, -0.35, 1.2) + over(e.y, -0.75, 0.75) + over(e.z, -0.45, 0.45); }
  /** Points down the body from the eyes, each with its half thickness: neck, chest, both shoulders, then each leg. */
  static chain(hip, knee) {
    const leg = (e) => { const h = V(e * 0.105, -0.86, 0.1), k = h.clone().add(V(0, -LENGTH.thigh * Math.cos(hip), -LENGTH.thigh * Math.sin(hip))), a = k.clone().add(V(0, -LENGTH.shin * Math.cos(hip - knee), -LENGTH.shin * Math.sin(hip - knee))), g = hip - knee - 0.55 + Math.PI / 2, m = h.clone().lerp(k, 0.5); return [[h, 0.115], [m, 0.09], [k, 0.075], [a.clone().lerp(k, 0.5), 0.065], [a, 0.055], [a.clone().add(V(0, -0.17 * Math.cos(g), -0.17 * Math.sin(g))), 0.04]]; };
    const n = [V(0, -0.14, 0.08), 0.07], c = [V(0, -0.38, 0.09), 0.15], w = [V(0, -0.64, 0.09), 0.145]; return [[n, c, [V(0.2, -0.27, 0.085), 0.075]], [n, c, [V(-0.2, -0.27, 0.085), 0.075]], [n, c, w, ...leg(1)], [n, c, w, ...leg(-1)]].map((l) => l.map(([p, r]) => [p.sub(EYES), r]));
  }
  /** Each leg, on its own and at once, draws itself out of whatever it is about to go through. Returns what to add to hip, knee and spread. */
  #tuck(e, q, hip, knee, out, dt) {
    const W = this.touch, m = ((this.tucks ??= {})[e] ??= [0, 0, 0]), k = this.suit ? 1.4 : 1, o = this.root.position, turn = Q();
    const hits = (d) => { const line = Body.chain(hip + d[0], Math.max(0.05, knee + d[1]))[e > 0 ? 2 : 3].slice(3), h0 = V(e * 0.105, -0.86, 0.1), place = (p) => p.clone().add(EYES).sub(h0).applyQuaternion(turn.setFromAxisAngle(V(0, 0, 1), out + d[2])).add(h0).applyQuaternion(q).add(o); let a = place(line[0][0]), c = 0;
      for (const [p, r] of line.slice(1)) { const b = place(p), v = b.clone().sub(a), l = v.length(), h = W.raycast(a.toArray(), v.divideScalar(l).toArray(), l); if (h) { c += l - h.t + 0.1; break; } const n = W.nearestSurface(b.toArray(), r * k).dist; if (n < r * k) c += (r * k - n) * 0.7; a = b; } return c; };
    const now = hits(m); let best = m, low = now * 12 + 0.25 * (Math.abs(m[0]) + 0.6 * Math.abs(m[1]) + Math.abs(m[2]));
    if (now > 0.003 || m[0] || m[1] || m[2]) for (const d of [[0, 0, 0], [0, 0.7, 0], [0, -0.7, 0], [0.6, 0.6, 0], [-0.6, 0, 0], [1.1, 1.2, 0], [0.6, 0, 0], [-0.5, 1, 0], [0, 0, 0.35 * e], [0, 0, -0.25 * e], [0.8, 1.5, 0.3 * e], [m[0] / 2, m[1] / 2, m[2] / 2]]) { if (hip + d[0] > 2.1 || hip + d[0] < -0.35 || knee + d[1] > 2.5) continue; const c = hits(d) * 12 + 0.25 * (Math.abs(d[0]) + 0.6 * Math.abs(d[1]) + Math.abs(d[2])); if (c < low - 0.02) { low = c; best = d; } }
    const f = damp(now > 0.003 ? 26 : 4, dt); for (let i = 0; i < 3; i++) { m[i] += (best[i] - m[i]) * f; if (Math.abs(m[i]) < 1e-3) m[i] = 0; } return m;
  }
  /** A body against a wall is pushed off it, and the head goes along. */
  #shove(p, dt) {
    const pl = this.player; if (!pl.pos || pl.eva || pl.rail || pl.enabled === false || p.hit < 0.004) return; const W = this.touch, k = this.suit ? 1.4 : 1, push = V(), c = this.camera.position;
    for (const line of Body.chain(p.hip, p.knee)) { let a = c; for (const [q, r] of line) { const b = q.clone().applyQuaternion(p.q).add(c), d = b.clone().sub(a), l = d.length(); d.divideScalar(l); const h = W.raycast(a.toArray(), d.toArray(), l); if (h?.n) { const n = V(...h.n); push.addScaledVector(n, (l - h.t) * Math.max(0.2, -n.dot(d)) + r * k * 0.5); break; } const n = W.nearestSurface(b.toArray(), r * k); if (n.dist < r * k) push.addScaledVector(V(...n.n), r * k - n.dist); a = b; } }
    push.clampLength(0, 0.12); const was = pl.pos.clone(), l = push.length(); if (l < 1e-3) return; push.multiplyScalar(damp(4, dt)); if (W.raycast(was.toArray(), push.clone().normalize().toArray(), push.length() + 0.24)) return; pl.pos.add(push); const n = push.normalize(), vn = pl.vel.dot(n); if (vn < 0) pl.vel.addScaledVector(n, -vn * damp(6, dt));
  }
  /** What a pose costs: limbs in walls first, then a strained neck, then comfort and the trouble of moving. A pose that already costs more than `most` is not looked at further. */
  #cost(p, most = Infinity) {
    const strain = this.#strain(p.q), [t, y, z] = this.bend, rest = 9 * strain * strain + 1.6 * strain + 0.1 * (t - 0.4) ** 2 + 0.12 * (y * y + z * z) + 0.05 * ((p.hip - 0.7) ** 2 + 0.5 * (p.knee - 1.2) ** 2 + 2 * Math.max(0, 0.9 * p.hip - p.knee) ** 2) + 0.12 * p.q.angleTo(this.torso) ** 2; if (rest > most) { p.hit = 0; return rest; }
    const W = this.touch, k = this.suit ? 1.4 : 1, chain = Body.chain(p.hip, p.knee), v = this.player.vel; let hit = 0;
    for (const ahead of v.lengthSq() > 0.02 ? [0, 0.4] : [0]) { // here, and where he will be shortly
      const c = this.camera.position.clone().addScaledVector(v, ahead), at = (q) => q.clone().applyQuaternion(p.q).add(c); if (ahead && W.raycast(this.camera.position.toArray(), v.clone().normalize().toArray(), v.length() * ahead + 0.1)) break; const trunk = []; // neck, chest and waist belong to several lines: ask about them once
      for (const line of chain) {
        let a = c, stuck = false; for (let i = 0; i < line.length; i++) { const [q, r] = line[i];
          const b = at(q), d = b.clone().sub(a), l = d.length(); if (stuck) { hit += l; a = b; continue; } // all that comes after a wall is in the wall
          const same = i < 2 || (i === 2 && line.length > 3) ? trunk[i] : null; if (same) { hit += same.hit; stuck = same.stuck; a = b; continue; } const was = hit;
          const h = W.raycast(a.toArray(), d.divideScalar(l).toArray(), l); if (h && h.t < l) { hit += l - h.t + r * k; stuck = true; } else { const n = W.nearestSurface(b.toArray(), r * k + 0.015).dist; if (n < r * k + 0.015) hit += (r * k + 0.015 - n) * 0.8; } a = b;
          if (i < 2 || (i === 2 && line.length > 3)) trunk[i] = { hit: hit - was, stuck }; if (rest + 9 * hit > most) { p.hit = hit; return rest + 9 * hit; }
        }
      }
    }
    p.hit = hit; return rest + 9 * hit;
  }
  /** A little search every frame: the pose he is in, small changes to it, and in turn each of the ways to lie. */
  #choosePose() {
    const cam = this.camera.quaternion, preset = (i) => { const n = NECK.length, r = ROLL.length, [hip, knee] = LEGS[Math.floor(i / 1) % LEGS.length]; return { q: cam.clone().multiply(Q().setFromAxisAngle(V(0, 0, 1), ROLL[Math.floor(i / (LEGS.length * n)) % r])).multiply(Q().setFromAxisAngle(X, -NECK[Math.floor(i / LEGS.length) % n])), hip, knee }; };
    const rnd = () => ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647) * 2 - 1, all = NECK.length * ROLL.length * LEGS.length;
    let best = this.goal ?? preset(0), low = this.#cost(best); const consider = (p, margin) => { let c = this.#cost(p, low - margin); if (margin > 0.05 && this.started && c < low - margin) { const m = { q: this.torso.clone().slerp(p.q, 0.5), hip: (this.legs[0] + p.hip) / 2, knee: (this.legs[1] + p.knee) / 2 }; this.#cost(m); c += 3 * m.hit; } // and the way there must be free too
      if (c < low - margin) { low = c; best = p; } };
    for (let i = 0, n = this.started ? (low > 0.5 ? 5 : 2) : all; i < n; i++) consider(preset(this.tries++ * 5 % all + 0), 0.06); if (this.tries % all === 0) this.tries++;
    for (let i = 0; i < (best.hit > 0.01 ? 6 : 2); i++) { const w = i % 2 ? 0.12 : 0.4, a = V(rnd(), rnd() * 0.6, rnd()); consider({ q: Q().setFromAxisAngle(a.clone().normalize(), a.length() * w).multiply(best.q), hip: clamp(best.hip + rnd() * w * 1.5, 0, 2), knee: clamp(best.knee + rnd() * w * 1.5, 0.1, 2.4) }, 0.004); }
    best.tight = best.hit > 0.02 || best.q.angleTo(this.torso) > 0.9; this.goal = best;
  }

  // ---------------------------------------------------------------- hands
  #hand(h, dt) {
    const p = this.player, bone = this.fig.bone, root = this.root;
    root.updateMatrixWorld(true);
    const S = bone.chest.localToWorld(V(...joint('upper' + h.s)).sub(V(...joint('chest')))); S.addScaledVector(UP.clone().applyQuaternion(root.quaternion), 0.005 * this.air); h.shoulder.copy(S); h.age += dt; // shoulders rise with each breath
    this.#decide(h, S, dt);
    const goal = h.mode === 'act' ? this.act[h.s](h) : h.mode === 'idle' ? this.#idle(h, S) : h.mode === 'item' ? this.#itemPose(h, S, dt) : h.target;
    h.t = Math.min(1, h.t + dt / h.dur);
    const k = ease(h.t), from = h.from.p.clone().applyMatrix4(root.matrixWorld), fq = root.quaternion.clone().multiply(h.from.q);
    h.p.lerpVectors(from, goal.p, k).addScaledVector(h.lift, Math.sin(Math.PI * k));
    h.q.slerpQuaternions(fq, goal.q, k);
    if (h.mode === 'idle') { const w = 0.0009 * this.breath.effort; h.p.add(V(Math.sin(this.time * 57 + h.e), Math.sin(this.time * 63), Math.sin(this.time * 51 - h.e)).multiplyScalar(w)); } // a fine tremor after work
    // fingers open on the way and close on arrival, one after another; a hand only keeping station loosens
    const near = h.mode === 'idle' || h.mode === 'item' ? 0 : 0.55 * h.dur, held = h.mode === 'rail' && this.player.vel.length() < 0.06 ? h.age - h.dur : 0; h.still = held > 0 ? (h.still ?? 0) + dt : 0;
    closeFingers(h.grip, GRIPS.relaxed, h.gripTo, h.age - near, h.still, this.time, h.e, dt);
    poseFingers(this.fig, h.s, h.grip.curl);
    h.eased ??= [0, 0]; this.#roll(h, S, dt);
    // a grip can be held from many sides: turn the hand about what it holds until the wrist is not bent sideways past its limit
    { const ask = h.mode === 'act' || h.mode === 'plant' ? clamp(this.#sideways(h, S), -0.6, 0.6) : 0; h.yaw = (h.yaw ?? 0) + (ask - (h.yaw ?? 0)) * damp(8, dt); if (Math.abs(h.yaw) > 0.004) { const hold = V(0, -0.02, -0.095), at = hold.clone().applyQuaternion(h.q).add(h.p); h.q.multiply(Q().setFromAxisAngle(UP, h.yaw)); h.p.copy(at).sub(hold.applyQuaternion(h.q)); } }
    this.#keepOut(h, S, dt);

    // ---- arm
    const d = h.p.clone().sub(S), over = Math.max(0, d.length() - REACH * 0.94);
    const slide = d.clone().normalize().multiplyScalar(Math.min(SHRUG, over * 0.6)); // the shoulder reaches too
    const stretch = clamp((d.length() - slide.length()) / (REACH * 0.985), 1, STRETCH);
    const right = X.clone().applyQuaternion(root.quaternion), down = V(0, -1, 0).applyQuaternion(root.quaternion), back = V(0, 0, 1).applyQuaternion(root.quaternion);
    const pole = right.multiplyScalar(0.62 * h.e).addScaledVector(down, 0.95).addScaledVector(back, 0.3);
    const arm = this.#elbow(h, S.clone().add(slide), pole, stretch, dt);
    const chest = bone.chest.getWorldQuaternion(Q()), clav = bone['clav' + h.s];
    clav.quaternion.identity(); clav.position.copy(V(...joint('clav' + h.s)).sub(V(...joint('chest'))));
    // place the shoulder exactly where the solver assumed it, despite the bent spine
    clav.updateWorldMatrix(true, false);
    const up = bone['upper' + h.s]; up.position.copy(clav.worldToLocal(S.clone().add(slide)));
    const inv = (q) => q.clone().invert(), at = (n, m) => V(...joint(n + h.s)).sub(V(...joint(m + h.s))).multiplyScalar(stretch);
    bone['fore' + h.s].position.copy(at('fore', 'upper')); bone['twist' + h.s].position.copy(at('twist', 'fore')); bone['hand' + h.s].position.copy(at('hand', 'twist'));
    up.quaternion.copy(inv(chest).multiply(arm.upper));
    bone['fore' + h.s].quaternion.copy(inv(arm.upper).multiply(arm.fore));
    const hand = h.q.clone().multiply(REST[h.s].hand), rel = inv(arm.fore).multiply(hand), r = REST[h.s].dir;
    const tw = Q().set(0, 0, 0, rel.w), dot = rel.x * r.x + rel.y * r.y + rel.z * r.z; tw.x = r.x * dot; tw.y = r.y * dot; tw.z = r.z * dot;
    if (tw.lengthSq() < 1e-8) tw.identity(); tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
    // a suit turns at its wrist bearing: glove and gauntlet roll with the hand inside a sleeve that stays put
    const half = Q().slerp(tw, this.suit ? 1 : 0.6);
    bone['twist' + h.s].quaternion.copy(half); bone['hand' + h.s].quaternion.copy(inv(half).multiply(rel));
  }

  /** The least a wrist would hurt with the hand here, whichever way the elbow goes. */
  #ache(s, S, p, q) {
    const root = this.root.quaternion, e = s === 'L' ? -1 : 1, axis = p.clone().sub(S).normalize(), pole = V(0.62 * e, -0.95, 0.3).applyQuaternion(root), k = clamp(p.distanceTo(S) / (REACH * 0.985), 1, STRETCH); let low = Infinity;
    for (const a of [0, 0.4, -0.4, 0.85, -0.85, 1.4]) { const m = solveArm(s, S, p, pole.clone().applyAxisAngle(axis, a * e), k); low = Math.min(low, wristStrain(s, S, m.elbow, m.wrist, q) + 6 * Math.abs(a)); } return low;
  }
  /** Of several ways to take hold of the same thing, [{ p, q }], the one that is easiest on the wrist; he does not change his mind for a little. */
  easiest(s, ways) {
    const h = this.hands[s]; let best = 0, low = Infinity; ways.forEach((w, i) => { const c = this.#ache(s, h.shoulder, w.p, w.q) - (h.way === i ? 25 : 0); if (c < low) { low = c; best = i; } }); h.way = best; return ways[best];
  }
  /** A hand round a bar can roll about it and slew a little: whatever eases the wrist. */
  #roll(h, S, dt) {
    const bar = h.mode === 'rail' || h.mode === 'act' && this.act.bar?.includes(h.s), hold = V(0, -0.032, -0.085); let want = [0, 0];
    const put = (r, y) => { const q = h.q.clone().multiply(Q().setFromAxisAngle(UP, y)).multiply(Q().setFromAxisAngle(X, r)); return { q, p: hold.clone().applyQuaternion(h.q).add(h.p).sub(hold.clone().applyQuaternion(q)) }; };
    if (bar && this.#ache(h.s, S, h.p, h.q) > 8) { let low = Infinity; for (const r of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) for (const y of [0, 0.3, -0.3]) { const w = put(r, y), c = this.#ache(h.s, S, w.p, w.q) + 10 * Math.abs(r) + 14 * Math.abs(y) + 12 * (Math.abs(r - h.eased[0]) + Math.abs(y - h.eased[1])); if (c < low) { low = c; want = [r, y]; } } }
    const k = damp(7, dt); h.eased[0] += (want[0] - h.eased[0]) * k; h.eased[1] += (want[1] - h.eased[1]) * k; if (Math.abs(h.eased[0]) + Math.abs(h.eased[1]) > 0.004) { const w = put(...h.eased); h.q.copy(w.q); h.p.copy(w.p); }
  }
  /** How far to turn the hand about its back, in radians, to bring a sideways bend within limits. */
  #sideways(h, S) {
    const fore = h.elbow; if (!fore) return 0; const f = h.p.clone().sub(fore).normalize(), thumb = V(-h.e, 0, 0).applyQuaternion(h.q), on = f.dot(V(0, 0, -1).applyQuaternion(h.q)); if (on < 0.15) return 0;
    const dev = Math.atan2(-f.dot(thumb), on) * 180 / Math.PI, past = dev > 18 ? dev - 16 : dev < -32 ? dev + 30 : 0; return -past * h.e * Math.PI / 180;
  }
  /** The arm to the hand, with the elbow turned out of the way of anything it would pass through. */
  #elbow(h, S, pole, stretch, dt) {
    const W = this.touch, axis = h.p.clone().sub(S).normalize(), r = this.suit ? 0.085 : 0.058, at = (a) => solveArm(h.s, S, h.p, pole.clone().applyAxisAngle(axis, a), stretch), ray = (a, b) => { const d = b.clone().sub(a), l = d.length(); const t = W.raycast(a.toArray(), d.divideScalar(l).toArray(), l)?.t; return t === undefined || t >= l - 0.012 ? 0 : l - t; };
    const eyes = this.camera.quaternion.clone().invert(); let best = null, low = Infinity, now = 0; for (const a of [h.swing, 0, 0.4, -0.4, 0.85, -0.85, 1.4, -1.4, 1.9, -1.9]) {
      const p = at(a * h.e), drop = h.mode === 'act' && this.act.low ? Math.max(0, p.elbow.clone().sub(this.camera.position).applyQuaternion(eyes).y + this.act.low) * 5 : 0, on = (k) => p.elbow.clone().lerp(p.wrist, k); let c = ray(S, p.elbow) + ray(p.elbow, p.wrist); if (c < 1e-3) for (const [q, w] of [[S.clone().lerp(p.elbow, 0.6), 1], [p.elbow, 1], [on(0.35), 0.95], [on(0.75), 0.75]]) { const R = r * w, d = W.nearestSurface(q.toArray(), R).dist; if (d < R) c += (R - d) * 0.6; }
      if (best === null) now = c;
      const e = p.elbow.clone().sub(this.camera.position).applyQuaternion(eyes), face = e.z < 0.06 ? Math.max(0, 0.34 - e.length()) * 14 + (e.z < -0.05 && Math.abs(e.x) < -e.z && Math.abs(e.y) < -e.z ? 0.8 : 0) : 0; // not across the eyes
      const hurt = wristStrain(h.s, S, p.elbow, p.wrist, h.q), score = c * (drop ? 20 : 60) + face + drop * 3 + 0.03 * Math.min(hurt, 150) + 0.35 * Math.abs(a) + 0.3 * Math.abs(a - h.swing); if (score < low) { low = score; best = a; } if (a === 0 && c < 1e-3 && hurt < 1 && drop === 0 && Math.abs(h.swing) < 0.05) break; // the easy pose is free
    }
    h.swing += (best - h.swing) * damp(now > 0.004 ? 28 : 9, dt); if (Math.abs(h.swing) < 1e-3) h.swing = 0; const arm = at(h.swing * h.e); h.elbow = arm.elbow; return arm;
  }
  /** Points on the hand, in its own frame: palm, wrist, knuckles and the five fingertips as they are bent now. */
  #points(h) {
    const B = this.fig.bone, inv = B['hand' + h.s].matrixWorld; B['hand' + h.s].updateMatrixWorld(true); const M = new THREE.Matrix4().copy(inv).invert(), k = this.suit ? 1.3 : 1, turn = REST[h.s].hand, out = [[V(0, -0.004, -0.062), 0.021 * k], [V(0.026 * h.e, 0, -0.07), 0.016 * k], [V(-0.022 * h.e, 0, -0.075), 0.016 * k], [V(0, 0, 0.0), 0.026 * k]];
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) { const at = (n) => V().setFromMatrixPosition(B[n + h.s].matrixWorld).applyMatrix4(M).applyQuaternion(turn), a = at(f + 1), b = at(f + 2); out.push([at(f + 0), 0.0125 * k], [a, 0.0095 * k], [b, 0.0085 * k], [b.clone().add(b.clone().sub(a).setLength(0.016)), 0.0075 * k]); } return out;
  }
  /** Nothing goes through anything: whatever part of the hand, or of the thing in it, would be inside a surface pushes the hand back out. */
  #keepOut(h, S, dt) {
    const W = this.touch, push = V(); const snug = h.mode === 'plant' ? 0.006 : 0; if (h.mode !== 'rail' && !(h.mode === 'act' && this.act?.close && h.t > 0.5) && !(h.mode === 'press' && h.t > 0.5) && !this.grab) {
      const from = S.clone().lerp(this.camera.position, 0.35), pts = this.#points(h); if (snug) for (const p of pts) p[1] = Math.max(0.002, p[1] - snug); if (h.mode === 'item' && this.item?.got) for (const c of this.item.corners) pts.push([c.clone().applyQuaternion(this.item.hold.q).add(this.item.hold.p), 0.004]);
      for (let pass = 0; pass < 3; pass++) { let any = false; for (const [l, r] of pts) {
        const p = l.clone().applyQuaternion(h.q).add(h.p).add(push), d = p.clone().sub(from), len = d.length(); d.divideScalar(len || 1); const hit = W.raycast(from.toArray(), d.toArray(), len + r);
        if (hit?.n) { const n = V(...hit.n), deep = (len - hit.t) * Math.max(0, -n.dot(d)) + r; if (deep > 1e-4) { push.addScaledVector(n, deep); any = true; } continue; }
        const near = W.nearestSurface(p.toArray(), r); if (near.dist < r) { push.addScaledVector(V(...near.n), r - near.dist); any = true; }
      } if (!any) break; }
    }
    push.clampLength(0, 0.45); if (push.length() > h.out.length()) h.out.lerp(push, damp(110, dt)); else h.out.lerp(push, damp(7, dt)); h.p.add(h.out);
  }

  // ---------------------------------------------------------------- things in the hand
  /** The wrist while something is fetched and carried. The hand goes out to it, closes, and brings it back; from then on the thing follows the hand. */
  #itemPose(h, S, dt) {
    const it = this.item, f = this.floating, d = f.state, o = it.i * 16, cam = this.camera, C = it.view; it.t += dt;
    // where it is carried, following the eyes a little late when it is heavy
    it.look.slerp(cam.quaternion, damp(it.heavy, dt)); const cq = it.look.clone().multiply(it.turn), cp = V(...C.at).applyQuaternion(it.look).add(cam.position);
    const work = this.work; if (work) { cp.lerp(work.tip ? work.p.clone().sub(V(...work.tip).applyQuaternion(cq.clone().multiply(it.hold.q))) : work.p, work.k); }
    const oq = cq.clone().multiply(it.hold.q), end = handFor(it.hold, cp, oq);
    if (!it.got) {
      const k = clamp(it.t / it.reach, 0, 1), e = ease(k), p = it.p0.clone().lerp(it.meet, e), q = it.q0.clone().slerp(it.qm, e); d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; f.pose(it.i, p, q, this.player.vel);
      h.gripTo = k > 0.86 ? it.hold : it.hold.ready; const g = handFor(it.hold, p, q); g.p.add(V(0, 0.035, 0.02).applyQuaternion(g.q).multiplyScalar(1 - ease(clamp((k - 0.55) / 0.45, 0, 1)))); // comes down onto it from the back of the hand's side
      if (it.t > it.reach + 0.13) { it.got = true; it.t = 0; it.from = { p: h.p.clone().sub(cam.position).applyQuaternion(cam.quaternion.clone().invert()), q: cam.quaternion.clone().invert().multiply(h.q) }; }
      return g;
    }
    const k = ease(clamp(it.t / 0.5, 0, 1)); if (k >= 1) return end; return { p: it.from.p.clone().applyQuaternion(cam.quaternion).add(cam.position).lerp(end.p, k), q: cam.quaternion.clone().multiply(it.from.q).slerp(end.q, k) };
  }
  #take(h, S) {
    const f = this.floating, i = f.held, thing = f.items[i], name = thing.hold ?? thing.name, hold = thing.liquid ? DROPLET : holdOf(name, this.suit) ?? DROPLET, view = HOW[name]?.view ?? CARRY, d = f.state, o = i * 16, cam = this.camera;
    const p0 = V(d[o], d[o + 1], d[o + 2]), q0 = new THREE.Quaternion(d[o + 6], d[o + 7], d[o + 8], d[o + 9]).normalize(), turn = facing(view.fingers, view.thumb), carry = cam.quaternion.clone().multiply(turn).multiply(hold.q);
    const way = p0.clone().sub(S), far = way.length(), meet = S.clone().addScaledVector(way.divideScalar(far || 1), clamp(far, 0.3, FAR - 0.1)), ang = carry.angleTo(q0), qm = carry.clone().slerp(q0, Math.min(1, 0.6 / Math.max(ang, 1e-3)));
    if (!thing.corners) { const c = [], v = V(), dirs = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push({ d: V(x, y, z).normalize(), m: -1, p: V() }); const M = new THREE.Matrix4(); thing.object.updateMatrixWorld(true); M.copy(thing.object.matrixWorld).invert(); thing.object.traverse((q) => { const P = q.geometry?.attributes.position; if (!P) return; const R = M.clone().multiply(q.matrixWorld); for (let n = 0; n < P.count; n += 3) { v.fromBufferAttribute(P, n).applyMatrix4(R); for (const e of dirs) { const s = v.dot(e.d); if (s > e.m) { e.m = s; e.p.copy(v); } } } }); for (const e of dirs) if (e.m > -1 && !c.some((q) => q.distanceTo(e.p) < 0.012)) c.push(e.p); thing.corners = c; }
    this.item = { i, hold, view, turn, t: 0, got: false, p0, q0, meet, qm, look: cam.quaternion.clone(), reach: clamp(h.p.distanceTo(meet) / 1.5, 0.28, 0.55), heavy: 20 / (1 + 0.9 * (thing.mass ?? 0.1)), corners: thing.liquid ? [] : thing.corners };
    h.from.p.copy(h.p).applyMatrix4(this.root.matrixWorld.clone().invert()); h.from.q.copy(this.root.quaternion).invert().multiply(h.q); h.mode = 'item'; h.t = 0; h.dur = this.item.reach; h.age = 1; h.lift.set(0, 0, 0); h.gripTo = hold.ready;
  }
  /** After the arm is posed, the thing sits exactly where the hand has it. */
  #carry(dt) {
    const it = this.item; if (!it) return; if (this.floating.held !== it.i) { this.item = null; return; } if (!it.got) return;
    const b = this.fig.bone.handR, hq = b.getWorldQuaternion(Q()).multiply(HAND_BASIS.R), hp = b.getWorldPosition(V()), p = it.hold.p.clone().applyQuaternion(hq).add(hp); this.floating.pose(it.i, p, hq.multiply(it.hold.q), it.last ? p.clone().sub(it.last).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 4) : V()); it.last = p;
  }

  #go(h, mode, p, q, grip, { lift = V(), speed = 1.9 } = {}) {
    const inv = this.root.matrixWorld.clone().invert();
    h.from.p.copy(h.p).applyMatrix4(inv); h.from.q.copy(this.root.quaternion).invert().multiply(h.q);
    if (p) { h.target.p.copy(p); h.target.q.copy(q); }
    h.dur = p ? clamp(h.p.distanceTo(p) / speed, 0.14, 0.42) : 0.55;
    h.mode = mode; h.t = 0; h.age = 0; h.gripTo = grip; h.lift.copy(lift);
  }
  #idle(h, S) {
    // neutral posture: elbows bent, hands floating in front of the chest
    const t = this.time + h.e * 1.7, m = this.frame;
    const p = V(h.e * (0.05 + 0.012 * Math.sin(t * 0.7)), -0.22 + 0.014 * Math.sin(t * 0.9 + 1), -0.34 + 0.012 * Math.sin(t * 0.6)).addScaledVector(this.sway, -0.05);
    const back = V(h.e * 0.62, 0.72, 0.1), fingers = V(-h.e * 0.38, 0.12 + 0.05 * Math.sin(t * 0.8), -0.9);
    return { p: p.applyQuaternion(m).add(S), q: handFrame(back.applyQuaternion(m), fingers.applyQuaternion(m)) };
  }

  #decide(h, S) {
    const pl = this.player, f = this.floating, right = h.s === 'R', other = this.hands[right ? 'L' : 'R'];
    if (this.act?.[h.s]) { const grip = this.act[`grip${h.s}`] ?? this.act.grip ?? GRIPS.relaxed; if (h.mode !== 'act') { this.#go(h, 'act', null, null, grip); h.dur = 0.5; } else h.gripTo = grip; /* the fingers may change while the hand stays busy */ return; } // the story moves this hand
    if (h.mode === 'act') this.#go(h, 'idle', null, null, GRIPS.relaxed);
    if (right && this.press) { // a tap: out, touch, back
      if (h.mode !== 'press') {
        const d = this.press.p.clone().sub(S), l = d.length(); d.normalize();
        const q = handFrame(UP.clone().applyQuaternion(this.camera.quaternion), d), tip = S.clone().addScaledVector(d, Math.min(l, FAR + 0.12));
        this.#go(h, 'press', tip.sub(TIP.clone().applyQuaternion(q)), q, GRIPS.point, { speed: 2.4 });
      } else if (!this.press.keep && h.t >= 1 && h.age > h.dur + 0.12) { this.press = null; this.#go(h, 'idle', null, null, GRIPS.relaxed); }
      return;
    }
    if (this.grab) { // both hands on the handles of something big: upright bars, palms inward
      const cam = this.camera.quaternion, q = handFrame(V(h.e * 0.9, 0, 0.45).applyQuaternion(cam), V(-h.e * 0.35, 0.05, -0.93).applyQuaternion(cam)), g = holdOf('rail', this.suit, h.s), p = this.grab[h.s].clone().sub(g.p.clone().applyQuaternion(q));
      if (h.mode !== 'hold') this.#go(h, 'hold', p, q, g, { speed: 2.6 }); else { h.target.p.copy(p); h.target.q.copy(q); }
      return;
    }
    if (right && f?.held >= 0) {
      if (h.mode !== 'item' || this.item?.i !== f.held) this.#take(h, S);
      return;
    }
    if (h.mode === 'hold' || h.mode === 'press' || h.mode === 'item') this.#go(h, 'idle', null, null, GRIPS.relaxed);

    // one hand is enough to stay put: the nearer one takes the rail, the other floats
    const light = !pl.rail && pl.steady, nearer = light && this.#nearHand(light) === h.s;
    if (pl.rail || nearer) {
      const r = pl.rail ?? light, A = r.a.clone().addScaledVector(r.n, r.out ?? RAIL_OUT), ab = r.b.clone().sub(r.a), len = ab.length(), dir = ab.divideScalar(len), fwd = V(0, 0, -1).applyQuaternion(this.camera.quaternion);
      // the spot to hold: where the eyes are heading, as far as the arm allows
      const near = S.clone().sub(A).dot(dir), perp = Math.sqrt(Math.max(0, S.distanceToSquared(A) - near * near)), side = fwd.dot(dir);
      const ahead = Math.min(0.6, Math.sqrt(Math.max(0, (FAR - 0.06) ** 2 - perp * perp))) * clamp(side * 1.6, -1, 1);
      const edge = Math.min(len * 0.08 + 0.065, len * 0.5), want = clamp(near + ahead + h.e * 0.09 * X.clone().applyQuaternion(this.camera.quaternion).dot(dir), edge, Math.max(edge, len - edge)); // clear of the two feet of the bar
      const reachable = (t, slack = 0) => A.clone().addScaledVector(dir, t).distanceTo(S) < FAR + slack;
      const bad = h.mode !== 'rail' || h.rail !== r || !reachable(h.at, 0.05) || Math.abs(h.at - want) > HOLD;
      // one hand always keeps hold while the other moves
      const otherFixed = other.mode === 'rail' && other.t >= 1 && other.rail === r;
      if (bad && reachable(want) && (otherFixed || other.mode !== 'rail')) {
        let at = want; if (other.mode === 'rail' && other.rail === r && Math.abs(at - other.at) < 0.13) at = clamp(other.at + (Math.sign(at - other.at) || h.e) * 0.13, edge, Math.max(edge, len - edge));
        const fingers = A.clone().addScaledVector(dir, at).sub(S); fingers.addScaledVector(dir, -fingers.dot(dir)).addScaledVector(r.n, -fingers.dot(r.n));
        if (fingers.lengthSq() < 1e-3) fingers.copy(UP).applyQuaternion(this.camera.quaternion).addScaledVector(dir, -dir.y);
        fingers.normalize().addScaledVector(r.n, -0.35);
        const g = holdOf('rail', this.suit, h.s), spot = A.clone().addScaledVector(dir, at), over = fingers.clone().negate().addScaledVector(r.n, 2 * fingers.dot(r.n)), { p, q } = this.easiest(h.s, [handFor(g, spot, handFrame(r.n, fingers)), handFor(g, spot, handFrame(r.n, over))]);
        this.#go(h, 'rail', p, q, g, { lift: r.n.clone().multiplyScalar(0.05) }); h.rail = r; h.at = at;
      } else if (h.mode === 'plant' || (h.mode === 'rail' && (h.rail !== r || !reachable(h.at, 0.05)))) this.#go(h, 'idle', null, null, GRIPS.relaxed);
      return;
    }
    if (h.mode === 'rail') { this.#go(h, 'idle', null, null, GRIPS.relaxed); return; }

    // walls: climb along them, brace before a push, catch yourself when drifting into one
    const moving = pl.events.some((e) => e.type === 'hands'), bump = pl.events.some((e) => e.type === 'bump');
    if (h.mode === 'plant') {
      const d = h.target.p.distanceTo(S), spent = d > FAR + (pl.brace ? 0.6 : 0) || d < 0.16 || !this.#inFront(h.target.p, 0.04);
      if (spent || (!moving && !pl.charging && h.age > 1.1 && pl.vel.length() > 0.05) || (!moving && !pl.charging && h.age > 4)) this.#go(h, 'idle', null, null, GRIPS.relaxed);
      return;
    }
    if (pl.brace && !moving) { // stopping himself: the hand on that side, or both when he comes in fast
      const X1 = X.clone().applyQuaternion(this.camera.quaternion), side = pl.brace.p.clone().sub(this.camera.position).dot(X1), first = side >= -0.02 ? 'R' : 'L';
      if (h.s === first || pl.brace.speed > 0.7) { const at = this.#braceSpot(h, S, X1); if (at) this.#plant(h, at); }
      return;
    }
    const drift = pl.vel.length() > 0.25;
    if (!(moving || bump || pl.charging || drift) || h.age < 0.12 || (moving && other.mode === 'plant' && other.age < 0.32)) return;
    const hit = this.#findWall(h, S, drift && !moving && !pl.charging);
    if (hit) this.#plant(h, hit);
  }
  #nearHand(r) {
    const d = (s) => { const S = this.hands[s].shoulder, ab = r.b.clone().sub(r.a), t = clamp(S.clone().sub(r.a).dot(ab) / ab.lengthSq(), 0, 1); return r.a.clone().addScaledVector(ab, t).distanceTo(S); };
    if (this.lightRail !== r) { this.lightRail = r; this.lightHand = this.floating?.held >= 0 || d('L') < d('R') ? 'L' : 'R'; } // settled once, so the hands do not swap
    return this.lightHand;
  }
  /** Where on the wall this hand lands: beside the point he is heading for, no further than the arm reaches. */
  #braceSpot(h, S, right) {
    const b = this.player.brace, side = right.clone().addScaledVector(b.n, -right.dot(b.n)); if (side.lengthSq() > 1e-4) side.normalize();
    const d = b.p.clone().addScaledVector(side, 0.14 * h.e).sub(S).normalize(), up = UP.clone().applyQuaternion(this.camera.quaternion); let any = null;
    for (const [a, c] of [[0, 0], [0, 0.09], [0.09, 0], [0, -0.09], [0.09, 0.09], [-0.07, 0.05], [0.16, 0]]) { // the nearest even spot
      const e = d.clone().addScaledVector(side, a * h.e).addScaledVector(up, c).normalize(), r = this.touch.raycast(S.toArray(), e.toArray(), FAR + 0.6); if (!r?.n || r.t < 0.18) continue; const p = S.clone().addScaledVector(e, r.t); if (!this.#inFront(p, 0.05)) continue;
      const n = b.n.dot(V(...r.n)) > 0.8 ? b.n.clone() : V(...r.n), at = this.#flat(p, n, up); if (at) return at; any ??= { p, n };
    } return any;
  }
  #plant(h, hit) {
    {
      const up = UP.clone().applyQuaternion(this.camera.quaternion), fwd = V(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const fingers = fwd.addScaledVector(up, 0.6).addScaledVector(X.clone().applyQuaternion(this.camera.quaternion), -0.15 * h.e);
      fingers.addScaledVector(hit.n, -fingers.dot(hit.n)); if (fingers.lengthSq() < 1e-3) return;
      const g = holdOf('wall', this.suit, h.s), { p, q } = handFor(g, hit.p, handFrame(hit.n, fingers.normalize()));
      this.#go(h, 'plant', p, q, g, { lift: hit.n.clone().multiplyScalar(0.05) });
    }
  }
  /** The wall under a palm is rarely one flat plate: find how it lies under the whole hand, or null if it is too uneven to lean on. */
  #flat(p, n, up) {
    const W = this.touch, u = up.clone().addScaledVector(n, -up.dot(n)); if (u.lengthSq() < 1e-4) u.set(1, 0, 0).addScaledVector(n, -n.x); u.normalize(); const v = V().crossVectors(n, u), o = p.clone().addScaledVector(n, 0.09), H = [];
    for (const [a, b] of [[0, 0], [0.055, 0], [-0.045, 0], [0, 0.036], [0, -0.036], [0.075, 0.03], [0.075, -0.03], [-0.04, 0.03], [-0.04, -0.03]]) { const t = W.raycast(o.clone().addScaledVector(u, a).addScaledVector(v, b).toArray(), n.clone().negate().toArray(), 0.16)?.t; H.push([a, b, t === undefined ? -1 : 0.09 - t]); }
    const top = Math.max(...H.map((h) => h[2])), low = Math.min(...H.map((h) => h[2])); return top - low > 0.02 ? null : { p: p.clone().addScaledVector(n, top), n };
  }
  #inFront(p, m) { return p.clone().sub(this.camera.position).dot(V(0, 0, -1).applyQuaternion(this.camera.quaternion)) > m; }
  #findWall(h, S, catching) {
    const cam = this.camera.quaternion, W = this.touch, v = this.player.vel, dirs = [], up = UP.clone().applyQuaternion(cam);
    const vd = v.length() > 0.1 ? v.clone().normalize() : V();
    if (catching) dirs.push(vd); // only what we are about to hit
    else for (const d of [[h.e * 0.25, 0.2, -0.95], [h.e * 0.4, 0.15, -0.9], [h.e * 0.55, 0.15, -0.8], [h.e * 0.8, 0.15, -0.6], [-h.e * 0.5, 0.2, -0.85], [h.e * 0.2, 0.75, -0.65], [h.e * 0.3, -0.6, -0.75], [h.e * 0.9, 0.2, -0.3]]) dirs.push(V(...d).normalize().applyQuaternion(cam).addScaledVector(vd, 0.35).normalize());
    for (const d of dirs) {
      const r = W.raycast(S.toArray(), d.toArray(), FAR * 0.96);
      if (r && r.t > 0.2 && r.t < FAR * 0.96 && r.n) { const n = V(...r.n); const p = S.clone().addScaledVector(d, r.t); if (n.dot(d) < -0.15 && this.#inFront(p, 0.12)) { const at = this.#flat(p, n, up); if (at) return at; } }
    }
    return null;
  }
}
