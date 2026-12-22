// The player's own body, seen in first person. The eyes are the camera; everything else follows:
//  - the torso turns after the head, leans back in tight spaces and keeps the legs out of the walls,
//  - each hand looks for something to do (rail, wall, held object, button), reaches for it, stays
//    planted in the world while the body moves past, and lets go when the arm runs out.
import * as THREE from 'three';
import { EYE, LENGTH, joint } from '../scene/skeleton.js';
import { HAND_BASIS, GRIPS, mixGrip, poseFingers } from './pose.js';
import { createFigure, tinted } from '../render/bodyMesh.js';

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
  const cloth = (color, sheen) => std({ color, roughness: 0.88, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(sheen) }, { detailStrength: 0.2 });
  const skin = std({ color: 0xb88f7a, roughness: 0.56, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.26, 0.2) }, { detailStrength: 0.07 });
  // the head only casts a shadow: the camera sits inside it
  const head = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  return { skin, shirt: cloth(0x47566d, 0x4c5a6c), trousers: cloth(0x776d58, 0x6a6457), socks: cloth(0x9a9b9c, 0x777777), head };
}

// leg poses to choose from: [torso tilt, hip bend, knee bend], most relaxed first
const LEGS = [[0.3, 0.5, 0.8], [0.35, 0.9, 1.5], [0.4, 1.75, 2.2], [0.5, 1.6, 2.15], [0.6, 1.5, 2.1], [0.75, 1.45, 2.0], [0.85, 1.0, 1.7], [0.9, 0.6, 1.1], [1.1, 0.4, 0.8], [1.3, 0.3, 0.55], [1.2, 0.9, 1.9], [0.2, 1.9, 2.3], [1.0, 1.9, 2.4]];

export class Body {
  constructor(parts, materials, { player, camera, floating }) {
    Object.assign(this, { player, camera, floating });
    this.fig = createFigure(parts, materials);
    this.root = this.fig.root;
    this.frame = Q(); this.tilt = 0.6; this.legs = [0.6, 0.5, 0.9]; this.want = LEGS[1]; this.legTry = 0;
    this.sway = V(); this.lean = V(); this.time = 0; this.started = false;
    this.next = 'R'; this.press = null; this.fold = 0;
    this.hands = Object.fromEntries(['R', 'L'].map((s) => [s, {
      s, e: s === 'R' ? 1 : -1, mode: 'idle', t: 1, dur: 0.3, from: { p: V(), q: Q() }, target: { p: V(), q: Q() }, p: V(), q: Q(), lift: V(),
      grip: { curl: {} }, gripTo: GRIPS.relaxed, age: 0, shoulder: V(),
    }]));
    for (const h of Object.values(this.hands)) mixGrip(h.grip, GRIPS.relaxed, GRIPS.relaxed, 0);
  }

  /** Use the right hand to press something at world position p. */
  use(p) { this.press = { p: p.clone(), t: 0 }; }

  /** Jump straight to the pose for the current camera (after a teleport, or for a still picture). */
  settle(seconds = 2) { this.started = false; for (let i = 0; i < seconds * 30; i++) this.update(1 / 30); }

  update(dt) {
    this.root.visible = !this.player.eva && !this.outside; // the spacesuit has its own body
    if (!this.root.visible || dt <= 0) return;
    this.time += dt;
    this.#torso(dt);
    for (const s of ['R', 'L']) this.#hand(this.hands[s], dt);
    this.root.updateMatrixWorld(true);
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
    this.#chooseLegs();
    const k = damp(2.6, dt);
    this.tilt += (this.want[0] - this.tilt) * k; for (let i = 0; i < 2; i++) this.legs[i + 1] += (this.want[i + 1] - this.legs[i + 1]) * k;
    const down = Math.max(0, -f.y);
    // legs trail behind the movement a little
    const v = this.player.vel.clone().applyQuaternion(this.frame.clone().invert());
    this.sway.lerp(v.clampLength(0, 1.2), damp(1.8, dt));
    const q = this.frame.clone().multiply(Q().setFromAxisAngle(X, -this.tilt)).multiply(Q().setFromAxisAngle(V(0, 0, 1), -this.sway.x * 0.09));
    this.root.quaternion.copy(q);
    // a bowed head moves the eyes forward of the neck, so the chest moves back
    const eye = V(...EYE).applyQuaternion(q);
    this.root.position.copy(cam.position).sub(eye).add(V(0, -0.01, 0.035 * down).applyQuaternion(this.frame)).add(this.lean);
    const B = this.fig.bone, t = this.time, set = (n, x, y = 0, z = 0) => B[n].quaternion.setFromEuler(new THREE.Euler(x, y, z));
    const breath = Math.sin(t * 1.6);
    set('spine', 0.05); set('chest', 0.06 + 0.012 * breath); set('neck', 0.1); set('head', 0.1);
    for (const [s, e] of [['R', 1], ['L', -1]]) {
      const drift = Math.sin(t * 0.55 + e) * 0.05, z = this.sway.z * 0.12;
      set('thigh' + s, this.legs[1] + drift + z, 0, e * (0.07 + 0.02 * Math.sin(t * 0.4 + e * 2)) - this.sway.x * 0.08);
      set('shin' + s, -(this.legs[2] + drift * 1.4 - z)); set('foot' + s, -0.55 + 0.06 * Math.sin(t * 0.7 + e)); set('toe' + s, -0.12);
    }
  }
  /** Points on the legs for a pose, in the upright frame relative to the eyes. */
  static legPoints([tilt, hip, knee]) {
    const c = Q().setFromAxisAngle(X, -tilt), out = [], pel = V(0, -0.82, 0.1), add = (p) => out.push(p.clone().sub(V(...EYE)).applyQuaternion(c));
    for (const e of [1, -1]) {
      const h = pel.clone().add(V(e * 0.092, 0, 0)), k = h.clone().add(V(0, -LENGTH.thigh * Math.cos(hip), -LENGTH.thigh * Math.sin(hip)));
      const a = k.clone().add(V(0, -LENGTH.shin * Math.cos(hip - knee), -LENGTH.shin * Math.sin(hip - knee)));
      const g = hip - knee - 0.55 + Math.PI / 2, toe = a.clone().add(V(0, -0.16 * Math.cos(g), -0.16 * Math.sin(g)));
      for (const p of [k, k.clone().lerp(a, 0.5), a, toe]) add(p);
    }
    add(pel); return out;
  }
  #chooseLegs() {
    // one candidate per frame; the most relaxed pose that fits wins, otherwise the roomiest
    const i = this.legTry++ % LEGS.length;
    if (i === 0) { this.found = null; this.room = -1; }
    if (!this.found) {
      let min = 1; const c = this.camera.position;
      for (const p of (LEGS[i].pts ??= Body.legPoints(LEGS[i]))) { const q = p.clone().applyQuaternion(this.frame).add(c); min = Math.min(min, this.#clear(c, q)); }
      if (min > (LEGS[i] === this.want ? 0.04 : 0.07)) this.found = LEGS[i];
      if (min > this.room) { this.room = min; this.best = LEGS[i]; }
    }
    if (i === LEGS.length - 1) this.want = this.found ?? this.best;
  }
  /** Distance from q to the nearest wall; negative when a wall lies between the eyes and q. */
  #clear(c, q) {
    const d = q.clone().sub(c), l = d.length(); d.divideScalar(l);
    const hit = this.player.world.raycast(c.toArray(), d.toArray(), l);
    if (hit && hit.t < l) return hit.t - l;
    return this.player.world.nearestSurface(q.toArray(), 0.3).dist;
  }

