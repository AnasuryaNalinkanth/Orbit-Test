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

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), UP = V(0, 1, 0);
const REACH = LENGTH.upper + LENGTH.fore;
const STRETCH = 1.12, SHRUG = 0.12, FAR = REACH * STRETCH + SHRUG - 0.02; // hands reach a little further than a real arm, so they meet in view
const BAR = V(0, -0.028, -0.072), PALM = V(0, -0.03, -0.06), TIP = V(-0.03, 0, -0.178); // contact points in the hand frame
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
// leg poses to choose from: [torso tilt, hip bend, knee bend], most relaxed first. A fourth entry marks
// swimming poses, whose tilt is measured from the gaze: head first, legs trailing, for tunnels and hatches
const LEGS = [[0.3, 0.5, 0.8], [0.35, 0.9, 1.5], [0.4, 1.75, 2.2], [0.5, 1.6, 2.15], [0.6, 1.5, 2.1], [0.75, 1.45, 2.0], [0.85, 1.0, 1.7], [0.9, 0.6, 1.1], [1.1, 0.4, 0.8], [1.3, 0.3, 0.55, 1], [1.5, 0.12, 0.25, 1], [1.2, 0.9, 1.9], [0.2, 1.9, 2.3], [1.0, 1.9, 2.4]];

export class Body {
  constructor(parts, materials, { player, camera, floating }) {
    Object.assign(this, { player, camera, floating, materials });
    this.fig = createFigure(parts, materials);
    this.root = this.fig.root;
    if (materials.unitIn) this.unit = createChestUnit(this.fig.bone.chest, materials.unitIn, materials.unitOut);
    this.frame = Q(); this.tilt = 0.6; this.legs = [0.6, 0.5, 0.9]; this.want = LEGS[1]; this.pitch = 0; this.legTry = 0;
    this.sway = V(); this.swing = V(); this.lean = V(); this.give = V(); this.giveVel = V(); this.lastVel = V(); this.turn = 0; this.breath = new Breath(); this.air = 0; this.time = 0; this.started = false;
    this.next = 'R'; this.press = null; this.fold = 0;
    this.hands = Object.fromEntries(['R', 'L'].map((s) => [s, {
      s, e: s === 'R' ? 1 : -1, mode: 'idle', t: 1, dur: 0.3, from: { p: V(), q: Q() }, target: { p: V(), q: Q() }, p: V(), q: Q(), lift: V(),
      grip: { curl: {} }, gripTo: GRIPS.relaxed, age: 0, shoulder: V(),
    }]));
    this.setSuit(false);
    for (const h of Object.values(this.hands)) mixGrip(h.grip, GRIPS.relaxed, GRIPS.relaxed, 0);
  }

  /** Station clothes or the spacesuit. */
  setSuit(on) { this.suit = on; for (const [n, m] of Object.entries(this.fig.meshes)) m.visible = SUIT_PARTS.includes(n) === on; if (this.unit) this.unit.group.visible = on; }

  /** Rounded limbs for the ray tracer: [start, end, radius, colour]. */
  limbs() {
    const B = this.fig.bone, at = (n) => V().setFromMatrixPosition(B[n].matrixWorld).toArray(), suit = this.suit, k = suit ? 1.5 : 1, c = suit ? LIMB.suit : null;
    const out = [[at('pelvis'), at('chest'), 0.15 * k, c ?? LIMB.shirt], [at('head'), at('head'), 0.1 * k, c ?? LIMB.skin]];
    for (const s of ['R', 'L']) out.push([at('upper' + s), at('fore' + s), 0.045 * k, c ?? LIMB.shirt], [at('fore' + s), at('hand' + s), 0.034 * k, c ?? LIMB.skin], [at('hand' + s), at('middle1' + s), 0.032 * k, c ?? LIMB.skin], [at('thigh' + s), at('shin' + s), 0.075 * k, c ?? LIMB.trousers], [at('shin' + s), at('foot' + s), 0.05 * k, c ?? LIMB.trousers], [at('foot' + s), at('toe' + s), 0.04 * k, c ?? LIMB.socks]);
    return out;
  }

