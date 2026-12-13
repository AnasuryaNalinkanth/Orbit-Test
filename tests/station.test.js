import { describe, it, expect } from 'vitest';
import { buildStation, MODULES, surfacePoint } from '../src/scene/stationDef.js';
import { StaticWorld } from '../src/sim/physics.js';

const st = buildStation();
const world = new StaticWorld(st.colliders);

describe('station definition', () => {
  it('is deterministic', () => {
    expect(JSON.stringify(buildStation().rails)).toBe(JSON.stringify(st.rails));
  });
  it('orients every module wall toward its module axis', () => {
    for (const m of MODULES) {
      for (const s of st.surfaces.filter((x) => x.module === m.id && x.id.startsWith(m.id + ':'))) {
        const P = surfacePoint(s, s.outer[0].map((v, i) => (s.outer[0][i] + s.outer[2][i]) / 2));
        const toC = [m.center[0] - P[0], m.center[1] - P[1], m.center[2] - P[2]];
        // project out the axis component (end walls face along the axis)
        expect(s.n[0] * toC[0] + s.n[1] * toC[1] + s.n[2] * toC[2], s.id).toBeGreaterThan(0);
      }
    }
  });
  it('keeps the centre line of every module and tunnel open for a 0.3 m body', () => {
    for (const m of MODULES) {
      for (let d = -(m.length / 2 - 0.35); d <= m.length / 2 - 0.35; d += 0.1) { const t = d / m.length;
        const p = [0, 1, 2].map((k) => m.center[k] + m.axis[k] * t * m.length);
        expect(world.sphereContacts(p, 0.3).length, `${m.id} @${t}`).toBe(0);
      }
    }
    // straight walk Unity -> Destiny -> Harmony along X
    for (let x = -9.4; x <= 10.0; x += 0.1) expect(world.sphereContacts([x, 0, 0], 0.3).length, `x=${x}`).toBe(0);
    // Unity -> Tranquility and Unity -> Quest along Z
    for (let z = -7.8; z <= 6.8; z += 0.1) expect(world.sphereContacts([-7.2, 0, z], 0.3).length, `z=${z}`).toBe(0);
  });
  it('lets the player float down into the Cupola', () => {
    const c = st.cupolaCenter;
    for (let y = -0.5; y >= c[1]; y -= 0.05) expect(world.sphereContacts([c[0], y, c[2]], 0.3).length, `y=${y}`).toBe(0);
  });
  it('spawns collision-free', () => { expect(world.sphereContacts(st.spawn.p, 0.3).length).toBe(0); });
  it('has luminaires in every pressurised module', () => {
    for (const m of MODULES) expect(st.lights.some((l) => l.module === m.id), m.id).toBe(true);
  });
});
