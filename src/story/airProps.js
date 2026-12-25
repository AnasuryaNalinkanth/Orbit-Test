// Chapter 8's things: the holes in the Lab's walls and the starlight through them, what still drifts there, Unity's hatch, its valve and handhold.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { RNG } from '../core/rng.js';
import { RING, scrap } from './burst.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), TAU = Math.PI * 2;
export const VALVE = V(-3.86, -0.04, -0.70), GRAB = V(-3.885, 0.02, 0.66), HOLES = 36, BITS = 110, HINGE = V(-4.5, 0, -0.55), INLET = V(4.601, -0.23, -0.81);

export function buildAir(mats, door) {
  const P = mats.props, root = new THREE.Group(), materials = [], rng = new RNG(808), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = V(0, 0, 1); root.name = 'air-story';
  const mk = (o) => { const m = new THREE.MeshStandardMaterial(o); patchMaterial(m, { probes: true, detailStrength: 0.1, smudge: 0.1 }); materials.push(m); return m; };

  // ---- holes: torn metal bent outwards round a piece of night
  const N = 16, torn = new THREE.BufferGeometry(); { const pos = [], idx = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, j = rng.range(0.72, 1.15); for (const [r, z] of [[1.9 * rng.range(0.85, 1.25), 0.02], [1.18 * j, 0.10], [j, -0.35]]) pos.push(Math.cos(a) * r, Math.sin(a) * r, z); } for (let i = 0; i < N; i++) for (const k of [0, 1]) { const a = i * 3 + k, b = ((i + 1) % N) * 3 + k; idx.push(a, a + 1, b, a + 1, b + 1, b); } torn.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); torn.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 2), 2)); torn.setIndex(idx); torn.computeVertexNormals(); }
  const rims = new THREE.InstancedMesh(torn, mk({ color: C(0.34, 0.34, 0.36), roughness: 0.42, metalness: 0.9, side: THREE.DoubleSide }), HOLES);
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#020409'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 130; i++) { const b = rng.next() ** 3; g.fillStyle = `rgba(${205 + 50 * rng.next()},${222},255,${0.25 + 0.75 * b})`; g.beginPath(); g.arc(rng.range(0, 256), rng.range(0, 256), 0.6 + 2.1 * b, 0, 7); g.fill(); } const night = new THREE.CanvasTexture(c); night.colorSpace = THREE.SRGBColorSpace;
  const skies = new THREE.InstancedMesh(new THREE.CircleGeometry(1.2, 20), new THREE.MeshBasicMaterial({ map: night, color: C(1.5, 1.6, 1.8), toneMapped: false }), HOLES);
  // the light through each: a thread that fades along its length
  const ray = new THREE.CylinderGeometry(1, 0.35, 1, 10, 6, true); ray.translate(0, 0.5, 0); const rays = new THREE.InstancedMesh(ray, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uGain: { value: 1 } },
    vertexShader: 'varying float vT; varying vec3 vN, vE; void main() { vT = position.y; mat4 m = modelViewMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.0); vN = normalize((m * vec4(normal.x, 0.0, normal.z, 0.0)).xyz); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float uGain; varying float vT; varying vec3 vN, vE; void main() { float edge = pow(abs(dot(normalize(vN), normalize(vE))), 1.6); gl_FragColor = vec4(vec3(0.60, 0.78, 1.0) * uGain * 0.030 * edge * pow(1.0 - vT, 1.5) * smoothstep(0.0, 0.03, vT), 1.0); }' }), HOLES);
  for (const m of [rims, skies, rays]) { m.frustumCulled = false; root.add(m); } rims.name = 'holes'; skies.name = 'hole-sky'; rays.name = 'hole-light';
  /** cast(o, d): the first wall that way, as { t, n }. */
  const spots = [], pierce = (cast) => {
    spots.length = 0; let made = 0; for (let tries = 0; made < HOLES && tries < 900; tries++) {
      const u = rng.range(-1, 1), a = rng.next() * TAU, o = V(RING.x + u * 2.9, 0, 0).add(V(0, Math.cos(a) * 0.25, Math.sin(a) * 0.25)), d = V(u * 0.55, Math.cos(a), Math.sin(a)).normalize(), h = cast(o.toArray(), d.toArray()); if (!h || h.t > 1.6 || h.t < 0.35) continue;
      const p = o.addScaledVector(d, h.t), n = V(...h.n); if (Math.abs(p.x) > 3.9 || n.dot(d) > -0.55 || p.distanceTo(V(-2.95, -0.25, -0.56)) < 0.7) continue; const r = 0.004 + 0.007 * rng.next() ** 2, q = Q.clone().setFromUnitVectors(Z, n), turn = new THREE.Quaternion().setFromAxisAngle(Z, a * 3);
      rims.setMatrixAt(made, M.compose(p.clone().addScaledVector(n, 0.0016), q.clone().multiply(turn), V(r, r, 0.02))); skies.setMatrixAt(made, M.compose(p.clone().addScaledVector(n, 0.0011), q.clone().multiply(turn), V(r, r, 1)));
      const aim = n.clone().add(V(rng.range(-0.5, 0.5), rng.range(-0.45, 0.45), rng.range(-0.45, 0.45))).normalize(), far = cast(p.clone().addScaledVector(n, 0.02).toArray(), aim.toArray()); rays.setMatrixAt(made, M.compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), aim), made % 5 < 2 ? V(r * 0.30, Math.min(far?.t ?? 1.6, 1.7), r * 0.30) : V(0, 0, 0))); spots.push({ p: p.clone(), n }); made++;
    }
    for (const m of [rims, skies, rays]) { m.count = made; m.instanceMatrix.needsUpdate = true; } return made;
  };

  // ---- what is left of the ring's skin, drifting; the wind takes it
  const steel = mk({ color: C(0.42, 0.42, 0.44), roughness: 0.45, metalness: 0.85, side: THREE.DoubleSide }), bits = new THREE.InstancedMesh(scrap(rng, { long: 1.4, thick: 0.05 }), steel, BITS); bits.name = 'drift'; bits.frustumCulled = false; bits.castShadow = bits.receiveShadow = true; root.add(bits);
  const B = Array.from({ length: BITS }, () => ({ p: V(rng.range(-3.7, 3.7), rng.range(-0.8, 0.8), rng.range(-0.8, 0.8)), v: V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.012), a: V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), w: rng.range(-0.5, 0.5), t: rng.range(0, 6), s: 0.008 + 0.028 * rng.next() ** 2, k: rng.range(0.6, 1.4) }));
  /** wind: 0 still, 1 the full gale, blowing from Unity's end towards Harmony. */
  const drift = (dt, wind) => { B.forEach((b, i) => { const fast = 7.5 * wind * b.k; b.p.addScaledVector(b.v, dt); b.p.x += fast * dt; b.p.y += Math.sin(b.t * 3 + i) * 0.35 * wind * dt; b.p.z += Math.cos(b.t * 2.3 + i) * 0.35 * wind * dt; if (b.p.x > 3.9) { b.p.set(-3.85, Math.sin(i * 7.1 + b.t) * 0.62, Math.cos(i * 3.7 + b.t) * 0.62); } for (const k of ['y', 'z']) if (Math.abs(b.p[k]) > 0.86) { b.p[k] = Math.sign(b.p[k]) * 0.86; b.v[k] *= -1; } if (b.p.x < -3.8) { b.p.x = -3.8; b.v.x *= -1; } b.t += dt * (1 + 9 * wind); const near = Math.hypot(b.p.x + 2.95, b.p.y + 0.25, b.p.z + 0.56) < 0.55; bits.setMatrixAt(i, M.compose(b.p, Q.setFromAxisAngle(b.a, b.w * b.t), V(1, 1, 1).multiplyScalar(near ? 0 : b.s))); }); bits.instanceMatrix.needsUpdate = true; };

  // dust in the gale: long faint streaks that pass him
  const dash = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0011, 0.0003, 1, 5).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C(0.05, 0.055, 0.065), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 90), D = Array.from({ length: 90 }, () => ({ p: V(rng.range(-3.9, 3.9), rng.range(-0.8, 0.8), rng.range(-0.8, 0.8)), l: rng.range(0.12, 0.5), k: rng.range(0.7, 1.3) })); dash.name = 'gale'; dash.frustumCulled = false; dash.visible = false; root.add(dash);
  const gale = (dt, wind) => { dash.visible = wind > 0.03; if (!dash.visible) return; dash.material.color.setRGB(0.05 * wind, 0.055 * wind, 0.065 * wind); D.forEach((s, i) => { s.p.x += 10 * s.k * wind * dt; if (s.p.x > 3.8) s.p.set(-4.0, Math.sin(i * 5.3 + s.p.y * 9) * 0.78, Math.cos(i * 2.9 + s.p.z * 7) * 0.78); dash.setMatrixAt(i, M.compose(s.p, Q.identity(), V(s.l * (0.3 + wind), 1, 1))); }); dash.instanceMatrix.needsUpdate = true; };

  // ---- Unity's hatch: the same model as Harmony's, turned about, opening into Unity
  const hatch = door.clone(true); hatch.name = 'unity-door'; hatch.position.copy(HINGE); hatch.rotation.y = Math.PI; root.add(hatch);
  { const k = new Kit(); for (const y of [-0.36, 0.36]) { k.cyl([-4.5, y - 0.05, -0.548], [-4.5, y + 0.05, -0.548], 0.012, P.metal, 28); k.box([-4.53, y, -0.549], [0.06, 0.1, 0.008], P.metal); }
    // the valve's body on the end wall, a pipe through to the other side, and a bar to hold on to
    const w = VALVE; k.frame([-3.985, w.y, w.z], [1, 0, 0]); k.box([0, 0, 0.006], [0.19, 0.25, 0.012], P.metal); for (const u of [-1, 1]) for (const v of [-1, 1]) k.cyl([u * 0.078, v * 0.108, 0.012], [u * 0.078, v * 0.108, 0.019], 0.0075, P.darkMetal, 6); k.cyl([0, 0, 0.01], [0, 0, 0.065], 0.046, P.metal, 48, null, 0.036); k.cyl([0, 0, 0.065], [0, 0, 0.075], 0.040, P.darkMetal, 40); k.cyl([0, 0, 0.07], [0, 0, 0.125], 0.0095, P.metal, 28); k.tube([[0, -0.04, 0.035], [0, -0.13, 0.035], [0, -0.20, 0.030], [0, -0.24, -0.02]], 0.017, P.metal, null, 18); for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.36; k.box([Math.sin(a) * 0.064, Math.cos(a) * 0.064, 0.013], [0.003, 0.014, 0.002], P.plastic, [0, 0, -a], C(0.55, 0.38, 0.03)); } k.pop();
    k.frame([-3.985, GRAB.y, GRAB.z], [1, 0, 0]); for (const v of [-1, 1]) { k.box([0, v * 0.17, 0.005], [0.05, 0.06, 0.010], P.metal); k.cyl([0, v * 0.185, 0.01], [0, v * 0.185, 0.015], 0.006, P.darkMetal, 6); } k.tube([[0, -0.17, 0.008], [0, -0.168, 0.06], [0, -0.13, 0.10], [0, 0, 0.10], [0, 0.13, 0.10], [0, 0.168, 0.06], [0, 0.17, 0.008]], 0.0145, P.blueRail, null, 20); k.pop(); root.add(k.build('unity-door-fixings')); }
  const wheel = new THREE.Group(); { const k = new Kit(); k.torus([0, 0, 0], 0.058, 0.0085, P.plastic, [0, 0, 1], C(0.55, 0.05, 0.03), 56); k.cyl([0, 0, -0.012], [0, 0, 0.012], 0.017, P.metal, 36); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.cyl([Math.cos(a) * 0.012, Math.sin(a) * 0.012, 0], [Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0], 0.0052, P.plastic, 20, C(0.55, 0.05, 0.03)); } wheel.add(k.build('air-valve')); wheel.position.copy(VALVE); wheel.rotation.y = Math.PI / 2; root.add(wheel); }
  // the same valve on Harmony's side of the other hatch
  const inlet = new THREE.Group(), inletWheel = wheel.clone(true); { const k = new Kit(); k.box([0, 0, 0.006], [0.19, 0.25, 0.012], P.metal); for (const u of [-1, 1]) for (const v of [-1, 1]) k.cyl([u * 0.078, v * 0.108, 0.012], [u * 0.078, v * 0.108, 0.019], 0.0075, P.darkMetal, 6); k.cyl([0, 0, 0.01], [0, 0, 0.065], 0.046, P.metal, 48, null, 0.036); k.cyl([0, 0, 0.065], [0, 0, 0.075], 0.040, P.darkMetal, 40); k.cyl([0, 0, 0.07], [0, 0, 0.125], 0.0095, P.metal, 28); inlet.add(k.build('inlet-valve')); inletWheel.position.set(0, 0, 0.125); inletWheel.rotation.y = 0; inlet.add(inletWheel); inlet.position.copy(INLET); inlet.rotation.y = Math.PI / 2; root.add(inlet); }
  root.traverse((o) => { if (o.isMesh && !o.material.isShaderMaterial && !o.material.isMeshBasicMaterial) o.castShadow = o.receiveShadow = true; }); rims.castShadow = false;
  return { root, materials, spots, pierce, gale, drift, hatch, wheel, inlet, inletWheel, rays };
}
