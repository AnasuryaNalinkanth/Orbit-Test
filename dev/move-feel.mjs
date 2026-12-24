// How smooth moving feels, in numbers: node dev/move-feel.mjs. Runs the player inside the real station's walls, no browser.
// jolt = biggest change of speed in one frame (m/s); a hand on a wall can do about 0.05, anything far above reads as a jump.
import * as THREE from 'three';
import { buildStation } from '../src/scene/stationDef.js'; import { StaticWorld } from '../src/sim/physics.js'; import { Player } from '../src/game/player.js';
const st = buildStation(), world = new StaticWorld(st.colliders), H = 1 / 60;
const run = (name, from, look, acts, secs, setup) => {
  const P = new Player(world, st.rails, new THREE.PerspectiveCamera()); P.spawn(from, look); setup?.(P); let jolt = 0, at = 0, top = 0; const was = P.vel.clone(), v = [];
  for (let i = 0; i < secs / H; i++) { const t = i * H; for (const a of acts) if (!a.done && t >= a[0]) { a.done = true; a[1](P); } P.update(H); const j = P.vel.distanceTo(was); if (j > jolt) { jolt = j; at = t; } was.copy(P.vel); top = Math.max(top, P.vel.length()); if (i % 15 === 14) v.push(P.vel.length().toFixed(2)); }
  console.log(`${name.padEnd(28)} jolt ${jolt.toFixed(3)} at ${at.toFixed(2)} s, top ${top.toFixed(2)} m/s, went ${P.pos.distanceTo(new THREE.Vector3(...from)).toFixed(2)} m\n    ${v.join(' ')}`);
};
const on = (...k) => (P) => k.forEach((c) => P.keys.add(c)), off = (...k) => (P) => k.forEach((c) => P.keys.delete(c));
const A = [-3, 0, 0], B = [4, 0, 0], go = (P) => { P.charging = false; P.release = true; };
run('forward 1.5 s, let go', A, B, [[0.2, on('KeyW')], [1.7, off('KeyW')]], 5);
run('forward, then back', A, B, [[0.2, on('KeyW')], [1.7, off('KeyW')], [1.7, on('KeyS')], [3.2, off('KeyS')]], 5);
run('tap left', A, B, [[0.2, on('KeyA')], [0.5, off('KeyA')]], 3);
run('grab a rail while moving', [-3, 0.35, 0.35], [4, 0.35, 0.35], [[0.2, on('KeyW')], [1.4, (P) => { P.mouse.right = true; }], [3, off('KeyW')]], 5);
run('full push', A, B, [[0.2, (P) => { P.charging = true; }], [1.3, go]], 5);
let far = 0, n = 0; for (const z of st.zones) for (let i = 0; i < 400; i++) { const r = (k) => z.min[k] + 0.3 + ((i * [0.618, 0.7549, 0.5698][k]) % 1) * (z.max[k] - z.min[k] - 0.6), p = [r(0), r(1), r(2)]; if (world.sphereContacts(p, 0.26).length) continue; n++; far += world.nearestSurface(p, 1.65).dist >= 1.15; }
console.log(`out of arm's reach of everything: ${(100 * far / n).toFixed(0)} % of the free space`);
