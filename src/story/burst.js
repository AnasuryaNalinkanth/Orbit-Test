// The Meridian ring, its two helium tanks and the wreckage of the one that burst an hour ago. Everything loose drifts
// about near its own place, gives way when it is pushed, and is thrown about once the second tank starts to go (chapter 6).
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { RNG } from '../core/rng.js';
import { Vapour } from './vapour.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), TAU = Math.PI * 2;
export const RING = V(-0.75, 0, 0), RING_R = 0.8, ORIGIN = V(-0.42, 0.34, 0.66);
/** The crack in the second tank; which way its jet goes: across the way through, and in chapter 6, once the tank has twisted in its straps, over it. */
export const CRACK = V(-0.36, -0.02, -0.635), JETS = { low: V(0.03, -0.50, 0.66).normalize(), high: V(-0.02, 0.34, 0.80).normalize() }, CABLE = V(1.05, 0.66, 0.66);
/** Is a body here in the jet? */
export function inJet(p, dir, r = 0.16) { const d = p.clone().sub(CRACK), s = d.dot(dir); return s > 0 && s < 1.5 && d.addScaledVector(dir, -s).length() < 0.06 + 0.10 * s + r; }
/** The clear way through, by the middle of the body: past the door, along the pipe, under the lid. */
export const PATH = [V(1.5, -0.1, 0.05), V(0.75, -0.36, 0.16), V(0.1, -0.5, 0.05), V(-0.75, -0.5, 0.0), V(-1.45, -0.5, 0.04), V(-2.1, -0.2, 0)];
/** Pieces large enough to climb along: a line to hold, and the way its handhold faces. */
export const HOLDS = { door: [V(0.98, -0.34, -0.42), V(0.42, -0.42, -0.22), V(0, 0, 1)], pipe: [V(0.42, -0.56, -0.3), V(-1.4, -0.46, -0.36), V(0, 0.25, 1)], lid: [V(-1.42, -0.09, -0.28), V(-1.5, -0.07, 0.3), V(0, -1, 0)] };

const d3 = (a, b) => b.clone().sub(a).normalize().toArray(), toPath = (p) => { let m = 9; for (let i = 1; i < PATH.length; i++) { const a = PATH[i - 1], d = PATH[i].clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1); m = Math.min(m, a.clone().addScaledVector(d, t).distanceTo(p)); } return m; };

