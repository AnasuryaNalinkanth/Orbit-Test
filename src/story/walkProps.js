// Chapter 10's things outside: the Lab's hull torn open from within, the pipe from chapter 2 sticking out of it, places for the line's hooks,
// parts that shake loose, and the air that begins to burn at the front of the station.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { RNG } from '../core/rng.js';
import { lighting, patchMaterial } from '../render/materials.js';
import { RINGS } from './gloveProps.js';

const V = (...a) => new THREE.Vector3(...a), TAU = Math.PI * 2, A0 = 1.3, HULL = 2.13; // the angle of the walk's rails round the Lab, from straight up towards +z
export const N = V(0, Math.cos(A0), Math.sin(A0)), HOLE = { x: -0.32, a: 1.34, b: 0.62 }, GONE = [-1.95, 1.12]; // the hole's middle and half sizes; rails between these are torn away
/** A point on the top line of the hull: x along the station, s metres round it, r metres from its axis. */
export const on = (x, s = 0, r = HULL, R = HULL) => { const a = A0 + s / R; return V(x, Math.cos(a) * r, Math.sin(a) * r); };

const side = V(0.866, 0.5, 0), cone = V(0, Math.cos(0.86), Math.sin(0.86));
/** Places for the hook, in order: [ring, which way is out]. */
export const PLACES = [
  [RINGS[2].clone(), V(1, 0, 0)], [V(-6.12, 0.62, 7.52), V(0, 0, 1)], [V(-7.2, 0, 4.36).addScaledVector(side, 2.13), side], [on(-4.79, 0.17, 2.41), N],
  [on(-2.16, 0.17, 2.26), N], [on(1.86, 0.17, 2.26), N], [on(4.90, 0.17, 2.41), N], [on(7.55, 0.17, 2.41), N], [on(10.00, 0.17, 2.41), N], [V(11.95, 0, 0).addScaledVector(cone, 1.31).add(V(0, -0.10, 0.09)), cone],
];
/** What is left to hold across the tear. */
export const PIPE = [on(-1.72, 0.02, HULL + 0.03), on(0.12, -0.10, HULL + 0.46)], STUB = [on(0.42, 0.10, HULL + 0.34), on(1.12, 0.02, HULL + 0.10)];
export const HOLDS = [{ a: PIPE[0], b: PIPE[1], n: N, out: 0 }, { a: STUB[0], b: STUB[1], n: N, out: 0 }];

/** The ragged outline: how far it reaches in each of 40 directions, as a share of the half sizes. */
const rng = new RNG(1010), EDGE = Array.from({ length: 40 }, (_, i) => 0.80 + 0.10 * Math.sin(i * 0.9 + 1) + rng.range(-0.10, 0.14) + (i % 7 === 3 ? 0.16 : 0));
const edge = (th) => { const u = ((th / TAU) % 1 + 1) % 1 * 40, i = Math.floor(u), f = u - i; return EDGE[i % 40] * (1 - f) + EDGE[(i + 1) % 40] * f; };
const torn = { uTear: { value: 0 } };

/** The Lab's hull with the hole in it, there only while uTear is 1. */
function opened(mat) {
  const m = mat.clone(), key = mat.customProgramCacheKey.bind(mat); m.onBeforeCompile = (s, r) => { mat.onBeforeCompile(s, r); s.uniforms.uTear = torn.uTear;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTear; const float EDGE[40] = float[40](${EDGE.map((x) => x.toFixed(4)).join(', ')});`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uTear > 0.5 && vWorldP.z > 0.0) { vec2 q = vec2((vWorldP.x - ${HOLE.x.toFixed(4)}) / ${HOLE.a.toFixed(4)}, (atan(vWorldP.z, vWorldP.y) - ${A0.toFixed(4)}) * ${HULL.toFixed(4)} / ${HOLE.b.toFixed(4)});
        float u = fract(atan(q.y, q.x) / 6.2831853) * 40.0, f = fract(u); int i = int(u) % 40; if (length(q) < mix(EDGE[i], EDGE[(i + 1) % 40], f)) discard; }`); };
  m.customProgramCacheKey = () => key() + ':tear'; return m;
}

