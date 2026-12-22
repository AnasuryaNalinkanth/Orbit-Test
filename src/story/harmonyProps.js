// What chapter 1 adds to Harmony: the air vent Dev wakes against, the alarm panel, the burst medical kit, and the
// strapped hatch to the Lab. None of it is part of the light bake; it is lit like every other prop.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { patchMaterial } from '../render/materials.js';
import { RNG } from '../core/rng.js';
import { drawPanel, drawGauge, BUTTONS } from './panel.js';

const C = (r, g, b) => new THREE.Color(r, g, b), V = (...a) => new THREE.Vector3(...a);
const CREAM = C(0.78, 0.77, 0.72), RUBBER = C(0.03, 0.03, 0.034), ORANGE = C(0.85, 0.26, 0.03), RED = C(0.55, 0.03, 0.02);
export const PLACE = { vent: [9.78, 0, 1.1], panel: [7.17, 0.5, -1.08], kit: [7.17, 0.1, 1.03], gauge: [4.6, 0.12, -0.86], exit: [-0.6, 0.36, -0.9], hinge: [4.5, 0, 0.55], cleat: [4.39, 0, -0.55] };
export const DOOR_BOX = { c: [4.47, 0, 0], h: [0.05, 0.55, 0.55], q: [0, 0, 0, 1] };

/** Trauma shears: angled steel blades, one blunt tip, two moulded loops. Handles at the origin, blades along -Z. */
function shears(k, P) {
  const blade = (side) => { // a flat bar that narrows, bent up at the pivot as real shears are, so they slide along skin
    const pts = [[0, 0.011], [0.03, 0.0135], [0.064, 0.0115], [0.088, side > 0 ? 0.0085 : 0.0042]], s = new THREE.Shape();
    s.moveTo(0, -0.002); for (const [x] of pts) s.lineTo(x, -0.002); for (const [x, y] of pts.slice().reverse()) s.lineTo(x, y); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.0016, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0005, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -0.0008); return g;
  };
  for (const side of [1, -1]) {
    const open = side * 0.075;
    k.push(new THREE.Matrix4().makeTranslation(0, 0, -0.055)); k.push(new THREE.Matrix4().makeRotationY(open));
    // blade lies in the XZ plane, edge inwards
    const m = new THREE.Matrix4().makeBasis(V(0, 0.18, -0.984).normalize(), V(side, 0, 0), V(0, -0.984 * side, -0.18 * side).normalize()).setPosition(0, side * 0.0012, 0);
    k.add(blade(side), P.metal, m);
    const small = side > 0, L = small ? [0.0150, 0.0175, -0.0275, 0.0600] : [0.0165, 0.0300, -0.0290, 0.0700]; // half width, half length, centre x and z: thumb loop, finger loop
    k.tube([[0, 0, 0.004], [side * -0.004, 0, 0.016], [side * -0.010, 0, 0.030], [side * (L[2] + L[0] + 0.0005), 0, L[3] - L[1] * 0.55]], 0.0052, P.plastic, ORANGE, 14);
    // finger loop: a rounded oval, thicker where the fingers pull
    const loop = Array.from({ length: 41 }, (_, i) => { const a = i / 40 * 6.2832, c = Math.cos(a), d = Math.sin(a), q = 2.6; return [side * L[2] + Math.sign(c) * Math.abs(c) ** (2 / q) * L[0], 0, L[3] + Math.sign(d) * Math.abs(d) ** (2 / q) * L[1]]; });
    k.sleeve(loop, (t) => 0.0046 + 0.0009 * Math.cos(t * 6.2832 * 2), P.plastic, ORANGE, 16, 96);
    k.pop(); k.pop();
  }
  k.cyl([0, -0.0045, -0.055], [0, 0.0045, -0.055], 0.0048, P.metal, 24); k.box([0, 0.0048, -0.055], [0.006, 0.0006, 0.0011], P.darkMetal);
}

