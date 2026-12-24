import { describe, it, expect } from 'vitest'; import * as THREE from 'three'; import { buildStation } from '../src/scene/stationDef.js'; import { StaticWorld } from '../src/sim/physics.js'; import { Player } from '../src/game/player.js';
const st = buildStation(), world = new StaticWorld(st.colliders), H = 1 / 60, make = () => { const P = new Player(world, st.rails, new THREE.PerspectiveCamera()); P.spawn([-3, 0, 0], [4, 0, 0]); return P; };
const run = (P, s) => { let jolt = 0; const was = P.vel.clone(); for (let i = 0; i < s / H; i++) { P.update(H); jolt = Math.max(jolt, P.vel.distanceTo(was)); was.copy(P.vel); } return jolt; };
describe('moving inside', () => {
  it('starts, stops and turns back without a jerk', () => { const P = make(); P.keys.add('KeyW'); let j = run(P, 1.5); expect(P.vel.length()).toBeGreaterThan(1); P.keys.clear(); P.keys.add('KeyS'); j = Math.max(j, run(P, 1.5)); expect(P.vel.x).toBeLessThan(-0.9); expect(j).toBeLessThan(0.05); });
  it('comes to rest soon after he stops pulling himself along', () => { const P = make(); P.keys.add('KeyW'); run(P, 1.5); P.keys.clear(); run(P, 3); expect(P.vel.length()).toBeLessThan(0.08); });
  it('still flies free after a push, even with a key held', () => { for (const key of [null, 'KeyW']) { const P = make(); if (key) P.keys.add(key); P.charging = true; run(P, 1); P.charging = false; P.release = true; expect(run(P, 1)).toBeLessThan(0.3); expect(P.vel.length(), String(key)).toBeGreaterThan(2); } });
  it('does not fight wind or a blast', () => { const P = make(); P.keys.add('KeyW'); run(P, 1); P.keys.clear(); P.vel.set(2, 0, 0); run(P, 1); expect(P.vel.x).toBeGreaterThan(1.8); });
  it('turns exactly as far as the mouse moved', () => { const P = make(); P.assist = false; const f = P.forward(); P.mouse.dx = 300; run(P, 0.5); expect(f.angleTo(P.forward())).toBeCloseTo(300 * P.sensitivity, 3); });
});