const GLOW = {
  vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  // thin air heated at the front edges and blown back along the hull: long soft threads, thickest close to the metal, thinning towards the tail
  fragmentShader: /* glsl */ `
    precision highp sampler3D; varying vec3 vW; uniform sampler3D uNoise; uniform float uTime, uHeat;
    void main() {
      if (uHeat < 0.004) discard; vec3 d = normalize(vW - cameraPosition), L = vec3(0.0);
      for (int i = 0; i < 9; i++) {
        float t = 0.7 + 0.85 * float(i) * (1.0 + 0.10 * float(i)); vec3 p = cameraPosition + d * t; float r = length(p.yz), R = mix(2.30, 1.0, smoothstep(10.2, 11.9, p.x)) + 0.96 * smoothstep(13.4, 16.4, p.x);
        float hug = exp(-pow((r - R - 0.10) * 1.7, 2.0)) * smoothstep(R - 0.25, R, r), front = smoothstep(1.5, 13.0, p.x) * (1.0 - smoothstep(18.5, 20.5, p.x));
        float n = texture(uNoise, vec3(p.x * 0.022 + uTime * 0.95, atan(p.z, p.y) * 1.15, r * 0.55)).r, m = texture(uNoise, vec3(p.x * 0.050 + uTime * 1.9, atan(p.z, p.y) * 3.4, r * 1.6)).r, s = smoothstep(0.46, 0.74, n * 0.55 + m * 0.50);
        L += mix(vec3(1.0, 0.13, 0.03), vec3(1.0, 0.50, 0.24), s) * (0.02 + 1.5 * s * s) * hug * front * (0.5 + 0.05 * float(i)); }
      gl_FragColor = vec4(L * uHeat * 0.30, 0.0); }`,
};

