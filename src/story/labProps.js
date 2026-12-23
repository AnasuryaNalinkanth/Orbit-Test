// The Lab's story things: a wall clock on an arm, Dev's watch, and the ring's control panel with its two locks.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { HAND_REST } from '../scene/skeleton.js';

const V = (...a) => new THREE.Vector3(...a), C = (r, g, b) => new THREE.Color(r, g, b), TAU = Math.PI * 2;
export const CLOCK = V(2.3, 0.36, 0.72), PANEL_AT = V(-2.45, 0.12, -0.985), LOCKS = { left: V(-3.45, 0.12, -0.9), right: V(-1.45, 0.12, -0.9) };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { c, ctx: c.getContext('2d', { willReadFrequently: true }), t }; }
/** A dial: ticks and numbers, no name on it. */
function dial(size, { back, ink, numbers, minutes }) {
  const { ctx: g, t } = canvas(size, size), R = size / 2; g.fillStyle = back; g.fillRect(0, 0, size, size); g.translate(R, R); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 60; i++) { g.save(); g.rotate(i / 60 * TAU); const big = i % 5 === 0; g.fillRect(-R * (big ? 0.018 : 0.006), -R * 0.93, R * (big ? 0.036 : 0.012), R * (big ? 0.12 : 0.06)); g.restore(); }
  g.font = `600 ${R * 0.24}px "Segoe UI", system-ui, sans-serif`; if (numbers) for (let i = 1; i <= 12; i++) g.fillText(String(i), Math.sin(i / 12 * TAU) * R * 0.68, -Math.cos(i / 12 * TAU) * R * 0.68);
  if (minutes) { g.font = `600 ${R * 0.13}px "Segoe UI", system-ui, sans-serif`; g.fillText('UTC', 0, R * 0.32); } return t;
}
/** Three hands that turn about +Z. set(seconds since midnight, sweeping). */
function hands(r, ink, second) {
  const g = new THREE.Group(), mk = (w, l, tail, z, m) => { const s = new THREE.Shape(); s.moveTo(-w, -tail); s.lineTo(w, -tail); s.lineTo(w * 0.55, l); s.lineTo(-w * 0.55, l); s.closePath(); const o = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: r * 0.012, bevelEnabled: false }), m); o.position.z = z; g.add(o); return o; };
  const h = mk(r * 0.045, r * 0.5, r * 0.12, r * 0.03, ink), m = mk(r * 0.032, r * 0.8, r * 0.14, r * 0.06, ink), s = mk(r * 0.011, r * 0.86, r * 0.22, r * 0.09, second);
  return { group: g, set: (t) => { h.rotation.z = -t / 43200 * TAU; m.rotation.z = -t / 3600 * TAU; s.rotation.z = -t / 60 * TAU; } };
}

