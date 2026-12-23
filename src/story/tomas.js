// Tomas, where Dev finds him: half into the only ready suit, his left hand stretched out for the glove that got away from him.
// And as Dev leaves him: strapped to the wall under a blanket.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { createFigure } from '../render/bodyMesh.js';
import { createChestUnit } from '../render/chestUnit.js';
import { frozen, thin } from '../render/hangingSuit.js';
import { patchMaterial } from '../render/materials.js';
import { createBodyMaterials } from '../game/body.js';
import { GRIPS, HAND_BASIS, poseFingers } from '../game/pose.js';
import { joint } from '../scene/skeleton.js';
import { Noise3 } from '../core/noise.js';
import { V, arm } from './mei.js';

const Q = () => new THREE.Quaternion(), J = (n) => V(...joint(n)), SIZE = 1.03, E = (x, y, z) => Q().setFromEuler(new THREE.Euler(x, y, z)), FACING = new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)); // he looks along -x, so his left is towards the hatch
export const GLOVE = V(-6.93, 0.06, 4.17), CHEST = V(-7.06, 0.30, 3.24);

/** The part of a skinned shape for which keep(x, y, z) of the resting body is true. */
function part(g, keep) { const o = new THREE.BufferGeometry(), P = g.attributes.aRest ?? g.attributes.position, I = g.index.array, idx = [], ok = (i) => keep(P.getX(i), P.getY(i), P.getZ(i)); for (const [k, v] of Object.entries(g.attributes)) o.setAttribute(k, v); for (let i = 0; i < I.length; i += 3) if (ok(I[i]) && ok(I[i + 1]) && ok(I[i + 2])) idx.push(I[i], I[i + 1], I[i + 2]); o.setIndex(idx); return o; }

function socket(P) { // a T-handled driver with a deep six-sided socket
  const g = new THREE.Group(), k = new Kit(), red = new THREE.Color(0.55, 0.06, 0.04);
  k.cyl([0, -0.055, 0], [0, 0.055, 0], 0.0125, P.plastic, 28, red); for (const y of [-0.055, 0.055]) k.sphere([0, y, 0], 0.0125, P.plastic, red, 24); for (let i = -3; i <= 3; i++) k.torus([0, i * 0.013, 0], 0.0126, 0.0013, P.plastic, [0, 1, 0], new THREE.Color(0.03, 0.03, 0.03), 32);
  k.cyl([0, 0, 0], [0, 0, -0.105], 0.0065, P.metal, 24); k.cyl([0, 0, -0.085], [0, 0, -0.100], 0.0125, P.metal, 36, null, 0.0095); k.cyl([0, 0, -0.100], [0, 0, -0.150], 0.0140, P.metal, 40); k.cyl([0, 0, -0.1495], [0, 0, -0.1504], 0.0098, P.glassDark, 6); k.torus([0, 0, -0.108], 0.0141, 0.0011, P.darkMetal, [0, 0, 1], null, 40); k.torus([0, 0.072, 0], 0.0075, 0.0018, P.metal, [0, 0, 1], null, 28);
  g.add(k.build('socket')); return g;
}
/** The snap hook on the end of a short line: a long D of metal with a sprung gate. */
export function lineHook(P) {
  const g = new THREE.Group(), k = new Kit(), pts = []; for (let i = 0; i <= 36; i++) { const a = -0.45 + i / 36 * (Math.PI * 2 - 0.75), x = Math.cos(a), y = Math.sin(a); pts.push([0.023 * Math.sign(x) * Math.abs(x) ** 0.75, 0.046 * Math.sign(y) * Math.abs(y) ** 0.85, 0]); }
  k.tube(pts, 0.0052, P.metal, null, 18); k.cyl(pts[0], pts.at(-1), 0.0040, P.metal, 18); k.soft([0.0245, 0.006, 0], [0.010, 0.034, 0.013], P.plastic, 0.004, new THREE.Color(0.72, 0.50, 0.04)); k.cyl([0, -0.047, 0], [0, -0.072, 0], 0.0085, P.metal, 28); k.torus([0, -0.080, 0], 0.0105, 0.0030, P.metal, [0, 0, 1], null, 32); k.soft([0, -0.105, 0], [0.024, 0.040, 0.0065], P.cloth, 0.003, new THREE.Color(0.62, 0.42, 0.05));
  g.add(k.build('line-hook')); return g;
}

