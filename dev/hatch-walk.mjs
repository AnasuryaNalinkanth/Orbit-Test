// Flies the body through every hatch and measures how far any limb goes into a wall.
import * as THREE from 'three';
import { buildStation } from '../src/scene/stationDef.js';
import { StaticWorld } from '../src/sim/physics.js';
import { Body } from '../src/game/body.js';
const st = buildStation(), world = new StaticWorld(st.colliders), V = (...a) => new THREE.Vector3(...a);
const c = Object.fromEntries(st.zones.map((z) => [z.id, V(...z.min).add(V(...z.max)).multiplyScalar(0.5)]));
c.aboveCupola = V(c.cupola.x, 0, c.cupola.z);
const routes = process.argv[2] ? [process.argv[2].split(',')] : [['harmony', 'destiny', 'unity', 'quest', 'crewlock'], ['crewlock', 'quest', 'unity', 'destiny', 'harmony'], ['unity', 'aboveCupola', 'cupola'], ['cupola', 'aboveCupola', 'unity']];
for (const ids of routes) {
  const pts = ids.map((i) => c[i]); if (pts.some((p) => !p)) { console.log('unknown', ids, Object.keys(c)); continue; }
  const camera = new THREE.PerspectiveCamera(), player = { world, vel: V(), events: [], charging: false, eva: false, rail: null }, body = new Body({}, {}, { player, camera, floating: null });
  const q = new THREE.Quaternion(), up = V(0, 1, 0); let bad = 0, n = 0, worst = 0, where = '', by = {};
  for (let s = 0; s + 1 < pts.length; s++) {
    const a = pts[s], b = pts[s + 1], L = a.distanceTo(b), dir = b.clone().sub(a).normalize(); player.vel.copy(dir).multiplyScalar(0.8);
    q.setFromRotationMatrix(new THREE.Matrix4().lookAt(a, b, Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : up));
    for (let d = 0; d < L; d += 0.8 / 60) {
      camera.position.copy(a).addScaledVector(dir, d); camera.quaternion.slerp(q, 0.06); if (s === 0 && d === 0) { camera.quaternion.copy(q); const v = player.vel.clone(); player.vel.set(0, 0, 0); body.settle(); player.vel.copy(v); } body.update(1 / 60); n++;
      const P = (k) => body.fig.bone[k].getWorldPosition(V()), chains = ['R', 'L'].flatMap((e) => [['chest', 'pelvis', 'shin', 'foot', 'toe'].map((k, i) => (i < 2 ? k : k + e)), ['chest', 'upper' + e, 'fore' + e, 'hand' + e]]);
      let dep = 0, limb = '';
      for (const ch of chains) for (let i = 0; i + 1 < ch.length; i++) { const p0 = P(ch[i]), r = P(ch[i + 1]).sub(p0), l = r.length(), hit = world.raycast(p0.toArray(), r.divideScalar(l).toArray(), l); if (hit && hit.t < l && l - hit.t > dep) { dep = l - hit.t; limb = ch[i + 1]; } }
      if (dep > 0.02) { bad++; by[limb] = (by[limb] ?? 0) + 1; if (dep > worst) { worst = dep; where = `${limb} between ${ids[s]} and ${ids[s + 1]} at ${d.toFixed(1)} m of ${L.toFixed(1)}`; } }
    }
  }
  console.log(ids.join(' > '), '| frames', n, '| frames with a limb through a wall', bad, '| worst', worst.toFixed(2), where, JSON.stringify(by));
}