/** The ring's screen in chapter 6: what its two clocks say, the two keys, and how long until the next pass. */
function ringScreen({ g, t, add }) {
  let told = null, small = null; // the racing digits have a small picture of their own: redrawing the whole screen ten times a second costs frames
  const clock = (text) => { if (!small) { small = canvas(256, 64); add(small.t); } if (text === told) return; told = text; const c = small.ctx; c.fillStyle = '#101a20'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#ff9d3c'; c.textBaseline = 'middle'; c.font = '700 46px "Segoe UI", system-ui, sans-serif'; c.fillText(text, 4, 34); small.t.needsUpdate = true; };
  let shown = ''; const F = (px, w = 500) => `${w} ${px}px "Segoe UI", system-ui, sans-serif`, mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return ({ key, stopped, hot = false, left }) => { clock(mm(Math.ceil(left))); const face = key + stopped + hot; if (face === shown) return; shown = face; const cell = (x, name, state, on) => { const col = on ? '#5fe08a' : '#ff9d3c'; g.fillStyle = '#101a20'; g.fillRect(x, 392, 304, 100); g.fillStyle = col; g.fillRect(x, 392, 8, 100); g.fillStyle = '#c7d6d8'; g.font = F(28, 600); g.fillText(name, x + 26, 416); g.fillStyle = col; g.font = F(42, 700); g.fillText(state, x + 26, 460); };
    g.fillStyle = '#070b0e'; g.fillRect(0, 0, 1024, 512); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#c7d6d8'; g.font = F(44, 600); g.fillText('MERIDIAN RING', 44, 54); g.textAlign = 'right'; g.fillStyle = stopped ? '#7f9599' : '#ff9d3c'; g.fillText(stopped ? 'STOPPED' : 'RUNNING', 980, 54); g.textAlign = 'left'; g.fillStyle = '#22313a'; g.fillRect(44, 92, 936, 3);
    g.fillStyle = '#7f9599'; g.font = F(32); g.fillText('ON BOARD', 44, 166); g.fillText('OUTSIDE', 44, 266); g.fillStyle = '#eef6f6'; g.font = F(74, 700); g.fillText('9 S', 260, 162); g.fillText('63,113,904,000 S', 260, 262);
    if (hot) { g.fillStyle = '#7c1710'; g.fillRect(0, 96, 1024, 262); g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = F(66, 700); g.fillText('COOLING OFF', 512, 178); g.fillText('TANK 2 PRESSURE HIGH', 512, 276); g.textAlign = 'left'; } else if (!stopped) { g.fillStyle = '#ff9d3c'; g.font = F(29, 600); g.font = F(36, 600); g.fillText(key === 'TURNED' ? 'BOTH KEYS TURNED. SHUTTING DOWN' : 'KEY 1 OF 2 TURNED. WAITING FOR KEY 2', 44, 344); } cell(44, 'KEY 1', 'TURNED', true); cell(360, 'KEY 2', key, key === 'TURNED'); cell(676, 'NEXT PASS', '', false); t.needsUpdate = true; };
}

export function buildLabStory(mats) {
  const P = mats.props, root = new THREE.Group(), materials = []; root.name = 'lab-story';
  const mk = (o, opt) => { const m = new THREE.MeshStandardMaterial(o); patchMaterial(m, { probes: true, detailStrength: 0.05, ...opt }); materials.push(m); return m; };
  const ink = mk({ color: C(0.02, 0.02, 0.024), roughness: 0.5 }), red = mk({ color: C(0.62, 0.03, 0.02), roughness: 0.45 });

  // ---- the wall clock: a steel case on a short arm, turned towards the hatch
  { const k = new Kit(), r = 0.13; k.frame([0, 0, 0], [0, 0, 1]);
    k.cyl([0, 0, -0.03], [0, 0, 0.006], r + 0.008, P.metal, 72); k.torus([0, 0, 0.008], r + 0.006, 0.0075, P.metal, [0, 0, 1], null, 80); k.cyl([0, 0, -0.045], [0, 0, -0.03], 0.05, P.darkMetal, 40);
    k.pop(); const g = k.build('lab-clock'), to = V(0.9, -0.1, -0.42).normalize(); g.position.copy(CLOCK); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(to, V(), V(0, 1, 0)));
    const face = new THREE.Mesh(new THREE.CircleGeometry(r, 72), mk({ map: dial(1024, { back: '#e9e6dc', ink: '#17181b', numbers: true, minutes: true }), roughness: 0.55 })); face.material.emissive.set(0xfff2da); face.material.emissiveMap = face.material.map; face.material.emissiveIntensity = 0.16; // lit from behind, faintly
     face.position.z = 0.0085; g.add(face);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 72), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.03, clearcoat: 1 })); lens.position.z = 0.03; patchMaterial(lens.material, { probes: true, detailStrength: 0, smudge: 0.4 }); materials.push(lens.material);
    const h = hands(r, ink, red); h.group.position.z = 0.0085; const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 24), red); cap.rotation.x = Math.PI / 2; cap.position.z = r * 0.1 + 0.002; h.group.add(cap); g.add(h.group, lens); root.add(g); root.userData.clock = h;
    const a = new Kit(), back = V(0, 0, -0.045).applyQuaternion(g.quaternion).add(CLOCK), wall = [CLOCK.x - 0.06, CLOCK.y - 0.02, 1.03]; // the arm: wall plate, two joints
    a.box(wall, [0.09, 0.12, 0.02], P.metal); for (const y of [-0.045, 0.045]) a.cyl([wall[0], wall[1] + y, 1.022], [wall[0], wall[1] + y, 1.015], 0.007, P.darkMetal, 20); const mid = [wall[0] - 0.05, CLOCK.y, 0.9]; a.tube([[wall[0], wall[1], 1.02], mid, back.toArray()], 0.011, P.metal, null, 16); a.cyl([mid[0], mid[1] - 0.022, mid[2]], [mid[0], mid[1] + 0.022, mid[2]], 0.019, P.darkMetal, 32); root.add(a.build('lab-clock-arm')); }

  // ---- the ring's panel: a long console, a lock at each end, a screen between them
  { const k = new Kit(), W = 2.34, H = 0.36, cream = C(0.6, 0.59, 0.54); k.frame(PANEL_AT.toArray(), [0, 0, 1]);
    k.box([0, 0, 0], [W, H, 0.09], P.plastic, null, C(0.13, 0.135, 0.15)); k.box([0, 0.165, 0.047], [W - 0.05, 0.008, 0.006], P.metal); k.box([0, -0.165, 0.047], [W - 0.05, 0.008, 0.006], P.metal);
    k.box([0, 0.0, 0.046], [0.56, 0.3, 0.01], P.plastic, null, C(0.03, 0.03, 0.035)); for (const x of [-1.14, -0.72, -0.36, 0.36, 0.72, 1.14]) for (const y of [-0.15, 0.15]) k.cyl([x, y, 0.044], [x, y, 0.05], 0.0065, P.metal, 24);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * (0.42 + i * 0.1); k.cyl([x, 0.05, 0.044], [x, 0.05, 0.068], 0.019, P.plastic, 36, C(0.05, 0.05, 0.055), 0.016); k.box([x, 0.062, 0.0685], [0.002, 0.012, 0.001], P.plastic, null, cream); k.box([x, 0.092, 0.046], [0.05, 0.009, 0.002], P.plastic, null, cream); k.cyl([x, -0.07, 0.044], [x, -0.07, 0.058], 0.008, P.metal, 24); k.cyl([x, -0.07, 0.056], [x, -0.053, 0.083], 0.0042, P.metal, 20, null, 0.006); k.box([x, -0.105, 0.046], [0.05, 0.009, 0.002], P.plastic, null, cream); }
    for (const s of [-1, 1]) { // a lock: striped plate, steel barrel in a collar, a lamp above, a guard bar either side
      const x = s * 1.0; k.box([x, 0, 0.047], [0.24, 0.27, 0.008], P.plastic, null, C(0.62, 0.43, 0.03)); for (let i = -4; i <= 4; i++) for (const y of [-0.122, 0.122]) k.box([x + i * 0.026, y, 0.0515], [0.012, 0.022, 0.0012], P.plastic, [0, 0, -0.6], C(0.03, 0.03, 0.03)); k.box([x, 0, 0.051], [0.2, 0.2, 0.006], P.metal);
      k.cyl([x, 0, 0.052], [x, 0, 0.072], 0.034, P.metal, 56, null, 0.031); k.torus([x, 0, 0.072], 0.0285, 0.0035, P.darkMetal, [0, 0, 1], null, 48); k.cyl([x, 0, 0.06], [x, 0, 0.0735], 0.0255, P.metal, 48); k.box([x, 0, 0.0737], [0.0032, 0.021, 0.0008], P.plastic, [0, 0, s < 0 ? -1.05 : 0], C(0.004, 0.004, 0.004)); k.torus([x, 0.066, 0.055], 0.0115, 0.003, P.metal, [0, 0, 1], null, 32);
      for (const y of [-1, 1]) k.tube([[x + y * 0.07, -0.055, 0.052], [x + y * 0.07, -0.055, 0.098], [x + y * 0.07, 0.055, 0.098], [x + y * 0.07, 0.055, 0.052]], 0.0065, P.metal, null, 14); k.box([x, -0.075, 0.0548], [0.08, 0.016, 0.0012], P.plastic, null, cream); }
    for (const x of [-0.9, 0.2, 0.95]) k.tube([[x, -0.17, 0.01], [x + 0.03, -0.26, 0.03], [x - 0.02, -0.38, -0.005], [x + 0.01, -0.52, -0.03]], 0.009, P.cable, C(0.05, 0.05, 0.055), 14);
    k.pop(); root.add(k.build('ring-panel')); }
  const lampAt = (x, c) => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.0095, 28), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.copy(PANEL_AT).add(V(x, 0.066, 0.0575)); root.add(m); return m; };
  root.userData.lamps = { left: lampAt(-1, C(0.2, 1.7, 0.45)), right: lampAt(1, C(1.5, 0.42, 0.02)) }; // turned; waiting
  { const { ctx: g, t, c } = canvas(1024, 512); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: t, color: C(1.1, 1.1, 1.1), toneMapped: false })); m.position.copy(PANEL_AT).add(V(0, 0, 0.0515)); root.add(m); root.userData.screen = { g, t, add: (map) => { const w = 0.5 / 1024, s = new THREE.Mesh(new THREE.PlaneGeometry(200 * w, 50 * w), new THREE.MeshBasicMaterial({ map, color: C(1.1, 1.1, 1.1), toneMapped: false })); s.position.copy(PANEL_AT).add(V((698 + 100 - 512) * w, (256 - 460) * w, 0.0522)); root.add(s); } };
    const F = (px, w = 500) => `${w} ${px}px "Segoe UI", system-ui, sans-serif`; g.fillStyle = '#070b0e'; g.fillRect(0, 0, 1024, 512); g.textBaseline = 'middle'; g.fillStyle = '#c7d6d8'; g.font = F(44, 600); g.fillText('MERIDIAN RING', 44, 60); g.fillStyle = '#ff9d3c'; g.textAlign = 'right'; g.fillText('RUNNING', 980, 60); g.textAlign = 'left';
    g.fillStyle = '#22313a'; g.fillRect(44, 100, 936, 3); g.fillStyle = '#7f9599'; g.font = F(34); g.fillText('To shut down, turn both keys together', 44, 152);
    for (const [x, name, state, col] of [[44, 'KEY 1', 'TURNED', '#5fe08a'], [530, 'KEY 2', 'NO KEY', '#ff9d3c']]) { g.fillStyle = '#101a20'; g.fillRect(x, 206, 450, 250); g.fillStyle = col; g.fillRect(x, 206, 10, 250); g.fillStyle = '#c7d6d8'; g.font = F(48, 600); g.fillText(name, x + 44, 274); g.fillStyle = col; g.font = F(66, 700); g.fillText(state, x + 44, 376); } t.needsUpdate = true; }
  // Mei's key, turned, on a short lanyard that hangs in a loop where she let go of it
  { const k = new Kit(), o = LOCKS.left; k.frame(PANEL_AT.clone().add(V(-1, 0, 0.0735)).toArray(), [0, 0, 1]); k.push(new THREE.Matrix4().makeRotationZ(-1.05)); k.box([0, 0, 0.008], [0.0025, 0.018, 0.018], P.metal); k.cyl([0, 0, 0.012], [0, 0, 0.019], 0.0065, P.metal, 28); k.soft([0, 0, 0.034], [0.009, 0.036, 0.034], P.plastic, 0.004, C(0.7, 0.07, 0.03)); k.torus([0, 0.0, 0.055], 0.008, 0.0013, P.metal, [1, 0, 0], null, 28); k.pop();
    k.tube(Array.from({ length: 26 }, (_, i) => { const a = i / 25 * TAU; return [0.05 * Math.sin(a) + 0.03 * Math.sin(a * 0.5), 0.045 * (Math.cos(a) - 1), 0.062 + 0.06 * (1 - Math.cos(a)) * 0.6]; }), 0.0024, P.cloth, C(0.05, 0.16, 0.42), 10); k.pop(); root.add(k.build('mei-key')); void o; }
  root.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = o.receiveShadow = true; });

  // ---- Dev's watch, for his right wrist: made in the hand's frame (fingers -Z, back of the hand +Y)
  const watch = new THREE.Group(); { const k = new Kit(), y = 0.0265, r = 0.0165, band = C(0.028, 0.03, 0.034); k.push(new THREE.Matrix4().makeTranslation(0, 0, 0.036));
    { const s = new THREE.Shape(), w = new THREE.Path(); s.absellipse(0, 0, 0.0312, 0.0246, 0, TAU); w.absellipse(0, 0, 0.0294, 0.0228, 0, TAU); s.holes.push(w); const g = new THREE.ExtrudeGeometry(s, { depth: 0.0165, bevelEnabled: true, bevelSize: 0.0005, bevelThickness: 0.0007, bevelSegments: 2, curveSegments: 72 }); g.translate(0, 0.0008, -0.00825); k.add(g, P.plastic, null, band); // a flat rubber strap, with its keeper and buckle under the wrist
      for (const z of [-0.0085, 0.0085]) k.box([0, -0.0255, z], [0.013, 0.003, 0.0018], P.metal); k.box([0.0065, -0.0255, 0], [0.0018, 0.003, 0.0185], P.metal); k.box([-0.012, -0.0235, 0], [0.004, 0.0028, 0.0185], P.plastic, [0, 0, -0.3], band); }
    k.cyl([0, y - 0.005, 0], [0, y + 0.0035, 0], r + 0.0022, P.metal, 60); k.torus([0, y + 0.0035, 0], r + 0.0008, 0.0014, P.metal, [0, 1, 0], null, 60); k.cyl([r + 0.002, y, 0], [r + 0.0055, y, 0], 0.0023, P.metal, 24); for (const s of [-1, 1]) for (const x of [-1, 1]) k.box([x * 0.0095, y - 0.0025, s * (r + 0.003)], [0.003, 0.005, 0.006], P.metal); k.pop(); watch.add(k.build('dev-watch'));
    const lume = C(0.25, 0.9, 0.5), f = new THREE.Group(); f.position.set(0, y + 0.0037, 0.036); f.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); const face = new THREE.Mesh(new THREE.CircleGeometry(r, 56), mk({ map: dial(512, { back: '#0d0f12', ink: '#dfe6e2', numbers: true }), roughness: 0.35 })), pale = mk({ color: C(0.75, 0.8, 0.77), roughness: 0.4, emissive: lume, emissiveIntensity: 0.10 }), h = hands(r, pale, red); h.group.position.z = 0.0002; f.add(face, h.group); face.material.emissive.copy(lume); face.material.emissiveMap = face.material.map; face.material.emissiveIntensity = 0.07; watch.add(f); // ink that glows in the dark
    watch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...HAND_REST.x), V(...HAND_REST.y), V(...HAND_REST.z))); watch.rotateZ(0.38); watch.userData.hands = h; // (the bone's own axes are the body's)
    watch.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); }
  return { root, watch, clock: root.userData.clock, lamps: root.userData.lamps, drawRing: ringScreen(root.userData.screen), materials };
}
