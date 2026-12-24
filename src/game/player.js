// First-person zero-gravity body.
//  - No thrust indoors: you move by pushing off surfaces within arm's reach,
//    pulling yourself along with your hands, or gripping handrails.
//  - Momentum carries you; collisions are soft and slightly bouncy.
//  - Rotation: mouse turns the head/body; impacts and push-offs add residual
//    spin that only decays when you hold onto something (rotational inertia).
//  - Outside, the same hands and rails, plus an emergency jetpack with little propellant.

import * as THREE from 'three';

const REACH = 1.15;           // centre-of-body to a surface that a hand can touch (m)
const RAIL_REACH = 0.85;
const JET_ACC = 0.3, JET_DV = 3;
const RAIL_HOLD = 0.47;       // eyes to rail while gripping it
const BODY_R = 0.26;
const HAND_SPEED = 1.2;       // m/s comfortable hand-over-hand pace
const HAND_ACCEL = 2.4;
const HAND_EASE = 9;          // 1/s: how quickly an arm takes up the load, so moving starts and stops without a jerk
const CATCH = 1.3, CATCH_ACC = 1.5; // hands trailing along the wall after he stops pulling: 1/s, m/s2
const SHOVE = 0.24;           // s: a push lasts as long as an arm takes to straighten
const LOOK_EASE = 55;         // 1/s: takes the steps out of the mouse without being felt as lag
const PUSH_MIN = 0.5, PUSH_MAX = 2.4;

const STEADY_REACH = 0.74; // a rail an idle hand can reach without leaning
const ARM = 0.72, ARM_BENT = 0.4, ARM_BRAKE = 6; // metres from the eyes to the wall: arm out, arm folded; m/s2 (about 480 N, a firm two-handed catch)

