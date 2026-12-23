// Ines, where Dev finds her: boots under the rail, both hands on the valve's wheel, still braced.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { createFigure } from '../render/bodyMesh.js';
import { patchMaterial } from '../render/materials.js';
import { createBodyMaterials, handFrame } from '../game/body.js';
import { poseFingers } from '../game/pose.js';
import { joint } from '../scene/skeleton.js';
import { V, arm } from './mei.js';
import { buildKey, buildMask, FACE, WHEEL, WHEEL_R } from './unityProps.js';

const Q = () => new THREE.Quaternion(), J = (n) => V(...joint(n)), SIZE = 0.98, EYES = -0.045; // EYES: where her eyes are above the figure's origin

export function createInes(parts, crew, mats, mk) {
  const M = createBodyMaterials(patchMaterial), dry = { value: 0 }; M.skin.userData.wet = dry; M.skin.color.set(0x835640); M.ines = createBodyMaterials(patchMaterial).skin; M.ines.userData.kind = 'face'; M.ines.userData.wet = dry; M.ines.color.set(0x835640);
  M.shirt.userData.unburnt = true; M.shirt.color.set(0x6a5226); M.shirt.sheenColor.set(0x7d6a40); M.trousers.color.set(0x34373a); M.trousers.sheenColor.set(0x45494d); M.socks.color?.set(0x23262b);
  for (const m of [M.skin, M.ines, M.shirt, M.trousers]) m.userData.frost = true;
  const fig = createFigure({ skin: parts.skin, shirt: parts.shirt, trousers: parts.trousers, socks: parts.socks, ines: crew.ines }, { skin: M.skin, shirt: M.shirt, trousers: M.trousers, socks: M.socks, ines: M.ines }), root = fig.root, B = fig.bone; root.name = 'ines'; root.scale.setScalar(SIZE);
  const E = (a, b, c) => Q().setFromEuler(new THREE.Euler(a, b, c)); root.quaternion.copy(E(0.13, 0, 0)); root.position.set(WHEEL.x, 0.62, -0.36); root.updateMatrixWorld(true); // leaning back against the pull
  B.spine.quaternion.copy(E(-0.12, 0, 0)); B.neck.quaternion.copy(E(-0.30, -0.10, 0)); B.head.quaternion.copy(E(-0.26, -0.16, 0.06)); // her head has sunk forwards
  B.thighR.quaternion.copy(E(0.62, 0, 0.09)); B.shinR.quaternion.copy(E(-0.86, 0, 0)); B.footR.quaternion.copy(E(0.16, 0, 0)); B.thighL.quaternion.copy(E(0.50, 0, -0.09)); B.shinL.quaternion.copy(E(-0.72, 0, 0)); B.footL.quaternion.copy(E(0.14, 0, 0)); root.updateMatrixWorld(true);
  const local = (p) => root.worldToLocal(p.clone()), turn = (d) => d.clone().applyQuaternion(root.quaternion.clone().invert()), inv = B.spine.quaternion.clone().invert(), about = J('spine'), fix = (p) => p.sub(about).applyQuaternion(inv).add(about);
  for (const [s, e] of [['R', 1], ['L', -1]]) { // the rim runs through both fists
    const a = e > 0 ? 0.30 : Math.PI - 0.12, rim = V(Math.cos(a), Math.sin(a), 0).multiplyScalar(WHEEL_R).add(WHEEL), back = V(e * 0.92, 0.30, 0.30), fingers = V(-e * 0.10, 0.10, -1), q = handFrame(back, fingers), wrist = rim.clone().sub(V(0, -0.030, -0.088).applyQuaternion(q).multiplyScalar(SIZE));
    arm(fig, s, fix(local(wrist)), V(e * 0.7, -1, 0.2), turn(back).applyQuaternion(inv), turn(fingers).applyQuaternion(inv));
    poseFingers(fig, s, { index: [0.80, 1.30, 0.75], middle: [0.84, 1.34, 0.76], ring: [0.90, 1.34, 0.76], pinky: [0.98, 1.30, 0.72], thumb: [0.50, 0.50, 0.45] });
  }
  root.updateMatrixWorld(true);

  const group = new THREE.Group(); group.name = 'ines-group'; group.add(root); const P = mats.props, blue = new THREE.Color(0.05, 0.16, 0.42), k = new Kit(), at = (b, p) => root.localToWorld(p.clone().sub(J(b)).applyQuaternion(Q())).clone(); void at;
  const on = (bone, p) => V(...p).sub(J(bone)).applyMatrix4(B[bone].matrixWorld); // a point given in the resting body's frame, moved with one bone
  // the rail over her insteps
  const fR = on('footR', [0.095, -1.66, 0.0]), fL = on('footL', [-0.095, -1.66, 0.0]), ry = (fR.y + fL.y) / 2 + 0.045, rz = (fR.z + fL.z) / 2; k.cyl([WHEEL.x - 0.36, ry, rz], [WHEEL.x + 0.36, ry, rz], 0.0125, P.blueRail, 40); for (const s of [-1, 1]) { k.tube([[WHEEL.x + s * 0.35, ry, rz], [WHEEL.x + s * 0.375, ry - 0.012, rz - 0.02], [WHEEL.x + s * 0.375, ry - 0.03, FACE]], 0.0125, P.blueRail, null, 20); k.box([WHEEL.x + s * 0.375, ry - 0.03, FACE], [0.07, 0.07, 0.014], P.metal); }
  // her belt, and on it the cut end of the strap from Dev's door
  const bl = (a, r = 1) => on('pelvis', [Math.cos(a) * 0.163 * r, -0.80, 0.105 + Math.sin(a) * 0.123 * r]).toArray(); k.sleeve(Array.from({ length: 49 }, (_, i) => bl(i / 48 * 6.2832)), () => 0.0085, P.cloth, new THREE.Color(0.03, 0.032, 0.038), 12, 96); { const c = bl(-Math.PI / 2, 1.05); k.soft(c, [0.045, 0.032, 0.010], P.metal, 0.004); }
  { const a = bl(0.45, 1.15); k.torus(a, 0.016, 0.0028, P.metal, [0.3, 0.2, 1], null, 40); k.soft([a[0] - 0.006, a[1] - 0.020, a[2]], [0.014, 0.030, 0.020], P.metal, 0.004); }
  { const a = V(...bl(0.45, 1.16)), o = a.clone().add(V(0.05, 0.06, 0.05)), pts = [a, o, a.clone().add(V(0.13, 0.05, 0.13)), a.clone().add(V(0.17, 0.13, 0.22)), a.clone().add(V(0.26, 0.15, 0.25))]; const g = new THREE.CatmullRomCurve3(pts), n = 40, pos = [], idx = []; for (let i = 0; i <= n; i++) { const p = g.getPoint(i / n), t = g.getTangent(i / n), w = V(0.2, 1, -0.3).cross(t).normalize().applyAxisAngle(t, i / n * 1.6).multiplyScalar(0.0125), h = V().crossVectors(w, t).setLength(0.0009); for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) pos.push(...p.clone().addScaledVector(w, u).addScaledVector(h, v).toArray()); if (i < n) for (let j = 0; j < 4; j++) { const A = i * 4 + j, D = i * 4 + (j + 1) % 4; idx.push(A, A + 4, D, D, A + 4, D + 4); } } idx.push(0, 1, 2, 0, 2, 3); const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); G.setIndex(idx); G.computeVertexNormals(); k.add(G, P.cloth, null, blue);
    const end = pts.at(-1), dir = g.getTangent(1); for (let i = 0; i < 26; i++) { const s = V(0.0125 * (i / 12.5 - 1), 0, 0).applyAxisAngle(V(0, 1, 0), 0.6), f = end.clone().add(s); k.cyl(f.toArray(), f.clone().addScaledVector(dir, 0.010 + 0.012 * ((i * 7) % 5) / 5).add(V(0.003 * Math.sin(i * 3), 0.004 * Math.cos(i * 5), 0)).toArray(), 0.00045, P.cloth, 5, blue); } } // cut across, and fraying
  // a cord round her neck
  const keyAt = on('chest', [0.035, -0.375, -0.115]), nk = (x, y, z) => on('chest', [x, y, z]).toArray(); k.tube([nk(0, -0.175, 0.170), nk(0.062, -0.185, 0.115), nk(0.075, -0.235, 0.015), nk(0.055, -0.31, -0.06), keyAt.toArray(), nk(-0.02, -0.30, -0.055), nk(-0.070, -0.235, 0.015), nk(-0.062, -0.185, 0.115), nk(0, -0.175, 0.170)], 0.0016, P.cloth, new THREE.Color(0.06, 0.06, 0.07), 10);
  group.add(k.build('ines-things'));
  const key = buildKey(mats), keyHome = { p: keyAt.clone().add(V(0.004, -0.028, -0.004)), q: Q().setFromEuler(new THREE.Euler(-1.25, 0.5, 0.2)) }; group.add(key);
  // the mask on her face, empty; the spare on her right hip, not
  const worn = buildMask(mats, mk, '0:00', true); worn.position.copy(V(0, EYES, 0).sub(J('head'))); B.head.add(worn); { const s = new Kit(); for (const [y0, y1, y2] of [[0.040, 0.050, 0.030], [-0.050, -0.045, -0.055]]) for (const e of [-1, 1]) s.tube([[e * 0.079, y0 + 0.0, 0.047], [e * 0.0865, y1, 0.095], [e * 0.066, y1 * 0.9, 0.165], [0, y2, 0.2]], 0.0042, P.cloth, new THREE.Color(0.03, 0.03, 0.034), 12); worn.add(s.build('mask-straps')); }
  const spare = buildMask(mats, mk, '3:00', false), hip = on('pelvis', [0.205, -0.865, 0.07]), spareHome = { p: hip, q: Q().setFromEuler(new THREE.Euler(0.12, -0.25, -0.12)) }; group.add(spare);

  // a strap round her waist to the wall, once he has fastened it
  const sk = new Kit(), wa = (a, r = 1) => on('spine', [Math.cos(a) * 0.168 * r, -0.66, 0.105 + Math.sin(a) * 0.128 * r]).toArray(); sk.sleeve(Array.from({ length: 49 }, (_, i) => wa(i / 48 * 6.2832)), () => 0.006, P.cloth, blue, 12, 96); for (const s of [-1, 1]) { const a = wa(-Math.PI / 2 + s * 0.5, 1.02), b = [WHEEL.x + s * 0.30, -0.22, FACE + 0.02]; sk.tube([a, V(...a).lerp(V(...b), 0.5).add(V(0, -0.012, 0)).toArray(), b], 0.0055, P.cloth, blue, 12); sk.torus(b, 0.020, 0.004, P.metal, [1, 0, 0], null, 32); } const strap = sk.build('ines-strap'); strap.visible = false; group.add(strap);
  group.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && o.name !== 'mask-window') o.castShadow = o.receiveShadow = true; });
  const put = (o, h) => { o.position.copy(h.p); o.quaternion.copy(h.q); o.visible = true; }, reset = (taken) => { strap.visible = false; put(key, keyHome); put(spare, spareHome); if (taken) key.visible = spare.visible = false; }; reset();
  return { group, fig, key, spare, keyAt: keyHome.p, maskAt: spareHome.p, belt: V(...wa(0)), face: B.head.getWorldPosition(V()), materials: [M.skin, M.ines, M.shirt, M.trousers, M.socks], strap: () => { strap.visible = true; }, reset };
}
