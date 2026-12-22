// Off-main-thread rigid-body simulation of loose objects and water droplets.
// Protocol: main posts {type:'init', boxes, data} once, then {type:'step', dt,
// data, held} each frame with the body buffer transferred back and forth.
import { StaticWorld, Bodies, stepBodies, DEFAULT_PARAMS, STRIDE } from './physics.js';
import { cabinAirflow } from './airflow.js';

let world = null, bodies = null;
const params = { ...DEFAULT_PARAMS };

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    world = new StaticWorld(m.boxes);
    return;
  }
  if (m.type === 'step') {
    if (!bodies || bodies.count * STRIDE !== m.data.length) bodies = new Bodies(m.data.length / STRIDE);
    bodies.data = m.data;
    const t0 = performance.now();
    const events = world ? stepBodies(bodies, world, m.dt, params, cabinAirflow, m.pull) : [];
    self.postMessage({ type: 'state', data: bodies.data, events, ms: performance.now() - t0 }, [bodies.data.buffer]);
  }
};