export function buildWalk(mats, built, burst, P) {
  const X = mats.exterior, root = new THREE.Group(), k = new Kit(), materials = []; root.name = 'walk'; root.visible = false;
  const own = (m, o = {}) => { const c = new THREE.MeshStandardMaterial({ roughness: 0.6, ...o }); patchMaterial(c, { probes: true, exterior: true }); materials.push(c); return c; };
  const scorched = own(null, { color: 0x5b5652, roughness: 0.62, metalness: 0.75, side: THREE.DoubleSide }), skin = own(null, { color: 0xc9c8c4, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }), foil = own(null, { color: 0xc9a04e, roughness: 0.30, metalness: 0.9, side: THREE.DoubleSide }), soot = own(null, { color: 0x0c0b0b, roughness: 0.95, side: THREE.DoubleSide }), wire = own(null, { color: 0xd8d4c8, roughness: 0.6 }), red = own(null, { color: 0x8a1b12, roughness: 0.55 });

  // ---- the hull itself
  const lab = built.hulls.children[0], shut = lab.material, open = opened(shut); materials.push(open);

  // ---- petals: the skin split along the outline and folded back on itself, bare metal and soot on the inside
  const out = (th) => { const e = edge(th); return [HOLE.x + Math.cos(th) * HOLE.a * e, Math.sin(th) * HOLE.b * e]; };
  const petal = (t0, t1, len, bend, lean) => {
    const U = 12, W = 20, pos = [], uv = [], idx = [], n = (U + 1) * (W + 1); // each row walks inwards from the edge while turning outwards
    for (const lift of [0, 0.007]) for (let i = 0; i <= U; i++) {
      const th = t0 + (t1 - t0) * i / U, [x, s] = out(th), mid = out((t0 + t1) / 2), E = on(x, s), nrm = on(x, s, 1).setX(0).normalize(), c = on(HOLE.x, 0).sub(on(...mid)).addScaledVector(nrm, -on(HOLE.x, 0).sub(on(...mid)).dot(nrm)).normalize(), across = nrm.clone().cross(c); let p = E.clone().addScaledVector(nrm, lift), a = 0; const w = Math.abs(i / U - 0.5) * 2, L = len * (1 - 0.45 * w ** 1.6 + 0.10 * Math.sin(i * 2.7 + len * 40)), mx = (i / U - 0.5) * 2;
      for (let j = 0; j <= W; j++) { const v = j / W; a = bend * (1 - (1 - v) ** 2.2) + 0.16 * Math.sin(v * 7 + mx * 2.5 + len * 30) * v; const dir = c.clone().multiplyScalar(Math.cos(a)).addScaledVector(nrm, Math.sin(a)).addScaledVector(across, -mx * 0.30 * v + lean * v).normalize(); if (j) p.addScaledVector(dir, L / W); pos.push(...p.toArray()); uv.push(i / U * 0.5, v * len); }
    }
    for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const face = (o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(o * 3, (o + n) * 3), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.slice(o * 2, (o + n) * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
    k.add(face(0), scorched); k.add(face(n), skin);
    // the bright torn rim between the two skins
    const rim = []; for (let i = 0; i <= U; i++) rim.push(new THREE.Vector3(...pos.slice((i * (W + 1) + W) * 3, (i * (W + 1) + W) * 3 + 3))); k.tube(rim.map((q) => q.toArray()), 0.0045, X.metal, null, 24);
  };
  const cuts = []; for (let t = 0.12; t < TAU - 0.1;) { cuts.push(t); t += rng.range(0.30, 0.56); } cuts.push(TAU + 0.12);
  for (let i = 0; i < cuts.length - 1; i++) { const m = (cuts[i] + cuts[i + 1]) / 2, ends = Math.abs(Math.cos(m)) > 0.86; petal(cuts[i] + 0.012, cuts[i + 1] - 0.012, rng.range(0.24, 0.42) * (ends ? 0.72 : 1), rng.range(1.7, 2.75), rng.range(-0.18, 0.18)); } // at the two ends he climbs past, they lie flatter

  // ---- what is under the skin: a dark space, broken ribs, foil blankets hanging in shreds, cables with their ends burnt open
  { const U = 40, W = 24, pos = [], uv = [], idx = []; for (let i = 0; i <= U; i++) for (let j = 0; j <= W; j++) { const x = HOLE.x + (i / U - 0.5) * 3.2, s = (j / W - 0.5) * 1.7, q = Math.hypot((x - HOLE.x) / 1.6, s / 0.85), d = 0.05 + 0.34 * (1 - THREE.MathUtils.smoothstep(q, 0.55, 1.0)) + 0.03 * Math.sin(x * 9 + s * 5) * Math.sin(s * 11); pos.push(...on(x, s, HULL - d).toArray()); uv.push(x, s); }
    for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, soot); }
  for (const x of [-1.25, -0.80, -0.35, 0.10, 0.55]) { const e = Math.sqrt(Math.max(0, 1 - ((x - HOLE.x) / HOLE.a) ** 2)) * HOLE.b, gap = rng.range(0.10, 0.34), c = rng.range(-0.2, 0.2); // ribs across, each snapped and bent outwards at the break
    for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 8; i++) { const v = i / 8, q = s * (e + 0.10) * (1 - v) + (c + s * gap) * v; pts.push(on(x + 0.05 * v * v * s, q, HULL - 0.13 + 0.26 * v ** 4).toArray()); } k.tube(pts, 0.016, scorched, null, 30); k.tube(pts.map((p) => V(...p).addScaledVector(N, -0.05).toArray()), 0.011, X.metal, null, 30); } }
  for (const s of [-0.34, 0.02, 0.36]) for (const [a, b] of [[-1.55, rng.range(-0.9, -0.5)], [0.95, rng.range(0.1, 0.4)]]) { const pts = []; for (let i = 0; i <= 8; i++) { const v = i / 8; pts.push(on(a + (b - a) * v, s + 0.07 * v * v * Math.sin(s * 40), HULL - 0.17 + 0.30 * v ** 5).toArray()); } k.tube(pts, 0.012, X.metal, null, 26); }
  for (let i = 0; i < 26; i++) { // foil: thin strips that curl every way
    const th = rng.range(0, TAU), [x, s] = out(th), L = rng.range(0.12, 0.38), w = rng.range(0.02, 0.07), a0 = rng.range(0.4, 1.7), curl = rng.range(-2.6, 3.2), E = on(x, s, HULL - 0.03), nn = E.clone().setX(0).normalize(), c = on(HOLE.x, 0).sub(E); c.addScaledVector(nn, -c.dot(nn)).normalize(); const t = nn.clone().cross(c), pos = [], idx = []; let p = E.clone();
    for (let j = 0; j <= 18; j++) { const v = j / 18, a = a0 + curl * v + 0.5 * Math.sin(v * 13 + i), d = c.clone().multiplyScalar(Math.cos(a)).addScaledVector(nn, Math.sin(a)).addScaledVector(t, 0.5 * Math.sin(v * 5 + i * 2)).normalize(); if (j) p.addScaledVector(d, L / 18); const ww = w * (1 - 0.6 * v) * (0.8 + 0.2 * Math.sin(j * 1.9 + i)); for (const q of [-1, 0, 1]) pos.push(...p.clone().addScaledVector(t, q * ww).addScaledVector(nn, 0.012 * (q === 0 ? 1 : 0) * Math.sin(j * 1.3)).toArray()); }
    for (let j = 0; j < 18; j++) for (const q of [0, 1]) { const A = j * 3 + q; idx.push(A, A + 1, A + 3, A + 1, A + 4, A + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, foil); }
  for (let i = 0; i < 13; i++) { const x = rng.range(-1.1, 0.5), s = rng.range(-0.4, 0.4), h = rng.range(0.16, 0.46), dx = rng.range(-0.3, 0.3), ds = rng.range(-0.25, 0.25), m = [wire, wire, red, X.rubber ?? X.plastic, X.plastic][i % 5], r = rng.range(0.005, 0.012), at = (v) => on(x + dx * v * v, s + ds * v + 0.05 * Math.sin(v * 5 + i), HULL - 0.20 + (h + 0.10) * Math.sin(v * 1.9)).toArray(); k.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(at), r, m, null, 30); for (let q = 0; q < 5; q++) { const e = V(...at(1)), d = V(...at(1)).sub(V(...at(0.9))).normalize(); k.cyl(e.toArray(), e.addScaledVector(d, 0.03).add(V(rng.range(-0.012, 0.012), rng.range(-0.012, 0.012), rng.range(-0.012, 0.012))).toArray(), 0.0011, foil, 5); } }

  // ---- the same bent pipe he climbed in slow time, thrown through the wall since then
  { const from = burst.movers.find((m) => m.o.name === 'burst-pipe').o, swap = new Map(), pipe = from.clone(true); pipe.name = 'walk-pipe'; pipe.traverse((o) => { if (!o.isMesh) return; if (!swap.has(o.material)) { const c = o.material.clone(); patchMaterial(c, { probes: true, exterior: true }); swap.set(o.material, c); materials.push(c); } o.material = swap.get(o.material); });
    const a = V(0.42, -0.56, -0.3), b = V(-1.4, -0.46, -0.36), d = b.clone().sub(a).normalize(), D = PIPE[0].clone().sub(PIPE[1]).normalize(); pipe.quaternion.setFromUnitVectors(d, D); pipe.position.copy(PIPE[0]).add(PIPE[1]).multiplyScalar(0.5); root.add(pipe); }
  // the first rail past the hole, still on by one foot
  { const [a, b] = STUB, m = a.clone().lerp(b, 0.55).addScaledVector(N, 0.05); k.tube([a.toArray(), a.clone().lerp(b, 0.25).addScaledVector(N, 0.045).toArray(), m.toArray(), a.clone().lerp(b, 0.85).addScaledVector(N, 0.02).toArray(), b.toArray()], 0.0135, X.rail, null, 40); k.cyl(b.toArray(), b.clone().addScaledVector(N, -0.10).toArray(), 0.014, X.rail, 24); k.box(b.clone().addScaledVector(N, -0.10).toArray(), [0.09, 0.012, 0.06], X.rail, [A0, 0, 0]); k.box(a.clone().addScaledVector(N, -0.03).toArray(), [0.08, 0.012, 0.06], X.rail, [A0 + 0.5, 0.3, 0.2]); }

  // ---- places for the hook
  PLACES.slice(1).forEach(([p, n], i) => { const foot = p.clone().addScaledVector(n, i === 8 ? -0.10 : -0.062); k.frame(foot.toArray(), n.toArray()); k.soft([0, 0, 0.004], [0.09, 0.075, 0.010], X.rail, 0.004); for (const s of [-1, 1]) k.cyl([s * 0.033, 0, 0.008], [s * 0.033, 0, 0.015], 0.0068, X.metal, 6); k.cyl([0, 0, 0.004], [0, 0, i === 8 ? 0.078 : 0.040], 0.0085, X.metal, 24); k.pop(); k.torus(p.toArray(), 0.023, 0.0048, X.metal, [1, 0, 0], null, 44); });
  root.add(k.build('walk-hull'));

  // ---- parts that shake loose at the front and are carried back past him
  const LOOSE = [(o) => { o.cyl([-0.28, 0, 0], [0.28, 0, 0], 0.0135, X.rail, 20); o.cyl([0.24, 0, 0], [0.24, -0.08, 0], 0.013, X.rail, 16); o.box([0.24, -0.09, 0], [0.09, 0.012, 0.06], X.rail); },
    (o) => { o.soft([0, 0, 0], [0.62, 0.012, 0.44], skin, 0.005); o.soft([0, -0.010, 0], [0.56, 0.010, 0.38], foil, 0.004); for (const x of [-0.27, 0.27]) for (const z of [-0.18, 0.18]) o.cyl([x, 0.004, z], [x, 0.013, z], 0.010, X.metal, 6); },
    (o) => { o.soft([0, 0, 0], [0.26, 0.17, 0.20], X.white, 0.012); o.box([0, 0.09, 0], [0.18, 0.02, 0.12], X.metal); for (const s of [-1, 1]) o.tube([[s * 0.06, -0.05, 0.10], [s * 0.08, -0.10, 0.22], [s * 0.02, -0.06, 0.34], [s * 0.05, 0.02, 0.40]], 0.009, X.plastic, null, 20); },
    (o) => { o.cyl([-0.55, 0, 0], [0.5, 0.03, 0], 0.022, X.metal, 20); o.cyl([0.1, 0.02, 0], [0.34, 0.24, 0.05], 0.014, X.metal, 16); o.torus([-0.55, 0, 0], 0.032, 0.010, X.darkMetal, [1, 0, 0], null, 28); }];
  const parts = Array.from({ length: 8 }, (_, i) => { const o = new Kit(); LOOSE[i % 4](o); const g = o.build('walk-loose'); g.visible = false; root.add(g); return { g, t: null }; });

  const glow = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 20), new THREE.ShaderMaterial({ ...GLOW, uniforms: { uNoise: { value: burst.clouds[0].m.material.uniforms.uNoise.value }, uTime: { value: 0 }, uHeat: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); glow.frustumCulled = false; glow.renderOrder = 6; glow.visible = false; root.add(glow);
  root.traverse((m) => { if (m.isMesh && m !== glow) m.castShadow = m.receiveShadow = true; });
  return {
    root, materials, glow, parts,
    /** The hole is there from chapter 9 on, and never in free play. */
    tear(on, rails) { lab.material = on ? open : shut; torn.uTear.value = on ? 1 : 0; root.visible = on; rails?.(on); },
    /** heat: 0 to 1. */
    update(time, heat, eye) { const u = glow.material.uniforms; u.uTime.value = time; u.uHeat.value = heat; lighting.uBurn.value = heat; glow.visible = heat > 0.004; glow.position.copy(eye); },
  };
}
