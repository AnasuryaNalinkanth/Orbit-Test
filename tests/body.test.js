import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { BONES, BONE_INDEX, LENGTH, joint } from '../src/scene/skeleton.js';
import { solveArm, handFrame, Body } from '../src/game/body.js';
import { HAND_BASIS } from '../src/game/pose.js';
import { StaticWorld } from '../src/sim/physics.js';
import { buildStation } from '../src/scene/stationDef.js';

const V = (...a) => new THREE.Vector3(...a);

describe('body', () => {
  it('has a mirrored skeleton whose parents come first', () => {
    BONES.forEach((b, i) => { if (b.parent) expect(BONE_INDEX[b.parent]).toBeLessThan(i); });
    for (const b of BONES.filter((q) => q.name.endsWith('R'))) { const l = joint(b.name.slice(0, -1) + 'L'); expect([-l[0], l[1], l[2]]).toEqual(b.p); }
  });
  it('reaches the target with both arms, keeps bone lengths, and bends the elbow towards the pole', () => {
    for (const side of ['R', 'L']) for (const t of [V(0.1, -0.2, -0.4), V(0.3, 0.2, -0.2), V(-0.2, 0.1, -0.45), V(0, -0.5, 0.1)]) {
      const a = solveArm(side, V(), t, V(0, -1, 0.2)), dir = V(...joint('fore' + side)).sub(V(...joint('upper' + side))).normalize();
      expect(a.wrist.distanceTo(t)).toBeLessThan(1e-6);
      expect(a.elbow.length()).toBeCloseTo(LENGTH.upper, 6); expect(a.elbow.distanceTo(a.wrist)).toBeCloseTo(LENGTH.fore, 6);
      // the rotations carry the resting arm onto the solved one
      const e = dir.clone().multiplyScalar(LENGTH.upper).applyQuaternion(a.upper); expect(e.distanceTo(a.elbow)).toBeLessThan(1e-6);
      expect(e.add(dir.clone().multiplyScalar(LENGTH.fore).applyQuaternion(a.fore)).distanceTo(t)).toBeLessThan(1e-6);
    }
  });
  it('stops at full stretch instead of tearing', () => {
    const a = solveArm('R', V(), V(0, 0, -3), V(0, -1, 0)); expect(a.wrist.length()).toBeLessThan(LENGTH.upper + LENGTH.fore);
    for (const q of [a.upper, a.fore]) expect(Number.isFinite(q.x + q.y + q.z + q.w)).toBe(true);
  });
  it('turns the back of the hand away from the wall and the fingers along it', () => {
    const q = handFrame(V(0, 0, 1), V(0, 1, 0)); expect(V(0, 1, 0).applyQuaternion(q).z).toBeCloseTo(1); expect(V(0, 0, -1).applyQuaternion(q).y).toBeCloseTo(1);
    for (const s of ['R', 'L']) expect(HAND_BASIS[s].length()).toBeCloseTo(1);
  });
  it('grips and lets go of a rail, and keeps the hand still while the body moves', () => {
    const wall = { c: [0, 0, 1.2], h: [4, 4, 0.1] }, world = new StaticWorld([wall]);
    const player = { world, vel: V(), events: [], charging: false, eva: false, rail: { a: V(-0.5, 0, 1.05), b: V(0.5, 0, 1.05), n: V(0, 0, -1) } };
    const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 0, 0.58); camera.lookAt(0, 0, 2); camera.quaternion.setFromAxisAngle(V(0, 1, 0), Math.PI);
    const body = new Body({}, {}, { player, camera, floating: null });
    for (let i = 0; i < 90; i++) body.update(1 / 60);
    const h = Object.values(body.hands); expect(h.every((q) => q.mode === 'rail')).toBe(true);
    const was = h.map((q) => q.p.clone()); camera.position.x += 0.05; body.update(1 / 60);
    h.forEach((q, i) => expect(q.p.distanceTo(was[i])).toBeLessThan(1e-6));
    // the hand bone really is where the grip says
    expect(body.fig.bone.handR.getWorldPosition(V()).distanceTo(body.hands.R.p)).toBeLessThan(0.004);
    player.rail = null; for (let i = 0; i < 60; i++) body.update(1 / 60);
    expect(h.every((q) => q.mode === 'idle')).toBe(true);
  });
  it('lets go of a wall when a rail out of that hand\'s reach is taken, and never grabs behind the back', () => {
    const world = new StaticWorld([{ c: [0, 0, 0.6], h: [4, 4, 0.1] }]), player = { world, vel: V(0, 0, 0.6), events: [], charging: false, eva: false, rail: null };
    const camera = new THREE.PerspectiveCamera(); // looks along -Z while drifting back towards the wall at +Z
    const body = new Body({}, {}, { player, camera, floating: null });
    for (let i = 0; i < 60; i++) { body.update(1 / 60); for (const h of Object.values(body.hands)) expect(h.mode).toBe('idle'); }
    camera.quaternion.setFromAxisAngle(V(0, 1, 0), Math.PI); player.vel.set(0, 0, 0); player.charging = true;
    for (let i = 0; i < 120; i++) body.update(1 / 60);
    expect(Object.values(body.hands).some((h) => h.mode === 'plant')).toBe(true);
    player.charging = false; player.rail = { a: V(5, 0, 0.4), b: V(6, 0, 0.4), n: V(0, 0, -1) }; body.update(1 / 60);
    expect(Object.values(body.hands).every((h) => h.mode === 'idle')).toBe(true);
  });
  it('keeps the legs inside the station on a flight from Harmony to the airlock', () => {
    const st = buildStation(), world = new StaticWorld(st.colliders), mid = Object.fromEntries(st.zones.map((z) => [z.id, V(...z.min).add(V(...z.max)).multiplyScalar(0.5)]));
    const camera = new THREE.PerspectiveCamera(), player = { world, vel: V(), events: [], charging: false, eva: false, rail: null }, body = new Body({}, {}, { player, camera, floating: null });
    const q = new THREE.Quaternion(), route = ['harmony', 'destiny', 'unity', 'quest', 'crewlock'].map((k) => mid[k]); let frames = 0, bad = 0;
    for (let s = 0; s + 1 < route.length; s++) {
      const a = route[s], b = route[s + 1], dir = b.clone().sub(a).normalize(), L = a.distanceTo(b); q.setFromRotationMatrix(new THREE.Matrix4().lookAt(a, b, V(0, 1, 0)));
      if (!s) { camera.position.copy(a); camera.quaternion.copy(q); body.settle(); } player.vel.copy(dir).multiplyScalar(0.8);
      for (let d = 0; d < L; d += 0.8 / 30) {
        camera.position.copy(a).addScaledVector(dir, d); camera.quaternion.slerp(q, 0.12); body.update(1 / 30); frames++;
        const chain = (e) => ['chest', 'pelvis', 'shin' + e, 'foot' + e, 'toe' + e].map((k) => body.fig.bone[k].getWorldPosition(V()));
        if (['R', 'L'].some((e) => chain(e).some((p, i, c) => { if (!i) return false; const r = p.clone().sub(c[i - 1]), l = r.length(), hit = world.raycast(c[i - 1].toArray(), r.divideScalar(l).toArray(), l); return hit && l - hit.t > 0.02; }))) bad++;
      }
    }
    expect(bad / frames).toBeLessThan(0.02); // brief touches while turning on the spot
  });
  it('ships a sculpt with valid weights', () => {
    const buf = fs.readFileSync('public/models/body.bin'), n = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + n).toString());
    expect(head.parts.map((p) => p.name).sort()).toEqual(['head', 'shirt', 'skin', 'socks', 'trousers']);
    for (const p of head.parts) for (let i = 0; i < p.vertices; i += 97) {
      const o = 4 + n + p.skinWeight + i * 4, j = 4 + n + p.skinIndex + i * 4; let s = 0;
      for (let k = 0; k < 4; k++) { s += buf[o + k]; expect(buf[j + k]).toBeLessThan(BONES.length); } expect(s).toBe(255);
    }
  });
});
