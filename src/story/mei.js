// Mei, where Dev finds her: afloat beside the ring's panel, her hand still near the key she turned.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { createFigure } from '../render/bodyMesh.js';
import { patchMaterial } from '../render/materials.js';
import { createBodyMaterials, handFrame } from '../game/body.js';
import { GRIPS, poseFingers } from '../game/pose.js';
import { HAND_REST, joint } from '../scene/skeleton.js';
import { RNG } from '../core/rng.js';
import { Noise3 } from '../core/noise.js';
import { LOCKS } from './labProps.js';

export const V = (...a) => new THREE.Vector3(...a), Q = () => new THREE.Quaternion(), C = (h) => new THREE.Color(h), J = (n) => V(...joint(n)), SIZE = 0.93;
const HAND0 = new THREE.Matrix4().makeBasis(V(...HAND_REST.x), V(...HAND_REST.y), V(...HAND_REST.z));
const handRest = (s) => { const m = HAND0.clone(); if (s === 'L') { const e = m.elements; for (const i of [4, 8]) e[i] *= -1; e[2] *= -1; } return Q().setFromRotationMatrix(m).invert(); }; // the left hand is the right one mirrored, still a proper frame

/** An arm to a wrist position, in the body's own frame, with the elbow leaning towards pole. */
export function arm(fig, s, wrist, pole, back, fingers) {
  const B = fig.bone, sh = J('upper' + s), el = J('fore' + s), wr = J('hand' + s), a = sh.distanceTo(el), b = el.distanceTo(wr), to = wrist.clone().sub(sh), l = Math.min(to.length(), (a + b) * 0.985), d = to.normalize(), x = (a * a - b * b + l * l) / (2 * l), h = Math.sqrt(Math.max(0, a * a - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), elbow = sh.clone().addScaledVector(d, x).addScaledVector(p, h), at = sh.clone().addScaledVector(d, l), rest = el.clone().sub(sh).normalize();
  const u = Q().setFromUnitVectors(rest, elbow.clone().sub(sh).normalize()), f = Q().setFromUnitVectors(rest, at.clone().sub(elbow).normalize()), hq = handFrame(back, fingers).multiply(handRest(s));
  B['upper' + s].quaternion.copy(u); const half = f.clone().slerp(hq, 0.35); B['fore' + s].quaternion.copy(u).invert().multiply(f); B['twist' + s].quaternion.copy(f).invert().multiply(half); B['hand' + s].quaternion.copy(half).invert().multiply(hq);
  return { elbow, wrist: at };
}

/** Loose black hair, adrift: strands gathered in locks that leave the scalp and float. */
function hair(geometry) {
  const rng = new RNG(311), nz = new Noise3(77), P = geometry.attributes.position, N = geometry.attributes.normal, T = geometry.attributes.aTint, ids = []; for (let i = 0; i < P.count; i++) if (T.getW(i) > 0.7) ids.push(i);
  const pick = () => ids[Math.floor(rng.next() * ids.length)], mid = V(0, -0.012, 0.097), radii = V(0.083, 0.100, 0.100), SEG = 18, tie = V(0.004, 0.012, 0.222), BACK = V(0.05, -0.12, 1).normalize();
  const flow = (p, n, len, w) => { // one path: along the scalp towards where it was tied, then away on whatever air there was
    const pts = [p.clone()], q = p.clone(), to = tie.clone().sub(p).normalize(), d = to.addScaledVector(n, -to.dot(n)).normalize().multiplyScalar(0.9).addScaledVector(n, 0.42).normalize(), st = len / SEG, h = (k) => { const v = Math.sin(w * 7919 + k * 127.1) * 43758.5; return (v - Math.floor(v)) * 2 - 1; }, axis = V(h(1), h(2), h(3)).normalize(), bend = 0.10 + 0.20 * Math.abs(h(4));
    for (let k = 1; k <= SEG; k++) { const t = k / SEG, f = 3.1, c = V(nz.noise(q.x * f + w, q.y * f, q.z * f), nz.noise(q.x * f, q.y * f + 9 + w, q.z * f), nz.noise(q.x * f, q.y * f, q.z * f + 21 + w)); d.addScaledVector(c, 0.22 * t).addScaledVector(q.clone().sub(mid).normalize(), 0.13 * (1 - 0.6 * t)).applyAxisAngle(axis, bend * t).normalize(); q.addScaledVector(d, st); // it curls over as it goes
      const r = q.clone().sub(mid), e = Math.hypot(r.x / radii.x, r.y / radii.y, r.z / radii.z); if (e < 1.03) q.copy(mid).addScaledVector(r, 1.03 / e); pts.push(q.clone()); } return pts; };
  const locks = Array.from({ length: 110 }, (_, i) => { const id = pick(), p = V().fromBufferAttribute(P, id), n = V().fromBufferAttribute(N, id); return { p, pts: flow(p, n, rng.range(0.15, 0.27), i * 0.013) }; });
  // most of it is still in its tie: each strand runs round the scalp to the tie, then out into a tail that fans and curls
  const tails = Array.from({ length: 46 }, (_, i) => { const w = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-0.2, 0.6)).clampLength(0, 1), d = BACK.clone().multiplyScalar(0.8).add(w).normalize(), axis = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), bend = rng.range(0.04, 0.20), len = rng.range(0.16, 0.27), q = tie.clone().addScaledVector(BACK, 0.012), pts = [q.clone()]; let e = BACK.clone();
    for (let k = 1; k <= 11; k++) { e.lerp(d, Math.min(1, 0.35)).applyAxisAngle(axis, bend * k / 11 * 1.3).normalize(); d.applyAxisAngle(axis, bend * k / 11 * 1.3); q.addScaledVector(e, len / 11); pts.push(q.clone()); } void i; return pts; });
  const tied = (p) => { const G = tails[Math.floor(rng.next() * tails.length)], out = [], o = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).clampLength(0, 1), a = p.clone().sub(mid), b = tie.clone().sub(mid), end = Math.floor(rng.range(7, 11.99));
    for (let k = 0; k < 9; k++) { const t = k / 9, u = t * t * (3 - 2 * t) * 0.5 + t * 0.5, q = a.clone().lerp(b, u), r = Math.hypot(q.x / radii.x, q.y / radii.y, q.z / radii.z), lift = 1.02 + 0.045 * Math.sin(t * 3.1) + 0.02 * o.x * t; if (r < lift) q.multiplyScalar(lift / Math.max(r, 0.2)); out.push(k ? q.add(mid) : p.clone()); }
    for (let k = 0; k <= end; k++) { const t = k / 11, w = 0.0055 + 0.020 * Math.sin(Math.min(1, t * 1.15) * 3.14) + 0.004 * t; out.push(G[k].clone().addScaledVector(o, w)); } return out; };
  const pos = [], nor = [], idx = [], S = 3, t0 = V(), a = V(), b = V();
  for (let s = 0; s < 7600; s++) {
    const id = pick(), p = V().fromBufferAttribute(P, id), n = V().fromBufferAttribute(N, id); let L = null, bd = 9; for (const l of locks) { const d = l.p.distanceToSquared(p) * (0.7 + 0.6 * rng.next()); if (d < bd) { bd = d; L = l; } }
    const loose = s % 7 === 0 || s % 7 === 3 && p.z < 0.06, own = flow(p, n, rng.range(0.14, 0.25), 1 + s * 0.0007), off = p.clone().sub(L.p), stray = rng.next() < 0.05 ? 0.5 : 0.97, cut = Math.floor(SEG * rng.range(0.7, 1.01)), curl = V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.004), r0 = rng.range(0.00022, 0.00038);
    const line = !loose ? tied(p) : own.slice(0, cut + 1).map((q, k) => { const t = k / SEG; return q.lerp(L.pts[k].clone().addScaledVector(off, 1 - 0.82 * t).addScaledVector(curl, Math.sin(t * 7)), stray * Math.min(1, t * 2.4)); }), base = pos.length / 3, last = line.length - 1; line[0].addScaledVector(n, -0.001);
    line.forEach((q, k) => { t0.copy(line[Math.min(k + 1, last)]).sub(line[Math.max(k - 1, 0)]).normalize(); a.set(0.3, 1, 0.2).cross(t0).normalize(); b.crossVectors(t0, a); const r = r0 * (k === last ? 0.25 : 1); for (let j = 0; j < S; j++) { const w = j / S * 6.2832, x = Math.cos(w), y = Math.sin(w), m = a.clone().multiplyScalar(x).addScaledVector(b, y); nor.push(m.x, m.y, m.z); pos.push(q.x + m.x * r, q.y + m.y * r, q.z + m.z * r); if (k < last) { const e = base + k * S; idx.push(e + j, e + (j + 1) % S, e + S + j, e + (j + 1) % S, e + S + (j + 1) % S, e + S + j); } } });
  }
  const band = new THREE.TorusGeometry(0.0105, 0.0034, 12, 40), bq = Q().setFromUnitVectors(V(0, 0, 1), BACK); band.applyQuaternion(bq); band.translate(...tie.clone().addScaledVector(BACK, 0.010).toArray()); { const base = pos.length / 3; pos.push(...band.attributes.position.array); nor.push(...band.attributes.normal.array); for (const i of band.index.array) idx.push(base + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); const h = J('head'); g.translate(-h.x, -h.y, -h.z); return g;
}

