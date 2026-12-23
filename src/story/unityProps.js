// Unity's story things: the ammonia valve and its frost, the intercom that is still recording, and the emergency masks.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { RNG } from '../core/rng.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), TAU = Math.PI * 2;
export const WHEEL = V(-9.15, 0.20, -0.80), WHEEL_R = 0.125, INTERCOM = V(-8.22, 0.30, -0.985), FACE = -0.985;
const FONT = '"Segoe UI", system-ui, sans-serif';
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { c, g: c.getContext('2d', { willReadFrequently: true }), t }; }

/** Frost as it grows on cold metal: feathers that branch and branch again, thick in the middle and thinning out. */
function frostMap(size, seed, { spread = 0.46, feathers = 260 } = {}) {
  const { g, t } = canvas(size, size), r = new RNG(seed), R = size / 2; g.lineCap = 'round';
  const fog = g.createRadialGradient(R, R, 0, R, R, R * 0.98); fog.addColorStop(0, 'rgba(255,255,255,0.80)'); fog.addColorStop(0.35, 'rgba(255,255,255,0.46)'); fog.addColorStop(0.7, 'rgba(255,255,255,0.10)'); fog.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = fog; g.fillRect(0, 0, size, size);
  const grow = (x, y, a, l, w, depth) => { const n = Math.max(3, Math.round(l / (size * 0.009))); for (let i = 0; i < n; i++) { const k = i / n, x2 = x + Math.cos(a) * l / n, y2 = y + Math.sin(a) * l / n, d = Math.hypot(x2 - R, y2 - R) / R; if (d > 0.97) return; g.strokeStyle = `rgba(255,255,255,${(0.75 * (1 - d) + 0.05) * (depth ? 0.8 : 1)})`; g.lineWidth = Math.max(0.5, w * (1 - k)); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); x = x2; y = y2; a += r.range(-0.07, 0.07); if (depth < 2 && i > 0) for (const s of [-1, 1]) if (r.next() < 0.8) grow(x, y, a + s * r.range(0.85, 1.12), l * 0.30 * (1 - k * 0.7), w * 0.55, depth + 1); } };
  for (let i = 0; i < feathers; i++) { const a = r.range(0, TAU), d = R * spread * Math.sqrt(r.next()); grow(R + Math.cos(a) * d, R + Math.sin(a) * d, a + r.range(-0.9, 0.9), size * r.range(0.07, 0.19), size * 0.0024, 0); }
  t.needsUpdate = true; return t;
}

/** An emergency breathing mask, made round the face (eyes at y = 0, looking along -Z). left: the time on its gauge. */
export function buildMask(mats, mk, left, bad) {
  const P = mats.props, k = new Kit(), g = new THREE.Group(), rubber = C(0.022, 0.023, 0.026), N = 48;
  const ring = (rx, ry, z, bow) => Array.from({ length: N + 1 }, (_, i) => { const a = i / N * TAU, x = Math.cos(a) * rx * (1 - 0.10 * Math.max(0, -Math.sin(a))), y = Math.sin(a) * ry - 0.012; return [x, y, z + bow * (x / rx) ** 2 + 0.010 * Math.max(0, y / ry)]; });
  k.tube(ring(0.0735, 0.0935, 0.018, 0.030), 0.0085, P.plastic, rubber, 18); k.tube(ring(0.0705, 0.0900, 0.008, 0.030), 0.0048, P.plastic, C(0.10, 0.105, 0.115), 14); // seal, and the frame that holds the window
  k.cyl([0, -0.078, -0.004], [0, -0.092, -0.046], 0.029, P.plastic, 48, C(0.60, 0.40, 0.03), 0.031); k.cyl([0, -0.092, -0.046], [0, -0.094, -0.052], 0.0325, P.plastic, 48, rubber); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; k.box([Math.cos(a) * 0.0315, -0.088 + Math.sin(a) * 0.030, -0.034], [0.003, 0.003, 0.024], P.plastic, [-0.3, 0, a], C(0.45, 0.29, 0.02)); } // filter, in warning yellow
  for (const s of [-1, 1]) { k.soft([s * 0.079, 0.040, 0.045], [0.010, 0.020, 0.016], P.plastic, 0.003, C(0.10, 0.105, 0.115)); k.soft([s * 0.077, -0.050, 0.047], [0.010, 0.018, 0.016], P.plastic, 0.003, C(0.10, 0.105, 0.115)); } // buckles
  const box = [0.062, -0.074, -0.004]; k.soft(box, [0.030, 0.030, 0.050], P.plastic, 0.005, C(0.06, 0.063, 0.07)); // the gauge, on the right cheek
  g.add(k.build('mask'));
  const dome = new THREE.SphereGeometry(1, 64, 40, 0, TAU, 0, Math.PI / 2); dome.rotateX(-Math.PI / 2); dome.scale(0.0700, 0.0890, 0.048); const p = dome.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (1 - 0.10 * Math.max(0, -y / 0.089)), y - 0.012, p.getZ(i) + 0.010 + 0.030 * (x / 0.07) ** 2 + 0.010 * Math.max(0, y / 0.089)); } dome.computeVertexNormals();
  const pane = new THREE.Mesh(dome, mk(new THREE.MeshPhysicalMaterial({ color: 0xe8f1f2, transparent: true, opacity: 0.07, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false }), { smudge: 0.5 })); pane.name = 'mask-window'; g.add(pane);
  const { g: c, t } = canvas(256, 160); c.fillStyle = '#050708'; c.fillRect(0, 0, 256, 160); c.fillStyle = bad ? '#ff4a30' : '#69e58f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 104px ${FONT}`; c.fillText(left, 128, 74); c.font = `600 24px ${FONT}`; c.fillText('MIN LEFT', 128, 138); const face = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.0262), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: C(0.9, 0.9, 0.9) })); face.position.set(box[0] + 0.0154, box[1], box[2]); face.rotation.y = Math.PI / 2; g.add(face);
  g.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && o !== pane) o.castShadow = o.receiveShadow = true; }); return g;
}