  /** Use the right hand to press something at world position p. */
  use(p) { this.press = { p: p.clone(), t: 0 }; }

  /** Jump straight to the pose for the current camera (after a teleport, or for a still picture). */
  settle(seconds = 2) { this.started = false; for (let i = 0; i < seconds * 30; i++) this.update(1 / 30); }

  update(dt) {
    this.root.visible = this.suit || (!this.player.eva && !this.outside); // no bare skin in space
    if (this.suit) for (const n of ['suit', 'gloves']) if (this.fig.meshes[n]) this.fig.meshes[n].material = this.player.eva ? this.materials.suitOut : this.materials.suit;
    if (this.suit) this.unit?.outside(!!this.player.eva);
    if (this.suit && dt > 0) { this.worn = (this.worn ?? 0) + dt / 60; this.unit?.set({ oxygen: 1 - this.worn / 420, power: 1 - this.worn / 450, minutes: Math.max(0, 390 - this.worn) }); } // supplies for about seven hours
    if (!this.root.visible || dt <= 0) return;
    this.time += dt;
    this.#living(dt);
    this.#torso(dt);
    for (const s of ['R', 'L']) this.#hand(this.hands[s], dt);
    this.root.updateMatrixWorld(true);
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
    // upright frame under the head; looking straight up or down keeps the way the head's top points
    const fwd = f.clone().addScaledVector(u, -clamp(f.y, -1, 1)); fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1).applyQuaternion(this.frame).setY(0);
    const goal = handFrame(UP, fwd.normalize());
    const off = 2 * Math.acos(clamp(Math.abs(goal.dot(this.frame)), 0, 1));
    if (!this.started) { this.frame.copy(goal); this.started = true; }
    else this.frame.slerp(goal, damp(2.2 + 5 * Math.max(0, off - 0.6), dt)); // the neck gives way first, then the body follows
    { const y = Math.atan2(fwd.x, fwd.z), d = Math.atan2(Math.sin(y - (this.yaw ?? y)), Math.cos(y - (this.yaw ?? y))); this.yaw = y; this.turn += (clamp(d / dt, -3, 3) - this.turn) * damp(8, dt); }
    this.pitch = Math.asin(clamp(-f.y, -1, 1));
    for (let i = 0; i < 4; i++) this.#chooseLegs();
    const k = damp(this.hurry ? 6 : 2.6, dt);
    this.tilt += (this.want[0] + (this.want[3] ? this.pitch : 0) - this.tilt) * k; for (let i = 0; i < 2; i++) this.legs[i + 1] += (this.want[i + 1] - this.legs[i + 1]) * k;
    const down = Math.max(0, -f.y);
    // legs trail behind the movement a little
    const v = this.player.vel.clone().applyQuaternion(this.frame.clone().invert());
    v.clampLength(0, 1.2); v.x += this.turn * 0.22; spring(this.sway, this.swing, v, 14, 2.6, dt); // they swing past when he stops or turns
    const q = this.frame.clone().multiply(Q().setFromAxisAngle(X, -this.tilt)).multiply(Q().setFromAxisAngle(V(0, 0, 1), -this.sway.x * 0.09));
    this.root.quaternion.copy(q);
    // a bowed head moves the eyes forward of the neck, so the chest moves back
    const eye = V(...EYE).applyQuaternion(q);
    this.root.position.copy(cam.position).sub(eye).add(V(0, -0.01, 0.035 * down).applyQuaternion(this.frame)).add(this.lean).add(this.give);
    const B = this.fig.bone, t = this.time, set = (n, x, y = 0, z = 0) => B[n].quaternion.setFromEuler(new THREE.Euler(x, y, z));
    const breath = this.air * 2 - 1;
    set('spine', 0.05); set('chest', 0.06 + 0.012 * breath); set('neck', 0.1); set('head', 0.1);
    for (const [s, e] of [['R', 1], ['L', -1]]) {
      const drift = Math.sin(t * 0.55 + e) * 0.05, z = this.sway.z * (0.15 + 0.03 * e);
      set('thigh' + s, this.legs[1] + drift + z, 0, e * (0.07 + 0.02 * Math.sin(t * 0.4 + e * 2)) - this.sway.x * 0.10 + 0.03 * this.sway.x * e);
      set('shin' + s, -(this.legs[2] + drift * 1.4 - z)); set('foot' + s, -0.55 + 0.06 * Math.sin(t * 0.7 + e)); set('toe' + s, -0.12);
    }
  }
  /** Limb chains (eyes to hips to toes) for a pose, in the upright frame relative to the eyes. */
  static legChains([tilt, hip, knee]) {
    const c = Q().setFromAxisAngle(X, -tilt), at = (p) => p.clone().sub(V(...EYE)).applyQuaternion(c), out = [];
    for (const e of [1, -1]) {
      const h = V(e * 0.12, -0.82, 0.1), k = h.clone().add(V(0, -LENGTH.thigh * Math.cos(hip), -LENGTH.thigh * Math.sin(hip)));
      const a = k.clone().add(V(0, -LENGTH.shin * Math.cos(hip - knee), -LENGTH.shin * Math.sin(hip - knee)));
      const g = hip - knee - 0.55 + Math.PI / 2, toe = a.clone().add(V(0, -0.16 * Math.cos(g), -0.16 * Math.sin(g)));
      out.push([V(e * 0.1, -0.3, 0.1), h, k, a, toe].map(at));
    }
    return out;
  }
  #chooseLegs() {
    // the most relaxed pose that fits wins, otherwise the roomiest
    const i = this.legTry++ % LEGS.length, pose = LEGS[i];
    if (i === 0) { this.found = null; this.room = -Infinity; }
    if (!this.found) {
      const chains = Body.legChains(pose[3] ? [pose[0] + this.pitch, pose[1], pose[2]] : pose);
      // here and where we'll be shortly, so the legs are already tucked when a hatch arrives
      const room = Math.min(...[0, 0.35, 0.75].map((t) => this.#room(chains, this.camera.position.clone().addScaledVector(this.player.vel, t))));
      if (room > (pose === this.want ? 0.04 : 0.07)) this.found = pose;
      if (room > this.room) { this.room = room; this.best = pose; }
    }
    if (i === LEGS.length - 1) { const w = this.found ?? this.best; this.hurry = w !== this.want ? true : this.hurry && this.player.vel.length() > 0.3; this.want = w; }
  }
  /** Smallest gap between the limbs and the walls with the eyes at c; negative by the length that sticks through. */
  #room(chains, c) {
    const W = this.player.world; let min = 1, through = 0;
    for (const ch of chains) {
      let a = ch[0].clone().applyQuaternion(this.frame).add(c);
      for (let i = 1; i < ch.length; i++) {
        const b = ch[i].clone().applyQuaternion(this.frame).add(c), d = b.clone().sub(a), l = d.length(), hit = W.raycast(a.toArray(), d.divideScalar(l).toArray(), l);
        if (hit && hit.t < l) { through += l - hit.t; break; }
        min = Math.min(min, W.nearestSurface(b.toArray(), 0.3).dist); a = b;
      }
    }
    return through > 0 ? -through : min;
  }

  // ---------------------------------------------------------------- hands
  #hand(h, dt) {
    const p = this.player, bone = this.fig.bone, root = this.root;
    root.updateMatrixWorld(true);
    const S = bone.chest.localToWorld(V(...joint('upper' + h.s)).sub(V(...joint('chest')))); S.addScaledVector(UP.clone().applyQuaternion(root.quaternion), 0.005 * this.air); h.shoulder.copy(S); h.age += dt; // shoulders rise with each breath
    this.#decide(h, S, dt);
    const goal = h.mode === 'act' ? this.act[h.s](h) : h.mode === 'idle' ? this.#idle(h, S) : h.target;
    h.t = Math.min(1, h.t + dt / h.dur);
    const k = ease(h.t), from = h.from.p.clone().applyMatrix4(root.matrixWorld), fq = root.quaternion.clone().multiply(h.from.q);
    h.p.lerpVectors(from, goal.p, k).addScaledVector(h.lift, Math.sin(Math.PI * k));
    h.q.slerpQuaternions(fq, goal.q, k);
    if (h.mode === 'idle') { const w = 0.0009 * this.breath.effort; h.p.add(V(Math.sin(this.time * 57 + h.e), Math.sin(this.time * 63), Math.sin(this.time * 51 - h.e)).multiplyScalar(w)); } // a fine tremor after work
    // fingers open on the way and close on arrival, one after another; a hand only keeping station loosens
    const near = h.mode === 'idle' ? 0 : 0.55 * h.dur, held = h.mode === 'rail' && this.player.vel.length() < 0.06 ? h.age - h.dur : 0; h.still = held > 0 ? (h.still ?? 0) + dt : 0;
    closeFingers(h.grip, GRIPS.relaxed, h.gripTo, h.age - near, h.still, this.time, h.e, dt);
    poseFingers(this.fig, h.s, h.grip.curl);

    // ---- arm
    const d = h.p.clone().sub(S), over = Math.max(0, d.length() - REACH * 0.94);
    const slide = d.clone().normalize().multiplyScalar(Math.min(SHRUG, over * 0.6)); // the shoulder reaches too
    const stretch = clamp((d.length() - slide.length()) / (REACH * 0.985), 1, STRETCH);
    const right = X.clone().applyQuaternion(root.quaternion), down = V(0, -1, 0).applyQuaternion(root.quaternion), back = V(0, 0, 1).applyQuaternion(root.quaternion);
    const pole = right.multiplyScalar(0.75 * h.e).addScaledVector(down, 0.8).addScaledVector(back, 0.35);
    const arm = solveArm(h.s, S.clone().add(slide), h.p, pole, stretch);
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
    if (this.act?.[h.s]) { if (h.mode !== 'act') { this.#go(h, 'act', null, null, this.act.grip ?? GRIPS.relaxed); h.dur = 0.5; } return; } // the story moves this hand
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
      const cam = this.camera.quaternion, q = handFrame(V(h.e * 0.9, 0, 0.45).applyQuaternion(cam), V(-h.e * 0.35, 0.05, -0.93).applyQuaternion(cam)), p = this.grab[h.s].clone().sub(BAR.clone().applyQuaternion(q));
      if (h.mode !== 'hold') this.#go(h, 'hold', p, q, GRIPS.bar, { speed: 2.6 }); else { h.target.p.copy(p); h.target.q.copy(q); }
      return;
    }
    if (right && f?.held >= 0) {
      const o = f.held * 16, d = f.state, r = clamp(d[o + 13] ?? 0.05, 0.02, 0.09), cam = this.camera.quaternion;
      const q = handFrame(V(0.86, 0.1, 0.5).applyQuaternion(cam), V(-0.42, 0.35, -0.84).applyQuaternion(cam)), tool = f.items[f.held].tool, p = V(d[o], d[o + 1], d[o + 2]); if (tool) p.sub(BAR.clone().applyQuaternion(q)); else p.add(V(0, 0.014 + r, 0.085).applyQuaternion(q)); // tools sit inside the closed fingers
      if (h.mode !== 'hold') this.#go(h, 'hold', p, q, tool ? GRIPS.bar : GRIPS.hold, { speed: 2.6 }); else { h.target.p.copy(p); h.target.q.copy(q); }
      return;
    }
    if (h.mode === 'hold' || h.mode === 'press') this.#go(h, 'idle', null, null, GRIPS.relaxed);

    // one hand is enough to stay put: the nearer one takes the rail, the other floats
    const light = !pl.rail && pl.steady, nearer = light && this.#nearHand(light) === h.s;
    if (pl.rail || nearer) {
      const r = pl.rail ?? light, A = r.a.clone().addScaledVector(r.n, r.out ?? RAIL_OUT), ab = r.b.clone().sub(r.a), len = ab.length(), dir = ab.divideScalar(len), fwd = V(0, 0, -1).applyQuaternion(this.camera.quaternion);
      // the spot to hold: where the eyes are heading, as far as the arm allows
      const near = S.clone().sub(A).dot(dir), perp = Math.sqrt(Math.max(0, S.distanceToSquared(A) - near * near)), side = fwd.dot(dir);
      const ahead = Math.min(0.6, Math.sqrt(Math.max(0, (FAR - 0.06) ** 2 - perp * perp))) * clamp(side * 1.6, -1, 1);
      const want = clamp(near + ahead + h.e * 0.09 * X.clone().applyQuaternion(this.camera.quaternion).dot(dir), 0.05, Math.max(0.05, len - 0.05));
      const reachable = (t, slack = 0) => A.clone().addScaledVector(dir, t).distanceTo(S) < FAR + slack;
      const bad = h.mode !== 'rail' || h.rail !== r || !reachable(h.at, 0.05) || Math.abs(h.at - want) > HOLD;
      // one hand always keeps hold while the other moves
      const otherFixed = other.mode === 'rail' && other.t >= 1 && other.rail === r;
      if (bad && reachable(want) && (otherFixed || other.mode !== 'rail')) {
        let at = want; if (other.mode === 'rail' && other.rail === r && Math.abs(at - other.at) < 0.13) at = clamp(other.at + (Math.sign(at - other.at) || h.e) * 0.13, 0.05, len - 0.05);
        const fingers = A.clone().addScaledVector(dir, at).sub(S); fingers.addScaledVector(dir, -fingers.dot(dir)).addScaledVector(r.n, -fingers.dot(r.n));
        if (fingers.lengthSq() < 1e-3) fingers.copy(UP).applyQuaternion(this.camera.quaternion).addScaledVector(dir, -dir.y);
        fingers.normalize().addScaledVector(r.n, -0.35);
        const q = handFrame(r.n, fingers), p = A.clone().addScaledVector(dir, at).sub(BAR.clone().applyQuaternion(q));
        this.#go(h, 'rail', p, q, GRIPS.bar, { lift: r.n.clone().multiplyScalar(0.05) }); h.rail = r; h.at = at;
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
    const d = b.p.clone().addScaledVector(side, 0.14 * h.e).sub(S).normalize(), r = this.player.world.raycast(S.toArray(), d.toArray(), FAR + 0.6);
    if (!r?.n || r.t < 0.18) return null; const p = S.clone().addScaledVector(d, r.t); return this.#inFront(p, 0.05) ? { p, n: V(...r.n) } : null;
  }
  #plant(h, hit) {
    {
      const up = UP.clone().applyQuaternion(this.camera.quaternion), fwd = V(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const fingers = fwd.addScaledVector(up, 0.6).addScaledVector(X.clone().applyQuaternion(this.camera.quaternion), -0.15 * h.e);
      fingers.addScaledVector(hit.n, -fingers.dot(hit.n)); if (fingers.lengthSq() < 1e-3) return;
      const q = handFrame(hit.n, fingers.normalize()), p = hit.p.clone().sub(PALM.clone().applyQuaternion(q));
      this.#go(h, 'plant', p, q, GRIPS.flat, { lift: hit.n.clone().multiplyScalar(0.05) });
    }
  }
  #inFront(p, m) { return p.clone().sub(this.camera.position).dot(V(0, 0, -1).applyQuaternion(this.camera.quaternion)) > m; }
  #findWall(h, S, catching) {
    const cam = this.camera.quaternion, W = this.player.world, v = this.player.vel, dirs = [];
    const vd = v.length() > 0.1 ? v.clone().normalize() : V();
    if (catching) dirs.push(vd); // only what we are about to hit
    else for (const d of [[h.e * 0.25, 0.2, -0.95], [h.e * 0.4, 0.15, -0.9], [h.e * 0.55, 0.15, -0.8], [h.e * 0.8, 0.15, -0.6], [-h.e * 0.5, 0.2, -0.85], [h.e * 0.2, 0.75, -0.65], [h.e * 0.3, -0.6, -0.75], [h.e * 0.9, 0.2, -0.3]]) dirs.push(V(...d).normalize().applyQuaternion(cam).addScaledVector(vd, 0.35).normalize());
    for (const d of dirs) {
      const r = W.raycast(S.toArray(), d.toArray(), FAR * 0.96);
      if (r && r.t > 0.2 && r.t < FAR * 0.96 && r.n) { const n = V(...r.n); const p = S.clone().addScaledVector(d, r.t); if (n.dot(d) < -0.15 && this.#inFront(p, 0.12)) return { p, n }; }
    }
    return null;
  }
}
