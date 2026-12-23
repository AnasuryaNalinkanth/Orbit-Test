// Interior equipment and set dressing, generated procedurally from a seed.
// Major props come from the station definition (one builder per type); the
// dressing pass adds what makes the reference photos feel inhabited: cable
// bundles along the corner standoffs, laptops on arms, stowage bags, velcro,
// labels, personal items, and loose objects that float.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { LOOSE } from './looseItems.js';
import { dressCupola } from './cupola.js';
import { RNG } from '../core/rng.js';
import { MODULES } from '../scene/stationDef.js';
import { StaticWorld } from '../sim/physics.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
const CABLE_COLORS = [C(0.85, 0.85, 0.82), C(0.85, 0.85, 0.82), C(0.12, 0.25, 0.62), C(0.18, 0.45, 0.25), C(0.55, 0.56, 0.58), C(0.08, 0.08, 0.09), C(0.85, 0.75, 0.25)];

export function buildProps(station, mats, screens, sockets = [], seed = 1998) {
  const rng = new RNG(seed).fork('props');
  const kit = new Kit();
  const P = mats.props;
  const screenMeshes = [];
  const lights = []; // small LED status lights: [pos, color]
  const floating = []; // dynamic objects
  const tablets = [], wires = []; // where wall tablets hang, and points along the cables that leave the bundles: nothing may cross a display

  const screen = (w, h, slot, local) => {
    // screens are separate meshes because each shows a different region of the screen atlas
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    const r = screens.slotRect(slot);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, r.x + uv.getX(i) * r.w, r.y + uv.getY(i) * r.h);
    g.applyMatrix4(local);
    g.applyMatrix4(kit.M);
    screenMeshes.push(g);
  };

  const laptop = (slot, open = 1.9) => {
    // base on a short swing arm, screen hinged at the back
    const KEY = C(0.045, 0.046, 0.05);
    kit.box([0, 0, 0], [0.34, 0.02, 0.24], P.plastic);
    kit.box([0, 0.0105, 0.045], [0.325, 0.002, 0.14], P.plastic, null, C(0.16, 0.165, 0.175)); // palm rest
    for (let row = 0; row < 5; row++) for (let k = 0, n = row === 4 ? 7 : 13; k < n; k++) {
      const wide = row === 4 && k === 3, x = row === 4 ? [-0.137, -0.112, -0.087, 0, 0.087, 0.112, 0.137][k] : -0.138 + k * 0.023;
      kit.box([x, 0.0135, -0.077 + row * 0.0215], [wide ? 0.135 : 0.0195, 0.005, 0.0185], P.plastic, null, KEY);
    }
    kit.box([0, 0.0125, 0.078], [0.1, 0.0015, 0.055], P.plastic, null, C(0.09, 0.092, 0.1)); // touchpad
    kit.cyl([-0.13, 0.012, -0.12], [0.13, 0.012, -0.12], 0.007, P.metal, 10); // hinge
    const hinge = new THREE.Matrix4().makeTranslation(0, 0.011, -0.12).multiply(new THREE.Matrix4().makeRotationX(-open + Math.PI / 2));
    kit.push(hinge);
    kit.box([0, 0.115, -0.006], [0.34, 0.23, 0.009], P.plastic);
    for (const [x, y, w, h] of [[0, 0.222, 0.34, 0.016], [0, 0.011, 0.34, 0.022], [-0.161, 0.115, 0.018, 0.23], [0.161, 0.115, 0.018, 0.23]]) kit.box([x, y, 0.0005], [w, h, 0.005], P.plastic); // bezel
    kit.box([0.11, 0.2, -0.0115], [0.07, 0.03, 0.002], P.white); // property label on the lid
    screen(0.306, 0.194, slot, new THREE.Matrix4().makeTranslation(0, 0.118, 0.0));
    kit.pop();
    // jointed arm and a power lead
    kit.cyl([0, -0.01, -0.05], [0, -0.06, -0.05], 0.012, P.metal, 12);
    kit.sphere([0, -0.065, -0.05], 0.018, P.darkMetal, null, 14);
    kit.cyl([0, -0.065, -0.05], [0, -0.07, -0.26], 0.011, P.metal, 12);
    lead([[-0.17, 0, -0.06], [-0.21, 0, -0.07], [-0.2, -0.06, -0.16], [-0.06, -0.075, -0.25]], 0.0035, C(0.05, 0.05, 0.055), 6);
    lights.push([kit.M.clone(), [0.15, 0.0125, 0.112], C(0.2, 1.0, 0.3)]);
  };

  /** A cable whose far end runs on to the nearest wall or rack and plugs into a socket there. */
  const walls = new StaticWorld(station.colliders);
  const hoses = [];
  const lead = (points, r, color, seg = 10, k = kit) => {
    const at = new THREE.Vector3(...points.at(-1)).applyMatrix4(k.M), hit = walls.nearestSurface(at.toArray(), 1.2), back = k.M.clone().invert();
    if (!hit.n || !(hit.dist > 0) || hit.dist > 1.2) { k.tube(points, r, P.cable, color, seg); return; }
    const n = new THREE.Vector3(...hit.n), wall = at.addScaledVector(n, -hit.dist), local = (d) => wall.clone().addScaledVector(n, d).applyMatrix4(back).toArray();
    k.tube([...points.slice(0, -1), local(Math.min(0.09, hit.dist + 0.05)), local(0.03), local(0.004)], r, P.cable, color, seg);
    k.cyl(local(-0.002), local(0.014), r * 2.6, P.metal, 20); k.cyl(local(0.012), local(0.05), r * 1.7, P.plastic, 16, BLACK);
  };
  const panelLEDs = (w, h, n, z = 0.002) => {
    for (let i = 0; i < n; i++) {
      const col = rng.chance(0.7) ? C(0.1, 1, 0.25) : rng.chance(0.5) ? C(1, 0.55, 0.05) : C(1, 0.08, 0.05);
      lights.push([kit.M.clone(), [rng.range(-w / 2, w / 2), rng.range(-h / 2, h / 2), z], col]);
    }
  };

  const SOFT_WHITE = C(0.78, 0.78, 0.75), BLACK = C(0.06, 0.06, 0.065), GREY = C(0.36, 0.37, 0.39), RUBBER = C(0.035, 0.035, 0.038);
  const face = (y, h, dark, w = 0.82, z = 0.12) => { // a drawer with a bevelled lip, corner screws and two pulls
    kit.box([0, y, z], [w, h, 0.03], dark ? P.darkMetal : P.metal);
    kit.box([0, y, z + 0.017], [w - 0.04, h - 0.04, 0.006], dark ? P.plastic : P.white, null, dark ? C(0.13, 0.135, 0.15) : null);
    for (const u of [-1, 1]) {
      const x = u * (w / 2 - 0.035);
      for (const v of [-1, 1]) kit.cyl([x, y + v * (h / 2 - 0.035), z + 0.02], [x, y + v * (h / 2 - 0.035), z + 0.024], 0.007, P.metal, 12);
      kit.tube([[x - u * 0.025, y - 0.05, z + 0.02], [x - u * 0.025, y - 0.045, z + 0.048], [x - u * 0.025, y + 0.045, z + 0.048], [x - u * 0.025, y + 0.05, z + 0.02]], 0.005, P.metal, null, 8);
    }
  };
  const knob = (x, y, r, z = 0.14) => { kit.cyl([x, y, z], [x, y, z + 0.018], r, P.plastic, 18, C(0.1, 0.1, 0.11), r * 0.86); kit.box([x, y + r * 0.45, z + 0.019], [0.003, r * 0.8, 0.003], P.white); };
  const gauge = (x, y, r, z = 0.14) => { kit.cyl([x, y, z], [x, y, z + 0.018], r, P.metal, 28); kit.cyl([x, y, z + 0.018], [x, y, z + 0.0185], r * 0.86, P.white, 28); kit.box([x, y, z + 0.0195], [0.002, r * 0.75, 0.001], P.darkMetal, [0, 0, rng.range(-1.6, 1.6)]); };
  // a foil food pouch: plump middle, creases running in from flat crimped seams, printed label, filling spout
  const pouch = (c, rot, col) => {
    kit.push(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...c)); const W = 0.062, H = 0.082, seam = 0.13, ph = c[0] * 31 + c[1] * 17;
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(2, 2, 44, 56), q = g.attributes.position, uv = g.attributes.uv, tone = new Float32Array(q.count * 3);
      for (let i = 0; i < q.count; i++) {
        const u = q.getX(i), v = q.getY(i), eu = Math.max(0, 1 - Math.abs(u) / (1 - seam)), ev = Math.max(0, 1 - Math.abs(v) / (1 - seam)), in01 = Math.min(1, 2.2 * eu) * Math.min(1, 2.2 * ev), e = Math.min(eu, ev), round = Math.sqrt(1 - (1 - in01) ** 2);
        const pucker = (Math.sin(v * 21 + ph + 3 * u) * Math.exp(-eu * 6) + Math.sin(u * 17 + ph * 2 + 2 * v) * Math.exp(-ev * 6)) * Math.min(1, e * 9), crimp = e <= 0 ? 0.00035 * Math.sin((Math.abs(u) > 1 - seam ? v * H : u * W) * 2600) : 0;
        q.setXYZ(i, u * W * (1 - 0.05 * round), v * H * (1 - 0.04 * round), side * (0.0004 + 0.0125 * round * (1 + 0.12 * Math.sin(u * 3 + ph) * Math.cos(v * 2.4)) + 0.0011 * pucker) + crimp);
        uv.setXY(i, u * W, v * H); const k = (e <= 0 ? 0.86 : 1) * (0.94 + 0.06 * pucker); tone.set([col.r * k, col.g * k, col.b * k], i * 3);
      }
      if (side < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]]; }
      g.setAttribute('color', new THREE.BufferAttribute(tone, 3)); g.computeVertexNormals(); kit.add(g, P.plastic);
    }
    kit.box([0, 0.012, 0.0142], [0.066, 0.05, 0.0008], P.white); for (let i = 0; i < 4; i++) kit.box([-0.004 * (i % 2), 0.028 - i * 0.0105, 0.0148], [0.052 - 0.012 * (i % 3), i ? 0.0024 : 0.005, 0.0004], P.plastic, null, C(0.09, 0.09, 0.1));
    kit.cyl([0, -0.076, 0], [0, -0.092, 0], 0.0072, P.plastic, 20, SOFT_WHITE); kit.cyl([0, -0.092, 0], [0, -0.100, 0], 0.0092, P.plastic, 24, SOFT_WHITE); kit.pop();
  };

  const B = {
    hatchRim() {},
    closedHatch(p) {
      // a pressure hatch: dished door with ribs, latch rods driven by a central crank, and a small porthole
      kit.frame(p.p, p.facing);
      kit.soft([0, 0, 0.02], [0.98, 0.98, 0.07], P.plastic, 0.03, SOFT_WHITE);
      kit.box([0, 0, 0.057], [0.84, 0.84, 0.01], P.white);
      for (const a of [0, 1]) for (const o of [-0.27, 0.27]) kit.box(a ? [o, 0, 0.066] : [0, o, 0.066], a ? [0.03, 0.82, 0.016] : [0.82, 0.03, 0.016], P.metal);
      for (let i = 0; i < 8; i++) { // rods and rollers
        const a = i * Math.PI / 4 + Math.PI / 8, c = Math.cos(a), d = Math.sin(a), R = 0.43 / Math.max(Math.abs(c), Math.abs(d));
        kit.cyl([c * 0.1, d * 0.1, 0.085], [c * R, d * R, 0.085], 0.009, P.metal, 12); kit.box([c * R, d * R, 0.08], [0.05, 0.05, 0.03], P.metal); kit.cyl([c * R, d * R, 0.09], [c * R, d * R, 0.105], 0.015, P.darkMetal, 16);
      }
      kit.cyl([0, 0, 0.06], [0, 0, 0.11], 0.12, P.metal, 40, null, 0.105); kit.cyl([0, 0, 0.11], [0, 0, 0.13], 0.035, P.darkMetal, 24);
      kit.box([0.07, 0, 0.135], [0.2, 0.032, 0.014], P.metal); kit.cyl([0.155, 0, 0.14], [0.155, 0, 0.215], 0.016, P.plastic, 18, C(0.72, 0.1, 0.06)); // crank handle
      kit.torus([0, 0.27, 0.075], 0.075, 0.014, P.metal); kit.cyl([0, 0.27, 0.06], [0, 0.27, 0.078], 0.07, P.glassDark, 32);
      kit.box([-0.26, -0.33, 0.0755], [0.2, 0.07, 0.002], P.plastic, null, C(0.75, 0.55, 0.05)); kit.box([0.28, 0.35, 0.0755], [0.15, 0.06, 0.002], P.white);
      for (const x of [-0.31, 0.31]) kit.tube([[x, -0.16, 0.06], [x, -0.15, 0.12], [x, 0.09, 0.12], [x, 0.1, 0.06]], 0.013, P.blueRail, null, 12);
      gauge(-0.27, 0.33, 0.032, 0.062);
      kit.pop();
    },
    roboticsWorkstation(p) {
      kit.frame(p.p, p.facing);
      kit.soft([0, 0, -0.03], [0.52, 0.34, 0.07], P.plastic, 0.014, C(0.13, 0.135, 0.15));
      for (const x of [-0.125, 0.125]) { kit.box([x, 0.055, 0.008], [0.235, 0.17, 0.016], P.plastic); screen(0.205, 0.138, x < 0 ? 'robotics0' : 'robotics1', new THREE.Matrix4().makeTranslation(x, 0.055, 0.0166)); }
      for (let i = 0; i < 10; i++) kit.box([-0.09 + (i % 5) * 0.045, -0.075 - Math.floor(i / 5) * 0.036, 0.008], [0.034, 0.026, 0.012], P.plastic, null, i === 9 ? C(0.6, 0.09, 0.06) : GREY);
      for (const x of [-0.19, 0.19]) { // hand controllers with rubber boots: one twists, one moves
        kit.cyl([x, -0.1, 0.0], [x, -0.1, 0.016], 0.05, P.metal, 30); kit.sleeve([[x, -0.1, 0.012], [x, -0.1, 0.03], [x, -0.1, 0.05]], (t) => 0.036 - 0.02 * t + 0.003 * Math.sin(t * 22), P.plastic, RUBBER, 24, 30);
        kit.cyl([x, -0.1, 0.05], [x, -0.095, 0.085], 0.01, P.metal, 14);
        if (x > 0) kit.sleeve([[x, -0.095, 0.08], [x, -0.09, 0.12], [x, -0.075, 0.165], [x, -0.06, 0.185]], (t, q) => 0.0175 + 0.0035 * Math.sin(t * 7) + 0.002 * Math.sin(q * 4), P.plastic, BLACK, 18, 24);
        else { kit.torus([x, -0.093, 0.105], 0.032, 0.0095, P.plastic, [0, 0.1, 1], BLACK, 28); kit.cyl([x - 0.032, -0.093, 0.105], [x + 0.032, -0.093, 0.105], 0.007, P.metal, 12); }
      }
      for (const x of [-0.24, 0.24]) kit.cyl([x * 0.7, 0.13, -0.06], [x * 0.5, 0.2, -0.2], 0.013, P.metal, 14);
      lead([[0.2, 0.1, -0.06], [0.3, 0.12, -0.1], [0.32, 0.22, -0.16]], 0.007, BLACK, 8);
      for (let i = 0; i < 6; i++) lights.push([kit.M.clone(), [-0.1 + i * 0.04, -0.142, 0.0062], i === 4 ? C(1, 0.55, 0.05) : C(0.1, 1, 0.25)]);
      kit.pop();
    },
    cupolaBag(p) {
      kit.frame(p.p, [0, -1, 0], [1, 0, 0]);
      kit.soft([0, 0, 0], [0.38, 0.26, 0.16], P.fabric, 0.04, null, 3);
      kit.box([0, 0.131, 0.0], [0.3, 0.004, 0.012], P.darkMetal); // zipper
      kit.pop();
    },
    crewQuarters(p) {
      // a pleated curtain hanging from a rail, drawn part of the way across, with a name card
      const n = p.n, ex = p.ex, W = p.size[0] - 0.05, H = p.size[1] - 0.05;
      kit.frame(p.p, n, ex); // local y runs along the opening's long side
      for (const s of [-1, 1]) kit.box([s * (H / 2 + 0.012), 0, 0.004], [0.022, W + 0.05, 0.02], P.metal);
      kit.cyl([-H / 2 + 0.03, -W / 2, 0.0], [-H / 2 + 0.03, W / 2, 0.0], 0.006, P.metal, 8);
      const open = rng.range(0.28, 0.5), w = W * (1 - open), g = new THREE.PlaneGeometry(H - 0.05, w, 24, 110), q = g.attributes.position, ph = rng.range(0, 6);
      for (let i = 0; i < q.count; i++) {
        const x = q.getX(i), y = q.getY(i), t = x / H + 0.5; // pleats are tight at the rail and loosen away from it
        q.setZ(i, -0.02 + Math.sin(y * 62 + ph + Math.sin(y * 9) * 1.5 + t * 0.8) * (0.014 + 0.012 * t) + 0.012 * Math.sin(x * 5 + y * 7) * t);
        q.setY(i, y - open * W / 2 + 0.03 * t * Math.sin(x * 3.1 + ph));
      }
      g.computeVertexNormals();
      const back = g.clone(), ix = back.index.array; // a second, reversed layer so the inside is lit too
      for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
      back.computeVertexNormals();
      for (const layer of [g, back]) kit.add(layer, P.fabric, null, C(0.62, 0.66, 0.72));
      for (let y = -W / 2; y < W / 2 - open * W; y += 0.075) kit.cyl([-H / 2 + 0.03, y, -0.004], [-H / 2 + 0.03, y + 0.004, -0.004], 0.011, P.plastic, 10);
      kit.box([0, W / 2 - 0.09, 0.012], [0.09, 0.14, 0.003], P.white);
      kit.pop();
    },
    glovebox(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.09], [0.9, 0.55, 0.19], P.white);
      // sloping window in a bolted frame, lit work space behind it
      kit.push(new THREE.Matrix4().makeTranslation(0, 0.055, 0.205).multiply(new THREE.Matrix4().makeRotationX(-0.16)));
      kit.box([0, 0, 0], [0.76, 0.34, 0.006], P.glassDark);
      for (const s of [-1, 1]) { kit.box([s * 0.4, 0, 0.004], [0.04, 0.42, 0.03], P.metal); kit.box([0, s * 0.19, 0.004], [0.84, 0.04, 0.03], P.metal); }
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) kit.cyl([-0.38 + i * 0.095, s * 0.19, 0.018], [-0.38 + i * 0.095, s * 0.19, 0.023], 0.006, P.darkMetal, 6);
      lights.push([kit.M.clone(), [0, 0.16, 0.021], C(0.75, 0.85, 1.0), 1.5]);
      kit.pop();
      for (const x of [-0.2, 0.2]) { // glove ports: a collar, then a crumpled glove floating out
        kit.add(new THREE.TorusGeometry(0.078, 0.012, 10, 28), P.metal, new THREE.Matrix4().makeTranslation(x, -0.12, 0.235));
        kit.cyl([x, -0.12, 0.18], [x, -0.12, 0.236], 0.075, P.darkMetal, 24);
        kit.sleeve([[x, -0.12, 0.225], [x * 1.05, -0.128, 0.27], [x * 1.09, -0.135, 0.32], [x * 1.10, -0.135, 0.372]], (t, a) => (0.072 - 0.034 * t ** 0.8) * (1 + 0.055 * Math.sin(t * 58) + 0.03 * Math.sin(a * 3 + t * 17)), P.plastic, C(0.03, 0.031, 0.034), 40, 90);
      }
      kit.box([0, -0.245, 0.2], [0.85, 0.05, 0.03], P.darkMetal);
      screen(0.12, 0.07, 'glovebox', new THREE.Matrix4().makeTranslation(0.33, -0.21, 0.217));
      kit.box([0.33, -0.21, 0.208], [0.14, 0.085, 0.016], P.plastic);
      for (let i = 0; i < 4; i++) kit.cyl([-0.34 + i * 0.05, -0.245, 0.215], [-0.34 + i * 0.05, -0.245, 0.235], 0.012, P.plastic, 14, C(0.2, 0.2, 0.21));
      panelLEDs(0.2, 0.02, 4, 0.217);
      kit.pop();
    },
    veggie(p) {
      // plant growth unit: an open tray of seed pillows under pink light, with clear bellows gathered at the sides
      kit.frame(p.p, p.facing);
      kit.box([0, -0.235, 0.12], [0.5, 0.03, 0.26], P.white); // tray
      kit.box([0, 0.235, 0.12], [0.5, 0.05, 0.26], P.white); // lamp housing
      kit.box([0, 0, -0.005], [0.5, 0.45, 0.012], P.metal); // reflective back
      for (const x of [-1, 1]) for (const z of [0.012, 0.235]) kit.cyl([x * 0.235, -0.22, z], [x * 0.235, 0.21, z], 0.007, P.metal, 10);
      for (const x of [-1, 1]) for (let i = 0; i < 6; i++) kit.box([x * (0.236 - (i % 2) * 0.009), 0, 0.03 + i * 0.036], [0.003, 0.41, 0.04], P.white, [0, (i % 2 ? 0.5 : -0.5), 0]);
      const leaf = (at, yaw, len, wid, lift, col) => { // lettuce blade: ruffled edge, sunken midrib with side veins, paler base, darker tip
        const g = new THREE.PlaneGeometry(wid, len, 16, 26), q = g.attributes.position, tone = new Float32Array(q.count * 3), ph = yaw * 7;
        for (let i = 0; i < q.count; i++) {
          const t = q.getY(i) / len + 0.5, u = q.getX(i) / wid * 2, au = Math.abs(u), w = 0.10 + 0.90 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.03 + t * 0.95)), 0.62) * (0.45 + 0.55 * Math.min(1, t * 1.7)), ruffle = au ** 3 * t * (Math.sin(t * 27 + ph + u * 2) + 0.6 * Math.sin(t * 51 + ph * 2));
          const rib = Math.exp(-((u * w / 0.09) ** 2)), side = Math.pow(0.5 + 0.5 * Math.cos((t * 7.5 - au * 1.5) * Math.PI * 2), 10) * (1 - au) * Math.min(1, au * 6), puff = (1 - side) * 0.0016 * Math.sin(t * 40 + ph) * Math.sin(u * 7);
          const z = au ** 1.6 * wid * 0.20 * w + ruffle * wid * 0.11 - 0.0022 * rib - 0.0011 * side + puff, a = t * lift;
          q.setXYZ(i, u * wid * 0.5 * w * (1 + 0.05 * Math.sin(t * 33 + ph)), t * len * Math.cos(a) + z * -Math.sin(a) * 0.4, t * len * Math.sin(a) + z);
          const pale = Math.min(0.85, Math.max(0, 0.75 - t * 2.4) + rib * 0.42 * (1 - t * 0.6) + side * 0.22), d = 0.82 + 0.30 * t + 0.10 * ruffle, base = [0.42, 0.50, 0.22]; tone.set([col.r, col.g, col.b].map((v, k) => (v * d) * (1 - pale) + base[k] * pale), i * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(tone, 3)); g.computeVertexNormals();
        const b = g.clone(), ix = b.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; b.computeVertexNormals();
        const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
        kit.add(g, P.leaf ?? P.plastic, m); kit.add(b, P.leaf ?? P.plastic, m);
      };
      for (let i = 0; i < 6; i++) {
        const x = -0.135 + (i % 3) * 0.135, z = 0.075 + Math.floor(i / 3) * 0.095, red = i === 1 || i === 5;
        kit.soft([x, -0.198, z], [0.12, 0.045, 0.095], P.fabric, 0.016, C(0.92, 0.9, 0.84), i);
        const n = rng.int(8, 12);
        for (let l = 0; l < n; l++) {
          const inner = l / n, g = rng.range(0.8, 1.15);
          leaf([x, -0.178, z], l * 2.4 + rng.range(-0.3, 0.3), 0.06 + 0.065 * (1 - Math.abs(inner - 0.4)) * rng.range(0.7, 1.1), rng.range(0.035, 0.055), 0.45 + 1.1 * (1 - inner), red ? C(0.24 * g, 0.05 * g, 0.08 * g) : C(0.10 * g, 0.30 * g, 0.045 * g));
        }
      }
      for (let i = 0; i < 40; i++) lights.push([kit.M.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), [-0.2 + (i % 10) * 0.044, 0.05 + Math.floor(i / 10) * 0.05, -0.209], i % 4 === 1 ? C(0.35, 0.25, 1) : C(1.0, 0.12, 0.45), 1.6]);
      kit.box([0.14, 0.235, 0.252], [0.14, 0.03, 0.004], P.plastic); panelLEDs(0.1, 0.01, 2, 0.2545);
      kit.pop();
    },
    fluidsRack(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.06], [0.9, 1.36, 0.1], P.white);
      // top: computer drawer with a bezelled display and keys
      face(0.5, 0.29, true);
      kit.box([0.18, 0.5, 0.144], [0.24, 0.16, 0.012], P.plastic);
      screen(0.21, 0.13, 'fluids', new THREE.Matrix4().makeTranslation(0.18, 0.5, 0.1512));
      for (let i = 0; i < 12; i++) kit.box([-0.24 + (i % 4) * 0.045, 0.545 - Math.floor(i / 4) * 0.045, 0.144], [0.032, 0.032, 0.01], P.plastic, null, i === 11 ? C(0.6, 0.12, 0.08) : C(0.42, 0.43, 0.45));
      // second: pump drawer with hoses between quick-connect fittings
      face(0.17, 0.29, false);
      const fit = [-0.24, -0.12, 0, 0.12, 0.24];
      for (const x of fit) for (const v of [-1, 1]) { kit.cyl([x, 0.17 + v * 0.075, 0.14], [x, 0.17 + v * 0.075, 0.165], 0.016, P.metal, 16); kit.cyl([x, 0.17 + v * 0.075, 0.146], [x, 0.17 + v * 0.075, 0.153], 0.022, P.metal, 6); }
      for (const [i, j, col] of [[0, 1, C(0.75, 0.78, 0.8)], [2, 4, C(0.2, 0.35, 0.65)], [3, 1, C(0.7, 0.3, 0.16)]]) if (new THREE.Vector3((fit[i] + fit[j]) / 2, 0.17, 0.2).applyMatrix4(kit.M).distanceTo(new THREE.Vector3(-0.36, 0.1, -0.75)) > 0.5) kit.tube([[fit[i], 0.245, 0.16], [fit[i], 0.245, 0.2], [(fit[i] + fit[j]) / 2, 0.17, 0.215], [fit[j], 0.095, 0.2], [fit[j], 0.095, 0.16]], 0.009, P.cable, col, 10);
      // third: valve and gauge drawer
      face(-0.16, 0.29, true);
      for (let i = 0; i < 3; i++) {
        const x = -0.2 + i * 0.2;
        kit.cyl([x, -0.115, 0.14], [x, -0.115, 0.158], 0.042, P.metal, 28); kit.cyl([x, -0.115, 0.158], [x, -0.115, 0.1585], 0.036, P.white, 28);
        kit.box([x, -0.115, 0.1595], [0.002, 0.03, 0.001], P.darkMetal, [0, 0, rng.range(-1.6, 1.6)]);
        knob(x - 0.045, -0.225, 0.02); knob(x + 0.045, -0.225, 0.02);
      }
      // bottom: cooling grille
      face(-0.49, 0.29, false);
      for (let i = 0; i < 13; i++) kit.box([0, -0.585 + i * 0.016, 0.142], [0.56, 0.007, 0.012], P.darkMetal, [0.5, 0, 0]);
      for (let i = 0; i < 6; i++) lights.push([kit.M.clone(), [-0.27 + i * 0.022, 0.385, 0.1412], i === 4 ? C(1, 0.55, 0.05) : C(0.1, 1, 0.25)]);
      kit.pop();
    },
    bike(p) {
      // z points away from the deck (which is at z = -0.28), y along the module
      kit.frame(p.p, p.facing, [1, 0, 0]);
      for (const x of [-0.2, 0.2]) { kit.box([x, 0, -0.265], [0.05, 0.95, 0.03], P.metal); for (const y of [-0.4, 0.4]) kit.cyl([x, y, -0.25], [x, y, -0.2], 0.022, P.plastic, 14, RUBBER); }
      kit.box([0, 0, -0.185], [0.48, 0.9, 0.025], P.metal);
      { const s = new THREE.Shape(); s.moveTo(-0.13, -0.15); s.lineTo(0.31, -0.15); s.quadraticCurveTo(0.375, -0.15, 0.37, -0.09); s.absarc(0.2, -0.01, 0.17, -0.45, 2.1, false); s.quadraticCurveTo(0.03, 0.132, -0.08, 0.128); s.quadraticCurveTo(-0.13, 0.125, -0.13, 0.08); s.closePath(); // side view: y along, z up
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.20, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 5, curveSegments: 28 }).translate(0, 0, -0.10); kit.add(g, P.plastic, new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)), SOFT_WHITE);
        for (const q of [-1, 1]) { kit.cyl([q * 0.112, 0.2, -0.01], [q * 0.119, 0.2, -0.01], 0.135, P.plastic, 64, GREY); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; kit.cyl([q * 0.119, 0.2 + Math.cos(a) * 0.122, -0.01 + Math.sin(a) * 0.122], [q * 0.122, 0.2 + Math.cos(a) * 0.122, -0.01 + Math.sin(a) * 0.122], 0.005, P.metal, 12); } } }
      kit.box([0, 0.12, 0.132], [0.16, 0.3, 0.01], P.plastic, null, GREY);
      for (let i = 0; i < 9; i++) kit.box([0, 0.0 + i * 0.03, 0.138], [0.13, 0.012, 0.006], P.plastic, null, BLACK);
      for (const s of [-1, 1]) { // cranks and strapped pedals
        const cy = 0.2, cz = -0.01, a = s > 0 ? 0.7 : 0.7 + Math.PI, py = cy + Math.cos(a) * 0.16, pz = cz + Math.sin(a) * 0.16, X = s * 0.155;
        kit.cyl([s * 0.11, cy, cz], [s * 0.17, cy, cz], 0.022, P.metal, 18); kit.torus([s * 0.128, cy, cz], 0.075, 0.006, P.metal, [1, 0, 0]);
        kit.cyl([X, cy, cz], [X, py, pz], 0.013, P.metal, 12); kit.cyl([X, py, pz], [X + s * 0.11, py, pz], 0.008, P.metal, 10);
        kit.box([X + s * 0.065, py, pz], [0.09, 0.1, 0.022], P.plastic, [0.3, 0, 0], BLACK);
        kit.sleeve([[X + s * 0.02, py, pz + 0.01], [X + s * 0.03, py, pz + 0.075], [X + s * 0.1, py, pz + 0.075], [X + s * 0.11, py, pz + 0.01]], () => 0.012, P.fabric, GREY, 8, 14);
      }
      kit.cyl([0, 0.4, -0.16], [0, 0.47, 0.5], 0.02, P.metal, 16); // handlebar stem, bar, grips
      kit.tube([[-0.24, 0.38, 0.54], [-0.2, 0.47, 0.52], [0, 0.48, 0.5], [0.2, 0.47, 0.52], [0.24, 0.38, 0.54]], 0.013, P.metal, null, 12);
      for (const s of [-1, 1]) kit.cyl([s * 0.238, 0.385, 0.54], [s * 0.207, 0.46, 0.523], 0.018, P.plastic, 14, RUBBER);
      kit.push(new THREE.Matrix4().makeTranslation(0, 0.47, 0.57).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.5)).multiply(new THREE.Matrix4().makeRotationZ(0)));
      kit.box([0, 0, 0], [0.19, 0.13, 0.022], P.plastic); screen(0.16, 0.1, 'bike', new THREE.Matrix4().makeTranslation(0, 0, 0.0115));
      kit.pop();
      kit.cyl([0, -0.38, -0.17], [0, -0.42, 0.42], 0.018, P.metal, 14); kit.soft([0, -0.42, 0.42], [0.34, 0.07, 0.26], P.fabric, 0.03, GREY, 4); // back rest
      lead([[0.1, -0.1, -0.1], [0.3, -0.3, -0.15], [0.42, -0.25, -0.24], [0.6, -0.4, -0.27]], 0.006, RUBBER);
      kit.pop();
    },
    workstation(p) {
      kit.frame(p.p, p.facing);
      laptop(rng.chance(0.5) ? 'lab0' : 'lab1');
      kit.pop();
    },
    galleyTable(p) {
      // z is up from the deck (at z = -0.55), y along the module
      kit.frame(p.p, p.facing, [1, 0, 0]);
      kit.soft([0, 0, 0], [0.62, 1.0, 0.026], P.plastic, 0.011, C(0.36, 0.42, 0.48));
      for (const s of [-1, 1]) { // edge rail for hooking feet and hands
        kit.cyl([s * 0.345, -0.49, 0.004], [s * 0.345, 0.49, 0.004], 0.011, P.metal, 12); kit.cyl([-0.3, s * 0.535, 0.004], [0.3, s * 0.535, 0.004], 0.011, P.metal, 12);
        for (const q of [-1, 1]) kit.tube([[s * 0.345, q * 0.49, 0.004], [s * 0.332, q * 0.522, 0.004], [s * 0.3, q * 0.535, 0.004]], 0.011, P.metal, null, 12);
        for (const y of [-0.3, 0.3]) kit.cyl([s * 0.3, y, 0.0], [s * 0.345, y, 0.004], 0.007, P.metal, 10);
      }
      for (const y of [-0.38, 0.38]) { for (const x of [-0.24, 0.24]) kit.cyl([x, y, -0.012], [x * 0.7, y, -0.54], 0.014, P.metal, 12); kit.cyl([-0.18, y, -0.42], [0.18, y, -0.42], 0.012, P.blueRail, 12); }
      for (const x of [-0.2, 0, 0.2]) kit.box([x, 0, 0.0142], [0.022, 0.92, 0.0015], P.fabric, null, C(0.85, 0.84, 0.78)); // velcro strips
      const food = [C(0.72, 0.6, 0.38), C(0.86, 0.86, 0.82), C(0.55, 0.26, 0.15), C(0.38, 0.45, 0.25), C(0.8, 0.68, 0.3)];
      [[-0.2, -0.33], [0.02, -0.36], [0.2, -0.08], [-0.17, 0.02], [0.18, 0.33]].forEach(([x, y], i) => pouch([x, y, 0.03], [rng.range(-0.12, 0.12), 0, rng.range(-0.5, 0.5)], food[i]));
      kit.box([-0.05, 0.25, 0.022], [0.24, 0.32, 0.012], P.metal); // tray with magnets, cutlery and scissors
      for (const [x, k] of [[-0.12, 0], [-0.07, 1], [-0.02, 2]]) { kit.cyl([x, 0.13, 0.034], [x, 0.29, 0.034], 0.0042, P.metal, 8); if (k === 1) for (let q = -1; q < 2; q++) kit.cyl([x + q * 0.006, 0.29, 0.034], [x + q * 0.006, 0.34, 0.034], 0.0016, P.metal, 6); else kit.soft([x, 0.32, 0.034], [0.028, 0.06, 0.006], P.metal, 0.003); }
      for (const s of [-1, 1]) { kit.torus([0.035 + s * 0.017, 0.16, 0.034], 0.015, 0.0035, P.plastic, [0, 0, 1], C(0.75, 0.2, 0.08), 18); kit.box([0.035 - s * 0.006, 0.24, 0.034 + s * 0.001], [0.01, 0.13, 0.002], P.metal, [0, 0, s * 0.1]); }
      for (const [x, y, col] of [[0.23, -0.32, C(0.7, 0.12, 0.08)], [0.24, 0.12, C(0.12, 0.3, 0.1)]]) { for (const [pts, m] of [[[[0, 0], [0.022, 0], [0.0245, 0.003], [0.025, 0.03], [0.0232, 0.052], [0.0245, 0.075], [0.0235, 0.092], [0.016, 0.104], [0.0125, 0.107], [0, 0.107]], col], [[[0, 0.105], [0.0145, 0.105], [0.0150, 0.107], [0.0145, 0.119], [0.0105, 0.123], [0.0062, 0.134], [0.0034, 0.150], [0.0016, 0.151], [0, 0.151]], SOFT_WHITE]]) kit.add(new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(...q)), 36).rotateX(Math.PI / 2), P.plastic, new THREE.Matrix4().makeTranslation(x, y, 0.014), m); kit.sleeve([[x, y, 0.05], [x, y, 0.085]], () => 0.0254, P.plastic, C(0.85, 0.84, 0.78), 36, 2); } // sauce bottles
      kit.soft([-0.23, 0.42, 0.05], [0.12, 0.09, 0.07], P.fabric, 0.02, C(0.55, 0.72, 0.82), 2); kit.soft([-0.23, 0.42, 0.095], [0.05, 0.03, 0.035], P.fabric, 0.012, C(0.95, 0.95, 0.95), 5); // wipes
      kit.pop();
    },
    foodWarmer(p) {
      kit.frame(p.p, p.facing); // wall is 0.2 behind
      kit.box([-0.05, 0, -0.03], [0.96, 0.44, 0.34], P.white);
      kit.box([-0.27, 0, 0.145], [0.46, 0.38, 0.016], P.metal); // open warmer with pouches held by bungees
      kit.box([-0.27, 0, 0.154], [0.41, 0.33, 0.004], P.plastic, null, BLACK);
      for (let i = 0; i < 3; i++) pouch([-0.4 + i * 0.13, rng.range(-0.02, 0.03), 0.168], [0, 0, rng.range(-0.12, 0.12)], [C(0.72, 0.6, 0.38), C(0.55, 0.26, 0.15), C(0.38, 0.45, 0.25)][i]);
      for (const y of [-0.07, 0.07]) kit.tube([[-0.46, y, 0.16], [-0.4, y, 0.187], [-0.27, y, 0.184], [-0.14, y, 0.187], [-0.08, y, 0.16]], 0.004, P.cable, C(0.1, 0.2, 0.6), 8);
      kit.box([0.21, 0.1, 0.146], [0.4, 0.17, 0.012], P.plastic, null, GREY); // water dispenser: dial, buttons, needle
      kit.cyl([0.1, 0.1, 0.15], [0.1, 0.1, 0.175], 0.034, P.plastic, 24, BLACK, 0.029); kit.box([0.1, 0.122, 0.176], [0.004, 0.02, 0.003], P.white);
      for (const [x, col] of [[0.22, C(0.6, 0.09, 0.06)], [0.3, C(0.08, 0.2, 0.6)]]) kit.cyl([x, 0.1, 0.15], [x, 0.1, 0.165], 0.02, P.plastic, 20, col);
      kit.box([0.21, -0.08, 0.17], [0.13, 0.05, 0.06], P.metal); kit.cyl([0.21, -0.105, 0.18], [0.21, -0.14, 0.18], 0.009, P.metal, 12); kit.cyl([0.21, -0.14, 0.18], [0.21, -0.165, 0.18], 0.0022, P.metal, 8);
      lead([[0.36, -0.12, 0.14], [0.45, -0.2, 0.2], [0.4, -0.34, 0.16], [0.42, -0.5, 0.0]], 0.009, C(0.7, 0.72, 0.74));
      for (let i = 0; i < 3; i++) lights.push([kit.M.clone(), [0.36, 0.13 - i * 0.03, 0.1535], i ? C(0.1, 1, 0.25) : C(1, 0.55, 0.05)]);
      kit.pop();
    },
    commsStation(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.03], [0.74, 0.44, 0.12], P.white);
      kit.box([-0.16, 0, 0.1], [0.34, 0.27, 0.024], P.plastic); kit.box([-0.16, 0, 0.1125], [0.29, 0.2, 0.002], P.glassDark);
      screen(0.27, 0.18, 'comms', new THREE.Matrix4().makeTranslation(-0.16, 0, 0.1142));
      kit.box([0.2, 0.06, 0.1], [0.28, 0.24, 0.024], P.plastic, null, C(0.13, 0.135, 0.15));
      kit.cyl([0.13, 0.08, 0.112], [0.13, 0.08, 0.135], 0.036, P.metal, 32, null, 0.033); kit.cyl([0.143, 0.097, 0.135], [0.143, 0.097, 0.138], 0.006, P.plastic, 10); // tuning dial
      for (let i = 0; i < 4; i++) knob(0.205 + (i % 2) * 0.06, 0.12 - Math.floor(i / 2) * 0.065, 0.014, 0.112);
      for (let i = 0; i < 6; i++) kit.box([0.1 + i * 0.038, -0.02, 0.114], [0.027, 0.018, 0.008], P.plastic, null, GREY);
      kit.box([0.2, -0.135, 0.1], [0.28, 0.1, 0.024], P.plastic, null, C(0.13, 0.135, 0.15)); // loudspeaker
      for (let i = 0; i < 50; i++) kit.cyl([0.08 + (i % 10) * 0.017, -0.105 - Math.floor(i / 10) * 0.015, 0.112], [0.08 + (i % 10) * 0.017, -0.105 - Math.floor(i / 10) * 0.015, 0.1125], 0.0045, P.plastic, 8, C(0.01, 0.01, 0.01));
      // microphone and headset on coiled leads
      const coil = (a, b, n) => { const pts = []; for (let i = 0; i <= n * 8; i++) { const t = i / (n * 8), w = i / 8 * Math.PI * 2; pts.push([a[0] + (b[0] - a[0]) * t + Math.cos(w) * 0.008 + Math.sin(t * 3.1) * 0.05, a[1] + (b[1] - a[1]) * t + Math.sin(w) * 0.008, a[2] + (b[2] - a[2]) * t + Math.sin(t * 3.1) * 0.05]); } const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), n * 14, 0.0026, 6, false); kit.add(g, P.cable, null, RUBBER); };
      coil([0.31, -0.16, 0.115], [0.42, -0.02, 0.2], 14); kit.soft([0.43, 0.03, 0.21], [0.055, 0.1, 0.04], P.plastic, 0.016, BLACK); kit.box([0.402, 0.04, 0.21], [0.006, 0.04, 0.02], P.metal);
      coil([-0.3, -0.16, 0.11], [-0.42, -0.24, 0.2], 12);
      kit.tube([[-0.5, -0.24, 0.2], [-0.505, -0.17, 0.2], [-0.42, -0.12, 0.2], [-0.335, -0.17, 0.2], [-0.34, -0.24, 0.2]], 0.007, P.plastic, BLACK, 10);
      for (const x of [-0.497, -0.343]) { kit.cyl([x - 0.012, -0.25, 0.2], [x + 0.012, -0.25, 0.2], 0.036, P.plastic, 24, BLACK); kit.torus([x + (x < -0.42 ? 0.016 : -0.016), -0.25, 0.2], 0.026, 0.011, P.fabric, [1, 0, 0], GREY, 24); }
      for (let i = 0; i < 5; i++) lights.push([kit.M.clone(), [0.08 + i * 0.02, 0.165, 0.1125], i === 3 ? C(1, 0.55, 0.05) : C(0.1, 1, 0.25)]);
      kit.pop();
    },
    treadmill(p) {
      // mounted on the wall (0.12 behind): the runner's body points into the room, along z
      kit.frame(p.p, p.facing);
      kit.box([0, 0, -0.02], [1.95, 0.78, 0.18], P.white);
      kit.box([0, 0, 0.078], [1.66, 0.52, 0.016], P.plastic, null, RUBBER);
      for (let i = 0; i < 41; i++) kit.box([-0.8 + i * 0.04, 0, 0.088], [0.034, 0.5, 0.006], P.metal); // aluminium belt slats
      for (const s of [-1, 1]) {
        kit.box([0, s * 0.31, 0.085], [1.8, 0.1, 0.022], P.plastic, null, GREY); kit.box([0, s * 0.31, 0.097], [1.6, 0.06, 0.002], P.fabric, null, RUBBER); // foot rails with grip tape
        kit.cyl([s * 0.86, -0.27, 0.075], [s * 0.86, 0.27, 0.075], 0.03, P.metal, 20);
        for (let i = 0; i < 6; i++) kit.cyl([-0.8 + i * 0.32, s * 0.35, 0.097], [-0.8 + i * 0.32, s * 0.35, 0.101], 0.008, P.metal, 12);
      }
      for (const s of [-1, 1]) kit.tube([[0.88, s * 0.36, 0.07], [0.9, s * 0.36, 0.5], [0.84, s * 0.34, 0.86], [0.66, s * 0.3, 0.92]], 0.017, P.metal, null, 12);
      kit.cyl([0.84, -0.345, 0.86], [0.84, 0.345, 0.86], 0.016, P.metal, 14);
      for (const s of [-1, 1]) kit.cyl([0.64, s * 0.295, 0.925], [0.77, s * 0.325, 0.885], 0.023, P.plastic, 14, RUBBER);
      kit.push(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)).setPosition(0.85, 0, 0.95)); // console faces the runner (-x)
      kit.box([0, 0, 0], [0.42, 0.26, 0.03], P.plastic); kit.box([0, -0.09, -0.018], [0.3, 0.04, 0.008], P.plastic, null, GREY);
      screen(0.3, 0.16, 'treadmill', new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0.03, -0.0157));
      kit.pop();
      // running harness hanging loose on its bungees
      for (const s of [-1, 1]) {
        kit.sleeve([[-0.15, s * 0.08, 0.52], [-0.24, s * 0.1, 0.66], [-0.12, s * 0.09, 0.74], [0.0, s * 0.09, 0.66], [-0.05, s * 0.1, 0.5]], (t, a) => 0.012 + 0.014 * Math.abs(Math.cos(a)), P.fabric, C(0.12, 0.2, 0.42), 10, 24);
        kit.tube([[-0.1, s * 0.17, 0.46], [-0.06, s * 0.24, 0.3], [0, s * 0.33, 0.1]], 0.007, P.cable, C(0.7, 0.55, 0.1), 8);
        kit.torus([-0.1, s * 0.17, 0.46], 0.016, 0.004, P.metal, [1, 0, 0], null, 18);
      }
      kit.sleeve([[-0.18, -0.17, 0.46], [-0.24, 0, 0.47], [-0.18, 0.17, 0.46], [-0.02, 0.17, 0.46], [0.04, 0, 0.47], [-0.02, -0.17, 0.46], [-0.17, -0.18, 0.46]], (t, a) => 0.014 + 0.03 * Math.abs(Math.sin(a)), P.fabric, C(0.15, 0.17, 0.2), 10, 48);
      kit.pop();
    },
    resistiveDevice(p) {
      // z is up from the deck (at z = -0.35)
      kit.frame(p.p, p.facing, [1, 0, 0]);
      for (const x of [-0.5, 0.5]) kit.box([x, 0, -0.32], [0.06, 0.95, 0.05], P.metal);
      kit.box([0, 0.1, -0.285], [1.0, 0.6, 0.03], P.metal);
      for (let i = 0; i < 14; i++) for (let j = 0; j < 8; j++) kit.box([-0.44 + i * 0.068, -0.14 + j * 0.068, -0.268], [0.034, 0.009, 0.005], P.metal, [0, 0, (i + j) % 2 ? 0.78 : -0.78]); // tread plate
      for (const x of [-0.36, 0.36]) { // vacuum cylinders with rods, rings and hoses
        kit.cyl([x, -0.36, -0.3], [x, -0.3, 0.2], 0.075, P.plastic, 28, SOFT_WHITE);
        for (const t of [0.02, 0.5, 0.98]) kit.torus([x, -0.36 + 0.06 * t, -0.3 + 0.5 * t], 0.077, 0.008, P.metal, [0, 0.12, 1]);
        kit.cyl([x, -0.3, 0.2], [x, -0.275, 0.42], 0.022, P.metal, 16); kit.sphere([x, -0.273, 0.43], 0.032, P.metal, null, 16);
        kit.cyl([x, -0.273, 0.43], [x * 1.05, 0.16, 0.36], 0.02, P.metal, 14); kit.sphere([x * 1.05, 0.16, 0.36], 0.028, P.metal, null, 14);
        lead([[x, -0.42, -0.2], [x * 0.75, -0.48, -0.14], [x * 0.4, -0.46, -0.22]], 0.01, RUBBER);
      }
      kit.cyl([-0.62, 0.16, 0.36], [0.62, 0.16, 0.36], 0.0155, P.metal, 18); // lifting bar with grips and collars
      for (const s of [-1, 1]) { kit.cyl([s * 0.16, 0.16, 0.36], [s * 0.31, 0.16, 0.36], 0.0185, P.plastic, 16, RUBBER); kit.cyl([s * 0.44, 0.16, 0.36], [s * 0.47, 0.16, 0.36], 0.03, P.plastic, 20, C(0.6, 0.09, 0.06)); kit.soft([s * 0.09, 0.16, 0.375], [0.13, 0.08, 0.07], P.fabric, 0.03, C(0.12, 0.2, 0.42), s); }
      kit.cyl([0.56, -0.38, -0.3], [0.56, -0.38, 0.55], 0.015, P.metal, 12);
      kit.push(new THREE.Matrix4().makeTranslation(0.5, -0.36, 0.6).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI)));
      kit.box([0, 0, 0], [0.26, 0.18, 0.02], P.plastic); screen(0.22, 0.14, 'treadmill', new THREE.Matrix4().makeTranslation(0, 0, 0.0105));
      kit.pop();
      kit.pop();
    },
    toilet(p) {
      kit.frame(p.p, p.facing); // wall is 0.15 behind
      kit.box([0, 0, -0.03], [0.86, 1.5, 0.22], P.white);
      kit.box([0, 0.45, 0.085], [0.7, 0.36, 0.02], P.plastic, null, GREY);
      for (let i = 0; i < 3; i++) { kit.cyl([-0.22 + i * 0.12, 0.5, 0.095], [-0.22 + i * 0.12, 0.5, 0.108], 0.018, P.plastic, 18, [C(0.1, 0.4, 0.12), C(0.6, 0.09, 0.06), SOFT_WHITE][i]); lights.push([kit.M.clone(), [-0.22 + i * 0.12, 0.535, 0.0955], i === 1 ? C(1, 0.55, 0.05) : C(0.1, 1, 0.25)]); }
      gauge(0.2, 0.48, 0.045, 0.095);
      kit.cyl([0, -0.2, 0.08], [0, -0.2, 0.36], 0.15, P.metal, 36, null, 0.13); kit.torus([0, -0.2, 0.36], 0.125, 0.018, P.plastic, [0, 0, 1], SOFT_WHITE, 40); kit.cyl([0, -0.2, 0.355], [0, -0.2, 0.36], 0.115, P.plastic, 30, BLACK); // small seat over the waste canister
      kit.push(new THREE.Matrix4().makeTranslation(0, -0.06, 0.385).multiply(new THREE.Matrix4().makeRotationX(-1.0))); kit.cyl([0, 0.13, -0.006], [0, 0.13, 0.006], 0.135, P.plastic, 36, SOFT_WHITE); kit.pop(); // raised lid
      for (const s of [-1, 1]) kit.tube([[s * 0.2, -0.42, 0.1], [s * 0.26, -0.42, 0.28], [s * 0.26, -0.24, 0.34], [s * 0.2, -0.16, 0.12]], 0.012, P.metal, null, 12); // thigh bars
      const hose = [[0.28, 0.2, 0.1], [0.36, 0.12, 0.28], [0.3, -0.05, 0.36], [0.22, 0.04, 0.46]];
      kit.sleeve(hose, (t) => 0.019 + 0.003 * Math.sin(t * 260), P.plastic, C(0.55, 0.57, 0.6), 14, 160); // ribbed suction hose with funnel
      kit.cyl([0.22, 0.04, 0.46], [0.19, 0.075, 0.52], 0.022, P.plastic, 24, C(0.75, 0.62, 0.1), 0.048);
      kit.soft([-0.3, 0.1, 0.14], [0.2, 0.26, 0.1], P.fabric, 0.03, C(0.8, 0.8, 0.77), 3); // tissues, gloves and wipes in pockets
      kit.soft([-0.3, 0.17, 0.2], [0.08, 0.05, 0.05], P.fabric, 0.015, C(0.95, 0.95, 0.95), 6);
      kit.pop();
    },
    lifeSupport(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, -0.05, 0.03], [0.94, 1.6, 0.18], P.white);
      face(0.55, 0.3, true); kit.box([0.12, 0.55, 0.144], [0.26, 0.18, 0.012], P.plastic);
      screen(0.22, 0.14, 'eclss', new THREE.Matrix4().makeTranslation(0.12, 0.55, 0.1507));
      for (let i = 0; i < 9; i++) lights.push([kit.M.clone(), [-0.27 + (i % 3) * 0.05, 0.6 - Math.floor(i / 3) * 0.05, 0.1412], i === 5 ? C(1, 0.55, 0.05) : C(0.1, 1, 0.25)]);
      // water tanks behind straps, joined by plumbing
      kit.box([0, 0.1, 0.125], [0.84, 0.54, 0.012], P.plastic, null, C(0.1, 0.105, 0.115));
      for (const x of [-0.26, 0, 0.26]) {
        kit.sleeve([[x, -0.12, 0.17], [x, 0.1, 0.17], [x, 0.32, 0.17]], (t) => 0.092 * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 7), 0.5) + 0.004, P.metal, null, 32, 40);
        for (const y of [0.0, 0.2]) kit.torus([x, y, 0.17], 0.096, 0.005, P.plastic, [0, 1, 0], BLACK);
        kit.cyl([x, 0.31, 0.17], [x, 0.35, 0.17], 0.018, P.metal, 16);
      }
      kit.tube([[-0.26, 0.35, 0.17], [-0.22, 0.375, 0.17], [0, 0.378, 0.17], [0.22, 0.375, 0.17], [0.26, 0.35, 0.17]], 0.01, P.metal, null, 12);
      face(-0.32, 0.26, false); for (let i = 0; i < 3; i++) gauge(-0.18 + i * 0.18, -0.29, 0.038); for (let i = 0; i < 4; i++) knob(-0.21 + i * 0.14, -0.385, 0.016);
      face(-0.65, 0.34, false); // filters behind quick-release collars
      for (let i = 0; i < 3; i++) { const x = -0.2 + i * 0.2; kit.cyl([x, -0.65, 0.14], [x, -0.65, 0.2], 0.075, P.plastic, 32, SOFT_WHITE); kit.torus([x, -0.65, 0.185], 0.077, 0.006, P.metal); for (let k = 0; k < 3; k++) kit.box([x, -0.65, 0.203], [0.1, 0.012, 0.008], P.plastic, [0, 0, k * 1.047], C(0.1, 0.25, 0.6)); }
      kit.tube([[0.38, -0.2, 0.14], [0.46, -0.24, 0.2], [0.46, -0.5, 0.2], [0.36, -0.55, 0.14]], 0.012, P.cable, C(0.2, 0.35, 0.65), 12);
      kit.pop();
    },
    suit(p) {
      // a spacesuit on its mount: life-support pack, hard torso, layered cloth limbs, gold visor
      kit.frame(p.p, p.facing); // wall is 0.28 behind
      const W = C(0.74, 0.74, 0.73), stripe = p.id === 'suit-a' ? C(0.62, 0.07, 0.06) : null, G = C(0.42, 0.44, 0.47);
      const cloth = (folds, amp) => (t, a) => 1 + amp * Math.sin(t * folds + Math.sin(a * 2 + t * 9) * 0.9) * (0.7 + 0.3 * Math.sin(a + t * 5));
      for (const x of [-0.24, 0.24]) kit.cyl([x, -0.95, -0.22], [x, 0.78, -0.22], 0.018, P.metal, 14); // mount
      for (const y of [-0.3, 0.5]) kit.box([0, y, -0.2], [0.56, 0.05, 0.03], P.metal);
      { const h = new Kit(), pts = [[0.09, 0.42, 0.40], [0.16, 0.25, 0.51], [0.3, -0.15, 0.4], [0.5, -0.4, 0.05], [0.48, -0.3, -0.24]], up = new THREE.Vector3(0.09, 0.42, 0.40).sub(new THREE.Vector3(0.16, 0.25, 0.51)).normalize(); h.frame(p.p, p.facing); lead(pts, 0.018, C(0.62, 0.64, 0.66), 24, h); // umbilical to the wall, with the connector that plugs into the suit
        const e = new THREE.Vector3(...pts[0]), at = (t) => e.clone().addScaledVector(up, t).toArray(); h.cyl(at(-0.035), at(0.004), 0.0225, P.rubber, 32); h.cyl(at(0.004), at(0.040), 0.0265, P.metal, 40); h.torus(at(0.018), 0.0268, 0.0022, P.darkMetal, up.toArray(), null, 40); h.cyl(at(0.040), at(0.056), 0.0205, P.metal, 40); h.cyl(at(0.0555), at(0.0565), 0.0160, P.glassDark, 32); h.pop(); const o = h.build('hose-' + p.id); hoses.push(o); }
      if (P.visor) return kit.pop(); // in the game the sculpted suit hangs here (hangingSuit.js); what follows only blocks light in the bake
      kit.soft([0, 0.19, -0.09], [0.56, 0.76, 0.2], P.cloth, 0.05, W, 1); kit.box([0, 0.19, 0.01], [0.5, 0.7, 0.03], P.plastic, null, SOFT_WHITE);
      kit.sleeve([[0, -0.16, 0.13], [0, 0.0, 0.14], [0, 0.2, 0.14], [0, 0.4, 0.13], [0, 0.47, 0.13]], (t, a) => { const w = 0.185 + 0.075 * Math.sin(Math.min(1, t * 1.15) * 2.4) - 0.1 * Math.pow(t, 8); return w * (1 + 0.24 * Math.abs(Math.cos(a)) ** 1.5) * cloth(14, 0.012)(t, a); }, P.cloth, W, 36, 40);
      kit.torus([0, 0.465, 0.13], 0.15, 0.016, P.metal, [0, 1, 0.1]); // neck ring and helmet
      kit.add(new THREE.SphereGeometry(0.17, 40, 28), P.plastic, new THREE.Matrix4().makeScale(0.98, 1.08, 1.05).setPosition(0, 0.615, 0.115), W);
      kit.add(new THREE.SphereGeometry(0.162, 40, 24, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.24, Math.PI * 0.46), P.visor ?? P.glassDark, new THREE.Matrix4().makeScale(1.0, 1.05, 1.12).setPosition(0, 0.61, 0.128));
      kit.tube([[-0.155, 0.69, 0.17], [-0.1, 0.735, 0.24], [0, 0.75, 0.262], [0.1, 0.735, 0.24], [0.155, 0.69, 0.17]], 0.011, P.plastic, W, 12);
      for (const s of [-1, 1]) { kit.soft([s * 0.185, 0.66, 0.13], [0.05, 0.09, 0.12], P.plastic, 0.018, W); for (const y of [0.64, 0.685]) kit.cyl([s * 0.185, y, 0.18], [s * 0.185, y, 0.2], 0.017, P.metal, 18, null, 0.02); } // helmet lamps
      for (const s of [-1, 1]) {
        const arm = [[s * 0.23, 0.34, 0.13], [s * 0.35, 0.27, 0.15], [s * 0.41, 0.05, 0.2], [s * 0.39, -0.13, 0.32], [s * 0.35, -0.18, 0.4]];
        kit.torus([s * 0.25, 0.33, 0.13], 0.105, 0.012, P.metal, [s, -0.4, 0.05]);
        kit.sleeve(arm, (t, a) => (0.1 - 0.036 * t) * cloth(46, 0.05)(t, a), P.cloth, W, 24, 80);
        if (stripe) kit.sleeve([[s * 0.366, 0.245, 0.155], [s * 0.39, 0.18, 0.168], [s * 0.402, 0.13, 0.18]], () => 0.0965, P.cloth, stripe, 24, 8);
        kit.torus([s * 0.35, -0.18, 0.4], 0.056, 0.011, P.metal, [-s * 0.4, -0.5, 0.8]);
        const h = [s * 0.335, -0.2, 0.425]; // glove, curled fingers with rubber tips
        kit.soft([h[0] - s * 0.012, h[1] - 0.015, h[2] + 0.035], [0.1, 0.06, 0.1], P.cloth, 0.027, W, 2);
        for (let f = 0; f < 4; f++) { const x = h[0] - s * 0.05 + s * f * 0.026, y = h[1] - 0.01; kit.sleeve([[x, y, h[2] + 0.07], [x, y - 0.004, h[2] + 0.115], [x, y - 0.035, h[2] + 0.14], [x, y - 0.062, h[2] + 0.128]], (t) => 0.0145 - 0.002 * t, P.cloth, W, 12, 14); kit.sphere([x, y - 0.066, h[2] + 0.125], 0.0135, P.plastic, G, 12); }
        kit.sleeve([[h[0] - s * 0.05, h[1] - 0.02, h[2] + 0.02], [h[0] - s * 0.085, h[1] - 0.03, h[2] + 0.055], [h[0] - s * 0.08, h[1] - 0.045, h[2] + 0.095]], () => 0.0155, P.cloth, W, 12, 12);
        const leg = [[s * 0.1, -0.17, 0.12], [s * 0.125, -0.4, 0.14], [s * 0.13, -0.58, 0.17], [s * 0.13, -0.8, 0.12], [s * 0.13, -0.87, 0.11]];
        kit.sleeve(leg, (t, a) => (0.118 - 0.034 * t) * cloth(58, 0.045)(t, a), P.cloth, W, 24, 90);
        if (stripe) kit.sleeve([[s * 0.122, -0.36, 0.136], [s * 0.127, -0.42, 0.142], [s * 0.128, -0.47, 0.15]], () => 0.114, P.cloth, stripe, 24, 8);
        kit.soft([s * 0.13, -0.925, 0.16], [0.135, 0.12, 0.29], P.cloth, 0.05, W, 5); kit.box([s * 0.13, -0.985, 0.165], [0.12, 0.022, 0.28], P.plastic, null, G);
      }
      kit.torus([0, -0.14, 0.13], 0.2, 0.014, P.metal, [0, 1, 0]); // waist ring
      kit.box([0, 0.17, 0.385], [0.3, 0.17, 0.1], P.plastic, null, SOFT_WHITE); // chest controls
      kit.box([-0.05, 0.215, 0.438], [0.14, 0.035, 0.006], P.glassDark); lights.push([kit.M.clone(), [0.05, 0.215, 0.4415], C(0.1, 1, 0.25)]);
      for (let i = 0; i < 4; i++) knob(-0.1 + i * 0.065, 0.14, 0.018, 0.435);
      kit.sleeve([[-0.12, 0.24, 0.35], [-0.2, 0.33, 0.33], [-0.23, 0.42, 0.2], [-0.24, 0.42, 0.05]], (t) => 0.017 + 0.002 * Math.sin(t * 190), P.plastic, G, 14, 110);
      kit.pop();
    },
    depressPanel(p) {
      kit.frame(p.p, p.facing); // wall is 0.06 behind
      kit.box([0, 0, 0.0], [0.56, 0.48, 0.12], P.white); kit.box([0, 0, 0.062], [0.5, 0.42, 0.008], P.plastic, null, C(0.13, 0.135, 0.15));
      kit.cyl([-0.12, 0.07, 0.066], [-0.12, 0.07, 0.085], 0.085, P.metal, 36); kit.torus([-0.12, 0.07, 0.125], 0.07, 0.011, P.plastic, [0, 0, 1], C(0.72, 0.1, 0.06), 36); // red valve wheel
      kit.cyl([-0.12, 0.07, 0.085], [-0.12, 0.07, 0.13], 0.016, P.metal, 16); for (let k = 0; k < 3; k++) kit.box([-0.12, 0.07, 0.125], [0.14, 0.012, 0.008], P.plastic, [0, 0, k * 1.047], C(0.72, 0.1, 0.06));
      gauge(0.06, 0.1, 0.05, 0.066); gauge(0.18, 0.1, 0.05, 0.066);
      kit.box([-0.12, -0.12, 0.07], [0.18, 0.11, 0.014], P.plastic); screen(0.15, 0.085, 'airlock', new THREE.Matrix4().makeTranslation(-0.12, -0.12, 0.0777));
      for (let i = 0; i < 4; i++) { const x = 0.04 + i * 0.05; kit.cyl([x, -0.1, 0.066], [x, -0.1, 0.071], 0.012, P.metal, 14); kit.cyl([x, -0.1, 0.071], [x, -0.1 + (i % 2 ? 0.01 : -0.01), 0.093], 0.0045, P.metal, 10); lights.push([kit.M.clone(), [x, -0.055, 0.0665], i === 2 ? C(1, 0.08, 0.05) : C(0.1, 1, 0.25)]); }
      kit.box([0, -0.185, 0.0665], [0.46, 0.02, 0.001], P.plastic, null, C(0.75, 0.55, 0.05));
      kit.pop();
    },
  };
  for (const p of station.props) (B[p.type] || (() => {}))(p);

  dressCupola(kit, station, P, rng.fork('cupola'), { laptop, lights });

  // ---- dressing per module
  for (const mod of MODULES) {
    const F = station.frames[mod.id];
    const L = mod.length / 2 - 0.15, W = mod.W, Cc = mod.C;
    const r = rng.fork(mod.id);
    // cable bundles along the four chamfered corners, with sags and breakouts
    for (const [sv, sw] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      // upper bundles run along the wall just below the chamfer, clear of the lamps mounted on it
      const base = sv > 0 ? [W - Cc - 0.07, sw * (W - 0.07)] : [sv * (W - Cc * 0.5 - 0.05), sw * (W - Cc * 0.5 - 0.05)];
      const nCables = mod.kind === 'lab' ? r.int(5, 9) : r.int(2, 5);
      for (let c = 0; c < nCables; c++) {
        const off = [r.range(-0.05, 0.05), r.range(-0.05, 0.05)];
        const pts = [];
        const n = Math.ceil((2 * L) / 0.6);
        for (let i = 0; i <= n; i++) {
          const u = -L + (2 * L * i) / n;
          const end = i === 0 || i === n, sag = i % 2 && !end ? r.range(0.0, 0.06) : 0, k = end ? 0.8 : 1;
          pts.push(F.p(u, base[0] + off[0] * k - sv * sag, base[1] + off[1] * k - sw * sag));
        }
        const thick = r.range(0.005, 0.011); kit.tube(pts, thick, P.cable, r.pick(CABLE_COLORS), 5);
        for (const [q, s] of [[pts[0], 1], [pts.at(-1), -1]]) { const d = F.d(s, 0, 0); kit.cyl(q.map((v, k) => v + d[k] * 0.02), q.map((v, k) => v + d[k] * 0.055), thick * 1.7, P.plastic, 10, BLACK); } // a rubber gland where it enters the junction box
      }
      // cable clamps every ~0.6 m
      for (let u = -L + 0.3; u < L; u += 0.6) {
        kit.frame(F.p(u, base[0], base[1]), F.A, F.U);
        kit.soft([0, 0, 0], [0.1, 0.1, 0.026], P.plastic, 0.008, C(0.1, 0.105, 0.115));
        kit.pop();
      }
      // both ends run into a junction box on the wall
      for (const e of [-1, 1]) {
        kit.frame(F.p(e * (L + 0.02), base[0], base[1]), F.A, F.U);
        kit.soft([0, 0, 0], [0.135, 0.135, 0.09], P.plastic, 0.012, C(0.16, 0.17, 0.185)); kit.soft([0, 0, -e * 0.046], [0.118, 0.118, 0.01], P.plastic, 0.004, BLACK);
        for (const x of [-0.055, 0.055]) for (const y of [-0.055, 0.055]) kit.cyl([x, y, -e * 0.044], [x, y, -e * 0.054], 0.0045, P.metal, 10);
        kit.pop();
      }
      // cables leaving the bundle and plugging into a rack socket on that wall
      const wall = sockets.filter((s) => s.module === mod.id && !s.used && s.n.dot(new THREE.Vector3(...F.d(0, 0, -sw))) > 0.9);
      for (let k = 0; k < (mod.kind === 'lab' ? 4 : 2) && wall.length; k++) {
        const s = wall.splice(r.int(0, wall.length - 1), 1)[0]; s.used = true;
        const rel = s.p.clone().sub(new THREE.Vector3(...F.origin)).dot(new THREE.Vector3(...F.A));
        const start = F.p(THREE.MathUtils.clamp(rel + r.range(-0.3, 0.3), -L, L), base[0], base[1]), rad = Math.min(s.r * 0.3, r.range(0.0035, 0.006));
        const at = (z) => s.p.clone().addScaledVector(s.n, z).toArray();
        kit.cyl(at(0.006), at(0.03), s.r * 0.98, P.metal, 16);
        const mid = new THREE.Vector3(...start).lerp(s.p, 0.55).addScaledVector(s.n, r.range(0.05, 0.1)).toArray();
        kit.frame(start, F.A, F.U); kit.soft([0, 0, 0], [0.105, 0.105, 0.034], P.plastic, 0.008, C(0.1, 0.105, 0.115)); kit.pop(); // it leaves the bundle at a clamp
        for (let q = 0; q <= 8; q++) wires.push(new THREE.Vector3(...start).lerp(s.p, q / 8));
        kit.tube([start, mid, at(0.075), at(0.025)], rad, P.cable, r.pick(CABLE_COLORS), 7);
      }
    }
    // stowage bags strapped to rack faces, clear of doorways, windows, curtains, equipment and each other
    const nBags = mod.kind === 'lab' ? 3 : mod.kind === 'node' ? 5 : 2, taken = station.props.map((p) => [new THREE.Vector3(...p.p), 0.75]);
    const spotFor = (across, along, depth, reach, r_ = r, fits = null) => {
      for (let t = 0; t < 40; t++) {
        const [sv, sw] = r_.pick([[0, 1], [0, -1], [1, 0], [-1, 0]]), u = r_.range(-L + 0.4, L - 0.4), c = r_.range(-reach, reach);
        const face = sv ? (sv > 0 ? '+v' : '-v') : sw > 0 ? '+w' : '-w';
        if (mod.openings.some((o) => o.face === face && Math.abs(u - o.u) < (o.size[0] + along) / 2 + (o.kind === 'cupola' || face === '-v' ? 0.3 : 0.06) && Math.abs(c) < (o.size[1] + across) / 2 + 0.06)) continue;
        const pos = F.p(u, sv * (W - depth / 2 - 0.03) + (sv ? 0 : c), sw * (W - depth / 2 - 0.03) + (sw ? 0 : c)), P0 = new THREE.Vector3(...pos);
        if (taken.some(([q, d]) => q.distanceTo(P0) < d + along / 2)) continue;
        if (fits && !fits(P0)) continue;
        taken.push([P0, along / 2 + 0.05]);
        return [pos, F.d(0, -sv, -sw)];
      }
      return null;
    };
    for (let i = 0; i < nBags; i++) {
      const s = [r.range(0.26, 0.42), r.range(0.3, 0.5), r.range(0.16, 0.26)], where = spotFor(s[0], s[1], s[2], 0.4);
      if (!where) continue;
      const tone = r.pick([C(0.92, 0.91, 0.86), C(0.86, 0.87, 0.88), C(0.80, 0.82, 0.86), C(0.92, 0.88, 0.78)]), web = C(0.16, 0.17, 0.2), front = s[2] / 2;
      kit.frame(where[0], where[1], F.A);
      kit.soft([0, 0, 0], s, P.fabric, 0.045, tone, i);
      // zip around the front edge, straps right round the bag with buckles, a carry loop and a clear label pocket
      const hx = s[0] / 2 - 0.035, hy = s[1] / 2 - 0.035, z = front - 0.006;
      kit.tube([[-hx, -hy, z], [hx, -hy, z], [hx, hy, z], [-hx, hy, z], [-hx, -hy + 0.02, z]], 0.004, P.fabric, web, 6);
      for (const y of [-s[1] * 0.24, s[1] * 0.24]) {
        for (const q of [-1, 1]) { kit.box([0, y, q * (front + 0.004)], [s[0] + 0.012, 0.028, 0.004], P.fabric, null, web); kit.box([q * (s[0] / 2 + 0.004), y, 0], [0.004, 0.028, s[2] + 0.012], P.fabric, null, web); }
        kit.box([s[0] * 0.2, y, front + 0.01], [0.045, 0.038, 0.011], P.plastic); kit.box([s[0] * 0.2, y, front + 0.0165], [0.026, 0.02, 0.003], P.metal);
        kit.box([s[0] * 0.2 + 0.05, y - 0.004, front + 0.012], [0.055, 0.024, 0.003], P.fabric, [0, -0.25, 0.1], web); // loose strap end
      }
      kit.tube([[-0.055, 0, front], [-0.045, 0.01, front + 0.032], [0.045, 0.01, front + 0.032], [0.055, 0, front]], 0.008, P.fabric, web, 8);
      kit.box([-s[0] * 0.12, s[1] * 0.38, front + 0.002], [0.11, 0.05, 0.003], P.white);
      kit.pop();
    }
    // small things parked on velcro: tablets, notes, pens, wipes, cups
    const tabs = [];
    for (let i = 0; i < (mod.kind === 'lab' ? 12 : mod.kind === 'node' ? 7 : 3); i++) {
      const where = spotFor(0.2, 0.2, 0.02, 0.55);
      if (!where) continue;
      const tilt = r.range(-0.12, 0.12), kind = r.int(0, 5);
      if (kind === 0) { tabs.push([tilt, r.chance(0.5) ? 'lab0' : 'lab1']); continue; } // hung last, where nothing pokes through it
      kit.frame(where[0], where[1], [0, 1, 0]);
      kit.push(new THREE.Matrix4().makeRotationZ(tilt));
      kit.box([0, 0, -0.012], [0.05, 0.05, 0.02], P.fabric, null, C(0.86, 0.85, 0.8));
      if (kind === 1) for (let k = 0; k < 3; k++) kit.box([-0.05 + k * 0.045, r.range(-0.03, 0.03), 0.001 + k * 0.0012], [0.076, 0.076, 0.001], P.fabric, [r.range(-0.14, 0), 0, r.range(-0.2, 0.2)], r.pick([C(0.95, 0.86, 0.3), C(0.6, 0.85, 0.9), C(0.95, 0.6, 0.55)]));
      else if (kind === 2) { kit.box([0, 0, 0.004], [0.15, 0.03, 0.012], P.fabric, null, C(0.2, 0.22, 0.28)); for (let k = 0; k < 4; k++) { const x = -0.055 + k * 0.036, c = r.pick([C(0.1, 0.18, 0.6), C(0.6, 0.08, 0.06), C(0.05, 0.05, 0.05)]); kit.cyl([x, -0.055, 0.014], [x, 0.07, 0.014], 0.0045, P.plastic, 10, c); kit.cyl([x, 0.07, 0.014], [x, 0.085, 0.014], 0.0048, P.plastic, 10, C(0.8, 0.8, 0.8), 0.003); } }
      else if (kind === 3) { kit.soft([0, 0, 0.028], [0.19, 0.1, 0.055], P.fabric, 0.018, C(0.55, 0.72, 0.82), i); kit.box([0, 0, 0.057], [0.07, 0.035, 0.003], P.white); kit.soft([0.0, 0.005, 0.068], [0.05, 0.03, 0.03], P.fabric, 0.012, C(0.95, 0.95, 0.95), i + 3); }
      else if (kind === 4) { kit.box([0, 0, 0.004], [0.16, 0.225, 0.01], P.white); kit.box([0, 0.105, 0.012], [0.06, 0.018, 0.008], P.metal); for (let k = 0; k < 8; k++) kit.box([-0.01 + 0.01 * (k % 2), 0.07 - k * 0.02, 0.0093], [0.11 - 0.02 * (k % 2), 0.0025, 0.0006], P.darkMetal); }
      else { kit.soft([0, 0, 0.012], [0.1, 0.16, 0.026], P.fabric, 0.01, C(0.84, 0.84, 0.82), i); kit.cyl([0, 0.075, 0.012], [0, 0.115, 0.012], 0.0045, P.plastic, 10, C(0.85, 0.85, 0.85)); kit.box([0, 0.105, 0.012], [0.022, 0.012, 0.012], P.plastic, null, C(0.75, 0.15, 0.1)); kit.box([0, -0.02, 0.027], [0.06, 0.05, 0.001], P.white); }
      kit.pop(); kit.pop();
    }
    const own = r.fork('tablets'), REACH = 0.19, seg = new THREE.Line3(), hit = new THREE.Vector3(); // half a tablet's diagonal and a little air
    const near = (P0, a, b, d) => seg.set(new THREE.Vector3(...a), new THREE.Vector3(...b)).closestPointToPoint(P0, true, hit).distanceTo(P0) < d;
    const clear = (P0) => !sockets.some((s) => s.p.distanceTo(P0) < REACH + s.r) && !wires.some((q) => q.distanceTo(P0) < REACH + 0.03) && !station.rails.some((q) => near(P0, q.a, q.b, REACH + 0.03));
    for (const [tilt, slot] of tabs) {
      const where = spotFor(0.2, 0.26, 0.02, 0.55, own, clear);
      if (!where) continue;
      tablets.push(new THREE.Vector3(...where[0]));
      kit.frame(where[0], where[1], [0, 1, 0]); kit.push(new THREE.Matrix4().makeRotationZ(tilt));
      kit.box([0, 0, -0.012], [0.05, 0.05, 0.02], P.fabric, null, C(0.86, 0.85, 0.8));
      kit.box([0, 0, 0.004], [0.25, 0.175, 0.009], P.plastic); screen(0.225, 0.15, slot, new THREE.Matrix4().makeTranslation(0, 0, 0.0089));
      kit.pop(); kit.pop();
    }
    // velcro strips and placards scattered on surfaces
    for (let i = 0; i < 14; i++) {
      const side = r.pick([[0, 1], [0, -1], [1, 0], [-1, 0]]);
      const u = r.range(-L + 0.2, L - 0.2);
      const pos = F.p(u, side[0] * (W - 0.004) + (side[0] ? 0 : r.range(-0.6, 0.6)), side[1] * (W - 0.004) + (side[1] ? 0 : r.range(-0.6, 0.6)));
      kit.frame(pos, F.d(0, -side[0], -side[1]), F.A);
      kit.box([0, 0, 0], [r.range(0.04, 0.12), r.range(0.02, 0.04), 0.004], P.fabric, null, r.chance(0.7) ? C(0.9, 0.9, 0.85) : C(0.1, 0.1, 0.1));
      kit.pop();
    }
  }

  // ---- cables plugged from one rack socket to another, floating out in loose arcs
  {
    const r = rng.fork('patch cables'), free = sockets.filter((s) => !s.used), want = { destiny: 26 };
    for (const mod of MODULES) for (let k = 0; k < (want[mod.id] ?? 8); k++) {
      const here = free.filter((s) => s.module === mod.id);
      if (here.length < 2) break;
      const a = r.pick(here), near = here.filter((s) => s !== a && s.n.dot(a.n) > 0.9 && s.p.distanceTo(a.p) > 0.1 && s.p.distanceTo(a.p) < 0.9);
      free.splice(free.indexOf(a), 1);
      if (!near.length) continue;
      const b = r.pick(near), d = a.p.distanceTo(b.p), out = Math.min(0.11, 0.045 + d * r.range(0.06, 0.14));
      free.splice(free.indexOf(b), 1);
      const col = r.pick(CABLE_COLORS), rad = Math.min(a.r, b.r) * r.range(0.2, 0.32);
      const line = new THREE.Line3(a.p, b.p), over = tablets.some((t) => line.closestPointToPoint(t, true, new THREE.Vector3()).distanceTo(t) < 0.24);
      const at = (s, z) => s.p.clone().addScaledVector(s.n, z).toArray();
      if (!over) for (const s of [a, b]) {
        kit.cyl(at(s, 0.006), at(s, 0.03), s.r * 0.98, P.metal, 16);
        kit.cyl(at(s, 0.03), at(s, 0.043), s.r * 0.72, P.plastic, 12, null, rad * 1.3);
      }
      const mid = (t, z) => a.p.clone().lerp(b.p, t).addScaledVector(a.n, z).addScaledVector(a.up, r.range(-0.3, 0.12) * d).toArray();
      const run = [at(a, 0.035), at(a, 0.06), mid(0.33, out), mid(0.68, out * r.range(0.8, 1.1)), at(b, 0.06), at(b, 0.035)];
      if (!over) kit.tube(run, rad, P.cable, col, 7);
    }
  }

  // ---- personal traces in the crew quarters and the lab
  const crew = station.props.filter((p) => p.type === 'crewQuarters');
  crew.forEach((cq, i) => {
    kit.frame(cq.p, cq.n, cq.ex);
    kit.push(new THREE.Matrix4().makeTranslation(0.0, 0, -0.5));
    kit.soft([0, -0.12, -0.2], [0.6, 1.5, 0.12], P.fabric, 0.05, [C(0.2, 0.28, 0.45), C(0.35, 0.18, 0.15), C(0.25, 0.35, 0.25), C(0.4, 0.4, 0.42)][i % 4]); // sleeping bag
    for (let k = 0; k < 3; k++) kit.box([rng.range(-0.25, 0.25), rng.range(0.2, 0.6), -0.33], [0.1, 0.07, 0.002], P.white); // photos
    kit.push(new THREE.Matrix4().makeTranslation(0, 0, 0.09)); laptop(`cq${i}`, 1.7); kit.pop(); // clear of the sleeping bag behind it
    kit.pop();
    kit.pop();
  });

  // ---- floating objects (dynamic, simulated in the physics worker)
  const floatDefs = Object.entries(LOOSE).map(([name, d]) => ({ name, ...d }));
  const spots = [
    ['destiny', 1.6, 0.25, 0.2], ['destiny', -0.8, -0.3, -0.4], ['destiny', 0.4, 0.5, 0.45], ['destiny', 2.9, -0.2, 0.5], ['destiny', -2.3, 0.3, -0.2],
    ['unity', 0.6, 0.3, 0.4], ['unity', -1.2, -0.2, -0.5], ['unity', -0.9, 0.5, 0.3],
    ['harmony', -1.6, 0.2, 0.3], ['harmony', 0.0, -0.4, -0.3],
    ['tranquility', 1.5, 0.1, 0.3], ['tranquility', 0.6, -0.5, -0.4], ['quest', 0.2, 0.3, 0.2],
  ];
  spots.forEach(([mid, u, v, w], i) => {
    const def = floatDefs[i % floatDefs.length];
    const k = new Kit();
    def.make(k, P);
    const group = k.build(def.name);
    const F = station.frames[mid];
    floating.push({ name: def.name, object: group, p: F.p(u, v, w), radius: def.r, mass: def.m, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6))).toArray() });
  });

  const root = kit.build('props'); root.add(...hoses);
  // screens
  if (screenMeshes.length) {
    const g = mergeSimple(screenMeshes);
    const m = new THREE.Mesh(g, screens.material);
    m.name = 'screens';
    root.add(m);
  }
  // LED indicators: tiny emissive quads, one instanced mesh
  const led = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.006, 0.006), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), lights.length);
  const tmp = new THREE.Matrix4();
  lights.forEach(([M, p, col, mult = 1], i) => {
    tmp.copy(M).multiply(new THREE.Matrix4().makeTranslation(p[0], p[1], p[2]));
    led.setMatrixAt(i, tmp);
    led.setColorAt(i, col.clone().multiplyScalar(18 * mult));
  });
  led.name = 'leds';
  root.add(led);
  return { root, floating, leds: led };
}

function mergeSimple(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2);
    const ix = g.index ? g.index.array : [...Array(c).keys()];
    for (const i of ix) idx.push(i + o);
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