export function createMei(parts, crew, mats) {
  const M = createBodyMaterials(patchMaterial), dry = { value: 0 }; M.skin.userData.wet = dry; M.skin.userData.pale = true; M.skin.color.set(0xc4a390); M.mei = createBodyMaterials(patchMaterial).skin; M.mei.userData.kind = 'face'; M.mei.userData.wet = dry; M.mei.userData.pale = true; M.mei.color.set(0xc2a08c); M.shirt.userData.unburnt = true; M.shirt.color.set(0x5c2c30); M.shirt.sheenColor.set(0x6d4448); M.trousers.color.set(0x2c3038); M.trousers.sheenColor.set(0x40444c);
  const fig = createFigure({ skin: parts.skin, shirt: parts.shirt, trousers: parts.trousers, socks: parts.socks, mei: crew.mei }, { skin: M.skin, shirt: M.shirt, trousers: M.trousers, socks: M.socks, mei: M.mei }), root = fig.root, B = fig.bone; root.name = 'mei'; root.scale.setScalar(SIZE);
  // lying along the panel, head by the left lock, turned a little so that her face is seen from the side
  const up = V(-0.90, 0.40, 0.10).normalize(), ahead = V(0.05, 0.55, -1).addScaledVector(up, 0).normalize(), z = ahead.clone().negate().addScaledVector(up, ahead.dot(up)).normalize(), x = V().crossVectors(up, z);
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z)); root.position.set(-3.22, -0.17, -0.47); root.updateMatrixWorld(true);
  const E = (a, b, c) => Q().setFromEuler(new THREE.Euler(a, b, c)), local = (p) => root.worldToLocal(p.clone()), turn = (d) => d.clone().applyQuaternion(root.quaternion.clone().invert());
  B.spine.quaternion.copy(E(-0.10, 0, 0.04)); B.neck.quaternion.copy(E(-0.22, 0.10, 0.05)); B.head.quaternion.copy(E(-0.20, 0.16, 0.08));
  B.thighR.quaternion.copy(E(0.75, 0, 0.10)); B.shinR.quaternion.copy(E(-1.15, 0, 0)); B.footR.quaternion.copy(E(-0.5, 0, 0)); B.thighL.quaternion.copy(E(0.45, 0, -0.12)); B.shinL.quaternion.copy(E(-0.85, 0, 0)); B.footL.quaternion.copy(E(-0.55, 0, 0));
  const inv = B.spine.quaternion.clone().invert(), about = J('spine'), fix = (p) => p.sub(about).applyQuaternion(inv).add(about); // the arms hang from a slightly bent back
  const keyAt = LOCKS.left.clone().add(V(0.115, 0.035, 0.155)), right = arm(fig, 'R', fix(local(keyAt)), V(0.5, -0.5, 0.6), turn(V(0.25, 0.75, 0.6)).applyQuaternion(inv), turn(V(-0.9, -0.15, -0.45)).applyQuaternion(inv)); arm(fig, 'L', V(-0.20, -0.47, -0.30), V(-1, -0.4, 0.3), V(-0.5, 0.75, 0.3), V(0.35, -0.2, -1)); void right;
  poseFingers(fig, 'R', { index: [0.32, 0.5, 0.3], middle: [0.45, 0.62, 0.34], ring: [0.55, 0.7, 0.36], pinky: [0.6, 0.72, 0.36], thumb: [0.15, 0.25, 0.2] }); poseFingers(fig, 'L', GRIPS.relaxed.curl); root.updateMatrixWorld(true);
  const strands = new THREE.MeshPhysicalMaterial({ color: 0x0b0908, roughness: 0.36, specularIntensity: 0.8, sheen: 0.3, sheenColor: C(0x2a211c), sheenRoughness: 0.4 }); patchMaterial(strands, { probes: true, detailStrength: 0, smudge: 0 }); const hm = new THREE.Mesh(hair(crew.mei), strands); hm.name = 'mei-hair'; hm.castShadow = hm.receiveShadow = true; hm.frustumCulled = false; B.head.add(hm);

  // where Dev's hand goes: two fingers across the inside of her wrist
  const wrist = B.handR.getWorldPosition(V()), fore = wrist.clone().sub(B.foreR.getWorldPosition(V())).normalize(), spot = wrist.clone().addScaledVector(fore, -0.03), back = V(0.25, 0.35, 1).addScaledVector(fore, -fore.dot(V(0.25, 0.35, 1))).normalize(), across = V().crossVectors(fore, back).normalize(); if (across.y < 0) across.negate();
  const touch = { p: spot.clone().addScaledVector(back, 0.052).addScaledVector(across, 0.148), q: handFrame(back, across.clone().negate()), from: (S) => { const d = spot.clone().sub(S).normalize(), flat = d.clone().addScaledVector(back, -d.dot(back)); if (flat.length() < 0.15) flat.copy(across).negate(); const q = handFrame(back, flat.normalize().multiplyScalar(0.8).addScaledVector(d, 0.6)); return { q, p: spot.clone().sub(V(0, -0.045, -0.142).applyQuaternion(q)) }; }, grip: { curl: { index: [0.30, 0.34, 0.2], middle: [0.32, 0.36, 0.22], ring: [0.95, 1.1, 0.6], pinky: [1.05, 1.15, 0.6], thumb: [0.35, 0.3, 0.25] } } };
  const w = B.pelvis.getWorldPosition(V()).addScaledVector(up, 0.10);
  // strapped in: under the panel, close to the wall, level, both arms folded. Worked out once here, then only blended to
  const bones = ['upperR', 'foreR', 'twistR', 'handR', 'thighR', 'shinR', 'thighL', 'shinL'].map((n) => B[n]), pose = () => ({ p: root.position.clone(), q: root.quaternion.clone(), b: bones.map((o) => o.quaternion.clone()) }), set = (a, c, k) => { root.position.lerpVectors(a.p, c.p, k); root.quaternion.slerpQuaternions(a.q, c.q, k); bones.forEach((o, i) => o.quaternion.slerpQuaternions(a.b[i], c.b[i], k)); root.updateMatrixWorld(true); }, loose = pose();
  { const u = V(-0.985, 0.16, 0.05).normalize(), z = V(0, 0, 1).addScaledVector(u, -u.z).normalize(), x = V().crossVectors(u, z); root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, z)); root.position.set(-3.16, -0.40, -0.80); arm(fig, 'R', V(0.02, -0.50, -0.20), V(1, -0.5, 0.2), V(0.15, 0.30, -1), V(-1, 0.10, -0.1)); B.thighR.quaternion.copy(E(0.30, 0, 0.03)); B.shinR.quaternion.copy(E(-0.42, 0, 0)); B.thighL.quaternion.copy(E(0.24, 0, -0.03)); B.shinL.quaternion.copy(E(-0.36, 0, 0)); root.updateMatrixWorld(true); }
  const held = pose(), k = new Kit(), blue = new THREE.Color(0.05, 0.16, 0.42), out = V(0, 0, 1);
  for (const [bone, along, half, deep] of [['pelvis', 0.10, 0.175, 0.150], ['shinR', 0.02, 0.150, 0.105]]) { const c = B[bone].getWorldPosition(V()); if (bone === 'shinR') c.add(B.shinL.getWorldPosition(V())).multiplyScalar(0.5); c.addScaledVector(up, along); const a = V(c.x, c.y + half + 0.13, -0.985), b = V(c.x, c.y - half - 0.13, -0.985), pts = [a, V(c.x, c.y + half, c.z), V(c.x, c.y + half * 0.62, c.z + deep * 0.86), V(c.x, c.y, c.z + deep), V(c.x, c.y - half * 0.62, c.z + deep * 0.86), V(c.x, c.y - half, c.z), b];
    k.sleeve(pts.map((p) => p.toArray()), () => 0.0075, mats.props.cloth, blue, 12, 90); k.sleeve(pts.map((p) => p.clone().add(V(0.013, 0, 0)).toArray()), () => 0.0075, mats.props.cloth, blue, 12, 90); k.soft([c.x + 0.006, c.y + 0.03, c.z + deep + 0.006], [0.044, 0.058, 0.012], mats.props.metal, 0.004); for (const e of [a, b]) k.torus(e.toArray(), 0.022, 0.004, mats.props.metal, [1, 0, 0], null, 32); } void out;
  const strap = k.build('mei-strap'); strap.visible = false; set(loose, held, 0); let going = null;
  const group = new THREE.Group(); group.name = 'mei-group'; group.add(root, strap);
  return { group, fig, touch, wrist: spot, belt: w, face: B.head.getWorldPosition(V()), materials: [M.skin, M.mei, M.shirt, M.trousers, M.socks, strands], strap: () => { going = 0; }, reset: (tied = false) => { going = null; strap.visible = tied; set(loose, held, tied ? 1 : 0); }, update: (dt) => { if (going === null) return; going += dt; const t = Math.min(1, going / 1.8); set(loose, held, t * t * (3 - 2 * t)); if (t > 0.8) strap.visible = true; if (t >= 1) going = null; } };
}
