// The Meridian ring and the tank that is still bursting inside it. Every piece has a place in the burst and a way
// out of it: progress(0) is the instant the story hangs in, progress(1) is over. Nothing here moves by itself.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { RNG } from '../core/rng.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), TAU = Math.PI * 2;
export const RING = V(-0.75, 0, 0), RING_R = 0.8, ORIGIN = V(-0.42, 0.34, 0.66);
/** The clear way through, by the middle of the body: past the door, along the pipe, under the lid. */
export const PATH = [V(1.5, -0.1, 0.05), V(0.75, -0.36, 0.16), V(0.1, -0.5, 0.05), V(-0.75, -0.5, 0.0), V(-1.45, -0.5, 0.04), V(-2.1, -0.2, 0)];
/** Pieces large enough to climb along: a line to hold, and the way its handhold faces. */
export const HOLDS = { door: [V(0.98, -0.34, -0.42), V(0.42, -0.42, -0.22), V(0, 0, 1)], pipe: [V(0.42, -0.56, -0.3), V(-1.4, -0.46, -0.36), V(0, 0.25, 1)], lid: [V(-1.42, -0.09, -0.28), V(-1.5, -0.07, 0.3), V(0, -1, 0)] };

const toPath = (p) => { let m = 9; for (let i = 1; i < PATH.length; i++) { const a = PATH[i - 1], d = PATH[i].clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1); m = Math.min(m, a.clone().addScaledVector(d, t).distanceTo(p)); } return m; };