  // ---------------------------------------------------------------- hands
  #hand(h, dt) {
    const p = this.player, bone = this.fig.bone, root = this.root;
    root.updateMatrixWorld(true);
    const S = bone.chest.localToWorld(V(...joint('upper' + h.s)).sub(V(...joint('chest')))); h.shoulder.copy(S); h.age += dt;
    this.#decide(h, S, dt);
    const goal = h.mode === 'idle' ? this.#idle(h, S) : h.target;
    h.t = Math.min(1, h.t + dt / h.dur);
    const k = ease(h.t), from = h.from.p.clone().applyMatrix4(root.matrixWorld), fq = root.quaternion.clone().multiply(h.from.q);
    h.p.lerpVectors(from, goal.p, k).addScaledVector(h.lift, Math.sin(Math.PI * k));
    h.q.slerpQuaternions(fq, goal.q, k);
    // fingers open on the way and close on arrival
    const close = damp(h.t < 0.6 && h.mode !== 'idle' ? 6 : 14, dt), to = h.t < 0.55 && h.mode === 'rail' ? GRIPS.relaxed : h.gripTo;
    mixGrip(h.grip, h.grip, to, close);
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
    const half = Q().slerp(tw, 0.6);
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
    if (right && this.press) { // a tap: out, touch, back
      if (h.mode !== 'press') {
        const d = this.press.p.clone().sub(S), l = d.length(); d.normalize();
        const q = handFrame(UP.clone().applyQuaternion(this.camera.quaternion), d), tip = S.clone().addScaledVector(d, Math.min(l, FAR + 0.12));
        this.#go(h, 'press', tip.sub(TIP.clone().applyQuaternion(q)), q, GRIPS.point, { speed: 2.4 });
      } else if (h.t >= 1 && h.age > h.dur + 0.12) { this.press = null; this.#go(h, 'idle', null, null, GRIPS.relaxed); }
      return;
    }
    if (right && f?.held >= 0) {
      const o = f.held * 16, d = f.state, r = clamp(d[o + 13] ?? 0.05, 0.02, 0.09), cam = this.camera.quaternion;
      const q = handFrame(V(0.86, 0.1, 0.5).applyQuaternion(cam), V(-0.42, 0.35, -0.84).applyQuaternion(cam)), p = V(d[o], d[o + 1], d[o + 2]).add(V(0, 0.014 + r, 0.085).applyQuaternion(q));
      if (h.mode !== 'hold') this.#go(h, 'hold', p, q, GRIPS.hold, { speed: 2.6 }); else { h.target.p.copy(p); h.target.q.copy(q); }
      return;
    }
    if (h.mode === 'hold' || h.mode === 'press') this.#go(h, 'idle', null, null, GRIPS.relaxed);

    if (pl.rail) {
      const r = pl.rail, A = r.a.clone().addScaledVector(r.n, RAIL_OUT), ab = r.b.clone().sub(r.a), len = ab.length(), dir = ab.divideScalar(len), fwd = V(0, 0, -1).applyQuaternion(this.camera.quaternion);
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
      const d = h.target.p.distanceTo(S), spent = d > FAR || d < 0.16 || !this.#inFront(h.target.p, 0.04);
      if (spent || (!moving && !pl.charging && h.age > 1.1 && pl.vel.length() > 0.05) || (!moving && !pl.charging && h.age > 4)) this.#go(h, 'idle', null, null, GRIPS.relaxed);
      return;
    }
    const drift = pl.vel.length() > 0.25;
    if (!(moving || bump || pl.charging || drift) || h.age < 0.12 || (moving && other.mode === 'plant' && other.age < 0.32)) return;
    const hit = this.#findWall(h, S, drift && !moving && !pl.charging);
    if (hit) {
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
