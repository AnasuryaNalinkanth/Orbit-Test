// The spacesuits on their mounts in the airlock: the same sculpted suit the player wears, thinned out, posed once
// with slack limbs and drawn as a still object, plus the helmet the wearer never sees from outside.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { createFigure } from './bodyMesh.js';
import { createChestUnit } from './chestUnit.js';
import { GRIPS, HAND_BASIS, poseFingers } from '../game/pose.js';
import { joint } from '../scene/skeleton.js';

const DEPTH = 0.30, HEIGHT = 0.80; // where the figure's origin sits in the mount's frame

/** Merge vertices that share a small cell: far fewer triangles, same smooth shading. */
export function thin(g, cell) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, T = g.attributes.aTint.array, I = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, src = g.index.array;
  const n = P.length / 3, to = new Uint32Array(n), first = [], cells = new Map(), sum = [];
  for (let i = 0; i < n; i++) {
    if (T[i * 4 + 3] > 20) { to[i] = first.length; first.push(i); sum.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 4], N[i * 4 + 1], N[i * 4 + 2], T[i * 4], T[i * 4 + 1], T[i * 4 + 2], T[i * 4 + 3], 1); continue; } // rubber and metal keep their crisp edges
    const key = (Math.floor(P[i * 3] / cell) + 2048) * 16777216 + (Math.floor(P[i * 3 + 1] / cell) + 2048) * 4096 + Math.floor(P[i * 3 + 2] / cell) + 2048;
    let c = cells.get(key); if (c === undefined) { cells.set(key, c = first.length); first.push(i); sum.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); }
    to[i] = c; const o = c * 11; for (let k = 0; k < 3; k++) { sum[o + k] += P[i * 3 + k]; sum[o + 3 + k] += N[i * 4 + k]; } for (let k = 0; k < 4; k++) sum[o + 6 + k] += T[i * 4 + k]; sum[o + 10]++;
  }
  const m = first.length, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), tint = new Uint8Array(m * 4), si = new Uint8Array(m * 4), sw = new Uint8Array(m * 4), idx = [], e = [0, 0, 0], f = [0, 0, 0], h = [0, 0, 0];
  for (let c = 0; c < m; c++) {
    const o = c * 11, q = sum[o + 10], l = Math.hypot(sum[o + 3], sum[o + 4], sum[o + 5]) || 1;
    for (let k = 0; k < 3; k++) { pos[c * 3 + k] = sum[o + k] / q; nor[c * 3 + k] = sum[o + 3 + k] / l; }
    for (let k = 0; k < 4; k++) { tint[c * 4 + k] = sum[o + 6 + k] / q; si[c * 4 + k] = I[first[c] * 4 + k]; sw[c * 4 + k] = W[first[c] * 4 + k]; }
  }
  for (let i = 0; i < src.length; i += 3) { const a = to[src[i]], b = to[src[i + 1]], c = to[src[i + 2]]; if (a === b || b === c || a === c) continue;
    for (let k = 0; k < 3; k++) { e[k] = pos[b * 3 + k] - pos[a * 3 + k]; f[k] = pos[c * 3 + k] - pos[a * 3 + k]; h[k] = nor[a * 3 + k] + nor[b * 3 + k] + nor[c * 3 + k]; }
    const facing = (e[1] * f[2] - e[2] * f[1]) * h[0] + (e[2] * f[0] - e[0] * f[2]) * h[1] + (e[0] * f[1] - e[1] * f[0]) * h[2];
    if (facing < 0) idx.push(a, c, b); else idx.push(a, b, c); // merging can fold a sliver over: turn it back
  }
  const out = new THREE.BufferGeometry(), set = (name, a, s, norm) => out.setAttribute(name, new THREE.BufferAttribute(a, s, norm));
  set('position', pos, 3); set('normal', nor, 3); set('aRest', pos.slice(), 3); set('aTint', tint, 4, true); set('uv', new Float32Array(m * 2), 2); set('skinIndex', si, 4); set('skinWeight', sw, 4, true);
  out.setIndex(idx); return out;
}

/** Bend a skinned geometry with the figure's present pose and return a plain one. */
export function frozen(g, skeleton) {
  const P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3();
  const M = skeleton.bones.map((o, i) => new THREE.Matrix4().multiplyMatrices(o.matrixWorld, skeleton.boneInverses[i]));
  for (let i = 0; i < P.count; i++) {
    a.set(0, 0, 0); b.set(0, 0, 0); let total = 0;
    for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (!w) continue; const m = M[I.getComponent(i, k)]; total += w; a.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(m), w); b.addScaledVector(t.fromBufferAttribute(N, i).transformDirection(m), w); }
    a.divideScalar(total || 1); b.normalize(); P.setXYZ(i, a.x, a.y, a.z); N.setXYZ(i, b.x, b.y, b.z);
  }
  g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.computeBoundingSphere(); return g;
}

