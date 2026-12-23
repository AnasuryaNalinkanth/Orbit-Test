// Things that come, go and move (the story's furniture, doors, drifting objects) in the live reflections. raytrace.js builds one
// large tree of what is always there; this keeps a small second one in the empty rows at the end of the same textures.
// Each mesh is handed to a worker once; after that only its position is sent, and only when something near has moved.
import * as THREE from 'three';
import { gather } from './raytrace.js';
import { ROW, SPARE } from './bvhPack.js';
const NEAR = 5, HEAVY = 100000, MOST = 150000, BUDGET = 12000, EVERY = 0.8, STEP = 0.04; // metres; triangles in one mesh, in all, and read per frame; seconds; and how far a thing must move (m) to be worth a new tree
export class LooseTree {
  constructor({ rays, gl, scene, camera, skip }) {
    Object.assign(this, { rays, gl, scene, camera, skip }); this.ids = new Map(); this.wait = 0; this.busy = false; this.last = ''; this.todo = []; this.stats = { objects: 0, triangles: 0, builds: 0 };
    this.worker = new Worker(new URL('./looseWorker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = ({ data }) => { this.busy = false; this.put(data); };
  }
  put({ T, N, count, rowsT, rowsN }) {
    const u = this.rays.u; if (!count) { u.uLoose.value = 0; this.stats.triangles = 0; return; }
    const copy = (a, rows, to, row) => { const t = new THREE.DataTexture(a.subarray(0, rows * ROW * 4), ROW, rows, THREE.RGBAFormat, THREE.FloatType); this.gl.copyTextureToTexture(t, to, null, new THREE.Vector2(0, row)); t.dispose(); };
    copy(T, rowsT, u.tTri.value, this.rays.rowT); copy(N, rowsN, u.tNode.value, this.rays.rowN); u.uLoose.value = this.rays.rowN * ROW / 2; this.stats.triangles = count; this.stats.builds++; this.back = [T.buffer, N.buffer];
  }
  /** The triangles in one copy of a mesh, or 0 if it has no place in this tree. */
  size(o) {
    if (!o.isMesh || o.isSkinnedMesh || this.rays.known.has(o) || this.skip(o)) return 0; const m = o.material, g = o.geometry; if (!m || Array.isArray(m) || m.isShaderMaterial || m.transparent || !g.attributes.position) return 0;
    const c = (g.index ? g.index.count : g.attributes.position.count) / 3; return c > HEAVY || c * (o.isInstancedMesh ? o.count : 1) > HEAVY ? 0 : c;
  }
  send(o) { if (!this.ids.has(o)) this.ids.set(o, this.ids.size); const g = gather(o, () => false, true); this.worker.postMessage({ add: this.ids.get(o), tri: g.tri, look: g.look }, [g.tri.buffer, g.look.buffer]); return g.count; }
  /** Read every shape worth giving back (render/lighten.js) before it is, a little at a time. The rest are read when first seen. */
  async learn() {
    const all = []; this.scene.traverse((o) => { if (this.size(o) && !this.ids.has(o) && [...Object.values(o.geometry.attributes), o.geometry.index].reduce((n, a) => n + (a?.array?.byteLength ?? 0), 0) >= 2e5) all.push(o); });
    let n = 0; for (const o of all) { if (!this.ids.has(o)) n += this.send(o); if (n > BUDGET) { n = 0; await new Promise((r) => setTimeout(r, 8)); } }
  }
  /** What is near and drawn but not in the large tree. */
  near() {
    const out = [], eye = this.camera.position, s = new THREE.Sphere();
    this.scene.traverseVisible((o) => {
      const c = this.size(o), k = o.isInstancedMesh ? o.count : 1, g = o.geometry; if (!c) return;
      let d = 0; if (!o.isInstancedMesh) { if (!g.boundingSphere) g.computeBoundingSphere(); s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); d = Math.max(0, s.center.distanceTo(eye) - s.radius); if (d > NEAR) return; } out.push({ o, n: c * k, d });
    });
    let sum = 0; return out.sort((a, b) => a.d - b.d).filter((x) => (sum + x.n > MOST ? false : (sum += x.n, true)));
  }
  update(dt) {
    if (!this.rays.ready || !this.rays.on) return;
    if (this.todo.length) { let n = 0; while (this.todo.length && n < BUDGET) n += this.send(this.todo.pop()); return; }
    this.wait -= dt; if (this.wait > 0 || this.busy) return; this.wait = EVERY; const list = this.near();
    for (const { o } of list) if (!this.ids.has(o)) { this.ids.set(o, this.ids.size); this.todo.push(o); } if (this.todo.length) { this.wait = 0; return; }
    const key = list.map(({ o }) => { const e = o.matrixWorld.elements; let k = this.ids.get(o); for (const i of [0, 5, 6, 12, 13, 14]) k += ',' + Math.round(e[i] / (i < 12 ? 0.1 : STEP)); if (o.isInstancedMesh) k += ',' + o.instanceMatrix.version; return k; }).join(';');
    if (key === this.last) return; this.last = key; this.stats.objects = list.length; const M = new THREE.Matrix4(), I = new THREE.Matrix4();
    const parts = list.map(({ o }) => { const k = o.isInstancedMesh ? o.count : 1, m = new Float32Array(16 * k); for (let q = 0; q < k; q++) { M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, I); M.multiply(I); } M.toArray(m, q * 16); } return { id: this.ids.get(o), m }; });
    this.busy = true; this.worker.postMessage({ parts, tri0: this.rays.rowT * ROW / 3, node0: this.rays.rowN * ROW / 2, back: this.back }, [...parts.map((p) => p.m.buffer), ...(this.back ?? [])]); this.back = null;
  }
}