export class Player {
  constructor(world, rails, camera) {
    this.world = world;
    this.camera = camera;
    this.rails = rails.map((r) => ({ a: new THREE.Vector3(...r.a), b: new THREE.Vector3(...r.b), n: new THREE.Vector3(...r.n), module: r.module }));
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.spin = new THREE.Vector3();     // residual angular velocity (rad/s, world)
    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0, right: false, left: false };
    this.charge = 0; this.charging = false;
    this.arm = new THREE.Vector3();      // what his hands are doing to his speed right now (m/s2)
    this.own = new THREE.Vector3();      // his speed as he left it: anything else that has changed it was not him
    this.byHand = false;                 // moving because he pulled himself along, not thrown or pushed off
    this.shove = null; this.look = { x: 0, y: 0, roll: 0 }; this.level = 1;
    this.rail = null; this.railT = 0;
    this.reach = Infinity;
    this.lag = new THREE.Vector3(); this.prevVel = new THREE.Vector3();
    this.bob = 0;
    this.sensitivity = 0.0022;
    this.assist = true;
    this.eva = false; this.propellant = 1;
    this.events = [];
    this.enabled = true;
    this.thrown = false;                 // the station is lurching: only a rail will hold him
    this.lookEnabled = true;
    this.eyeOffset = new THREE.Vector3(); // pushes the view out from the body, for a face against a wall
    this._tmp = new THREE.Vector3();
  }

  setRails(rails) { this.rails = rails.map((r) => ({ a: new THREE.Vector3(...r.a), b: new THREE.Vector3(...r.b), n: new THREE.Vector3(...r.n), module: r.module, out: r.out })); this.rail = null; }

  spawn(p, lookAt) {
    this.pos.set(...p); this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.arm.set(0, 0, 0); this.own.set(0, 0, 0); this.byHand = false; this.shove = null; this.look.x = this.look.y = this.look.roll = 0;
    const m = new THREE.Matrix4().lookAt(this.pos, new THREE.Vector3(...lookAt), new THREE.Vector3(0, 1, 0));
    this.quat.setFromRotationMatrix(m);
  }

  bindInput(element) {
    const down = (e) => { this.keys.add(e.code); if (e.code === 'Space') this.charging = true; };
    const up = (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') { this.release = true; this.charging = false; }
    };
    addEventListener('keydown', down); addEventListener('keyup', up);
    element.addEventListener('mousedown', (e) => { if (e.button === 2) this.mouse.right = true; if (e.button === 0) this.mouse.left = true; });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.mouse.right = false; if (e.button === 0) this.mouse.left = false; });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (document.pointerLockElement === element) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.turned = performance.now(); } });
  }

  /** Nearest rail in reach, preferring the one being looked at; with `toward`, only rails lying in the direction of push. */
  #findRail(input, except = null, toward = -2) {
    let best = null, bs = Infinity; const gaze = this.forward(), max = this.eva ? 1.15 : RAIL_REACH, way = input.lengthSq() > 0 ? input : gaze;
    for (const r of this.rails) {
      if (r === except) continue;
      const t = closestT(r.a, r.b, this.pos), d3 = r.a.clone().lerp(r.b, t).sub(this.pos), d = d3.length(); if (d > max) continue;
      const c = Math.max(d3.dot(way), r.a.clone().sub(this.pos).dot(way), r.b.clone().sub(this.pos).dot(way)) / 0.3 + (RAIL_HOLD / 0.3) * r.n.dot(way); // how far that way it can take the body
      if (toward > -2 && c < toward) continue;
      const s = d - 0.45 * r.a.clone().lerp(r.b, t).sub(this.pos).dot(gaze) / Math.max(d, 1e-3) - (toward > -2 ? 0.4 * Math.min(c, 1.5) : 0);
      if (s < bs) { bs = s; best = { r, t }; }
    }
    return best;
  }
  #take(found) { if (!found) return false; this.rail = found.r; this.railT = found.t; this.events.push({ type: 'grab' }); return true; }

  /** Drifting slowly past a handrail with nothing else to do, he takes hold of it, as crews do, and comes to rest. */
  #steady(dt, input, wantGrip) {
    const free = !this.eva && !this.thrown && !this.held && !this.locked && !wantGrip && !this.charging && input.lengthSq() === 0 && !this.brace && this.vel.length() < 0.35;
    this.quiet = free ? (this.quiet ?? 0) + dt : 0;
    if (!free || this.quiet < 0.3) { this.steady = null; return; }
    if (this.steady && closestDistance(this.steady, this.pos) > STEADY_REACH) this.steady = null;
    if (!this.steady && (this.looked = (this.looked ?? 0) + dt) > 0.15) { this.looked = 0; const r = this.#findRail(input)?.r; if (r && closestDistance(r, this.pos) < STEADY_REACH - 0.05) this.steady = r; }
    if (this.steady) { const k = Math.exp(-dt * 2.2); this.vel.multiplyScalar(k); this.spin.multiplyScalar(k); }
  }
  /** A wall is coming: a hand goes out early, meets it at arm's length, and the bending arm takes the speed off. */
  #brake(dt) {
    const speed = this.vel.length(), before = this.brace; this.brace = null;
    if (this.eva || this.thrown || this.held || this.locked || this.rail || speed < (before?.met ? 0.012 : 0.12)) return;
    const d = this._tmp.copy(this.vel).divideScalar(speed), hit = this.world.raycast(this.pos.toArray(), d.toArray(), ARM + 0.35 * speed);
    if (!hit?.n) return; const n = new THREE.Vector3(...hit.n), into = -d.dot(n); if (into < 0.35) return; // sliding past, not into it
    this.brace = { p: this.pos.clone().addScaledVector(d, hit.t), n, speed: speed * into };
    const far = hit.t * into; if (far > ARM) return; if (!before?.met) this.events.push({ type: 'brace' }); this.brace.met = true;
    const v = speed * into, need = v * v / (2 * Math.max(far - ARM_BENT, 0.03)); this.vel.addScaledVector(n, Math.min(v, Math.min(Math.max(need, 0.3), ARM_BRAKE) * dt)); // and the last of it goes too
    const slide = this._tmp.copy(this.vel).addScaledVector(n, -this.vel.dot(n)); this.vel.addScaledVector(slide, -Math.min(1, dt * 1.5)); this.spin.multiplyScalar(Math.exp(-dt * 3)); // the palm grips a little
  }

  forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat); }
  up() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat); }
  right() { return new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat); }

  update(dt) {
    this.events.length = 0;
    const k = this.keys, L = this.look;
    // something else moved him since the last frame (a blast, wind, a hand from the story): he is not coasting on his own hands any more
    if (this.vel.distanceTo(this.own) > 0.15 * dt + 1e-4) { this.byHand = false; if (this.vel.distanceTo(this.own) > 0.3) this.shove = null; }
    // ---- look
    if (this.lookEnabled) {
      L.x += this.mouse.dx; L.y += this.mouse.dy; const part = 1 - Math.exp(-dt * LOOK_EASE), mx = L.x * part, my = L.y * part; L.x -= mx; L.y -= my;
      const yaw = -mx * this.sensitivity, pitch = (this.invert ? 1 : -1) * my * this.sensitivity;
      L.roll += ((k.has('KeyZ') ? 1.4 : 0) - (k.has('KeyX') ? 1.4 : 0) - L.roll) * (1 - Math.exp(-dt * 8)); // E only ever uses things
      const roll = L.roll * dt;
      const q = new THREE.Quaternion();
      q.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
      this.quat.multiply(q);
    } else L.x = L.y = L.roll = 0;
    this.mouse.dx = this.mouse.dy = 0;
    // residual spin (rotational inertia)
    if (this.spin.lengthSq() > 1e-8) {
      const ang = this.spin.length() * dt;
      this.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(this._tmp.copy(this.spin).normalize(), ang));
    }
    // gentle roll assist toward the station's local "overhead" (astronauts keep a local vertical)
    this.level = k.has('KeyZ') || k.has('KeyX') ? 0 : Math.min(1, this.level + dt / 0.8);
    if (this.assist && this.level > 0) {
      const f = this.forward();
      const want = new THREE.Vector3(0, 1, 0).projectOnPlane(f);
      if (want.lengthSq() > 0.05) {
        want.normalize();
        const cur = this.up();
        const ang = Math.atan2(new THREE.Vector3().crossVectors(cur, want).dot(f), cur.dot(want));
        this.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(f, ang * Math.min(1, this.level * dt * (this.rail ? 2.5 : 0.7))));
      }
    }
    this.quat.normalize();

    // ---- contact & reach
    const near = this.world.nearestSurface([this.pos.x, this.pos.y, this.pos.z], REACH + 0.5);
    this.reach = near.dist;
    const canTouch = this.reach < REACH;

    // ---- rails
    const wantGrip = this.mouse.right || k.has('KeyF');
    if (!wantGrip && this.rail) { this.rail = null; this.events.push({ type: 'release' }); }

    const fwd = this.forward(), right = this.right(), upv = this.up();
    const input = new THREE.Vector3();
    if (k.has('KeyW')) input.add(fwd);
    if (k.has('KeyS')) input.sub(fwd);
    if (k.has('KeyD')) input.add(right);
    if (k.has('KeyA')) input.sub(right);
    if (k.has('KeyR')) input.add(upv);
    if (k.has('KeyC')) input.sub(upv);
    if (input.lengthSq() > 0) input.normalize();
    // indoors, pushing on for a while from a rail that leads nowhere that way: he lets go and pushes off it
    this.stuck = this.rail && !this.eva && !this.thrown && input.lengthSq() > 0 && this.vel.dot(input) < 0.1 ? (this.stuck ?? 0) + dt : 0; this.free = Math.max(0, (this.free ?? 0) - dt);
    if (this.stuck > 0.6) { this.rail = null; this.stuck = 0; this.free = 0.9; this.vel.addScaledVector(input, 0.45); this.events.push({ type: 'release' }); }
    if (!wantGrip) { this.leftRail = null; this.free = 0; }
    else if (this.free > 0) { /* on his way past */ }
    else if (!this.rail) this.#take(this.#findRail(input, this.leftRail));
    else if (input.lengthSq() > 0) { // pushing across the rail: hand over to one that lies that way
      const along = Math.abs(this._tmp.copy(this.rail.b).sub(this.rail.a).normalize().dot(input));
      if (along < 0.6) this.#take(this.#findRail(input, this.rail, 0.35));
    }

    const pull = this._pull ??= new THREE.Vector3(); let gentle = false; pull.set(0, 0, 0);
    if (this.held) { // awake, but not moving yet
      this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.rail = null; this.charge = 0; this.charging = this.release = false;
    } else if (this.locked) { // boots in a foot plate
      this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.rail = null; this.pos.lerp(this._tmp.set(...this.locked), 1 - Math.exp(-dt * 4));
    } else if (this.eva && this.jet && !this.rail) {
      // emergency jetpack: gentle nitrogen thrust, 3 m/s of speed change in all, and it stops any tumble
      if (input.lengthSq() > 0 && this.propellant > 0) {
        this.vel.addScaledVector(input, JET_ACC * dt);
        this.propellant = Math.max(0, this.propellant - (dt * JET_ACC) / JET_DV);
        this.events.push({ type: 'thrust' });
      }
      this.spin.multiplyScalar(Math.exp(-dt * 2.0));
    } else if (this.rail) {
      // move along the rail; body is held at arm's length from it
      const r = this.rail;
      const dir = r.b.clone().sub(r.a); const len = dir.length(); dir.normalize();
      const along = input.dot(dir);
      const target = HAND_SPEED * along;
      let va = this.vel.dot(dir);
      va += THREE.MathUtils.clamp(target - va, -HAND_ACCEL * dt * 2, HAND_ACCEL * dt * 2);
      this.railT = THREE.MathUtils.clamp(closestT(r.a, r.b, this.pos), 0, 1);
      const anchor = r.a.clone().lerp(r.b, this.railT).addScaledVector(r.n, RAIL_HOLD);
      const toAnchor = anchor.sub(this.pos);
      const perp = toAnchor.clone().addScaledVector(dir, -toAnchor.dot(dir));
      this.vel.lerp(dir.multiplyScalar(va).addScaledVector(perp, 4.0), 1 - Math.exp(-dt * 11)); // the arm draws the body in to its own length
      this.byHand = true; this.shove = null;
      // leaving the end of a rail lets go naturally
      if ((this.railT <= 0.001 && along < 0) || (this.railT >= 0.999 && along > 0)) {
        // the end of a rail: on to the next one that way, or drift off it
        this.leftRail = r; if (!this.#take(this.#findRail(input, r, 0.2))) { this.rail = null; this.events.push({ type: 'release' }); }
      }
      this.spin.multiplyScalar(Math.exp(-dt * 8));
    } else if (canTouch) {
      // hand-over-hand along nearby surfaces
      if (this.shove) { /* both arms are busy pushing */ }
      else if (input.lengthSq() > 0) {
        pull.copy(input).multiplyScalar(Math.max(HAND_SPEED, this.byHand ? 0 : this.vel.dot(input))).sub(this.vel).multiplyScalar(7).clampLength(0, HAND_ACCEL); gentle = true; if (this.vel.dot(input) < HAND_SPEED * 1.1) this.byHand = !this.thrown; // faster than hands can go: he lets a push carry him
        this.events.push({ type: 'hands' });
      }
      else if (this.byHand && !this.eva && !this.thrown) { pull.copy(this.vel).multiplyScalar(-CATCH).clampLength(0, CATCH_ACC); gentle = true; } // he stops pulling: his hands trail along the wall and bring him to rest
      this.spin.multiplyScalar(Math.exp(-dt * 2.2)); // fingertips steady you
    }
    if (gentle) { this.arm.lerp(pull, 1 - Math.exp(-dt * HAND_EASE)); this.vel.addScaledVector(this.arm, dt); } else this.arm.set(0, 0, 0);
    this.#steady(dt, input, wantGrip); this.#brake(dt);
    // push-off: hold Space to brace, release to push along the view direction
    if (this.charging) this.charge = Math.min(1, this.charge + dt / 0.9);
    if (this.locked) { this.release = false; this.charge = 0; }
    if (this.release && this.onRelease && this.onRelease(this.charge)) { this.release = false; this.charge = 0; }
    if (this.release) {
      if (canTouch && !this.locked) {
        const sp = PUSH_MIN + (PUSH_MAX - PUSH_MIN) * this.charge;
        this.shove = { dv: fwd.clone().multiplyScalar(sp).addScaledVector(this.vel, -0.85), t: 0 }; this.byHand = false; this.arm.set(0, 0, 0); // the arms straighten: speed builds over a quarter of a second
        // a slightly off-centre push imparts a little tumble
        this.spin.add(new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12).multiplyScalar(this.charge));
        this.rail = null;
        this.events.push({ type: 'push', strength: this.charge });
      }
      this.release = false; this.charge = 0;
    }
    if (this.held || this.locked) this.shove = null;
    if (this.shove) { const s = this.shove, e = (x) => { x = Math.min(1, x / SHOVE); return x * x * (3 - 2 * x); }, was = e(s.t); s.t += dt; this.vel.addScaledVector(s.dv, e(s.t) - was); if (s.t >= SHOVE) this.shove = null; }
    // cabin air drag is tiny but real
    if (!this.eva) this.vel.multiplyScalar(Math.exp(-dt * 0.02));
    if (!this.eva && this.vel.length() > 3.0) this.vel.setLength(3.0);

    // ---- integrate with collision (sub-stepped)
    const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.08));
    const h = dt / steps;
    const contacts = [];
    for (let s = 0; s < steps; s++) {
      this.pos.addScaledVector(this.vel, h);
      this.world.sphereContacts([this.pos.x, this.pos.y, this.pos.z], BODY_R, contacts);
      for (const c of contacts) {
        const n = this._tmp.set(c.n[0], c.n[1], c.n[2]);
        this.pos.addScaledVector(n, c.depth);
        const vn = this.vel.dot(n);
        if (vn < 0) {
          const impact = -vn;
          this.vel.addScaledVector(n, -vn * 1.18); // restitution 0.18
          // friction on the tangential component
          const vt = this.vel.clone().addScaledVector(n, -this.vel.dot(n));
          this.vel.addScaledVector(vt, -Math.min(1, 0.35 * impact / Math.max(vt.length(), 1e-3)));
          // off-axis impacts give the body a little spin
          this.spin.addScaledVector(new THREE.Vector3().crossVectors(n, fwd), impact * 0.25);
          if (impact > 0.15) this.events.push({ type: 'bump', impact, normal: n.clone() });
        }
      }
    }
    this.spin.clampLength(0, 1.5); this.own.copy(this.vel);

    // ---- camera: inertial lag + breathing
    const acc = this.vel.clone().sub(this.prevVel).divideScalar(Math.max(dt, 1e-3));
    this.prevVel.copy(this.vel);
    this.lag.lerp(acc.multiplyScalar(-0.012).clampLength(0, 0.05), Math.min(1, dt * 6));
    this.bob += dt;
    const breathe = new THREE.Vector3(0, Math.sin(this.bob * 1.6) * 0.004, 0).applyQuaternion(this.quat);
    this.camera.position.copy(this.pos).add(this.lag).add(breathe).add(this.eyeOffset);
    this.camera.quaternion.copy(this.quat);
    this.camera.updateMatrixWorld();
  }
}

const closestDistance = (r, p) => r.a.clone().lerp(r.b, closestT(r.a, r.b, p)).distanceTo(p);

function closestT(a, b, p) {
  const ab = b.clone().sub(a);
  return THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
}
