// Loose objects and water droplets, simulated in a worker; the main thread
// keeps the latest state for rendering and lets the player grab and throw them.
import * as THREE from 'three';
import { Bodies, STRIDE, FLAG_KINEMATIC, FLAG_LIQUID, StaticWorld, stepBodies, DEFAULT_PARAMS } from '../sim/physics.js';
import { cabinAirflow } from '../sim/airflow.js';
import { Touch, outline } from './touch.js';

export class FloatingObjects {
  constructor(scene, staticBoxes, items, { useWorker = true, droplets = 14, dropletMaterial, seedRng } = {}) {
    this.items = items.slice();
    this.scene = scene;
    // water droplets: wobbling spheres that merge on contact visually (kept separate physically)
    const dropGeo = new THREE.SphereGeometry(1, 20, 14);
    this.dropMat = dropletMaterial;
    for (let i = 0; i < droplets; i++) {
      const r = 0.006 + seedRng.next() * 0.012;
      const mesh = new THREE.Mesh(dropGeo, dropletMaterial);
      mesh.scale.setScalar(r);
      const anchor = items[i % items.length].p;
      this.items.push({ name: 'water droplet', object: mesh, p: [anchor[0] + seedRng.range(-0.4, 0.4), anchor[1] + seedRng.range(-0.3, 0.3), anchor[2] + seedRng.range(-0.3, 0.3)], radius: r, mass: 0.004 * (r / 0.01) ** 3, liquid: true, phase: seedRng.range(0, 6) });
      scene.add(mesh);
    }
    for (const it of this.items) if (!it.liquid) it.shape = outline(it.object); this.touch = new Touch(this.items); this.solid = null; // solid: the drawn surfaces, once they are ready
    this.bodies = new Bodies(this.items.length);
    this.items.forEach((it, i) => {
      const v = [(seedRng.next() - 0.5) * 0.03, (seedRng.next() - 0.5) * 0.03, (seedRng.next() - 0.5) * 0.03];
      const w = [(seedRng.next() - 0.5) * 0.4, (seedRng.next() - 0.5) * 0.4, (seedRng.next() - 0.5) * 0.4];
      this.bodies.set(i, { p: it.p, v, q: it.q || [0, 0, 0, 1], w, radius: it.shape?.core ?? it.radius, mass: it.mass, flags: it.liquid ? FLAG_LIQUID : 0 });
    });
    this.events = [];
    this.held = -1;
    this.workerMs = 0;
    this.pending = false;
    this.buf = this.bodies.data;             // authoritative buffer (transferred to the worker)
    this.state = this.buf.slice();           // latest state for rendering and picking
    this.patches = new Map();                // per-body overrides to apply to the next step
    if (useWorker && typeof Worker !== 'undefined') {
      this.worker = new Worker(new URL('../sim/physicsWorker.js', import.meta.url), { type: 'module' });
      this.worker.postMessage({ type: 'init', boxes: staticBoxes });
      this.worker.onmessage = (e) => {
        const m = e.data;
        this.buf = m.data;
        const o = this.held * STRIDE, mine = this.held >= 0 ? this.state.slice(o, o + STRIDE) : null; this.state.set(this.buf); if (mine) this.state.set(mine, o); // what is in the hand follows the hand, not the simulation
        for (const [i, a] of this.patches) this.state.set(a, i * STRIDE);
        this.events.push(...m.events);
        this.workerMs = m.ms;
        this.pending = false;
      };
    } else {
      this.world = new StaticWorld(staticBoxes);
    }
  }
  applyPatches() {
    for (const [i, arr] of this.patches) this.buf.set(arr, i * STRIDE);
    this.patches.clear();
    if (this.held >= 0) this.buf.set(this.state.subarray(this.held * STRIDE, this.held * STRIDE + STRIDE), this.held * STRIDE);
  }
  step(dt) {
    if (this.pending) return; // worker still busy: skip a step rather than block the frame
    this.applyPatches();
    if (this.worker) {
      this.pending = true;
      this.worker.postMessage({ type: 'step', dt: Math.min(dt, 1 / 20), data: this.buf, pull: this.pull ?? null }, [this.buf.buffer]);
    } else {
      this.bodies.data = this.buf;
      const t0 = performance.now();
      this.events.push(...stepBodies(this.bodies, this.world, Math.min(dt, 1 / 20), DEFAULT_PARAMS, cabinAirflow, this.pull ?? null));
      this.workerMs = performance.now() - t0;
      this.state.set(this.buf);
    }
  }
  sync(time) {
    const d = this.state; this.touch.update(d, this.solid, this.held, (i) => this.patches.set(i, d.slice(i * STRIDE, i * STRIDE + STRIDE)), (e) => this.events.push(e));
    this.items.forEach((it, i) => {
      const o = i * STRIDE;
      it.object.position.set(d[o], d[o + 1], d[o + 2]);
      it.object.quaternion.set(d[o + 6], d[o + 7], d[o + 8], d[o + 9]);
      if (it.liquid) {
        // surface-tension wobble: two low-order oscillation modes
        const s = it.radius, a = 0.12 * Math.sin(time * 9 + it.phase), b = 0.08 * Math.sin(time * 13.7 + it.phase * 2);
        it.object.scale.set(s * (1 + a), s * (1 - a * 0.5 + b), s * (1 - a * 0.5 - b));
      }
    });
  }
  /** Nearest item whose bounding sphere the ray hits, within maxT. */
  pick(origin, dir, maxT = 1.8) {
    const d = this.state;
    let best = -1, bt = maxT;
    for (let i = 0; i < this.items.length; i++) {
      const o = i * STRIDE;
      const cx = d[o] - origin.x, cy = d[o + 1] - origin.y, cz = d[o + 2] - origin.z;
      const t = cx * dir.x + cy * dir.y + cz * dir.z;
      if (t < 0 || t > bt) continue;
      const r = Math.max(this.items[i].radius, 0.06);
      const dd = cx * cx + cy * cy + cz * cz - t * t;
      if (dd < r * r) { best = i; bt = t; }
    }
    return best;
  }
  grab(i) { this.held = i; this.state[i * STRIDE + 15] = (this.state[i * STRIDE + 15] | FLAG_KINEMATIC); }
  holdAt(p, q, v) {
    if (this.held < 0) return;
    const o = this.held * STRIDE, d = this.state;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = v.x; d[o + 4] = v.y; d[o + 5] = v.z;
    if (q) { d[o + 6] = q.x; d[o + 7] = q.y; d[o + 8] = q.z; d[o + 9] = q.w; }
    d[o + 10] = d[o + 11] = d[o + 12] = 0;
  }
  /** The hand has it: here, turned like this, seen at once. */
  pose(i, p, q, v) { const o = i * STRIDE, d = this.state; d.set([p.x, p.y, p.z, v.x, v.y, v.z, q.x, q.y, q.z, q.w, 0, 0, 0], o); const g = this.items[i].object; g.position.copy(p); g.quaternion.copy(q); }
  release(v, spin, eye = null) {
    if (this.held < 0) return;
    const i = this.held, o = i * STRIDE, d = this.state;
    if (eye && this.solid) { const to = [d[o] - eye.x, d[o + 1] - eye.y, d[o + 2] - eye.z], l = Math.hypot(...to), h = l > 1e-3 && this.solid.raycast(eye.toArray(), to.map((x) => x / l), l); if (h) { const k = Math.max(0.05, h.t - (this.items[i].shape?.core ?? 0.02) - 0.01) / l; d[o] = eye.x + to[0] * k; d[o + 1] = eye.y + to[1] * k; d[o + 2] = eye.z + to[2] * k; this.touch.was[i] = null; } } // let go on this side of a wall
    d[o + 15] = d[o + 15] & ~FLAG_KINEMATIC;
    d[o + 3] = v.x; d[o + 4] = v.y; d[o + 5] = v.z;
    if (spin) { d[o + 10] = spin.x; d[o + 11] = spin.y; d[o + 12] = spin.z; }
    this.patches.set(i, d.slice(o, o + STRIDE));
    this.held = -1;
  }
  /** Move a body somewhere at once, e.g. story items, which wait far away until they are needed. */
  put(i, p, q = null, v = [0, 0, 0], w = [0, 0, 0]) {
    if (this.held === i) this.held = -1; const o = i * STRIDE, d = this.state; d.set(p, o); d.set(v, o + 3); if (q) d.set(q, o + 6); d.set(w, o + 10); d[o + 15] = d[o + 15] & ~FLAG_KINEMATIC; this.patches.set(i, d.slice(o, o + STRIDE));
  }
  /** Change what things bump into, e.g. when a hatch opens. */
  setBoxes(boxes) { if (this.worker) this.worker.postMessage({ type: 'init', boxes }); else this.world = new StaticWorld(boxes); }
  /** Give a body a push (e.g. the player brushing past). */
  nudge(i, dv) {
    const o = i * STRIDE, d = this.state.slice(i * STRIDE, i * STRIDE + STRIDE);
    d[3] += dv.x; d[4] += dv.y; d[5] += dv.z;
    this.patches.set(i, d);
  }
}