/** Red identification bands on the upper arms and thighs. */
function banded(g) {
  const c = g.clone(), R = c.attributes.aRest, T = c.attributes.aTint, S = joint('upperR');
  for (let i = 0; i < R.count; i++) {
    const x = Math.abs(R.getX(i)), y = R.getY(i), arm = (x - S[0] - (y - S[1])) * Math.SQRT1_2;
    if ((arm > 0.150 && arm < 0.205 && x > 0.2 && y > -0.62) || (y < -1.055 && y > -1.125)) { const k = [0.80, 0.10, 0.085]; for (let j = 0; j < 3; j++) T.array[i * 4 + j] *= Math.sqrt(k[j]); }
  }
  return c;
}

/** Helmet: shell, gold visor under a peaked cover, side blinkers, lamps and camera, bearing ring. Centre at the origin, facing -Z. */
function helmet(P) {
  const k = new Kit(), W = new THREE.Color(0.74, 0.74, 0.73), G = new THREE.Color(0.16, 0.165, 0.175), PI = Math.PI;
  // a sphere's front in three.js is at phi = 3π/2 for -Z
  const shell = (r, phi0, phi, th0, th, mat, s, col) => k.add(new THREE.SphereGeometry(r, 72, 48, phi0, phi, th0, th), mat, new THREE.Matrix4().makeScale(...s), col);
  shell(0.158, 0, PI * 2, 0, PI * 0.86, P.plastic, [1, 1.08, 1.04], W);
  shell(0.166, PI * 1.12, PI * 0.76, PI * 0.27, PI * 0.42, P.visor, [1, 1.06, 1.08]);
  // cover: padded cloth over the crown, back and sides, with a thick rolled edge round the visor
  shell(0.183, 0, PI * 2, 0, PI * 0.27, P.cloth, [1, 1.05, 1.05], W);
  shell(0.183, PI * 1.9, PI * 1.2, PI * 0.26, PI * 0.5, P.cloth, [1, 1.05, 1.05], W);
  const rim = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * PI * 2, x = Math.cos(t), y = Math.sin(t), px = 0.158 * Math.sign(x) * Math.pow(Math.abs(x), 0.6), py = 0.012 + (y > 0 ? 0.112 : 0.106) * Math.sign(y) * Math.pow(Math.abs(y), 0.6); rim.push([px, py, -1.08 * Math.sqrt(Math.max(0.0002, 0.181 ** 2 - px * px - (py / 1.05) ** 2))]); }
  k.tube(rim, 0.0085, P.plastic, W, 14);
  for (const s of [-1, 1]) {
    k.soft([s * 0.196, 0.085, -0.03], [0.05, 0.085, 0.125], P.plastic, 0.016, W);                   // lamp pods
    for (const y of [0.064, 0.104]) { k.cyl([s * 0.196, y, -0.088], [s * 0.196, y, -0.100], 0.0165, P.metal, 28, null, 0.0185); k.cyl([s * 0.196, y, -0.0975], [s * 0.196, y, -0.0985], 0.0145, P.glassDark, 24); }
    k.cyl([s * 0.176, -0.03, -0.02], [s * 0.192, -0.03, -0.02], 0.021, P.metal, 28); k.box([s * 0.194, -0.03, -0.02], [0.003, 0.008, 0.03], P.plastic, [0.5, 0, 0], G); // visor pivots
  }
  k.soft([0.135, 0.165, -0.02], [0.045, 0.04, 0.09], P.plastic, 0.012, W); k.cyl([0.135, 0.165, -0.064], [0.135, 0.165, -0.076], 0.012, P.metal, 24); k.cyl([0.135, 0.165, -0.0745], [0.135, 0.165, -0.0765], 0.009, P.glassDark, 24); // camera
  // padded cloth collar that covers the neck joint, stitched in segments
  { const g = new THREE.TorusGeometry(1, 0.030, 24, 160).rotateX(PI / 2), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), l = Math.hypot(q.getX(i), q.getZ(i)) - 1, pad = 1 - 0.16 * Math.pow(Math.abs(Math.cos(a * 8)), 14) + 0.03 * Math.sin(a * 37), x = Math.cos(a), z = Math.sin(a); q.setXYZ(i, x * (0.192 + l * pad * 1.25), q.getY(i) * pad * 1.15, z * (0.166 + l * pad * 1.25)); } g.computeVertexNormals(); k.add(g, P.cloth, new THREE.Matrix4().makeTranslation(0, -0.158, 0.012), W); }
  k.cyl([0, -0.160, 0.0], [0, -0.140, 0.0], 0.140, P.metal, 64); k.torus([0, -0.139, 0], 0.139, 0.0055, P.metal, [0, 1, 0]); // bearing
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.6; k.box([Math.cos(a) * 0.143, -0.150, Math.sin(a) * 0.143], [0.024, 0.012, 0.012], P.metal, [0, -a + PI / 2, 0]); } // latches
  return k.build('helmet');
}