/** A key like Mei's, with a yellow head. The key's tip points along -Z. */
export function buildKey(mats, colour = C(0.75, 0.48, 0.03)) {
  const P = mats.props, k = new Kit(); k.box([0, 0, -0.034], [0.0025, 0.018, 0.030], P.metal); for (const z of [-0.026, -0.034, -0.042]) k.box([0, 0.0105, z], [0.0025, 0.004, 0.004], P.metal); k.cyl([0, 0, -0.019], [0, 0, -0.010], 0.0065, P.metal, 28); k.soft([0, 0, 0.006], [0.009, 0.036, 0.034], P.plastic, 0.004, colour); k.torus([0, 0, 0.027], 0.008, 0.0013, P.metal, [1, 0, 0], null, 28); const g = k.build('key'); g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}

export function buildUnityStory(mats) {
  const P = mats.props, root = new THREE.Group(), materials = []; root.name = 'unity-story';
  const mk = (m, opt) => { patchMaterial(m, { probes: true, detailStrength: 0.05, smudge: 0, ...opt }); materials.push(m); return m; };
  const steel = C(0.52, 0.54, 0.57), x = WHEEL.x, y = WHEEL.y, zp = -0.925;

  // ---- the ammonia line: a cabinet back, two pipes, flanges with bolts, the valve and its wheel
  { const k = new Kit(), pipe = (a, b, r = 0.026) => k.cyl(a, b, r, P.metal, 48, steel), flange = (py) => { for (const s of [-1, 1]) k.cyl([x, py + s * 0.002, zp], [x, py + s * 0.015, zp], 0.050, P.metal, 56); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, bx = x + Math.cos(a) * 0.040, bz = zp + Math.sin(a) * 0.040; k.cyl([bx, py - 0.023, bz], [bx, py + 0.023, bz], 0.0052, P.darkMetal, 6); k.cyl([bx, py - 0.026, bz], [bx, py + 0.026, bz], 0.0028, P.metal, 16); } };
    k.box([x, 0.02, FACE - 0.02], [0.66, 1.50, 0.04], P.white); k.box([x, 0.02, FACE + 0.001], [0.60, 1.44, 0.004], P.plastic, null, C(0.30, 0.31, 0.33)); for (const sx of [-0.285, 0.285]) for (const sy of [-0.70, -0.35, 0.02, 0.39, 0.74]) k.cyl([x + sx, sy, FACE], [x + sx, sy, FACE + 0.0065], 0.0075, P.metal, 24);
    pipe([x, 0.80, zp], [x, y + 0.085, zp]); pipe([x, y - 0.085, zp], [x, -0.80, zp]); flange(y + 0.10); flange(y - 0.10); flange(-0.36); flange(0.58);
    k.cyl([x, y - 0.085, zp], [x, y + 0.085, zp], 0.036, P.metal, 56, steel); k.sphere([x, y, zp], 0.052, P.metal, steel, 40); k.cyl([x, y, zp], [x, y, zp + 0.062], 0.030, P.metal, 48, steel, 0.026); k.cyl([x, y, zp + 0.060], [x, y, zp + 0.070], 0.037, P.metal, 6); k.cyl([x, y, zp + 0.065], [x, y, WHEEL.z + 0.004], 0.0085, P.metal, 32); // body, bonnet, stem
    k.torus([x, y, WHEEL.z], WHEEL_R, 0.0115, P.plastic, [0, 0, 1], C(0.50, 0.035, 0.02), 96); for (let i = 0; i < 4; i++) { const a = 0.42 + i * TAU / 4; k.tube([[x + Math.cos(a) * 0.014, y + Math.sin(a) * 0.014, WHEEL.z - 0.006], [x + Math.cos(a) * 0.07, y + Math.sin(a) * 0.07, WHEEL.z - 0.014], [x + Math.cos(a) * WHEEL_R, y + Math.sin(a) * WHEEL_R, WHEEL.z]], 0.0072, P.plastic, C(0.50, 0.035, 0.02), 14); } k.cyl([x, y, WHEEL.z - 0.014], [x, y, WHEEL.z + 0.010], 0.021, P.plastic, 40, C(0.50, 0.035, 0.02)); k.cyl([x, y, WHEEL.z + 0.009], [x, y, WHEEL.z + 0.017], 0.0105, P.metal, 6);
    for (const py of [0.40, -0.55]) { for (const s of [-1, 1]) k.box([x + s * 0.045, py, FACE + 0.012], [0.024, 0.030, 0.020], P.metal); k.torus([x, py, zp], 0.031, 0.0055, P.metal, [0, 1, 0], null, 48); }
    for (const [py, h] of [[0.70, 0.035], [-0.66, 0.035]]) k.cyl([x, py - h, zp], [x, py + h, zp], 0.0268, P.plastic, 48, C(0.66, 0.44, 0.03)); // yellow bands: ammonia
    k.tube([[x + 0.05, y + 0.02, zp], [x + 0.13, y + 0.04, zp - 0.02], [x + 0.17, y + 0.17, zp - 0.02], [x + 0.17, y + 0.26, FACE + 0.02]], 0.0045, P.metal, null, 14); k.cyl([x + 0.17, y + 0.27, FACE], [x + 0.17, y + 0.27, FACE + 0.030], 0.042, P.metal, 56); k.cyl([x + 0.17, y + 0.27, FACE + 0.030], [x + 0.17, y + 0.27, FACE + 0.031], 0.037, P.plastic, 48, C(0.75, 0.74, 0.70)); k.box([x + 0.162, y + 0.255, FACE + 0.0325], [0.003, 0.042, 0.001], P.plastic, [0, 0, -0.5], C(0.5, 0.03, 0.02)); k.torus([x + 0.17, y + 0.27, FACE + 0.031], 0.039, 0.0035, P.metal, [0, 0, 1], null, 48);
    root.add(k.build('valve')); }
  { const { g, t } = canvas(512, 256); g.fillStyle = '#c79a16'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#15130c'; g.fillRect(14, 14, 484, 6); g.fillRect(14, 236, 484, 6); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 78px ${FONT}`; g.fillText('AMMONIA', 256, 92); g.font = `600 46px ${FONT}`; g.fillText('SHUT  ↻', 256, 178); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), mk(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }))); m.position.set(x - 0.18, y + 0.30, FACE + 0.0045); m.receiveShadow = true; root.add(m); }

  // ---- frost: feathers on the wall, a crust of needles on the metal
  const frost = (w, h, px, py, z, seed, strength, opt) => { const map = frostMap(1024, seed, opt), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mk(new THREE.MeshPhysicalMaterial({ color: 0xdfe9f2, alphaMap: null, map, transparent: true, opacity: strength, roughness: 0.62, sheen: 0.6, sheenColor: C(0.6, 0.7, 0.85), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))); m.position.set(px, py, z); m.receiveShadow = true; m.name = 'frost'; root.add(m); };
  frost(1.15, 1.45, x, y - 0.18, FACE + 0.0055, 5, 0.95, { feathers: 420 }); frost(1.7, 1.9, x + 0.06, y - 0.15, FACE - 0.028, 9, 0.75, { spread: 0.7, feathers: 420 }); frost(0.9, 0.7, x + 0.45, y + 0.35, FACE - 0.024, 14, 0.55); frost(0.8, 0.8, x + 0.35, y - 0.65, FACE - 0.022, 17, 0.6);
  { const r = new RNG(41), n = 26000, g = new THREE.ConeGeometry(0.0006, 1, 4, 1); g.translate(0, 0.5, 0); const m = new THREE.InstancedMesh(g, mk(new THREE.MeshPhysicalMaterial({ color: 0xe6eff7, roughness: 0.35, specularIntensity: 1, sheen: 0.5, sheenColor: C(0.7, 0.8, 0.95) })), n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), p = V(), d = V();
    for (let i = 0; i < n; i++) { const k = r.next(), a = r.range(0, TAU); let len = r.range(0.0014, 0.0046);
      if (k < 0.62) { const h = r.next() < 0.7 ? y - 0.10 + r.range(-0.16, 0.14) * r.range(0.4, 1) : r.range(-0.60, 0.52), rad = Math.abs(h - y) < 0.085 ? 0.036 : 0.026; d.set(Math.cos(a), 0, Math.sin(a)); if (d.z < -0.55) d.z *= -1; p.set(x, h, zp).addScaledVector(d, rad); len *= 1.3 * Math.exp(-Math.abs(h - y + 0.08) * 2.2) + 0.35; }
      else if (k < 0.80) { d.set(Math.cos(a), r.range(-0.3, 1) > 0 ? 0.3 : -0.3, Math.abs(Math.sin(a))); p.set(x, y + (r.next() < 0.5 ? 0.10 : -0.10) + r.range(-0.014, 0.014), zp).addScaledVector(V(d.x, 0, d.z).normalize(), 0.050); }
      else { const b = r.range(0, TAU); d.set(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)); p.set(x + Math.cos(a) * WHEEL_R, y + Math.sin(a) * WHEEL_R, WHEEL.z).addScaledVector(d, 0.0112); len *= 0.55; }
      d.add(V(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).multiplyScalar(0.45)).normalize(); m.setMatrixAt(i, M.compose(p, q.setFromUnitVectors(up, d), V(r.range(0.7, 1.5), len, r.range(0.7, 1.5)))); }
    m.name = 'frost-needles'; m.frustumCulled = false; m.receiveShadow = true; root.add(m); }

  // under the needles, a white skin on the pipes and the lower half of the wheel
  { const { c, g, t } = canvas(1024, 1024), r = new RNG(77), im = g.createImageData(1024, 1024), cell = (u, v, n, s) => { const X = u * n, Y = v * n, i = Math.floor(X), j = Math.floor(Y), f = X - i, e = Y - j, h = (a, b) => { const q = Math.sin(((a + n) % n) * 127.1 + b * 311.7 + s) * 43758.5453; return q - Math.floor(q); }, S = (x) => x * x * (3 - 2 * x); return (h(i, j) * (1 - S(f)) + h(i + 1, j) * S(f)) * (1 - S(e)) + (h(i, j + 1) * (1 - S(f)) + h(i + 1, j + 1) * S(f)) * S(e); };
    for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) { const u = i / 1024, v = j / 1024, k = 0.5 * cell(u, v, 7, 1) + 0.28 * cell(u, v, 21, 2) + 0.14 * cell(u, v, 63, 3) + 0.20 * r.next(), up = Math.exp(-(((v - 0.50) / 0.30) ** 2)), a = Math.max(0, Math.min(1, (k * 0.75 + up * 0.95 - 0.70) * 3.2)), o = (j * 1024 + i) * 4; im.data[o] = 225 + 30 * r.next(); im.data[o + 1] = 235 + 20 * r.next(); im.data[o + 2] = 248; im.data[o + 3] = 255 * a * (0.72 + 0.28 * r.next()); } g.putImageData(im, 0, 0); t.wrapS = THREE.RepeatWrapping; void c;
    const m = mk(new THREE.MeshPhysicalMaterial({ color: 0xe4edf5, map: t, transparent: true, roughness: 0.75, bumpMap: t, bumpScale: 1.2, sheen: 0.5, sheenColor: C(0.6, 0.7, 0.85), depthWrite: false })), skin = (r0, h, py) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0, h, 72, 1, true), m); o.position.set(x, py, zp); o.name = 'frost-skin'; o.receiveShadow = true; root.add(o); };
    skin(0.0272, 1.50, y - 0.10); for (const fy of [y + 0.10, y - 0.10, -0.36]) skin(0.0508, 0.036, fy); skin(0.0372, 0.17, y); const w = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R, 0.0121, 20, 120), m); w.position.copy(WHEEL); w.name = 'frost-skin'; w.receiveShadow = true; root.add(w); }

  // ---- the intercom: a grille, a small screen that says how long it has been recording, and one lit button
  const I = INTERCOM, btn = new THREE.Group();
  { const k = new Kit(), dark = C(0.055, 0.058, 0.065); k.soft([I.x, I.y, I.z + 0.006], [0.36, 0.23, 0.046], P.plastic, 0.012, C(0.40, 0.40, 0.385)); k.box([I.x - 0.075, I.y + 0.045, I.z + 0.0285], [0.17, 0.092, 0.004], P.plastic, null, dark); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) k.cyl([I.x + 0.055 + i * 0.0125, I.y + 0.078 - j * 0.0125, I.z + 0.0288], [I.x + 0.055 + i * 0.0125, I.y + 0.078 - j * 0.0125, I.z + 0.0296], 0.0040, P.plastic, 16, C(0.006, 0.006, 0.007));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.cyl([I.x + sx * 0.163, I.y + sy * 0.098, I.z + 0.028], [I.x + sx * 0.163, I.y + sy * 0.098, I.z + 0.032], 0.0052, P.metal, 24); k.cyl([I.x + 0.105, I.y - 0.058, I.z + 0.028], [I.x + 0.105, I.y - 0.058, I.z + 0.036], 0.026, P.metal, 48); for (let i = 0; i < 3; i++) { k.soft([I.x - 0.13 + i * 0.055, I.y - 0.058, I.z + 0.031], [0.040, 0.026, 0.010], P.plastic, 0.004, dark); k.box([I.x - 0.13 + i * 0.055, I.y - 0.036, I.z + 0.0293], [0.026, 0.005, 0.001], P.plastic, null, C(0.7, 0.69, 0.64)); }
    k.tube([[I.x + 0.10, I.y - 0.11, I.z], [I.x + 0.11, I.y - 0.20, I.z + 0.015], [I.x + 0.07, I.y - 0.32, I.z - 0.01], [I.x + 0.09, I.y - 0.48, I.z - 0.03]], 0.0065, P.cable, C(0.05, 0.05, 0.055), 14); root.add(k.build('intercom')); }
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0205, 0.010, 48), new THREE.MeshBasicMaterial({ color: C(0.1, 0.03, 0.01), toneMapped: false })); lens.rotation.x = Math.PI / 2; btn.add(lens); btn.position.set(I.x + 0.105, I.y - 0.058, I.z + 0.040); root.add(btn);
  const sc = canvas(512, 256), screen = new THREE.Mesh(new THREE.PlaneGeometry(0.158, 0.079), new THREE.MeshBasicMaterial({ map: sc.t, toneMapped: false, color: C(0.8, 0.8, 0.8) })); screen.position.set(I.x - 0.075, I.y + 0.045, I.z + 0.0308); root.add(screen); let shown = '';
  const drawTape = (state, seconds) => { const s = Math.floor(seconds), time = [s / 3600, s / 60 % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':'), key = state + time; if (key === shown) return; shown = key; const g = sc.g; g.fillStyle = '#060a0b'; g.fillRect(0, 0, 512, 256); g.textBaseline = 'middle'; g.fillStyle = state === 'RECORDING' ? '#ff5a3c' : '#69e58f'; g.beginPath(); if (state === 'RECORDING') g.arc(52, 70, 15, 0, TAU); else { g.moveTo(40, 52); g.lineTo(70, 70); g.lineTo(40, 88); } g.fill(); g.font = `600 44px ${FONT}`; g.fillText(state, 88, 72); g.fillStyle = '#c7d6d8'; g.font = `600 92px ${FONT}`; g.fillText(time, 36, 172); sc.t.needsUpdate = true; };
  drawTape('RECORDING', 4326);

  root.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && !/frost/.test(o.name)) o.castShadow = o.receiveShadow = true; });
  return { root, materials, mk, lens, button: btn, drawTape };
}