export function createTomas(body, suit, crew, mats) {
  const P = mats.props, M = createBodyMaterials(patchMaterial), dry = { value: 0 }, face = createBodyMaterials(patchMaterial).skin; M.skin.userData.wet = face.userData.wet = dry; face.userData.kind = 'face'; for (const m of [M.skin, face]) m.color.set(0xb99a8b);
  const wrist = joint('handL'), along = (x, y) => -(x - wrist[0]) * Math.SQRT1_2 - (y - wrist[1]) * Math.SQRT1_2; // along the left arm, 0 at the wrist
  const right = part(suit.gloves, (x) => x > 0), left = part(suit.gloves, (x) => x < 0), hand = part(body.skin, (x, y) => x < -0.1 && along(x, y) > -0.10), stuff = thin(suit.suit, 0.0034); { const R = stuff.attributes.aRest, T = stuff.attributes.aTint; for (let i = 0; i < R.count; i++) if (R.getY(i) > -0.25) T.array[i * 4 + 3] = 0; } // the ring below is a model of its own
  const group = new THREE.Group(); group.name = 'tomas-group'; const place = (root, x, y, z) => { root.quaternion.setFromRotationMatrix(FACING); root.scale.setScalar(SIZE); root.position.set(x, y, z); root.updateMatrixWorld(true); };

  // ---- reaching
  const fig = createFigure({ suit: stuff, gloves: thin(right, 0.0018), skin: hand, tomas: crew.tomas }, { suit: M.suit, gloves: M.gloves, skin: M.skin, tomas: face }), B = fig.bone; fig.root.name = 'tomas'; place(fig.root, -6.78, 0.83, 3.22);
  B.neck.quaternion.copy(E(-0.20, 0.34, -0.10)); B.head.quaternion.copy(E(-0.22, 0.30, -0.12)); // his face still turned to the glove
  B.thighR.quaternion.copy(E(0.24, 0, 0.05)); B.shinR.quaternion.copy(E(-0.42, 0, 0)); B.footR.quaternion.copy(E(-0.10, 0, 0)); B.thighL.quaternion.copy(E(0.12, 0, -0.06)); B.shinL.quaternion.copy(E(-0.26, 0, 0)); B.footL.quaternion.copy(E(-0.12, 0, 0)); fig.root.updateMatrixWorld(true);
  // the open neck: a bearing ring with latches on a padded collar, the helmet still on its hook
  { const k = new Kit(), W = new THREE.Color(0.74, 0.74, 0.73), PI = Math.PI, g = new THREE.TorusGeometry(1, 0.030, 24, 160).rotateX(PI / 2), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), l = Math.hypot(q.getX(i), q.getZ(i)) - 1, pad = 1 - 0.16 * Math.abs(Math.cos(a * 8)) ** 14 + 0.03 * Math.sin(a * 37); q.setXYZ(i, Math.cos(a) * (0.178 + l * pad * 1.3), q.getY(i) * pad * 1.35, Math.sin(a) * (0.158 + l * pad * 1.3)); } g.computeVertexNormals(); k.add(g, P.cloth, new THREE.Matrix4().makeTranslation(0, -0.022, 0.004), W);
    k.add(new THREE.LatheGeometry([[0.122, -0.055], [0.122, 0.010], [0.126, 0.014], [0.140, 0.014], [0.143, 0.010], [0.143, -0.004], [0.150, -0.008], [0.150, -0.050]].map((p) => new THREE.Vector2(...p)), 96), P.metal); k.torus([0, 0.012, 0], 0.133, 0.0022, P.rubber, [0, 1, 0], null, 80); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.6; k.box([Math.cos(a) * 0.150, 0.0, Math.sin(a) * 0.150], [0.026, 0.014, 0.012], P.metal, [0, -a + PI / 2, 0]); }
    k.add(new THREE.CylinderGeometry(0.121, 0.100, 0.05, 64, 1, true).translate(0, -0.03, 0), P.rubber); k.add(new THREE.RingGeometry(0.045, 0.118, 64).rotateX(-PI / 2).translate(0, -0.045, 0), P.rubber); const c = k.build('neck-ring'), J = joint('chest'); c.position.set(-J[0], -0.196 - J[1], 0.086 - J[2]); B.chest.add(c); }
  const local = (p) => fig.root.worldToLocal(p.clone()), turn = (d) => d.clone().applyQuaternion(fig.root.quaternion.clone().invert());
  arm(fig, 'L', local(V(-6.95, 0.20, 3.78)), V(-0.3, -1, 0.3), turn(V(-0.35, 0.92, 0.18)).normalize(), turn(V(0.06, -0.28, 1)).normalize()); poseFingers(fig, 'L', { index: [0.02, 0.16, 0.10], middle: [0.06, 0.22, 0.14], ring: [0.16, 0.30, 0.18], pinky: [0.22, 0.34, 0.20], thumb: [-0.05, 0.12, 0.10] });
  arm(fig, 'R', V(0.27, -0.70, -0.20), V(0.6, -1, 0.3), V(0.7, 0.3, -0.6).normalize(), V(-0.25, -0.55, -0.8).normalize()); poseFingers(fig, 'R', GRIPS.relaxed.curl); createChestUnit(B.chest, M.unitIn, null).set({ power: 0.97, oxygen: 1, minutes: 390 }); fig.root.updateMatrixWorld(true); group.add(fig.root);

  // ---- the glove, adrift
  const g0 = createFigure({}, {}); poseFingers(g0, 'L', { index: [0.20, 0.30, 0.18], middle: [0.26, 0.34, 0.2], ring: [0.32, 0.38, 0.22], pinky: [0.36, 0.40, 0.24], thumb: [0.05, 0.15, 0.12] }); g0.root.updateMatrixWorld(true); const loose = frozen(thin(left, 0.0016), g0.skeleton); loose.translate(-wrist[0], -wrist[1], -wrist[2]);
  const glove = new THREE.Group(), gm = new THREE.Mesh(loose, M.gloves); glove.name = 'glove'; gm.quaternion.copy(HAND_BASIS.L).invert(); gm.scale.setScalar(SIZE); glove.add(gm); group.add(glove); // now fingers -Z, back +Y

  // ---- two tools clipped to his chest unit
  const tools = { socket: socket(P), hook: lineHook(P) }, home = { socket: { p: CHEST.clone().add(V(-0.05, -0.10, 0.095)), q: E(0.15, 0.5, 0.12) }, hook: { p: CHEST.clone().add(V(-0.05, -0.05, -0.09)), q: E(0.1, Math.PI / 2, -0.15) } }; for (const o of Object.values(tools)) group.add(o);

  // ---- afterwards: in his own clothes, a blanket to the chin and two straps
  const rest = new THREE.Group(), f2 = createFigure({ socks: thin(body.socks, 0.003), tomas: crew.tomas }, { socks: M.socks, tomas: face }); place(f2.root, -6.66, 0.83, 3.22); f2.bone.neck.quaternion.copy(E(-0.10, 0, 0)); f2.bone.head.quaternion.copy(E(-0.08, 0.06, 0.03)); for (const [s, e] of [['R', 1], ['L', -1]]) f2.bone['foot' + s].quaternion.copy(E(-0.5, 0, 0.04 * e)); rest.add(f2.root);
  { const nz = new Noise3(515), U = 150, W = 190, pos = [], uv = [], idx = [], k = new Kit(), sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, tight = (y) => Math.exp(-(((y + 0.62) / 0.045) ** 2)) + Math.exp(-(((y + 1.16) / 0.045) ** 2));
    const at = (u, v, lift = 0) => { const a = u * 1.95, y = -0.185 - 1.36 * v, sh = sm(0, 0.13, v), leg = sm(0.45, 0.95, v), rx = (0.110 + 0.135 * sh) * (1 - 0.27 * leg), rz = (0.112 + 0.050 * sh + 0.035 * Math.exp(-(((y + 0.80) / 0.13) ** 2))) * (1 - 0.18 * leg), t = tight(y), fold = (x) => { const w = 0.5 + 0.5 * Math.sin(x); return w * w * (1.6 - 0.6 * w); }, pull = Math.min(Math.abs(y + 0.62), Math.abs(y + 1.16)), wave = 0.022 * nz.noise(u * 2.6, y * 1.8, 1) + 0.024 * (fold(u * 15 + 6 * nz.noise(u * 1.6, y * 1.3, 4)) - 0.4) * (0.35 + 0.65 * v) + 0.010 * (fold(u * 34 + y * 9 * Math.sign(u) + 4 * nz.noise(u * 3, y * 4, 6)) - 0.4) * Math.exp(-pull * 9) + 0.0050 * nz.noise(u * 12, y * 10, 8), r = wave * (1 - 0.75 * t) - 0.012 * t + lift; return V(Math.sin(a) * (rx + r), y - 0.02 * Math.cos(a) * (1 - sh), 0.095 - Math.cos(a) * (rz + r)); };
    for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) { const u = i / U * 2 - 1, v = j / W, hem = Math.max(sm(0.985, 1, v), 1 - sm(0, 0.016, v)); pos.push(...at(u, v, 0.007 - 0.007 * hem).toArray()); uv.push(u * 2, v * 3); if (i < U && j < W) { const a = j * (U + 1) + i; idx.push(a, a + 1, a + U + 1, a + 1, a + U + 2, a + U + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); { const c = []; for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) { const v = j / W, band = (v > 0.045 && v < 0.062) || (v > 0.072 && v < 0.080) || (v > 0.938 && v < 0.955), n = 0.94 + 0.06 * nz.noise(i * 0.9, j * 0.9, 3); c.push(...(band ? [0.22, 0.27, 0.36] : [1, 1, 1]).map((x) => x * n)); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
    g.setIndex(idx); g.computeVertexNormals();
    const wool = new THREE.MeshPhysicalMaterial({ color: 0x8d99a2, vertexColors: true, roughness: 0.95, sheen: 0.7, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.20, 0.23, 0.26), side: THREE.DoubleSide }); patchMaterial(wool, { probes: true, detailStrength: 0.35, smudge: 0 }); M.wool = wool; const b = new THREE.Mesh(g, wool); b.name = 'blanket'; f2.root.add(b);
    for (const y of [-0.62, -1.16]) { const v = (-0.185 - y) / 1.36, line = Array.from({ length: 61 }, (_, i) => at((i / 30 - 1) * 1.02, v, 0.010)); for (const d of [-0.012, 0, 0.012]) k.tube(line.map((p) => [p.x, p.y + d, p.z]), 0.0066, P.cloth, new THREE.Color(0.05, 0.10, 0.24), 10); const c = at(0.10, v, 0.018); k.soft(c.toArray(), [0.052, 0.040, 0.010], P.metal, 0.004); k.box([c.x, c.y, c.z - 0.0055], [0.030, 0.018, 0.002], P.darkMetal); }
    f2.root.add(k.build('blanket-straps')); }
  rest.visible = false; group.add(rest);

  group.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = o.receiveShadow = true; });
  const materials = [M.suit, M.skin, face, M.socks, M.wool, ...['metal', 'dark', 'red'].map((k) => M.unitIn[k])];
  const api = { group, rest, fig, glove, tools, home, materials, headAt: B.head.getWorldPosition(V()), handAt: V(-6.95, 0.17, 3.95),
    /** The glove turns over slowly where it is, just out of his reach. */
    drift(t) { glove.position.copy(GLOVE).add(V(0.010 * Math.sin(t * 0.31), 0.012 * Math.sin(t * 0.23 + 1), 0.006 * Math.sin(t * 0.19 + 2))); glove.quaternion.setFromEuler(new THREE.Euler(-0.10 + 0.10 * Math.sin(t * 0.21), Math.PI + 0.12 * Math.sin(t * 0.17 + 1), 0.30 + 0.16 * Math.sin(t * 0.13), 'YXZ')); },
    /** state: tools already taken; laid: the suit is Dev's now. */
    set({ taken = [], laid = false }) { fig.root.visible = !laid; glove.visible = !laid; rest.visible = laid; for (const [n, o] of Object.entries(tools)) { o.visible = !laid && !taken.includes(n); o.position.copy(home[n].p); o.quaternion.copy(home[n].q); } } };
  api.drift(0); api.set({}); return api;
}