/** The loose things from the medical kit. They join the station's floating objects, but only exist in the story. */
export function medicalItems(P) {
  const rng = new RNG(411), white = C(0.82, 0.81, 0.77), make = (name, r, m, build) => { const k = new Kit(); build(k); return { name, object: k.build(name), radius: r, mass: m, story: true }; };
  const roll = (R, w, col) => (k) => { // a wound bandage: spiral edge on both ends, a loose tail
    const pts = Array.from({ length: 90 }, (_, i) => { const a = i / 89 * 6.2832 * 6, q = 0.006 + (R - 0.006) * i / 89; return [Math.cos(a) * q, 0, Math.sin(a) * q]; });
    const e = pts.at(-1); for (let i = 1; i < 9; i++) pts.push([e[0] + 0.002 * i, 0.001 * i * Math.sin(i), e[2] + 0.009 * i]);
    const pos = [], idx = []; pts.forEach((p, i) => { const wob = 0.0012 * Math.sin(i * 1.7); pos.push(p[0], -w / 2 + wob, p[2], p[0], w / 2 + wob, p[2]); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); });
    k.add(both(pos, idx), P.cloth, null, col);
  };
  const packet = (w, h, col, stripe) => (k) => { k.soft([0, 0, 0], [w, h, 0.012], P.plastic, 0.0045, col, w * 90); for (const y of [-1, 1]) k.box([0, y * (h / 2 + 0.002), 0], [w, 0.012, 0.0016], P.plastic, null, col); k.box([0, h * 0.18, 0.0066], [w * 0.8, h * 0.2, 0.0008], P.plastic, null, stripe); for (let i = 0; i < 3; i++) k.box([-w * 0.06 * i, -h * 0.05 - i * 0.008, 0.0066], [w * (0.7 - 0.12 * i), 0.0022, 0.0006], P.plastic, null, C(0.1, 0.1, 0.12)); };
  const bottle = (k) => { k.cyl([0, -0.03, 0], [0, 0.022, 0], 0.016, P.plastic, 32, C(0.75, 0.34, 0.06)); k.cyl([0, 0.022, 0], [0, 0.027, 0], 0.016, P.plastic, 32, C(0.75, 0.34, 0.06), 0.0125); k.cyl([0, 0.027, 0], [0, 0.041, 0], 0.0145, P.plastic, 32, white); k.cyl([0, -0.018, 0], [0, 0.012, 0], 0.01625, P.plastic, 32, white); for (let i = 0; i < 4; i++) k.box([0, 0.006 - i * 0.006, 0.01625], [0.014 - i * 0.002, 0.0016, 0.0005], P.plastic, null, C(0.1, 0.1, 0.12)); };
  const list = [
    make('medical shears', 0.09, 0.09, (k) => shears(k, P)),
    make('bandage roll', 0.035, 0.04, roll(0.026, 0.052, white)), { ...make('bandage roll', 0.03, 0.03, roll(0.021, 0.075, C(0.78, 0.66, 0.5))), hold: 'bandage long' },
    make('gauze pack', 0.05, 0.02, packet(0.07, 0.09, white, C(0.1, 0.28, 0.6))), make('gauze pack', 0.05, 0.02, packet(0.07, 0.09, white, C(0.1, 0.28, 0.6))), make('dressing', 0.06, 0.03, packet(0.09, 0.11, C(0.42, 0.52, 0.4), white)),
    make('pill bottle', 0.035, 0.03, bottle),
    make('tape', 0.03, 0.03, (k) => { k.cyl([0, -0.01, 0], [0, 0.01, 0], 0.027, P.fabric, 40, C(0.85, 0.83, 0.78)); k.cyl([0, -0.0106, 0], [0, 0.0106, 0], 0.016, P.plastic, 32, C(0.35, 0.3, 0.24)); k.cyl([0, -0.0109, 0], [0, 0.0109, 0], 0.013, P.plastic, 32, RUBBER); }),
  ];
  const at = [[7.0, 0.15, 0.55], [7.35, 0.42, 0.72], [6.7, -0.2, 0.62], [7.6, -0.25, 0.5], [6.9, 0.55, 0.35], [7.7, 0.25, 0.7], [6.6, 0.3, 0.75], [7.3, -0.45, 0.65]];
  list[0].tool = true; list.forEach((it, i) => { it.p = at[i]; it.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6))).toArray(); });
  return list;
}
/** A thin ribbon seen from both sides. */
function both(pos, idx) {
  const n = pos.length / 3, g = new THREE.BufferGeometry(), flip = []; for (let i = 0; i < idx.length; i += 3) flip.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n);
  g.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...pos], 3)); g.setIndex([...idx, ...flip]); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...pos, ...pos].reduce((o, v, i) => { if (i % 3 === 0) o.push(v * 3); else if (i % 3 === 1) o.push(v * 3); return o; }, []), 2)); return g;
}