/** A torn scrap of sheet metal: jagged outline, folded along sharp lines, dented, with a thin raw edge. aHeat is 1 at the edge. */
export function scrap(rng, { long = 1, curl = 0.8, crumple = 0.12, thick = 0.012, N = 60, K = 12 } = {}) {
  const pos = [], heat = [], tint = [], idx = [], R = [], ph = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)], corners = 5 + Math.floor(rng.next() * 4), spike = Array.from({ length: corners }, () => rng.range(0.55, 1.2));
  for (let i = 0; i < N; i++) { const t = i / N * corners, a = Math.floor(t), f = t - a, s = spike[a] * (1 - f) + spike[(a + 1) % corners] * f; R.push(s * (0.80 + 0.20 * Math.abs(f * 2 - 1)) + rng.range(-0.05, 0.05) * (i % 2 ? 1 : 0.4)); }
  // sheet metal cannot stretch: it stays flat and turns sharply along a few straight lines
  const folds = Array.from({ length: 3 }, (_, k) => { const a = ph[k] + k * 1.9; return [Math.cos(a), Math.sin(a), rng.range(0.05, 0.45), curl * rng.range(0.5, 1.3) * (k === 1 ? -1 : 1)]; });
  const bend = (x, y) => folds.reduce((z, [a, b, c, k]) => z + k * Math.max(0, x * a + y * b - c), 0) + 0.10 * curl * x * x + crumple * 0.5 * (Math.abs(Math.sin((x * 0.8 + y) * 3.1 + ph[2])) + 0.6 * Math.abs(Math.sin((x - y * 1.3) * 4.3 + ph[1])));
  for (const side of [1, -1]) for (let k = 0; k <= K; k++) for (let i = 0; i < N; i++) {
    const r = R[i] * k / K, a = i / N * TAU, x = Math.cos(a) * r * long, y = Math.sin(a) * r, h = Math.min(1, Math.max(0, 0.5 + 0.62 * Math.cos(a - ph[0]) * (k / K) + 0.18 * Math.sin(a * 5 + ph[1]) * (k / K)) * (0.55 + 0.45 * (k / K) ** 3)); pos.push(x, y, bend(x, y) + side * thick); heat.push(h);
    const soot = 1 - 0.75 * h * (0.7 + 0.3 * Math.sin(x * 7 + ph[2]) * Math.sin(y * 9)), c = k === K ? 1 : (side > 0 ? 0.62 : 0.85) * soot; tint.push(c, c * (0.97 + 0.03 * soot), c * (0.93 + 0.07 * soot)); // soot towards the burnt side; bright where it has just torn
  }
  const at = (s, k, i) => s * (K + 1) * N + k * N + (i % N);
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { idx.push(at(0, k, i), at(0, k + 1, i), at(0, k + 1, i + 1), at(0, k, i), at(0, k + 1, i + 1), at(0, k, i + 1), at(1, k, i), at(1, k + 1, i + 1), at(1, k + 1, i), at(1, k, i), at(1, k, i + 1), at(1, k + 1, i + 1)); }
  for (let i = 0; i < N; i++) idx.push(at(0, K, i), at(1, K, i), at(1, K, i + 1), at(0, K, i), at(1, K, i + 1), at(0, K, i + 1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aHeat', new THREE.Float32BufferAttribute(heat, 1)); g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i] * 0.4, pos[i + 1] * 0.4] : [])), 2)); g.setIndex(idx); return toCreasedNormals(g, 0.30); // folds stay sharp
}

/** Steel with frost growing over it from the crack. */
function frosted() {
  const m = new THREE.MeshStandardMaterial({ color: C(0.42, 0.43, 0.44), roughness: 0.4, metalness: 0.75 }); patchMaterial(m, { probes: true, detailStrength: 0.3, smudge: 0.5 }); const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? '';
  m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    float fh(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float fn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y), mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 q = vLocalP + 7.0; float n = fn3(q * 19.0), k = 0.6 * fn3(q * 90.0) + 0.4 * fn3(q * 310.0);
        float f = smoothstep(0.30, 0.62, 1.02 - 2.1 * length(vLocalP - vec3(0.02, -0.02, 0.16)) + 0.75 * (n - 0.5) + 0.45 * (k - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.90) * (0.62 + 0.50 * k), f); roughnessFactor = mix(roughnessFactor, 0.88, f); metalnessFactor *= 1.0 - f; }`); };
  m.customProgramCacheKey = () => key + ':frost'; return m;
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
  const copper = mk({ color: C(0.72, 0.3, 0.13), metalness: 0.95, roughness: 0.32 }), shell = mk({ color: C(0.055, 0.058, 0.066), metalness: 0.1, roughness: 0.38 }), wrap = mk({ color: C(0.5, 0.48, 0.42), roughness: 0.62, metalness: 0.0 }, { detailStrength: 0.5, smudge: 1 }), steel = mk({ color: C(0.62, 0.63, 0.65), roughness: 0.34, metalness: 0.96, vertexColors: true }, { detailStrength: 0.5, smudge: 0.9 }), ice = frosted(); materials.push(ice);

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
  // ---- the second tank: whole, white with frost, cracked, and still full. Its gauge can be read from both sides of the ring
  const gauge = new THREE.Group(); let needles;
  { const k = new Kit(), g = new THREE.LatheGeometry([[0, -0.33], [0.05, -0.325], [0.11, -0.295], [0.143, -0.25], [0.15, -0.2], [0.15, 0.2], [0.143, 0.25], [0.11, 0.295], [0.05, 0.325], [0, 0.33]].map(([r, y]) => new THREE.Vector2(r, y)), 80); g.computeVertexNormals(); k.add(g, ice);
    for (const y of [-0.17, 0.17]) { k.torus([0, y, 0], 0.156, 0.008, P.metal, [0, 1, 0], null, 60); k.box([0, y, -0.17], [0.13, 0.05, 0.06], P.metal); } k.cyl([0, 0.32, 0], [0, 0.40, 0], 0.024, P.metal, 28); k.tube([[0, 0.40, 0], [0.0, 0.45, 0.04], [0, 0.46, 0.13]], 0.011, P.metal, null, 14); k.tube([[0.0, -0.32, 0], [0.02, -0.39, 0.02], [0.1, -0.45, 0.04], [0.14, -0.5, -0.08]], 0.012, P.metal, null, 14);
    const crack = [[-0.052, 0.112], [-0.040, 0.081], [-0.046, 0.066], [-0.020, 0.040], [-0.027, 0.024], [0.004, -0.004], [-0.004, -0.022], [0.016, -0.041], [0.010, -0.066], [0.034, -0.090], [0.036, -0.122]].map(([x, y]) => [x, y, Math.sqrt(0.1505 ** 2 - x * x)]); crack.slice(1).forEach((c, i) => { const a = crack[i], w = (j) => 0.0052 * Math.sin(Math.PI * (j + 0.35) / (crack.length - 0.3)) ** 0.7 + 0.0006, gone = C(0.006, 0.007, 0.009); k.cyl(a, c, w(i), P.plastic, 12, gone, w(i + 1)); }); k.cyl(crack[3], [0.012, 0.062, 0.1500], 0.0022, P.plastic, 8, C(0.006, 0.007, 0.009), 0.0004); k.cyl(crack[7], [-0.024, -0.066, 0.1486], 0.0024, P.plastic, 8, C(0.006, 0.007, 0.009), 0.0004);
    const o = k.build('cold-tank'); o.position.set(-0.36, 0, -0.785); root.add(o);
    const dial = () => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#e8ebe6'; x.fillRect(0, 0, 512, 512); x.translate(256, 256); x.lineCap = 'butt'; x.lineWidth = 46; const A = (u) => (-1.25 + 0.5 * u) * Math.PI + 1.0 * Math.PI * u; for (const [a, b, col] of [[0, 0.85, '#5f7d6a'], [0.85, 1, '#d3240f']]) { x.strokeStyle = col; x.beginPath(); x.arc(0, 0, 196, A(a), A(b)); x.stroke(); } x.fillStyle = '#15181b'; for (let i = 0; i <= 10; i++) { x.save(); x.rotate(A(i / 10)); x.fillRect(150, -4, 50, 8); x.restore(); } x.textAlign = 'center'; x.font = '700 62px "Segoe UI", system-ui, sans-serif'; x.fillText('TANK 2', 0, 118); x.font = '500 40px "Segoe UI", system-ui, sans-serif'; x.fillText('PRESSURE', 0, 168); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }, map = dial();
    const b = new Kit(); b.cyl([-0.022, 0, 0], [0.022, 0, 0], 0.078, P.metal, 60); for (const s of [-1, 1]) b.torus([s * 0.024, 0, 0], 0.074, 0.006, P.darkMetal, [1, 0, 0], null, 60); gauge.add(b.build('cold-gauge')); const face = new THREE.MeshBasicMaterial({ map, color: C(0.42, 0.44, 0.46), toneMapped: false }), black = new THREE.MeshBasicMaterial({ color: C(0.01, 0.01, 0.012) });
    needles = [-1, 1].map((s) => { const f = new THREE.Group(); f.position.x = s * 0.0235; f.rotation.y = s * Math.PI / 2; const d = new THREE.Mesh(new THREE.CircleGeometry(0.069, 60), face), n = new THREE.Group(), bar = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.062, 0.001), black), cap = new THREE.Mesh(new THREE.CircleGeometry(0.008, 24), black); bar.position.set(0, 0.022, 0.003); cap.position.z = 0.004; n.add(bar, cap); f.add(d, n); gauge.add(f); return n; });
    gauge.name = 'cold-gauge'; gauge.position.set(-0.36, 0.46, -0.60); gauge.rotation.y = 0.0; root.add(gauge); }

  // ---- three big pieces to climb by
  const body = (b) => ({ off: V(), vel: V(), at: b.p.clone(), seed: rng.range(0, 6.28), ang: 0, touched: 0, ...b });
  const big = (name, build, p, q, how) => { const k = new Kit(); build(k); const g = k.build('burst-' + name); g.position.copy(p); g.quaternion.copy(q); root.add(g); movers.push(body({ name, o: g, p, q, ...how })); return g; };
  const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const sheet = (k, w, h, f, mat, col, z = 0, t = 0.006) => { const nx = 22, ny = 30, pos = [], uv = [], idx = [], n = (nx + 1) * (ny + 1); for (const s of [1, -1]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h; pos.push(...f(x, y, z + s * t)); uv.push(x, y); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b + 1, a, b + 1, b, n + a, n + b + 1, n + a + 1, n + a, n + b, n + b + 1); } const edge = []; for (let i = 0; i <= nx; i++) edge.push(i); for (let j = 1; j <= ny; j++) edge.push(j * (nx + 1) + nx); for (let i = nx - 1; i >= 0; i--) edge.push(ny * (nx + 1) + i); for (let j = ny - 1; j > 0; j--) edge.push(j * (nx + 1)); edge.forEach((a, i) => { const b = edge[(i + 1) % edge.length]; idx.push(a, n + a, n + b, a, n + b, b); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, mat, null, col); };
  // the rack door: folded a third of the way up, a corner torn back
  const fold = (x, y, z) => { const s = Math.max(0, y + 0.06), a = 0.95 * THREE.MathUtils.smoothstep(s, 0, 0.09), c = Math.max(0, x + y - 0.34); return [x - 0.1 * c, Math.min(y, -0.06) + s * Math.cos(a) - z * Math.sin(a), s * Math.sin(a) + z * Math.cos(a) + 1.9 * c * c + 0.012 * Math.sin(x * 14) * s]; };
  big('door', (k) => { sheet(k, 0.52, 0.74, fold, P.plastic, C(0.5, 0.5, 0.47)); const on = (x, y, z = 0.006) => fold(x, y, z);
    for (const x of [-0.235, 0.235]) k.tube(Array.from({ length: 14 }, (_, i) => on(x, -0.34 + i / 13 * (x > 0 ? 0.42 : 0.68), 0.012)), 0.009, P.metal, null, 10); for (const y of [-0.3, -0.2, -0.1]) k.tube([on(-0.16, y, 0.008), on(0, y, 0.01), on(0.16, y, 0.008)], 0.006, P.darkMetal, null, 8);
    k.tube([on(0.12, -0.24, 0.0), on(0.12, -0.23, 0.045), on(0.12, -0.13, 0.045), on(0.12, -0.12, 0.0)], 0.009, P.metal, null, 14); for (const [x, y] of [[-0.21, -0.33], [0.21, -0.33], [-0.21, 0.02], [-0.21, 0.3]]) k.cyl(on(x, y, 0.004), on(x, y, 0.012), 0.008, P.darkMetal, 20); }, V(0.72, -0.36, -0.36), E(-0.35, 2.75, 1.45), { r: 0.27, wander: 0.05, pace: 0.21, axis: V(0.35, 0.15, 1).normalize(), spin: 0.13 });
  // the pipe: kinked where it tore loose, its insulation split, a flange at one end
  { const A = HOLDS.pipe[0], B = HOLDS.pipe[1], mid = A.clone().lerp(B, 0.5), at = (t, y = 0, z = 0) => A.clone().lerp(B, t).add(V(0, y, z)).sub(mid).toArray();
    big('pipe', (k) => { k.tube([at(-0.12, 0.09, 0.05), at(-0.05, 0.03, 0.015), at(0), at(0.2, 0.004), at(0.5, -0.006), at(0.8, 0.004), at(1), at(1.05, -0.05, 0.02), at(1.1, -0.13, 0.05)], 0.021, P.metal, null, 24);
      const d = B.clone().sub(A).normalize().toArray(), ring = (t, r, w, m, c = null) => k.cyl(at(t).map((v, i) => v - d[i] * w), at(t).map((v, i) => v + d[i] * w), r, m, 28, c); ring(0.04, 0.034, 0.016, P.metal); ring(0.97, 0.034, 0.016, P.metal); ring(0.52, 0.03, 0.03, P.metal);
      k.sleeve([at(0.12), at(0.25), at(0.38)], (t, a) => 0.032 + 0.003 * Math.sin(a * 3 + t * 9) + 0.0022 * Math.sin(t * 61 + 2 * Math.sin(a * 2)) * Math.sin(a * 5 + t * 23) + 0.012 * Math.max(0, t - 0.8) * 5 * Math.abs(Math.sin(a)), wrap, null, 40, 60); k.sleeve([at(0.6), at(0.72), at(0.86)], (t, a) => 0.031 + 0.003 * Math.sin(a * 4 + t * 7) + 0.0022 * Math.sin(t * 57 + 2 * Math.sin(a * 3)) * Math.sin(a * 5 + t * 19) + 0.014 * Math.max(0, 0.2 - t) * 5 * Math.abs(Math.cos(a)), wrap, null, 40, 60);
    }, mid, new THREE.Quaternion(), { r: 0.03, wander: 0.045, pace: 0.5, pivot: A.clone(), along: B.clone().sub(A) });
    const k = new Kit(), foot = [A.x + 0.06, -0.98, A.z - 0.05]; k.box(foot, [0.16, 0.02, 0.12], P.metal); k.tube([foot, [A.x + 0.06, -0.80, A.z - 0.05], [A.x + 0.02, A.y - 0.03, A.z]], 0.014, P.metal, null, 14); k.torus(A.toArray(), 0.034, 0.009, P.darkMetal, d3(A, B), null, 32); root.add(k.build('pipe-bracket')); }
  // the tank's round lid: a dome with a bolted rim
  big('lid', (k) => { const g = new THREE.LatheGeometry([[0, 0.115], [0.08, 0.108], [0.16, 0.086], [0.22, 0.05], [0.245, 0.012], [0.29, 0.01], [0.3, 0.0], [0.29, -0.012], [0.245, -0.012], [0.215, 0.03], [0.15, 0.068], [0.07, 0.088], [0, 0.094]].map(([r, y]) => new THREE.Vector2(r, y)), 72); g.computeVertexNormals(); k.add(g, P.metal);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; if (i % 5 === 2) { k.torus([Math.cos(a) * 0.27, 0.011, Math.sin(a) * 0.27], 0.011, 0.002, P.darkMetal, [0, 1, 0], null, 18); continue; } k.cyl([Math.cos(a) * 0.27, -0.022, Math.sin(a) * 0.27], [Math.cos(a) * 0.27, 0.026, Math.sin(a) * 0.27], 0.011, P.darkMetal, 6); } k.cyl([0, 0.1, 0], [0, 0.17, 0], 0.024, P.metal, 24); k.torus([0, 0.165, 0], 0.04, 0.008, P.metal, [0, 1, 0], null, 30); }, V(-1.46, -0.02, 0.0), E(0.12, 0.4, -0.16), { r: 0.13, wander: 0.055, pace: 0.33, axis: V(0.4, 0, 1).normalize(), rock: 0.16 });

  // ---- the scraps: torn metal, cold for an hour, drifting
  const shapes = Array.from({ length: 6 }, (_, i) => scrap(rng, { long: rng.range(0.9, 1.9), curl: rng.range(0.3, 1.3), crumple: rng.range(0.05, 0.16), thick: 0.010 + 0.004 * (i % 2) })), pieces = [], any = () => V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
  const add = (p, size) => pieces.push(body({ p, size, r: size * 0.7, q: new THREE.Quaternion(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), wander: rng.range(0.07, 0.17), pace: rng.range(0.12, 0.32), axis: any(), spin: rng.range(0.05, 0.4) * (rng.next() < 0.5 ? -1 : 1), shape: Math.floor(rng.next() * shapes.length) }));
  for (let k = 0, tries = 0; k < 46 && tries < 9000; tries++) { const d = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)), r = rng.next() ** 0.6; if (d.lengthSq() > 1) continue; const p = RING.clone().add(V(0.5, 0, 0)).add(d.normalize().multiply(V(2.2, 0.82, 0.82)).multiplyScalar(r)), size = rng.range(0.035, 0.12);
    const through = Math.abs(p.x - RING.x) < 0.3 && Math.hypot(p.y, p.z) > 0.6; if (through || toPath(p) < 0.24 + size || Math.abs(p.z) > 0.8 || p.distanceTo(CRACK) < 0.3 || pieces.some((q) => q.p.distanceTo(p) < (q.size + size) * 1.25)) continue; add(p, size); k++; }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), meshes = shapes.map((g, s) => { const mine = pieces.filter((p) => p.shape === s), m = new THREE.InstancedMesh(g.clone(), steel, Math.max(1, mine.length)); m.name = 'burst-scraps'; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); return { m, mine }; });
  // crumbs too small to matter, and a spray of drops like glass beads
  const crumbs = Array.from({ length: 260 }, () => { let p; do { p = RING.clone().add(V(rng.range(-1.5, 1.7), rng.range(-0.8, 0.8), rng.range(-0.8, 0.8))); } while (toPath(p) < 0.10 || (Math.abs(p.x - RING.x) < 0.2 && Math.hypot(p.y, p.z) > 0.74)); return { p, r: rng.range(0.003, 0.012), seed: rng.range(0, 6.28), q: new THREE.Quaternion(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), 1).normalize() }; });
  const cm = new THREE.InstancedMesh(scrap(rng, { long: 1.3, thick: 0.05, N: 14, K: 3 }), steel, crumbs.length); cm.frustumCulled = false; cm.name = 'burst-crumbs'; root.add(cm);
  const water = new THREE.MeshPhysicalMaterial({ color: C(0.75, 0.85, 0.9), roughness: 0.03, metalness: 0, transparent: true, opacity: 0.35, envMapIntensity: 1.2, clearcoat: 1, clearcoatRoughness: 0.02 }); patchMaterial(water, { probes: true, detailStrength: 0, smudge: 0 }); materials.push(water);
  const drops = Array.from({ length: 170 }, (_, i) => { const t = rng.next(), a = rng.gauss?.() ?? rng.range(-1, 1), p = ORIGIN.clone().add(V(0.5 + 1.5 * t, 0.1 - 0.35 * t, -0.35 - 0.55 * t).add(V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.08 + 0.26 * t))); return { p, r: 0.0012 + 0.0045 * rng.next() ** 3, seed: rng.range(0, 6.28), away: toPath(p) }; }).filter((d) => d.away > 0.14 && Math.abs(d.p.y) < 0.95 && Math.abs(d.p.z) < 0.9);
  const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), water, drops.length); dm.frustumCulled = false; dm.name = 'burst-drops'; root.add(dm);
  // the torn cable, and the sparks it spits: short bright threads that fly straight and die
  { const k = new Kit(), e = CABLE; k.tube([[e.x + 0.35, 0.98, 0.86], [e.x + 0.30, 0.86, 0.80], [e.x + 0.16, 0.80, 0.74], [e.x + 0.05, 0.71, 0.70], e.toArray()], 0.013, P.cable, C(0.03, 0.03, 0.034), 18); k.sleeve?.([[e.x + 0.40, 0.99, 0.88], [e.x + 0.35, 0.98, 0.86]], () => 0.02, wrap, null, 8, 24); for (const [y, z] of [[0.02, 0.01], [-0.015, 0.02], [0.0, -0.02], [-0.02, -0.006]]) k.tube([e.toArray(), [e.x - 0.03, e.y + y, e.z + z], [e.x - 0.055, e.y + y * 2.4, e.z + z * 2.2]], 0.0022, copper, null, 8); root.add(k.build('torn-cable')); }
  const sparks = Array.from({ length: 26 }, () => ({ p: V(), v: V(), t: 9, life: 1 })), sm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0011, 0.0003, 1, 5), new THREE.MeshBasicMaterial({ color: C(3.2, 3.6, 5), toneMapped: false }), sparks.length); sm.frustumCulled = false; sm.name = 'cable-sparks'; root.add(sm); let next = 2, flash = 0;

  // ---- clouds of fire: never shown in here, but the falling station (chapter 5) and the walk borrow them
  const noise = noiseVolume(rng), clouds = [[-0.42, 0.4, 0.5, 0.46], [-0.95, 0.5, 0.2, 0.33], [-0.12, 0.56, 0.12, 0.31], [0.32, 0.34, 0.5, 0.3], [-1.38, 0.46, 0.45, 0.28], [0.1, 0.24, -0.5, 0.2]].map(([x, y, z, r]) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ ...FIRE, uniforms: { uNoise: { value: noise }, uSeed: { value: V(rng.next(), rng.next(), rng.next()) }, uEyeL: { value: V() }, uGrow: { value: 0 }, uGain: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.position.set(x, y, z); m.scale.setScalar(r); m.name = 'burst-fire'; return { m, r, p: m.position.clone(), v: m.position.clone().sub(ORIGIN) }; });

  const vapour = new Vapour(noise); root.add(vapour.mesh);

  const X = V(), W = V(), D = V(), S1 = V(1, 1, 1), up = V(0, 1, 0), turn = new THREE.Quaternion(); let clock = 0, level = 0.8;
  const place = (b) => { W.set(Math.sin(clock * b.pace + b.seed), Math.sin(clock * b.pace * 0.83 + b.seed * 2.1), Math.sin(clock * b.pace * 1.17 + b.seed * 3.3)).multiplyScalar(b.wander); b.at.copy(b.p).add(W).add(b.off); };
  /** One loose thing for one step: back towards its place, out of his way, along with the jet, off the walls and the ring. Returns how hard he met it. */
  function drift(b, dt, { him, his, jet, dir, energy }) {
    b.vel.addScaledVector(b.off, -0.22 * dt).multiplyScalar(Math.exp(-0.32 * dt)); let met = 0; const at = b.at;
    if (energy) b.vel.add(D.set(Math.sin(clock * 3.1 + b.seed * 9), Math.sin(clock * 2.7 + b.seed * 5), Math.sin(clock * 3.7 + b.seed * 7)).multiplyScalar(energy * 1.5 * dt));
    if (jet) { D.copy(at).sub(CRACK); const s = D.dot(dir); if (s > 0 && s < 1.8 && D.addScaledVector(dir, -s).length() < 0.1 + 0.2 * s) b.vel.addScaledVector(dir, 2.6 * jet * dt); }
    if (him) { D.copy(at); if (b.along) { const l2 = b.along.lengthSq(), t = THREE.MathUtils.clamp(X.copy(him).sub(b.pivot).dot(b.along) / l2, 0.1, 1); D.copy(b.pivot).lerp(X.copy(at).sub(b.pivot).multiplyScalar(2).add(b.pivot), t); } D.sub(him); const l = D.length(), over = 0.24 + b.r - l; if (over > 0 && l > 1e-4) { D.divideScalar(l); const v = his.dot(D) - b.vel.dot(D); if (v > 0) { b.vel.addScaledVector(D, v * 0.9); met = v; } b.off.addScaledVector(D, over * Math.min(1, dt * 14)); } }
    b.off.addScaledVector(b.vel, dt).clampLength(0, b.pivot ? 0.16 : 0.75); place(b);
    const lim = 0.9 - b.r; for (const k of ['y', 'z']) if (Math.abs(at[k]) > lim) { b.off[k] -= at[k] - Math.sign(at[k]) * lim; if (b.vel[k] * at[k] > 0) b.vel[k] *= -0.4; }
    const rad = Math.hypot(at.y, at.z), dx = at.x - RING.x; if (!b.pivot && Math.abs(dx) < 0.17 + b.r && rad + b.r > 0.77) { if (Math.hypot(b.p.y, b.p.z) + b.r < 0.8) { const k = (rad + b.r - 0.77) / rad; b.off.y -= at.y * k; b.off.z -= at.z * k; b.vel.y *= 0.5; b.vel.z *= 0.5; } else { b.off.x += Math.sign(b.p.x - RING.x) * (0.17 + b.r - Math.abs(dx)); b.vel.x *= -0.4; } }
    place(b); return met;
  }
  /** him, his: where he is and how fast he goes (or null); jet: 0 to 1 along dir; energy: 0 drifting, 1 thrown about. Returns [the thing he bumped into, how hard]. */
  function stir(dt, f = {}) {
    dt = Math.min(dt, 0.05); const e = f.energy ?? 0; clock += dt * (1 + 2.5 * e); let hit = null; const go = (b) => { const m = drift(b, dt, f); b.touched = Math.max(0, b.touched - dt); if (m > 0.06 && !b.touched && (!hit || m > hit[1])) hit = [b, m]; if (m) b.touched = 0.5; };
    for (const { m, mine } of meshes) { mine.forEach((b, i) => { go(b); b.ang += b.spin * dt * (1 + 5 * e); m.setMatrixAt(i, M.compose(b.at, Q.setFromAxisAngle(b.axis, b.ang).multiply(b.q), S1.set(b.size, b.size, b.size))); }); m.instanceMatrix.needsUpdate = true; }
    for (const b of movers) { go(b); if (b.along) { D.copy(b.at).sub(b.pivot).normalize(); turn.setFromUnitVectors(X.copy(b.along).normalize(), D); b.at.copy(b.pivot).addScaledVector(D, b.along.length() / 2); b.o.quaternion.copy(turn).multiply(b.q); } else { b.ang = b.rock ? b.rock * Math.sin(clock * 0.41 + b.seed) * (1 + e) : b.ang + b.spin * dt * (1 + 5 * e); b.o.quaternion.setFromAxisAngle(b.axis, b.ang).multiply(b.q); } b.o.position.copy(b.at); }
    const fine = (list, mesh, a) => { list.forEach((c, i) => { X.set(Math.sin(clock * 0.19 + c.seed), Math.sin(clock * 0.16 + c.seed * 2.3), Math.sin(clock * 0.22 + c.seed * 3.1)).multiplyScalar(a).add(c.p); mesh.setMatrixAt(i, M.compose(X, c.q ? Q.setFromAxisAngle(up, clock * 0.3 + c.seed).multiply(c.q) : Q.identity(), S1.set(c.r, c.r, c.r))); }); mesh.instanceMatrix.needsUpdate = true; }; fine(crumbs, cm, 0.10 + 0.25 * e); fine(drops, dm, 0.08 + 0.2 * e);
    flash = Math.max(0, flash - dt * 7); let spat = false; if ((next -= dt * (1 + e)) < 0) { next = rng.next() < 0.4 ? 0.12 : rng.range(1.2, 3.6); flash = 1; spat = true; for (const s of sparks) if (s.t > s.life && rng.next() < 0.6) { s.p.copy(CABLE).x -= 0.05; s.v.set(rng.range(-1.6, 0.2), rng.range(-1.3, 0.6), rng.range(-1.4, 0.3)).multiplyScalar(rng.range(0.6, 1.6)); s.t = 0; s.life = rng.range(0.18, 0.6); } }
    sparks.forEach((s, i) => { s.t += dt; if (s.t > s.life) { sm.setMatrixAt(i, M.makeScale(0, 0, 0)); return; } s.p.addScaledVector(s.v, dt); const l = s.v.length(); sm.setMatrixAt(i, M.compose(s.p, Q.setFromUnitVectors(up, D.copy(s.v).divideScalar(l)), S1.set(1 - s.t / s.life, 0.022 * l, 1 - s.t / s.life))); }); sm.instanceMatrix.needsUpdate = true;
    return { hit, spat, flash };
  }
  /** The needle, 0 to 1 and beyond; 0.85 is where the red begins. It is never quite still. */
  const press = (x, t) => { level = x; const v = Math.min(1.09, x + 0.010 * Math.sin(t * 31) * Math.sin(t * 7.3) + 0.006 * Math.sin(t * 53)); for (const n of needles) n.rotation.z = (0.75 - 1.5 * v) * Math.PI; };
  const lampColour = root.userData.lights.material.color.clone(); /** The ring's own lights, 1 running to 0 stopped. */ const power = (x) => root.userData.lights.material.color.copy(lampColour).multiplyScalar(0.02 + 0.98 * x);
  /** A handhold on one of the big pieces, where it is now: [end, end, the way it faces]. */
  const hold = (name) => { const b = movers.find((m) => m.name === name), [a, c, n] = HOLDS[name], q = b.o.quaternion.clone().multiply(b.q.clone().invert()), on = (v) => v.clone().sub(b.p).applyQuaternion(q).add(b.at); return [on(a), on(c), n.clone().applyQuaternion(q).normalize()]; };
  const settle = () => { for (const b of [...pieces, ...movers]) { b.off.set(0, 0, 0); b.vel.set(0, 0, 0); } vapour.clear(); };
  stir(0.001); press(0.8, 0); root.traverse((o) => { if (o.isMesh && !o.material.isShaderMaterial && !o.material.isMeshBasicMaterial) o.receiveShadow = true; });
  /** Lends the story's one point light to the gauge, and to the cable when it sparks. on: 0 to 1. */
  const lend = (light, on = 1) => { if (flash > 0.05) { light.position.copy(CABLE); light.position.x -= 0.12; light.color.set(0xb9ceff); light.distance = 5; light.intensity = 1.6 * flash * on; } else { light.position.set(-0.12, 0.10, -0.10); light.color.set(0xd5e6ff); light.distance = 3; light.intensity = (level > 0.85 ? 0.40 : 0.28) * on; } };
  return { root, noise, materials, pieces, movers, clouds, vapour, lend, stir, press, power, hold, settle };
}