/** A torn scrap of sheet metal: jagged outline, curled and crumpled, with a real thickness. aHeat is 1 at the edge. */
export function scrap(rng, { long = 1, curl = 0.8, crumple = 0.12, thick = 0.035 } = {}) {
  const N = 44, K = 7, pos = [], heat = [], idx = [], R = [], ph = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)], corners = 4 + Math.floor(rng.next() * 3), spike = Array.from({ length: corners }, () => rng.range(0.62, 1.15));
  for (let i = 0; i < N; i++) { const t = i / N * corners, a = Math.floor(t), f = t - a, s = spike[a] * (1 - f) + spike[(a + 1) % corners] * f; R.push(s * (0.86 + 0.14 * Math.abs(f * 2 - 1)) + rng.range(-0.045, 0.045)); }
  const bend = (x, y) => curl * (x * x * 0.55 + 0.25 * x * y) + crumple * (Math.sin(x * 5 + ph[0]) * Math.cos(y * 4 + ph[1]) + 0.5 * Math.abs(Math.sin((x + y) * 6 + ph[2])));
  for (const side of [1, -1]) for (let k = 0; k <= K; k++) for (let i = 0; i < N; i++) { const r = R[i] * (k / K) ** 0.8, a = i / N * TAU, x = Math.cos(a) * r * long, y = Math.sin(a) * r; pos.push(x, y, bend(x, y) + side * thick * (k === K ? 0.35 : 1)); heat.push(Math.min(1, Math.max(0, 0.5 + 0.62 * Math.cos(a - ph[0]) * (k / K) + 0.18 * Math.sin(a * 5 + ph[1]) * (k / K)) * (0.55 + 0.45 * (k / K) ** 3))); }
  const at = (s, k, i) => s * (K + 1) * N + k * N + (i % N);
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { idx.push(at(0, k, i), at(0, k + 1, i), at(0, k + 1, i + 1), at(0, k, i), at(0, k + 1, i + 1), at(0, k, i + 1), at(1, k, i), at(1, k + 1, i + 1), at(1, k + 1, i), at(1, k, i), at(1, k, i + 1), at(1, k + 1, i + 1)); }
  for (let i = 0; i < N; i++) idx.push(at(0, K, i), at(1, K, i), at(1, K, i + 1), at(0, K, i), at(1, K, i + 1), at(0, K, i + 1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aHeat', new THREE.Float32BufferAttribute(heat, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i] * 0.4, pos[i + 1] * 0.4] : [])), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Sheet metal that can glow: aHot per piece (0 cold, 1 glowing), aHeat over its surface. */
function hotMetal(base) {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.42, metalness: 0.75 }); patchMaterial(m, { probes: true, detailStrength: 0.35, smudge: 0.9 });
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? '';
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat, aHot; varying vec2 vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = vec2(aHeat, aHot);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHeat;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float n = 0.5 + 0.5 * sin(vLocalP.x * 9.0 + 3.0 * sin(vLocalP.y * 7.0)) * sin(vLocalP.y * 11.0 + vLocalP.z * 5.0);
        float h = vHeat.y * clamp(1.28 * vHeat.x - 0.12 + 0.2 * (n - 0.5), 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(0.05, 0.5, vHeat.y); roughnessFactor = mix(roughnessFactor, 0.62, smoothstep(0.05, 0.5, vHeat.y)); // scale and soot
        totalEmissiveRadiance += (vec3(1.0, 0.035, 0.002) * pow(h, 3.0) * 0.55 + vec3(1.0, 0.2, 0.018) * pow(h, 7.0) * 1.0 + vec3(1.0, 0.55, 0.2) * pow(h, 18.0) * 0.9); }`);
  };
  m.customProgramCacheKey = () => key + ':hot'; return m;
}

/** Tiling cloud noise, 48 to a side. */
function noiseVolume(rng) {
  const N = 48, d = new Uint8Array(N ** 3), f = new Float32Array(N ** 3);
  for (const [cells, g] of [[4, 0.5], [8, 0.27], [16, 0.15], [24, 0.08]]) { const L = Float32Array.from({ length: cells ** 3 }, () => rng.next()), at = (x, y, z) => L[(x % cells) + (y % cells) * cells + (z % cells) * cells * cells], s = cells / N;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x * s, Y = y * s, Z = z * s, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), q = (t) => t * t * (3 - 2 * t), u = q(X - i), v = q(Y - j), w = q(Z - k), l = (a, b, t) => a + (b - a) * t;
      f[x + y * N + z * N * N] += g * l(l(l(at(i, j, k), at(i + 1, j, k), u), l(at(i, j + 1, k), at(i + 1, j + 1, k), u), v), l(l(at(i, j, k + 1), at(i + 1, j, k + 1), u), l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w); } }
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, f[i] * 255)); const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const FIRE = {
  vertexShader: 'varying vec3 vP; varying vec3 vEye; uniform vec3 uEyeL; void main() { vP = position; vEye = uEyeL; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    precision highp sampler3D; varying vec3 vP; varying vec3 vEye; uniform sampler3D uNoise; uniform vec3 uSeed; uniform float uGrow, uGain;
    float dens(vec3 p) { float r = length(p); vec3 q = p * (0.62 - 0.12 * uGrow) + uSeed; float n = texture(uNoise, q).r, m = texture(uNoise, q * 2.7 + 0.31).r; return smoothstep(0.0, 0.3, n * 0.95 + m * 0.42 - 0.34 - r * 0.62) * smoothstep(1.0, 0.82, r); }
    void main() {
      vec3 d = normalize(vP - vEye); float b = dot(vEye, d), c = dot(vEye, vEye) - 1.0, h = b * b - c; if (h <= 0.0) discard; h = sqrt(h);
      float a = max(-b - h, 0.0), e = -b + h, st = (e - a) / 26.0; vec3 L = vec3(0.0); float T = 1.0;
      for (int i = 0; i < 26; i++) { vec3 p = vEye + d * (a + st * (float(i) + 0.5)); float n = dens(p); if (n < 0.004) continue;
        float r = length(p), crack = texture(uNoise, p * 1.55 + uSeed * 2.0).r, core = clamp((1.12 - r) * 0.95 + (crack - 0.5) * 2.3 - 0.12, 0.0, 1.0), k = 1.0 - exp(-n * st * 15.0);
        vec3 glow = vec3(1.0, 0.045, 0.003) * smoothstep(0.12, 0.5, core) * 0.22 + vec3(1.0, 0.2, 0.02) * smoothstep(0.35, 0.8, core) * 0.6 + vec3(1.0, 0.5, 0.15) * smoothstep(0.72, 1.0, core) * 1.5;
        L += T * k * (glow * uGain + vec3(0.004, 0.0032, 0.003)); T *= 1.0 - k; if (T < 0.02) break; }
      gl_FragColor = vec4(L, 1.0 - T); }`,
};