/** Rubber gloves drifting from the glovebox ports: the sculpted hands, thickened. p is the glovebox prop. */
export function createPortGloves(p, skin, material) {
  const fig = createFigure({}, {}), f = new THREE.Vector3(...p.facing).normalize(), y = new THREE.Vector3(0, 1, 0), room = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, f), y, f).setPosition(new THREE.Vector3(...p.p)), out = new THREE.Group();
  for (const s of ['R', 'L']) { poseFingers(fig, s, GRIPS.relaxed.curl); } fig.root.updateMatrixWorld(true);
  const all = frozen(thin(skin, 0.0032), fig.skeleton), P = all.attributes.position, N = all.attributes.normal, R = all.attributes.aRest;
  for (const [s, e] of [['R', 1], ['L', -1]]) {
    const w = joint('hand' + s), idx = [], keep = (i) => (R.getX(i) - w[0]) * e * Math.SQRT1_2 - (R.getY(i) - w[1]) * Math.SQRT1_2 > -0.035 && R.getX(i) * e > 0, ix = all.index.array;
    for (let i = 0; i < ix.length; i += 3) if (keep(ix[i]) && keep(ix[i + 1]) && keep(ix[i + 2])) idx.push(ix[i], ix[i + 1], ix[i + 2]);
    const g = new THREE.BufferGeometry(), pos = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = P.getComponent(i, k) - w[k] + N.getComponent(i, k) * (0.0032 + 0.0008 * Math.sin(P.getX(i) * 260 + P.getZ(i) * 190));
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', N.clone()); g.setAttribute('uv', all.attributes.uv); g.setIndex(idx);
    // on the wall the wearer's right hand is on the right as you face it: x is mirrored in this frame. Fingers into the room, knuckles up
    const z = new THREE.Vector3(-e * 0.10, 0.10, -1).normalize(), up = new THREE.Vector3(e * 0.35, 1, 0.1), x = new THREE.Vector3().crossVectors(up, z).normalize(), to = new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(HAND_BASIS[s].clone().invert()));
    const m = new THREE.Mesh(g, material); m.applyMatrix4(room.clone().multiply(new THREE.Matrix4().makeTranslation(-e * 0.22, -0.137, 0.392)).multiply(to)); m.castShadow = m.receiveShadow = true; m.name = 'port-glove'; out.add(m);
  }
  return out;
}

export function createHangingSuits(mounts, parts, bodyMats, P) {
  const fig = createFigure({}, {}), B = fig.bone, E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  // slack in weightlessness: arms drift forward and a little out, knees give
  for (const [s, e] of [['R', 1], ['L', -1]]) {
    B['upper' + s].quaternion.copy(E(0.34, 0, 0)).multiply(E(0, 0, -0.46 * e)); B['fore' + s].quaternion.copy(E(0.62, 0, -0.12 * e));
    B['twist' + s].quaternion.setFromAxisAngle(new THREE.Vector3(e * Math.SQRT1_2, -Math.SQRT1_2, 0), -0.85 * e); // palms towards the thighs
    B['thigh' + s].quaternion.copy(E(0.10, 0, 0.03 * e)); B['shin' + s].quaternion.copy(E(-0.24, 0, 0)); B['foot' + s].quaternion.copy(E(-0.12, 0, 0));
    poseFingers(fig, s, GRIPS.relaxed.curl);
  }
  fig.root.updateMatrixWorld(true);
  const cells = { suit: 0.0052, gloves: 0.0022 }, still = Object.fromEntries(Object.entries(cells).map(([n, c]) => [n, frozen(thin(parts[n], c), fig.skeleton)]));
  { const R = still.suit.attributes.aRest, T = still.suit.attributes.aTint; for (let i = 0; i < R.count; i++) if (R.getY(i) > -0.25) T.array[i * 4 + 3] = 0; } // the collar hides the neck ring: no bare metal on the shoulders
  const suits = mounts.map((p, i) => {
    const g = new THREE.Group(), f = new THREE.Vector3(...p.facing).normalize(), y = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3().crossVectors(y, f);
    g.name = p.id; g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x.clone().negate(), y, f.clone().negate())); // the figure looks along its -Z
    g.position.set(...p.p).addScaledVector(f, DEPTH).addScaledVector(y, HEIGHT);
    for (const n of Object.keys(still)) { const m = new THREE.Mesh(i === 0 && n === 'suit' ? banded(still[n]) : still[n], bodyMats[n]); m.name = p.id + ':' + n; m.castShadow = m.receiveShadow = true; g.add(m); }
    const chest = new THREE.Object3D(); chest.position.set(...joint('chest')); g.add(chest); createChestUnit(chest, bodyMats.unitIn, null).set({ power: i ? 0.97 : 1 });
    const h = helmet(P); h.position.set(0, -0.045, 0.08); g.add(h);
    return g;
  });
  const near = suits.map((g) => g.position.clone()), shown = suits.map(() => true);
  return { suits, /** Take a suit off its mount or hang it back. */ hang(i, on) { shown[i] = on; }, update(eye) { suits.forEach((g, i) => { g.visible = shown[i] && near[i].distanceTo(eye) < 8; }); }, triangles: Object.values(still).reduce((n, g) => n + g.index.count / 3, 0) };
}
