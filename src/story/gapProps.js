// Chapter 11's things: hook 7 on the docking ring with the bent strut across it, and in the pod an air valve and one strap that is not tied down.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { HINGE } from '../render/exteriorParts.js';
import { S, SIDE, inner } from './podProps.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b);
export const A7 = 0.98, OUT = V(0, Math.cos(A7), Math.sin(A7)), ROUND = V(0, -Math.sin(A7), Math.cos(A7)); // the hook's place round the ring: straight out from it, and along the ring
const ring = (x, r, s = 0) => V(x, 0, 0).addScaledVector(OUT, r).addScaledVector(ROUND, s);
export const BOLT = ring(13.36, 1.052), RAIL = V(S + 1.0, Math.cos(0.40) * 1.475, Math.sin(0.40) * 1.475), VALVE = V(S + 1.05, 0, 0);
const swing = V(...HINGE.a).normalize(), H = V(...HINGE.p);

export function buildGap(mats, pod, exterior) {
  const X = mats.exterior, P = mats.props, root = new THREE.Group(), cabin = new THREE.Group(), materials = []; root.name = 'gap'; root.visible = false; cabin.name = 'gap-cabin'; cabin.visible = false; pod.root.add(cabin);
  const mk = (o, opt) => { const m = new THREE.MeshStandardMaterial(o); patchMaterial(m, { probes: true, exterior: true, ...opt }); materials.push(m); return m; }, steel = mk({ color: 0xa9aaa8, roughness: 0.38, metalness: 0.9 }), dark = mk({ color: 0x35363a, roughness: 0.5, metalness: 0.8 }), black = mk({ color: 0x0b0b0c, roughness: 0.92 }), orange = mk({ color: 0xc24a10, roughness: 0.55 }), print = mk({ color: 0xe8e6de, roughness: 0.6 });
  const basis = new THREE.Matrix4().makeBasis(V(1, 0, 0), OUT, ROUND); // local x along the station, y out, z round the ring
  const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), frame = (k, x, r) => k.push(basis.clone().setPosition(ring(x, r)));

  // ---- the hook's box on the station's side: a machined block with a cover plate, its drive bolt in a round boss, and a painted 7
  const k = new Kit(); frame(k, 13.36, 0.86); k.soft([-0.02, 0.055, 0], [0.24, 0.11, 0.17], steel, 0.010); k.soft([-0.02, 0.116, 0], [0.20, 0.014, 0.14], dark, 0.005); for (const x of [-0.10, 0.06]) for (const z of [-0.055, 0.055]) { k.cyl([x, 0.122, z], [x, 0.133, z], 0.0085, steel, 6); k.cyl([x, 0.120, z], [x, 0.1245, z], 0.0125, steel, 28); }
  k.cyl([0, 0.12, 0], [0, 0.150, 0], 0.036, steel, 48); k.torus([0, 0.150, 0], 0.031, 0.0045, dark, [0, 1, 0], null, 48); for (const s of [-1, 1]) { k.soft([-0.02, 0.055, s * 0.095], [0.16, 0.05, 0.022], steel, 0.005); k.cyl([-0.02, 0.055, s * 0.10], [-0.02, 0.055, s * 0.114], 0.014, dark, 28); }
  k.tube([[-0.14, 0.06, 0.03], [-0.20, 0.075, 0.035], [-0.27, 0.05, 0.05], [-0.34, 0.02, 0.05]], 0.010, black, null, 16); k.tube([[-0.14, 0.06, -0.03], [-0.21, 0.07, -0.05], [-0.28, 0.04, -0.045], [-0.34, 0.02, -0.05]], 0.008, X.white, null, 16);
  // a painted ring and the figure 7 in bars, as on real hardware
  k.box([-0.066, 0.1238, -0.026], [0.032, 0.0012, 0.0065], print); k.box([-0.0585, 0.1238, 0.0], [0.0068, 0.0012, 0.054], print, [0, -0.36, 0]); k.pop();
  // the keeper on the pod's side: a bar the hook closes over; it leaves with the pod
  const keep = new Kit(); frame(keep, 13.36, 0.86); keep.soft([0.225, 0.028, 0], [0.09, 0.056, 0.15], steel, 0.007); for (const s of [-1, 1]) keep.soft([0.215, 0.066, s * 0.058], [0.05, 0.060, 0.020], steel, 0.005); keep.cyl([0.215, 0.078, -0.066], [0.215, 0.078, 0.066], 0.0125, steel, 32); keep.pop();
  // the claw: a thick curved hook, bent sideways, on a pin
  const claw = new THREE.Group(), c = new Kit(); { const s = new THREE.Shape(), pts = [[-0.02, -0.022], [0.10, -0.020], [0.150, -0.030], [0.150, -0.055], [0.172, -0.058], [0.186, -0.030], [0.182, 0.008], [0.150, 0.026], [0.09, 0.022], [-0.02, 0.024], [-0.038, 0.001]]; s.moveTo(...pts[0]); s.splineThru(pts.slice(1).map((p) => new THREE.Vector2(...p))); const g = new THREE.ExtrudeGeometry(s, { depth: 0.042, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 4, curveSegments: 40, steps: 20 }).translate(0, 0, -0.021), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = Math.max(0, p.getX(i) - 0.03); p.setZ(i, p.getZ(i) + u * u * 1.5); } g.computeVertexNormals(); c.add(g, steel); c.cyl([0, 0, -0.045], [0, 0, 0.045], 0.014, dark, 32); }
  claw.add(c.build('hook-claw')); const pin = basis.clone().setPosition(ring(13.36, 0.86).addScaledVector(OUT, 0.115).add(V(0.055, 0, 0))); root.add(k.build('hook-seven'), claw);
  const bolt = new THREE.Group(), b = new Kit(); b.cyl([0, 0, 0], [0, 0.020, 0], 0.0170, steel, 32); b.cyl([0, 0.018, 0], [0, 0.044, 0], 0.0098, steel, 6); b.box([0, 0.0205, 0.0135], [0.003, 0.0012, 0.006], orange); bolt.add(b.build('hook-bolt')); bolt.quaternion.setFromRotationMatrix(basis); const seat = ring(13.36, 0.86 + 0.148); root.add(bolt);

  // ---- the strut: a tube from the station's skirt, kinked, one end torn, lying across the bolt
  const strut = new THREE.Group(), s = new Kit(), line = [[-0.30, -0.02, -0.20], [-0.18, 0.02, -0.12], [-0.05, 0.035, -0.035], [0.02, 0.028, 0.02], [0.09, 0.05, 0.10], [0.17, 0.03, 0.20], [0.20, -0.02, 0.27]]; s.tube(line, 0.0145, steel, null, 28); for (const [p, d] of [[line[0], V(-0.8, -0.3, -0.5)], [line.at(-1), V(0.3, -0.6, 0.7)]]) { const q = V(...p); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, u = V(1, 0, 0).cross(d).normalize(), w = d.clone().normalize().cross(u), o = u.multiplyScalar(Math.cos(a) * 0.0125).addScaledVector(w, Math.sin(a) * 0.0125), l = 0.012 + 0.020 * Math.abs(Math.sin(i * 2.3)); s.cyl(q.clone().add(o).toArray(), q.clone().add(o.clone().multiplyScalar(1.7)).addScaledVector(d.clone().normalize(), l).toArray(), 0.0042, steel, 8, null, 0.0008); } }
  for (const t of [1, 4]) { const p = V(...line[t]), q = V(...line[t + 1]).sub(p).normalize(); s.cyl(p.clone().addScaledVector(q, -0.018).toArray(), p.clone().addScaledVector(q, 0.018).toArray(), 0.0185, dark, 28); } strut.add(s.build('bent-strut')); const lie = { p: ring(13.36, 0.86 + 0.190), q: new THREE.Quaternion().setFromRotationMatrix(basis) }; root.add(strut);

  // ---- in the pod: the air valve beside the side hatch, a small red bar handle on a round body, with its pipe
  const wallAt = (x, a) => { const m = (inner(x + 0.05) - inner(x - 0.05)) / 0.1, n = V(m, -Math.cos(a), -Math.sin(a)).normalize(), t = V(-1, 0, 0).addScaledVector(n, n.x).normalize(); return new THREE.Matrix4().makeBasis(t.clone().cross(n), t, n).setPosition(x, Math.cos(a) * inner(x), Math.sin(a) * inner(x)); };
  const M = wallAt(SIDE.x + 0.33, 0.33), v = new Kit(); v.push(M); v.soft([0, 0, 0.012], [0.13, 0.15, 0.024], P.plastic, 0.008, C(0.17, 0.175, 0.185)); v.cyl([0, 0, 0.02], [0, 0, 0.062], 0.034, P.metal, 48); v.torus([0, 0, 0.060], 0.030, 0.005, P.darkMetal, [0, 0, 1], null, 48); for (const x of [-0.052, 0.052]) for (const y of [-0.062, 0.062]) v.cyl([x, y, 0.022], [x, y, 0.028], 0.0065, P.metal, 24);
  v.cyl([0, 0.03, 0.042], [0, 0.105, 0.042], 0.0125, P.metal, 28); v.tube([[0, 0.10, 0.042], [0, 0.135, 0.040], [0.0, 0.16, 0.026], [0.0, 0.20, 0.020], [0.01, 0.34, 0.018]], 0.010, P.metal, null, 20); v.pop(); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; v.push(M); v.cyl([Math.cos(a) * 0.022, -0.052 + Math.sin(a) * 0.0, 0.02], [Math.cos(a) * 0.022, -0.052, 0.026], 0.0022, P.darkMetal, 10); v.pop(); }
  cabin.add(v.build('pod-valve')); const handle = new THREE.Group(), q = new Kit(); q.cyl([0, 0, 0], [0, 0, 0.018], 0.021, P.darkMetal, 40); q.soft([0, 0, 0.026], [0.128, 0.026, 0.018], P.plastic, 0.008, C(0.62, 0.05, 0.03)); handle.add(q.build('valve-handle')); const rest = new THREE.Matrix4().multiplyMatrices(M, at(0, 0, 0.060)); handle.applyMatrix4(rest); const q0 = handle.quaternion.clone(); cabin.add(handle); VALVE.set(0, 0, 0.09).applyMatrix4(M);
  // a strap that hangs from the hatch frame by one end
  const N = 26, LONG = 0.40, g = Object.assign(new THREE.PlaneGeometry(0.034, LONG, 3, N), { userData: { live: true } }), strap = new THREE.Mesh(g, (() => { const m = P.cloth.clone(); m.color = C(0.42, 0.40, 0.33); m.vertexColors = false; m.side = THREE.DoubleSide; patchMaterial(m, { probes: true, detailStrength: 0.3 }); materials.push(m); return m; })()); strap.name = 'pod-strap'; strap.frustumCulled = false; const S0 = wallAt(SIDE.x + 0.12, -0.36).multiply(at(0, 0, 0.05)); strap.applyMatrix4(S0); cabin.add(strap);
  { const u = new Kit(); u.push(S0); u.soft([0, 0, -0.012], [0.052, 0.03, 0.014], P.metal, 0.004); u.pop(); cabin.add(u.build('strap-root')); }
  for (const o of [root, cabin]) o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });

  const D = new THREE.Matrix4(), T0 = new THREE.Matrix4().makeTranslation(H.x, H.y, H.z), T1 = new THREE.Matrix4().makeTranslation(-H.x, -H.y, -H.z), kept = keep.build('hook-keeper'); exterior.pod.add(kept); kept.visible = false; kept.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); for (const o of [exterior.podHatch, pod.side]) o.matrixAutoUpdate = false;
  return {
    root, cabin, materials, strut, lie, keeper: kept,
    show(on) { root.visible = cabin.visible = kept.visible = on; },
    /** 0 shut, 1 wide open: the side hatch, its outer and inner halves together. */
    hatch(open) { D.copy(T0).multiply(new THREE.Matrix4().makeRotationAxis(swing, -2.75 * open)).multiply(T1); for (const o of [exterior.podHatch, pod.side]) { o.matrix.copy(D); o.matrixWorldNeedsUpdate = true; } },
    /** A place on the inner side of the hatch, wherever it has swung to (before the pod's own movement). */
    onHatch: (p) => p.clone().applyMatrix4(D),
    /** turned: 0 to 1; angle: in turns. The hook lifts off the keeper over the last part. */
    seven(turned, angle, off) { bolt.position.copy(seat).addScaledVector(OUT, 0.010 * turned); bolt.quaternion.setFromRotationMatrix(basis).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), angle * Math.PI * 2)); const m = pin.clone().multiply(new THREE.Matrix4().makeRotationZ(0.10 * turned + 0.75 * off)); m.decompose(claw.position, claw.quaternion, claw.scale); },
    /** The valve's red bar, where a hand takes it: a point on it, away from the wall, and across it. */
    bar(open) { const n = V(0, 0, 1).applyQuaternion(q0), side = V(1, 0, 0).addScaledVector(n, -n.x).normalize().applyAxisAngle(n, -0.6 * open); return { p: V(0.03, 0, 0.034).applyMatrix4(handle.matrixWorld), n, side }; },
    valve(open) { handle.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -1.45 * open)); },
    /** Without air the strap floats in a slow curl; in the stream from the valve it flutters. */
    flutter(t, wind) { const p = g.attributes.position; for (let i = 0; i <= N; i++) { const v = i / N, s = v * LONG, curl = 0.9 * v * v + 0.10 * Math.sin(t * 0.5 + v * 2), wave = wind * (0.045 * Math.sin(t * 31 - v * 9) + 0.022 * Math.sin(t * 53 - v * 17 + 1)) * v ** 0.8; for (let j = 0; j < 4; j++) { const n = i * 4 + j, x = (j / 3 - 0.5) * 0.034; p.setXYZ(n, x + 0.02 * wind * Math.sin(t * 19 - v * 6) * v, -s * Math.cos(curl * 0.55 * (1 - 0.5 * wind)), 0.012 + s * Math.sin(curl * 0.55 * (1 - 0.5 * wind)) + wave + 0.006 * Math.sin(v * 5 + x * 40)); } } p.needsUpdate = true; g.computeVertexNormals(); },
  };
}