/** A flat webbing band along points, `w` wide along `side`. Woven edge ribs, both faces. */
function band(k, mat, col, points, side, w) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), n = points.length * 12, pos = [], idx = [], S = V(...side), t = V(), c = V(), rows = [-1, -0.82, -0.75, 0.75, 0.82, 1], lift = [0, 0.0009, 0.0004, 0.0004, 0.0009, 0];
  for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, c); curve.getTangentAt(i / n, t); const u = S.clone().addScaledVector(t, -S.dot(t)).normalize(), up = V().crossVectors(t, u); rows.forEach((r, j) => { const q = c.clone().addScaledVector(u, r * w / 2).addScaledVector(up, lift[j]); pos.push(q.x, q.y, q.z); }); }
  for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const a = i * 6 + j; idx.push(a, a + 6, a + 1, a + 1, a + 6, a + 7); }
  k.add(both(pos, idx), mat, null, col);
}

function canvasScreen(w, h, pw, ph, bright = 1.6) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // redrawn often: smaller copies would cost a slow frame each time
  return { ctx: c.getContext('2d', { willReadFrequently: true }), tex, mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(bright, bright, bright), toneMapped: false })) };
}
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });

export function buildHarmonyStory(mats) {
  const P = mats.props, root = new THREE.Group(); root.name = 'story'; const out = { root }, rng = new RNG(97);
  const put = (kit, name, p, f, u) => { const g = new THREE.Group(); const m = new Kit().frame(p, f, u).M; g.applyMatrix4(m); g.add(kit.build(name)); root.add(g); return g; };

  // ---- the vent: a shallow housing with a fan behind a wire grille, felted with lint
  { const k = new Kit(), S = 0.235;
    for (const [x, y, w, h] of [[0, S, 2 * S + 0.05, 0.05], [0, -S, 2 * S + 0.05, 0.05], [S, 0, 0.05, 2 * S - 0.05], [-S, 0, 0.05, 2 * S - 0.05]]) { k.box([x, y, 0.035], [w, h, 0.07], P.plastic, null, CREAM); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.cyl([a * S, b * S, 0.07], [a * S, b * S, 0.0735], 0.009, P.metal, 24); k.box([a * S, b * S, 0.0738], [0.012, 0.0016, 0.0006], P.darkMetal); }
    k.box([0, 0, 0.004], [2 * S, 2 * S, 0.004], P.plastic, null, C(0.012, 0.012, 0.014)); k.torus([0, 0, 0.03], 0.196, 0.007, P.darkMetal, [0, 0, 1], null, 64);
    const wire = (a, b, r) => k.cyl(a, b, r, P.metal, 10), L = S - 0.022;
    for (let i = -23; i <= 23; i++) wire([i * 0.009, -L, 0.066], [i * 0.009, L, 0.066], 0.00085); for (let i = -6; i <= 6; i++) wire([-L, i * 0.033, 0.0645], [L, i * 0.033, 0.0645], 0.0014);
    for (let i = 0; i < 90; i++) { // lint caught on the wires: short curled fibres
      const x = Math.round(rng.range(-23, 23)) * 0.009, y = rng.range(-L, L), l = rng.range(0.004, 0.016), a = rng.range(0, 6.3), b = a + rng.range(-1.5, 1.5);
      k.tube([[x, y, 0.0672], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5, 0.068 + rng.range(0, 0.002)], [x + Math.cos(a) * l * 0.5 + Math.cos(b) * l * 0.5, y + Math.sin(a) * l * 0.5 + Math.sin(b) * l * 0.5, 0.0675]], rng.range(0.00012, 0.0003), P.cable, C(0.3, 0.3, 0.32).multiplyScalar(rng.range(0.6, 1.3)), 4);
    }
    // the sock: grey knit, pulled flat against the wires, heel bent, cuff ribbed
    const pts = [[-0.105, 0.075, 0.074], [-0.07, 0.066, 0.0745], [-0.03, 0.055, 0.0755], [0.0, 0.038, 0.077], [0.012, 0.006, 0.077], [0.014, -0.03, 0.0755], [0.01, -0.066, 0.0745], [0.004, -0.082, 0.0735]];
    k.sleeve(pts, (t, a) => { const flat = 0.24 + 0.76 * Math.abs(Math.sin(a)) ** 0.8, end = Math.min(1, (1 - t) * 7 + 0.05) ** 0.5; return 0.036 * flat * end * (1 + 0.05 * Math.sin(t * 46 + 2 * Math.sin(a)) + (t < 0.12 ? 0.05 * Math.sin(a * 34) : 0)) * (0.92 + 0.15 * Math.sin(t * 3.1)); }, P.cloth, C(0.36, 0.37, 0.4), 72, 150);
    // pen, held by its clip
    k.push(new THREE.Matrix4().makeRotationZ(0.5).setPosition(0.115, 0.03, 0.0735)); k.cyl([0, -0.062, 0], [0, 0.05, 0], 0.0052, P.plastic, 24, C(0.05, 0.1, 0.42)); k.cyl([0, 0.05, 0], [0, 0.068, 0], 0.0056, P.metal, 24); k.cyl([0, -0.076, 0], [0, -0.062, 0], 0.0012, P.metal, 16, null, 0.005); k.box([0, 0.046, 0.0066], [0.0032, 0.04, 0.001], P.metal); k.pop();
    // juice pouch
    k.push(new THREE.Matrix4().makeRotationZ(-0.35).setPosition(0.095, -0.115, 0.083)); k.soft([0, 0, 0], [0.095, 0.13, 0.022], P.plastic, 0.0085, C(0.72, 0.72, 0.74), 5); for (const y of [-1, 1]) k.box([0, y * 0.068, 0], [0.094, 0.012, 0.002], P.plastic, null, C(0.72, 0.72, 0.74)); k.box([0, 0.012, 0.0112], [0.066, 0.05, 0.001], P.plastic, null, C(0.8, 0.36, 0.06)); k.box([0, -0.03, 0.0112], [0.05, 0.004, 0.0008], P.plastic, null, C(0.1, 0.1, 0.12)); k.cyl([0.02, 0.07, 0], [0.02, 0.095, 0], 0.0042, P.plastic, 20, C(0.8, 0.8, 0.78)); k.pop();
    out.vent = put(k, 'story-vent', PLACE.vent, [0, 0, -1]);
    const f = new Kit(); f.cyl([0, 0, -0.012], [0, 0, 0.012], 0.045, P.darkMetal, 40);
    for (let i = 0; i < 7; i++) { f.push(new THREE.Matrix4().makeRotationZ(i / 7 * 6.2832)); f.box([0, 0.112, 0], [0.062, 0.145, 0.003], P.plastic, [0, 0.55, 0], C(0.05, 0.05, 0.055)); f.pop(); }
    out.fan = f.build('story-fan'); out.fan.position.z = 0.032; out.vent.add(out.fan);
  }

  // ---- blood: a row of beads on the grille, and more that float past his face later
  const blood = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.16, 0.004, 0.004), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }); patchMaterial(blood, { probes: true }); out.materials = [blood];
  { const g = new THREE.SphereGeometry(1, 28, 20); out.beads = new THREE.InstancedMesh(g, blood, 26); out.beads.frustumCulled = false; out.beads.name = 'story-blood'; root.add(out.beads);
    out.bead = Array.from({ length: 26 }, (_, i) => i < 12
      ? { r: 0.0024 + 0.0028 * rng.next(), p: V(9.78 + 0.128 - i * 0.0092 + rng.range(-0.002, 0.002), -0.02 + 0.011 * Math.sin(i * 0.8) + rng.range(-0.003, 0.003), 1.1 - 0.0705), v: V(), stuck: true }
      : { r: 0.0014 + 0.003 * rng.next() ** 2, p: V(0, -50, 0), v: V(), stuck: false, waiting: true }); }

  // ---- the alarm panel: screen, white work lamp, three mute buttons
  { const k = new Kit(), W = 0.46, H = 0.42;
    k.soft([0, 0, 0.03], [W, H, 0.06], P.plastic, 0.012, C(0.16, 0.165, 0.18)); k.box([0, 0.03, 0.061], [0.405, 0.27, 0.008], P.plastic, null, C(0.03, 0.03, 0.034)); k.box([0, 0.186, 0.066], [0.3, 0.026, 0.02], P.metal);
    for (const x of [-1, 1]) { for (const y of [-0.17, 0.17]) { k.cyl([x * 0.213, y, 0.06], [x * 0.213, y, 0.064], 0.006, P.metal, 20); } k.tube([[x * 0.245, -0.12, 0.02], [x * 0.252, -0.12, 0.055], [x * 0.252, 0.12, 0.055], [x * 0.245, 0.12, 0.02]], 0.006, P.metal, null, 14); }
    for (let i = 0; i < 3; i++) { const x = -0.13 + i * 0.13; k.box([x, -0.155, 0.063], [0.092, 0.05, 0.008], P.metal); k.box([x, -0.155, 0.0675], [0.08, 0.038, 0.004], P.plastic, null, RUBBER); }
    k.tube([[0.12, -0.21, 0.02], [0.13, -0.26, 0.03], [0.1, -0.33, 0.02], [0.12, -0.42, 0.0]], 0.006, P.cable, C(0.05, 0.05, 0.055), 12); k.tube([[0.08, -0.21, 0.02], [0.07, -0.28, 0.035], [0.09, -0.35, 0.02], [0.08, -0.42, 0.0]], 0.0045, P.cable, C(0.5, 0.5, 0.52), 12);
    out.panel = put(k, 'story-panel', PLACE.panel, [0, 0, 1]);
    const s = (out.screen = canvasScreen(0.385, 0.25, 1024, 665)); s.mesh.position.set(0, 0.03, 0.0655); out.panel.add(s.mesh);
    out.strip = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.014), glow(9, 9, 8.6)); out.strip.position.set(0, 0.186, 0.0765); out.panel.add(out.strip);
    out.keys = ['power', 'air', 'orbit'].map((id, i) => { const b = new Kit(); b.box([0, 0, 0.006], [0.072, 0.03, 0.012], P.plastic, null, C(0.34, 0.05, 0.03)); const g = b.build('story-key'), lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.0045), glow(6, 0.25, 0.1)); lamp.position.set(0, 0.007, 0.01225); g.add(lamp); g.position.set(-0.13 + i * 0.13, -0.155, 0.0695); out.panel.add(g); return { id, group: g, lamp, down: 0, at: g.position.clone().applyMatrix4(out.panel.matrix) }; });
    out.callAt = Object.fromEntries(BUTTONS.map(([id, x]) => [id, V((x / 1024 - 0.5) * 0.385, 0.03 + (0.5 - 571 / 665) * 0.25, 0.07).applyMatrix4(out.panel.matrix)]));
  }

  // ---- red alarm lights
  out.beacons = [[8.1, 0.86, -0.86, 0, -0.707, 0.707], [5.2, 0.86, 0.86, 0, -0.707, -0.707], [9.55, -0.86, -0.86, 0, 0.707, 0.707]].map(([x, y, z, ...n]) => {
    const k = new Kit(); k.cyl([0, 0, 0], [0, 0, 0.018], 0.042, P.metal, 40); k.torus([0, 0, 0.018], 0.036, 0.004, P.darkMetal, [0, 0, 1], null, 40); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; k.tube(Array.from({ length: 9 }, (_, j) => { const b = Math.PI * j / 8; return [Math.cos(a) * Math.cos(b) * 0.036, Math.sin(a) * Math.cos(b) * 0.036, 0.018 + Math.sin(b) * 0.034]; }), 0.0013, P.metal, null, 8); }
    const g = put(k, 'story-beacon', [x, y, z], n), dome = new THREE.Mesh(new THREE.SphereGeometry(0.029, 28, 14, 0, 6.2832, 0, Math.PI / 2), glow(1, 0.05, 0.03)); dome.rotation.x = Math.PI / 2; dome.position.z = 0.018; g.add(dome); return dome;
  });

  // ---- the medical kit, burst open: lid hanging, elastic loops empty
  { const k = new Kit(), W = 0.36, H = 0.26, D = 0.09, c = C(0.62, 0.05, 0.035), inner = C(0.5, 0.5, 0.48);
    k.box([0, 0, 0.004], [W, H, 0.008], P.plastic, null, c); for (const [x, y, w, h] of [[0, H / 2, W, 0.01], [0, -H / 2, W, 0.01], [W / 2, 0, 0.01, H], [-W / 2, 0, 0.01, H]]) k.box([x, y, D / 2], [w, h, D], P.plastic, null, c);
    k.box([0, 0, 0.0095], [W - 0.012, H - 0.012, 0.003], P.fabric, null, inner); k.box([-0.05, 0, 0.045], [0.004, H - 0.012, 0.07], P.plastic, null, C(0.7, 0.7, 0.68)); k.box([0.065, -0.02, 0.045], [0.225, 0.004, 0.07], P.plastic, null, C(0.7, 0.7, 0.68));
    for (let i = 0; i < 3; i++) band(k, P.cloth, C(0.06, 0.06, 0.065), [[-0.165, 0.09 - i * 0.08, 0.012], [-0.14, 0.09 - i * 0.08, 0.03], [-0.11, 0.09 - i * 0.08, 0.034], [-0.08, 0.09 - i * 0.08, 0.03], [-0.056, 0.09 - i * 0.08, 0.012]], [0, 1, 0], 0.022);
    k.cyl([-W / 2, -H / 2 - 0.004, D], [W / 2, -H / 2 - 0.004, D], 0.004, P.metal, 16);
    k.push(new THREE.Matrix4().makeRotationX(2.05).setPosition(0, -H / 2 - 0.004, D)); k.box([0, H / 2, 0.004], [W, H, 0.008], P.plastic, null, c); for (const [x, y, w, h] of [[0, H, W, 0.008], [W / 2, H / 2, 0.008, H], [-W / 2, H / 2, 0.008, H]]) k.box([x, y, -0.008], [w, h, 0.024], P.plastic, null, c); k.box([0, H / 2, 0.009], [0.022, 0.09, 0.0012], P.white); k.box([0, H / 2, 0.009], [0.09, 0.022, 0.0012], P.white); for (const x of [-0.1, 0.1]) k.box([x, H + 0.006, -0.004], [0.034, 0.012, 0.026], P.metal); k.pop();
    k.soft([0.06, 0.055, 0.045], [0.09, 0.07, 0.05], P.cloth, 0.012, C(0.8, 0.79, 0.75), 3);
    out.kit = put(k, 'story-kit', PLACE.kit, [0, 0, -1]);
  }

  // ---- the hatch to the Lab. Local frame: hinge along Y at the origin, door along -Z (closed), Harmony side +X
  { const k = new Kit(), door = new THREE.Group(), S = 0.545; door.position.set(...PLACE.hinge);
    k.push(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(-0.03, 0, -S)); // x: hinge to free edge, z: towards Harmony
    for (const side of [1, -1]) {
      k.push(side > 0 ? new THREE.Matrix4() : new THREE.Matrix4().makeRotationY(Math.PI));
      k.soft([0, 0, 0.012], [2 * S - 0.02, 2 * S - 0.02, 0.05], P.plastic, 0.022, CREAM); k.box([0, 0, 0.038], [0.86, 0.86, 0.006], P.white);
      for (const o of [-0.3, 0.3]) { k.box([o, 0, 0.045], [0.034, 0.84, 0.014], P.metal); k.box([0, o, 0.045], [0.84, 0.034, 0.014], P.metal); }
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8, c = Math.cos(a), d = Math.sin(a), R = 0.46 / Math.max(Math.abs(c), Math.abs(d)); k.cyl([c * 0.1, d * 0.1, 0.06], [c * R, d * R, 0.06], 0.009, P.metal, 24); k.box([c * R, d * R, 0.057], [0.05, 0.05, 0.026], P.metal); k.cyl([c * R, d * R, 0.066], [c * R, d * R, 0.08], 0.014, P.darkMetal, 24); }
      k.cyl([0, 0, 0.04], [0, 0, 0.084], 0.115, P.metal, 48, null, 0.1); k.cyl([0, 0, 0.084], [0, 0, 0.1], 0.034, P.darkMetal, 32); k.box([0.07, 0, 0.104], [0.2, 0.03, 0.013], P.metal); k.cyl([0.155, 0, 0.108], [0.155, 0, 0.175], 0.015, P.plastic, 28, RED);
      k.torus([0, 0.29, 0.05], 0.078, 0.013, P.metal, [0, 0, 1], null, 48); k.cyl([0, 0.29, 0.038], [0, 0.29, 0.05], 0.072, P.glassDark, 40);
      const x = side * 0.42; k.tube([[x, -0.15, 0.04], [x, -0.14, 0.1], [x, 0.14, 0.1], [x, 0.15, 0.04]], 0.013, P.blueRail, null, 16); // the pull handle by the free edge, both sides
      k.pop();
    }
    k.tube([[-S + 0.005, -S + 0.005, 0.036], [-S + 0.005, S - 0.005, 0.036], [S - 0.005, S - 0.005, 0.036], [S - 0.005, -S + 0.005, 0.036], [-S + 0.005, -S + 0.005, 0.036]].flatMap((p, i, a) => i < 4 ? [0, 0.25, 0.5, 0.75].map((t) => p.map((v, j) => v + (a[i + 1][j] - v) * t)) : []), 0.007, P.rubber); // seal
    k.pop(); door.add(k.build('story-door')); root.add(door); out.door = door;
    const h = new Kit(); for (const y of [-0.36, 0.36]) { h.cyl([4.5, y - 0.05, 0.548], [4.5, y + 0.05, 0.548], 0.012, P.metal, 28); h.box([4.53, y, 0.549], [0.06, 0.1, 0.008], P.metal); }
    h.box([PLACE.cleat[0], 0, -0.546], [0.03, 0.34, 0.012], P.metal); h.tube([[4.39, -0.14, -0.545], [4.39, -0.13, -0.508], [4.39, 0.13, -0.508], [4.39, 0.14, -0.545]], 0.011, P.metal, null, 16); root.add(h.build('story-hinges'));
  }
  // the strap: three turns of orange webbing from the door's handle to the rail beside it
  out.turns = [0.055, 0, -0.055].map((y, i) => { const k = new Kit(); band(k, P.cloth, ORANGE, [[4.404, y, -0.508], [4.39, y, -0.494], [4.35, y + 0.003 * (i - 1), -0.518], [4.285, y, -0.529], [4.21, y, -0.49], [4.165, y, -0.42], [4.168, y, -0.375], [4.19, y, -0.358]], [0, 1, 0], 0.038); band(k, P.cloth, ORANGE, [[4.404, y, -0.508], [4.392, y, -0.522], [4.35, y + 0.002, -0.527], [4.285, y, -0.535], [4.2, y, -0.498], [4.15, y, -0.42], [4.155, y, -0.365], [4.19, y, -0.358]], [0, 1, 0], 0.038); const g = k.build('story-strap'); root.add(g); return g; });
  // its cut end with the knot, which floats in
  { const k = new Kit(); band(k, P.cloth, ORANGE, [[0, -0.16, 0], [0.008, -0.11, 0.012], [-0.006, -0.06, -0.006], [0, -0.022, 0.0]], [1, 0, 0], 0.038); band(k, P.cloth, ORANGE, [[0.004, 0.02, 0], [0.02, 0.055, 0.012], [0.012, 0.1, -0.012], [0.03, 0.14, 0.004]], [1, 0, 0.2], 0.038);
    // a reef knot: two loops through one another
    for (const s of [1, -1]) k.sleeve(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * 6.2832; return [Math.cos(a) * 0.021, s * 0.009 + Math.sin(a) * 0.016, s * Math.sin(a * 2 + 0.6) * 0.0095]; }), (t, a) => 0.0085 * (0.5 + 0.5 * Math.abs(Math.sin(a)) ** 0.7) * (1 + 0.06 * Math.sin(a * 9)), P.cloth, ORANGE.clone().multiplyScalar(0.92), 20, 90);
    out.knot = k.build('story-knot'); out.knot.visible = false; root.add(out.knot); }

  // ---- the gauge beside the hatch, and one emergency light far off in the Lab
  { const k = new Kit(); k.soft([0, 0, 0.018], [0.19, 0.14, 0.036], P.plastic, 0.008, C(0.16, 0.165, 0.18)); k.box([0, 0.01, 0.037], [0.165, 0.098, 0.004], P.plastic, null, C(0.03, 0.03, 0.034)); const g = put(k, 'story-gauge', PLACE.gauge, [1, 0, 0]), s = (out.gauge = canvasScreen(0.155, 0.088, 512, 291)); s.mesh.position.set(0, 0.01, 0.0395); g.add(s.mesh); drawGauge(s.ctx); s.tex.needsUpdate = true; }
  { const k = new Kit(); k.box([0, 0, 0.012], [0.16, 0.06, 0.024], P.plastic, null, CREAM); const g = put(k, 'story-exit-light', PLACE.exit, [0.85, 0, 0.53]), m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.034), glow(5, 0.9, 0.25)); m.position.z = 0.0248; g.add(m); out.labLight = m; }
  drawPanel(out.screen.ctx, { muted: new Set(), calling: false, call: null, time: 0 }); out.screen.tex.needsUpdate = true;
  root.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  return out;
}