export function buildBurst(mats) {
  const P = mats.props, root = new THREE.Group(), rng = new RNG(4031); root.name = 'burst'; const materials = [], movers = [];
  const mk = (o, opt) => { const m = new THREE.MeshStandardMaterial(o); patchMaterial(m, { probes: true, detailStrength: 0.12, ...opt }); materials.push(m); return m; };
  const copper = mk({ color: C(0.72, 0.3, 0.13), metalness: 0.95, roughness: 0.32 }), shell = mk({ color: C(0.055, 0.058, 0.066), metalness: 0.1, roughness: 0.38 }), wrap = mk({ color: C(0.5, 0.48, 0.42), roughness: 0.62, metalness: 0.0 }, { detailStrength: 0.5, smudge: 1 }), steel = hotMetal(C(0.13, 0.135, 0.15)); materials.push(steel);

  // ---- the ring: a dark housing in sixteen sectors, copper windings between them, coolant and power feeds
  { const k = new Kit(), S = 16, prof = [[0.8, -0.13], [0.785, -0.115], [0.785, 0.115], [0.8, 0.13], [0.94, 0.15], [1.0, 0.13], [1.0, -0.13], [0.94, -0.15], [0.8, -0.13]].map(([r, x]) => new THREE.Vector2(r, x));
    const at = (a, r, x = 0) => [x, Math.cos(a) * r, Math.sin(a) * r];
    for (let i = 0; i < S; i++) {
      const a0 = (i + 0.17) / S * TAU, da = 0.66 / S * TAU, g = new THREE.LatheGeometry(prof, 10, a0, da); g.deleteAttribute('normal'); g.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0))); g.computeVertexNormals();
      shell.side = THREE.DoubleSide; k.add(g, shell);
      const mid = a0 + da / 2; k.frame(at(mid, 0.784), at(mid, -1), [1, 0, 0]); // inside face: a cover plate with bolts
      k.box([0, 0, 0.004], [0.19, 0.16, 0.008], P.metal); for (const x of [-0.08, 0.08]) for (const y of [-0.065, 0.065]) k.cyl([x, y, 0.006], [x, y, 0.012], 0.006, P.darkMetal, 6); k.pop();
      for (const x of [-1, 1]) { k.frame(at(mid, 0.9, x * 0.148), [x, 0, 0], at(mid, 1)); k.box([0, 0, 0.003], [0.2, 0.09, 0.008], P.plastic, null, C(0.62, 0.61, 0.57)); k.box([-0.05, 0.012, 0.008], [0.07, 0.012, 0.002], P.plastic, null, C(0.05, 0.05, 0.06)); k.box([-0.05, -0.012, 0.008], [0.05, 0.006, 0.002], P.plastic, null, C(0.05, 0.05, 0.06)); k.pop(); }
      // windings: seven turns of copper bar round the gap between housings
      const gap = (i / S) * TAU; for (let t = -3; t <= 3; t++) { const b = gap + t * 0.0155; k.tube([[-0.115, 0.8], [-0.128, 0.83], [-0.13, 0.9], [-0.118, 0.968], [-0.06, 0.985], [0.06, 0.985], [0.118, 0.968], [0.13, 0.9], [0.128, 0.83], [0.115, 0.8], [0.05, 0.792], [-0.05, 0.792], [-0.115, 0.8]].map(([x, r]) => at(b, r, x)), 0.0062, copper, null, 10); }
      k.frame(at(gap, 0.99), at(gap, 1), [1, 0, 0]); k.box([0, 0, 0.012], [0.12, 0.3, 0.03], P.metal); k.pop();
    }
    for (const x of [-0.155, 0.155]) k.tube(Array.from({ length: 65 }, (_, i) => at(i / 64 * TAU, 0.955, x)), 0.0095, P.metal, null, 14); // coolant line
    for (const a of [0.785, 2.356, 3.927, 5.498]) { for (const x of [-0.07, 0.07]) k.cyl(at(a, 0.99, x), at(a, 1.22, x * 1.9), 0.022, P.metal, 24); k.frame(at(a, 1.01), at(a, 1), [1, 0, 0]); k.box([0, 0, 0], [0.14, 0.24, 0.05], P.metal); k.pop(); } // four legs into the corners
    const g = k.build('meridian-ring'); g.position.copy(RING); root.add(g);
    const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.026, 0.007), new THREE.MeshBasicMaterial({ color: C(0.35, 1.5, 2.6), toneMapped: false }), S * 2), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < S; i++) for (const s of [0, 1]) { const a = (i + 0.5) / S * TAU + 0.06; lights.setMatrixAt(i * 2 + s, m.compose(V(...at(a, 0.9, s ? 0.157 : -0.157)), q.setFromAxisAngle(V(1, 0, 0), a), V(1, 1, 1))); } lights.position.copy(RING); lights.name = 'meridian-lights'; root.add(lights); root.userData.lights = lights;
  }

  // ---- what is left of the tank, still strapped to the wall, its top peeled open
  { const N = 72, K = 26, pos = [], uv = [], idx = [], tear = Array.from({ length: N }, (_, i) => 0.14 + 0.07 * Math.sin(i / N * TAU * 3 + 1) + 0.05 * Math.sin(i / N * TAU * 7) + rng.range(-0.012, 0.012));
    const lay = (i, t) => { const a = i / N * TAU, len = 0.46 + tear[i % N], s = t * len, split = Math.max(0, s - 0.36), peel = split * (1.5 + 0.9 * Math.sin(a * 5)), r = s < 0.12 ? 0.15 * Math.sin(Math.min(1, s / 0.12) * Math.PI / 2) : 0.15 + peel * 1.15; return [Math.cos(a) * r, (s < 0.12 ? 0.11 - 0.11 * Math.cos(Math.min(1, s / 0.12) * Math.PI / 2) : 0.11 + s - 0.12 - peel * 0.5) - 0.3, Math.sin(a) * r]; };
    for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { pos.push(...lay(i, k / K)); uv.push(i / N * 1.2, k / K); if (k < K && i < N) { const a = k * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const tankMat = mk({ color: C(0.5, 0.5, 0.47), metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }), k = new Kit(); k.add(g, tankMat);
    for (const y of [-0.16, 0.0]) k.torus([0, y, 0], 0.156, 0.007, P.metal, [0, 1, 0], null, 60); k.box([0, -0.08, 0.17], [0.16, 0.3, 0.04], P.metal); k.tube([[0.0, -0.3, 0], [0.02, -0.38, 0.02], [0.1, -0.44, 0.08], [0.12, -0.5, 0.17]], 0.012, P.metal, null, 14);
    const o = k.build('burst-tank'); o.position.set(-0.38, 0.06, 0.8); o.rotation.x = -0.16; root.add(o);
  }

  // ---- three big pieces to climb by
  const big = (name, build, p, q, v, spin) => { const k = new Kit(); build(k); const g = k.build('burst-' + name); g.position.copy(p); g.quaternion.copy(q); root.add(g); movers.push({ o: g, p, q, v, spin }); return g; };
  const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const sheet = (k, w, h, f, mat, col, z = 0, t = 0.006) => { const nx = 22, ny = 30, pos = [], uv = [], idx = [], n = (nx + 1) * (ny + 1); for (const s of [1, -1]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h; pos.push(...f(x, y, z + s * t)); uv.push(x, y); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b + 1, a, b + 1, b, n + a, n + b + 1, n + a + 1, n + a, n + b, n + b + 1); } const edge = []; for (let i = 0; i <= nx; i++) edge.push(i); for (let j = 1; j <= ny; j++) edge.push(j * (nx + 1) + nx); for (let i = nx - 1; i >= 0; i--) edge.push(ny * (nx + 1) + i); for (let j = ny - 1; j > 0; j--) edge.push(j * (nx + 1)); edge.forEach((a, i) => { const b = edge[(i + 1) % edge.length]; idx.push(a, n + a, n + b, a, n + b, b); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, mat, null, col); };
  // the rack door: folded a third of the way up, a corner torn back
  const fold = (x, y, z) => { const s = Math.max(0, y + 0.06), a = 0.95 * THREE.MathUtils.smoothstep(s, 0, 0.09), c = Math.max(0, x + y - 0.34); return [x - 0.1 * c, Math.min(y, -0.06) + s * Math.cos(a) - z * Math.sin(a), s * Math.sin(a) + z * Math.cos(a) + 1.9 * c * c + 0.012 * Math.sin(x * 14) * s]; };
  big('door', (k) => { sheet(k, 0.52, 0.74, fold, P.plastic, C(0.5, 0.5, 0.47)); const on = (x, y, z = 0.006) => fold(x, y, z);
    for (const x of [-0.235, 0.235]) k.tube(Array.from({ length: 14 }, (_, i) => on(x, -0.34 + i / 13 * (x > 0 ? 0.42 : 0.68), 0.012)), 0.009, P.metal, null, 10); for (const y of [-0.3, -0.2, -0.1]) k.tube([on(-0.16, y, 0.008), on(0, y, 0.01), on(0.16, y, 0.008)], 0.006, P.darkMetal, null, 8);
    k.tube([on(0.12, -0.24, 0.0), on(0.12, -0.23, 0.045), on(0.12, -0.13, 0.045), on(0.12, -0.12, 0.0)], 0.009, P.metal, null, 14); for (const [x, y] of [[-0.21, -0.33], [0.21, -0.33], [-0.21, 0.02], [-0.21, 0.3]]) k.cyl(on(x, y, 0.004), on(x, y, 0.012), 0.008, P.darkMetal, 20); }, V(0.72, -0.36, -0.36), E(-0.35, 2.75, 1.45), V(1.7, -0.35, -0.5), V(0.9, 0.5, -0.7));
  // the pipe: kinked where it tore loose, its insulation split, a flange at one end
  { const A = HOLDS.pipe[0], B = HOLDS.pipe[1], mid = A.clone().lerp(B, 0.5), at = (t, y = 0, z = 0) => A.clone().lerp(B, t).add(V(0, y, z)).sub(mid).toArray();
    big('pipe', (k) => { k.tube([at(-0.12, 0.09, 0.05), at(-0.05, 0.03, 0.015), at(0), at(0.2, 0.004), at(0.5, -0.006), at(0.8, 0.004), at(1), at(1.05, -0.05, 0.02), at(1.1, -0.13, 0.05)], 0.021, P.metal, null, 24);
      const d = B.clone().sub(A).normalize().toArray(), ring = (t, r, w, m, c = null) => k.cyl(at(t).map((v, i) => v - d[i] * w), at(t).map((v, i) => v + d[i] * w), r, m, 28, c); ring(0.04, 0.034, 0.016, P.metal); ring(0.97, 0.034, 0.016, P.metal); ring(0.52, 0.03, 0.03, P.metal);
      k.sleeve([at(0.12), at(0.25), at(0.38)], (t, a) => 0.032 + 0.003 * Math.sin(a * 3 + t * 9) + 0.0022 * Math.sin(t * 61 + 2 * Math.sin(a * 2)) * Math.sin(a * 5 + t * 23) + 0.012 * Math.max(0, t - 0.8) * 5 * Math.abs(Math.sin(a)), wrap, null, 40, 60); k.sleeve([at(0.6), at(0.72), at(0.86)], (t, a) => 0.031 + 0.003 * Math.sin(a * 4 + t * 7) + 0.0022 * Math.sin(t * 57 + 2 * Math.sin(a * 3)) * Math.sin(a * 5 + t * 19) + 0.014 * Math.max(0, 0.2 - t) * 5 * Math.abs(Math.cos(a)), wrap, null, 40, 60);
    }, mid, new THREE.Quaternion(), V(-1.0, -0.5, -0.75), V(0.4, 1.1, 0.5)); }
  // the tank's round lid: a dome with a bolted rim
  big('lid', (k) => { const g = new THREE.LatheGeometry([[0, 0.115], [0.08, 0.108], [0.16, 0.086], [0.22, 0.05], [0.245, 0.012], [0.29, 0.01], [0.3, 0.0], [0.29, -0.012], [0.245, -0.012], [0.215, 0.03], [0.15, 0.068], [0.07, 0.088], [0, 0.094]].map(([r, y]) => new THREE.Vector2(r, y)), 72); g.computeVertexNormals(); k.add(g, P.metal);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; if (i % 5 === 2) { k.torus([Math.cos(a) * 0.27, 0.011, Math.sin(a) * 0.27], 0.011, 0.002, P.darkMetal, [0, 1, 0], null, 18); continue; } k.cyl([Math.cos(a) * 0.27, -0.022, Math.sin(a) * 0.27], [Math.cos(a) * 0.27, 0.026, Math.sin(a) * 0.27], 0.011, P.darkMetal, 6); } k.cyl([0, 0.1, 0], [0, 0.17, 0], 0.024, P.metal, 24); k.torus([0, 0.165, 0], 0.04, 0.008, P.metal, [0, 1, 0], null, 30); }, V(-1.46, -0.02, 0.0), E(0.12, 0.4, -0.16), V(-1.7, 0.75, -0.1), V(-0.8, 0.3, 1.0));

  // ---- the scraps: cold ones to hold, glowing ones to keep away from
  const shapes = Array.from({ length: 6 }, (_, i) => scrap(rng, { long: rng.range(0.9, 1.9), curl: rng.range(0.3, 1.3), crumple: rng.range(0.05, 0.16), thick: 0.03 + 0.01 * (i % 2) })), pieces = [];
  const add = (p, size, hot) => { const out = p.clone().sub(ORIGIN), l = out.length(); pieces.push({ p, size, hot, q: new THREE.Quaternion(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), v: out.divideScalar(Math.max(l, 0.1)).multiplyScalar(rng.range(1.2, 2.6)).add(V(rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), rng.range(-0.3, 0.3))), axis: V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), spin: rng.range(1, 6), shape: Math.floor(rng.next() * shapes.length) }); };
  for (let i = 0; i < 10; i++) { const a = -0.5 + i / 9 * 4.1, r = rng.range(0.3, 0.42); add(RING.clone().add(V(rng.range(-0.16, 0.16), Math.sin(a) * r + 0.06, Math.cos(a) * r)), rng.range(0.035, 0.07), 1); } // a guard of glowing ones round the headset
  let tries = 0; const want = [[34, 0, 0.05, 0.13], [24, 1, 0.03, 0.085]];
  for (const [n, hot, lo, hi] of want) for (let k = 0; k < n && tries < 9000; tries++) { const d = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)), r = rng.next() ** 0.6; if (d.lengthSq() > 1) continue; const p = RING.clone().add(V(0.35, 0, 0)).add(d.normalize().multiply(V(1.5, 0.82, 0.82)).multiplyScalar(r)), size = rng.range(lo, hi) * (hot ? 1 : 0.8 + 0.4 * r);
    const through = Math.abs(p.x - RING.x) < 0.25 && Math.hypot(p.y, p.z) > 0.66; if (through || toPath(p) < (hot ? 0.4 : 0.36) + size || Math.abs(p.z) > 0.8 || p.distanceTo(RING) < 0.2 + size || pieces.some((q) => q.p.distanceTo(p) < (q.size + size) * 1.25)) continue; add(p, size, hot); k++; }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), meshes = shapes.map((g, s) => { const mine = pieces.filter((p) => p.shape === s), m = new THREE.InstancedMesh(g.clone(), steel, Math.max(1, mine.length)); m.geometry.setAttribute('aHot', new THREE.InstancedBufferAttribute(Float32Array.from(mine, (p) => p.hot * (0.75 + 0.25 * rng.next())), 1)); m.name = 'burst-scraps'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); return { m, mine }; });
  // crumbs too small to matter, and a spray of drops like glass beads
  const crumbs = Array.from({ length: 260 }, () => { let p; do { p = RING.clone().add(V(rng.range(-1.5, 1.7), rng.range(-0.8, 0.8), rng.range(-0.8, 0.8))); } while (toPath(p) < 0.16 || (Math.abs(p.x - RING.x) < 0.2 && Math.hypot(p.y, p.z) > 0.74)); return { p, r: rng.range(0.003, 0.012), hot: rng.next() < 0.45 ? 1.1 : 0, v: p.clone().sub(ORIGIN).setLength(rng.range(1.5, 4)), q: new THREE.Quaternion(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), 1).normalize() }; });
  const cm = new THREE.InstancedMesh(scrap(rng, { long: 1.3, thick: 0.1 }), steel, crumbs.length); cm.geometry.setAttribute('aHot', new THREE.InstancedBufferAttribute(Float32Array.from(crumbs, (c) => c.hot), 1)); cm.frustumCulled = false; cm.name = 'burst-crumbs'; root.add(cm);
  const water = new THREE.MeshPhysicalMaterial({ color: C(0.75, 0.85, 0.9), roughness: 0.03, metalness: 0, transparent: true, opacity: 0.35, envMapIntensity: 1.2, clearcoat: 1, clearcoatRoughness: 0.02 }); patchMaterial(water, { probes: true, detailStrength: 0, smudge: 0 }); materials.push(water);
  const drops = Array.from({ length: 170 }, (_, i) => { const t = rng.next(), a = rng.gauss?.() ?? rng.range(-1, 1), p = ORIGIN.clone().add(V(0.5 + 1.5 * t, 0.1 - 0.35 * t, -0.35 - 0.55 * t).add(V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.08 + 0.26 * t))); return { p, r: 0.002 + 0.009 * rng.next() ** 3, v: p.clone().sub(ORIGIN).setLength(rng.range(1, 2)), away: toPath(p) }; }).filter((d) => d.away > 0.14 && Math.abs(d.p.y) < 0.95 && Math.abs(d.p.z) < 0.9);
  const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), water, drops.length); dm.frustumCulled = false; dm.name = 'burst-drops'; root.add(dm);
  // sparks: short bright threads, all pointing away from the tank
  const sparks = Array.from({ length: 150 }, () => { const d = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 0.3)).normalize(), p = ORIGIN.clone().addScaledVector(d, rng.range(0.25, 1.3)); return { p, d, l: rng.range(0.01, 0.045), v: rng.range(3, 6) }; }).filter((s) => toPath(s.p) > 0.1 && Math.abs(s.p.y) < 0.95 && Math.abs(s.p.z) < 0.9);
  const sm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0009, 0.0002, 1, 5), new THREE.MeshBasicMaterial({ color: C(5, 1.7, 0.35), toneMapped: false }), sparks.length); sm.frustumCulled = false; sm.name = 'burst-sparks'; root.add(sm);

  // ---- small clouds of fire
  const noise = noiseVolume(rng), clouds = [[-0.42, 0.4, 0.5, 0.46], [-0.95, 0.5, 0.2, 0.33], [-0.12, 0.56, 0.12, 0.31], [0.32, 0.34, 0.5, 0.3], [-1.38, 0.46, 0.45, 0.28], [0.1, 0.24, -0.5, 0.2]].map(([x, y, z, r]) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ ...FIRE, uniforms: { uNoise: { value: noise }, uSeed: { value: V(rng.next(), rng.next(), rng.next()) }, uEyeL: { value: V() }, uGrow: { value: 0 }, uGain: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.position.set(x, y, z); m.scale.setScalar(r); m.name = 'burst-fire'; root.add(m); return { m, r, p: m.position.clone(), v: m.position.clone().sub(ORIGIN) }; });

  // ---- Mei's headset, at the exact centre, its cable in one perfect curve
  { const k = new Kit(), black = C(0.035, 0.035, 0.04), grey = C(0.2, 0.2, 0.22);
    k.tube([[-0.078, 0, 0], [-0.08, 0.045, 0], [-0.06, 0.088, 0], [0, 0.108, 0], [0.06, 0.088, 0], [0.08, 0.045, 0], [0.078, 0, 0]], 0.0055, P.plastic, black, 16); k.soft([0, 0.103, 0], [0.085, 0.012, 0.024], P.fabric, 0.006, grey);
    for (const s of [-1, 1]) { k.cyl([s * 0.07, -0.015, 0], [s * 0.094, -0.015, 0], 0.034, P.plastic, 40, black, 0.03); k.torus([s * 0.066, -0.015, 0], 0.025, 0.0105, P.fabric, [1, 0, 0], grey, 40); k.box([s * 0.08, 0.026, 0], [0.008, 0.05, 0.014], P.metal); }
    k.tube([[-0.088, -0.02, 0.01], [-0.09, -0.045, 0.045], [-0.07, -0.062, 0.085], [-0.035, -0.066, 0.1]], 0.0028, P.metal, null, 10); k.soft([-0.026, -0.066, 0.102], [0.022, 0.014, 0.014], P.fabric, 0.006, black);
    k.tube(Array.from({ length: 34 }, (_, i) => { const a = i / 33 * 4.4; return [0.09 + 0.16 * (1 - Math.cos(a)) * 0.5, -0.045 - 0.13 * Math.sin(a * 0.5), 0.12 * Math.sin(a) * (1 - i / 60)]; }), 0.0021, P.plastic, black, 8);
    const g = k.build('mei-headset'); g.position.copy(RING); g.rotation.set(0.25, 1.05, -0.2); root.add(g); root.userData.headset = g; }

  const X = V(), S1 = V(1, 1, 1), up = V(0, 1, 0);
  /** 0: hanging. Then a creep, a drift, and by 1 everything has gone. s is distance along the way out, in metres per m/s. */
  function progress(s) {
    for (const { m, mine } of meshes) { mine.forEach((p, i) => m.setMatrixAt(i, M.compose(X.copy(p.p).addScaledVector(p.v, s), Q.setFromAxisAngle(p.axis, p.spin * s).multiply(p.q), S1.clone().multiplyScalar(p.size)))); m.instanceMatrix.needsUpdate = true; }
    crumbs.forEach((c, i) => cm.setMatrixAt(i, M.compose(X.copy(c.p).addScaledVector(c.v, s), c.q, S1.clone().multiplyScalar(c.r)))); drops.forEach((c, i) => dm.setMatrixAt(i, M.compose(X.copy(c.p).addScaledVector(c.v, s), Q.identity(), S1.clone().multiplyScalar(c.r)))); sparks.forEach((c, i) => sm.setMatrixAt(i, M.compose(X.copy(c.p).addScaledVector(c.d, c.v * s), Q.setFromUnitVectors(up, c.d), V(1, c.l, 1))));
    for (const m of [cm, dm, sm]) m.instanceMatrix.needsUpdate = true;
    for (const b of movers) { b.o.position.copy(b.p).addScaledVector(b.v, s); b.o.quaternion.setFromEuler(new THREE.Euler(b.spin.x * s, b.spin.y * s, b.spin.z * s)).multiply(b.q); }
    for (const c of clouds) { c.m.position.copy(c.p).addScaledVector(c.v, s * 0.5); c.m.scale.setScalar(c.r * (1 + 2.2 * s)); c.m.material.uniforms.uGrow.value = Math.min(1, s * 1.4); c.m.material.uniforms.uGain.value = 1 + 1.6 * s; }
    root.userData.headset.rotation.set(0.25 + s * 1.4, 1.05 + s * 2.2, -0.2 + s);
  }
  progress(0); root.traverse((o) => { if (o.isMesh && !o.material.isShaderMaterial && !o.material.isMeshBasicMaterial) o.receiveShadow = true; });
  /** The fire needs to know where it is seen from. */
  const update = (eye) => { for (const c of clouds) { c.m.updateMatrixWorld(); c.m.worldToLocal(c.m.material.uniforms.uEyeL.value.copy(eye)); } };
  /** Lends the story's one point light to the fire. on: 0 to 1. */
  const lend = (light, on = 1) => { light.position.set(-0.4, 0.3, 0.22); light.color.set(0xffa564); light.distance = 5; light.intensity = 1.1 * on; };
  return { lend, root, materials, pieces, clouds, headset: root.userData.headset, progress, update, movers };
}
