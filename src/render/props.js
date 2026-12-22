// Interior equipment and set dressing, generated procedurally from a seed.
// Major props come from the station definition (one builder per type); the
// dressing pass adds what makes the reference photos feel inhabited: cable
// bundles along the corner standoffs, laptops on arms, stowage bags, velcro,
// labels, personal items, and loose objects that float.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { RNG } from '../core/rng.js';
import { MODULES } from '../scene/stationDef.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
const CABLE_COLORS = [C(0.85, 0.85, 0.82), C(0.85, 0.85, 0.82), C(0.12, 0.25, 0.62), C(0.18, 0.45, 0.25), C(0.55, 0.56, 0.58), C(0.08, 0.08, 0.09), C(0.85, 0.75, 0.25)];

export function buildProps(station, mats, screens, sockets = [], seed = 1998) {
  const rng = new RNG(seed).fork('props');
  const kit = new Kit();
  const P = mats.props;
  const screenMeshes = [];
  const lights = []; // small LED status lights: [pos, color]
  const floating = []; // dynamic objects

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
    kit.tube([[-0.17, 0, -0.06], [-0.21, 0, -0.07], [-0.2, -0.06, -0.16], [-0.06, -0.075, -0.25]], 0.0035, P.cable, C(0.05, 0.05, 0.055), 6);
    lights.push([kit.M.clone(), [0.15, 0.0125, 0.112], C(0.2, 1.0, 0.3)]);
  };

  const panelLEDs = (w, h, n, z = 0.002) => {
    for (let i = 0; i < n; i++) {
      const col = rng.chance(0.7) ? C(0.1, 1, 0.25) : rng.chance(0.5) ? C(1, 0.55, 0.05) : C(1, 0.08, 0.05);
      lights.push([kit.M.clone(), [rng.range(-w / 2, w / 2), rng.range(-h / 2, h / 2), z], col]);
    }
  };

  const B = {
    hatchRim() {},
    closedHatch(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.03], [0.95, 0.95, 0.06], P.white);
      kit.box([0, 0, 0.065], [0.6, 0.6, 0.02], P.metal);
      kit.cyl([-0.2, 0, 0.08], [0.2, 0, 0.08], 0.018, P.metal, 8);
      kit.box([0.32, 0.32, 0.07], [0.08, 0.05, 0.02], P.plastic);
      panelLEDs(0.05, 0.02, 2, 0.08);
      kit.pop();
    },
    roboticsWorkstation(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, -0.04], [0.5, 0.4, 0.08], P.darkMetal);
      for (const x of [-0.16, 0.16]) {
        kit.push(new THREE.Matrix4().makeTranslation(x, 0.12, 0.05));
        kit.box([0, 0, 0], [0.18, 0.012, 0.13], P.plastic);
        screen(0.17, 0.11, x < 0 ? 'robotics0' : 'robotics1', new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.0065, 0));
        kit.pop();
      }
      // hand controllers
      for (const x of [-0.17, 0.17]) {
        kit.cyl([x, -0.12, 0], [x, -0.12, 0.08], 0.03, P.darkMetal, 10);
        kit.cyl([x, -0.12, 0.08], [x, -0.04, 0.12], 0.016, P.plastic, 8);
      }
      panelLEDs(0.4, 0.06, 6, 0.001);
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
        const dx = x * 0.25, arm = [[x, -0.12, 0.23], [x + dx * 0.4, -0.14, 0.31], [x + dx, -0.12, 0.38]];
        for (let i = 0; i < 9; i++) { const t = i / 8, k = 0.062 - 0.02 * t; kit.sphere([x + dx * t, -0.12 - 0.02 * Math.sin(t * 3.1), 0.235 + 0.15 * t], k * (i % 2 ? 0.9 : 1.04), P.fabric, C(0.24, 0.25, 0.28), 14); }
        for (let f = 0; f < 4; f++) kit.tube([arm[2], [arm[2][0] - 0.03 + f * 0.02, -0.12, 0.42], [arm[2][0] - 0.036 + f * 0.024, -0.135 - 0.008 * f, 0.465]], 0.0095, P.fabric, C(0.24, 0.25, 0.28), 8);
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
      const leaf = (at, yaw, len, wid, lift, col) => { // a curved, cupped blade
        const g = new THREE.PlaneGeometry(wid, len, 4, 7), q = g.attributes.position;
        for (let i = 0; i < q.count; i++) {
          const t = q.getY(i) / len + 0.5, u = q.getX(i) / wid * 2, w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.7);
          q.setXYZ(i, u * wid * 0.5 * w * (1 + 0.12 * Math.sin(t * 19 + yaw * 7)), t * len * Math.cos(t * lift), t * len * Math.sin(t * lift) + Math.abs(u) * wid * 0.16 * w + 0.003 * Math.sin(t * 23 + u * 5));
        }
        g.computeVertexNormals();
        const b = g.clone(), ix = b.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; b.computeVertexNormals();
        const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
        kit.add(g, P.plastic, m, col); kit.add(b, P.plastic, m, col);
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
      const face = (y, h, dark) => { // a drawer with a bevelled lip, corner screws and two pulls
        kit.box([0, y, 0.12], [0.82, h, 0.03], dark ? P.darkMetal : P.metal);
        kit.box([0, y, 0.137], [0.78, h - 0.04, 0.006], dark ? P.plastic : P.white, null, dark ? C(0.13, 0.135, 0.15) : null);
        for (const u of [-1, 1]) {
          for (const v of [-1, 1]) kit.cyl([u * 0.375, y + v * (h / 2 - 0.035), 0.14], [u * 0.375, y + v * (h / 2 - 0.035), 0.144], 0.007, P.metal, 12);
          kit.tube([[u * 0.35, y - 0.05, 0.14], [u * 0.35, y - 0.045, 0.168], [u * 0.35, y + 0.045, 0.168], [u * 0.35, y + 0.05, 0.14]], 0.005, P.metal, null, 8);
        }
      };
      const knob = (x, y, r) => { kit.cyl([x, y, 0.14], [x, y, 0.158], r, P.plastic, 18, C(0.1, 0.1, 0.11), r * 0.86); kit.box([x, y + r * 0.45, 0.159], [0.003, r * 0.8, 0.003], P.white); };
      // top: computer drawer with a bezelled display and keys
      face(0.5, 0.29, true);
      kit.box([0.18, 0.5, 0.144], [0.24, 0.16, 0.012], P.plastic);
      screen(0.21, 0.13, 'fluids', new THREE.Matrix4().makeTranslation(0.18, 0.5, 0.1512));
      for (let i = 0; i < 12; i++) kit.box([-0.24 + (i % 4) * 0.045, 0.545 - Math.floor(i / 4) * 0.045, 0.144], [0.032, 0.032, 0.01], P.plastic, null, i === 11 ? C(0.6, 0.12, 0.08) : C(0.42, 0.43, 0.45));
      // second: pump drawer with hoses between quick-connect fittings
      face(0.17, 0.29, false);
      const fit = [-0.24, -0.12, 0, 0.12, 0.24];
      for (const x of fit) for (const v of [-1, 1]) { kit.cyl([x, 0.17 + v * 0.075, 0.14], [x, 0.17 + v * 0.075, 0.165], 0.016, P.metal, 16); kit.cyl([x, 0.17 + v * 0.075, 0.146], [x, 0.17 + v * 0.075, 0.153], 0.022, P.metal, 6); }
      for (const [i, j, col] of [[0, 1, C(0.75, 0.78, 0.8)], [2, 4, C(0.2, 0.35, 0.65)], [3, 1, C(0.7, 0.3, 0.16)]]) kit.tube([[fit[i], 0.245, 0.16], [fit[i], 0.245, 0.2], [(fit[i] + fit[j]) / 2, 0.17, 0.215], [fit[j], 0.095, 0.2], [fit[j], 0.095, 0.16]], 0.009, P.cable, col, 10);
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
      kit.frame(p.p, p.facing, [1, 0, 0]);
      kit.box([0, 0.12, 0], [0.5, 0.18, 0.3], P.white);
      kit.cyl([0, 0.21, 0], [0, 0.32, 0], 0.13, P.metal, 24);
      for (const s of [-1, 1]) { kit.cyl([0, 0.26, 0], [s * 0.18, 0.26, 0.1 * s], 0.012, P.metal); kit.box([s * 0.18, 0.26, 0.1 * s], [0.1, 0.02, 0.05], P.plastic); }
      kit.cyl([0.3, 0.2, 0], [0.42, 0.7, 0], 0.02, P.metal);
      kit.box([0.42, 0.72, 0], [0.04, 0.03, 0.4], P.plastic);
      screen(0.1, 0.06, 'bike', new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0.38, 0.76, 0));
      kit.pop();
    },
    workstation(p) {
      kit.frame(p.p, p.facing);
      laptop(rng.chance(0.5) ? 'lab0' : 'lab1');
      kit.pop();
    },
    galleyTable(p) {
      kit.frame(p.p, p.facing, [1, 0, 0]);
      kit.box([0, 0, 0], [0.9, 0.025, 0.55], P.metal);
      kit.cyl([0, -0.01, 0], [0, -0.3, 0], 0.03, P.metal);
      // food packets and utensils velcroed down
      for (let i = 0; i < 6; i++) kit.box([rng.range(-0.38, 0.38), 0.02, rng.range(-0.22, 0.22)], [0.12, 0.012, 0.16], P.fabric, [0, rng.range(0, 3), 0], rng.pick([C(0.82, 0.72, 0.5), C(0.85, 0.85, 0.82), C(0.6, 0.3, 0.2)]));
      for (let i = 0; i < 3; i++) kit.box([rng.range(-0.3, 0.3), 0.016, rng.range(-0.2, 0.2)], [0.16, 0.004, 0.012], P.metal, [0, rng.range(0, 3), 0]);
      kit.box([0, 0.015, 0.26], [0.8, 0.004, 0.02], P.fabric, null, C(0.25, 0.25, 0.25)); // tape strip
      kit.pop();
    },
    foodWarmer(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.12], [0.42, 0.3, 0.24], P.metal);
      kit.box([0, 0.06, 0.245], [0.36, 0.12, 0.01], P.darkMetal);
      panelLEDs(0.3, 0.05, 2, 0.25);
      // rehydration station with hose
      kit.box([0.35, 0, 0.08], [0.18, 0.3, 0.16], P.white);
      kit.tube([[0.35, -0.15, 0.17], [0.4, -0.25, 0.26], [0.32, -0.32, 0.3]], 0.008, P.cable, C(0.9, 0.9, 0.9));
      kit.pop();
    },
    commsStation(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.05], [0.7, 0.4, 0.1], P.white);
      kit.box([-0.15, 0, 0.11], [0.3, 0.25, 0.02], P.darkMetal);
      screen(0.26, 0.17, 'comms', new THREE.Matrix4().makeTranslation(-0.15, 0, 0.1205));
      kit.box([0.22, 0.05, 0.11], [0.18, 0.2, 0.03], P.plastic);
      for (let i = 0; i < 6; i++) kit.cyl([0.16 + (i % 3) * 0.05, 0.1 - Math.floor(i / 3) * 0.08, 0.125], [0.16 + (i % 3) * 0.05, 0.1 - Math.floor(i / 3) * 0.08, 0.14], 0.012, P.metal, 10);
      // headset on a coiled cord
      kit.tube([[0.25, -0.15, 0.12], [0.3, -0.25, 0.2], [0.22, -0.32, 0.28], [0.3, -0.4, 0.3]], 0.004, P.cable, C(0.1, 0.1, 0.1));
      kit.cyl([0.27, -0.43, 0.3], [0.33, -0.43, 0.3], 0.035, P.plastic, 12);
      panelLEDs(0.6, 0.3, 8, 0.111);
      kit.pop();
    },
    treadmill(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.1], [1.9, 0.7, 0.18], P.white);
      kit.box([0, 0, 0.2], [1.6, 0.5, 0.02], P.darkMetal);
      for (const s of [-1, 1]) kit.cyl([s * 0.75, 0.3, 0.2], [s * 0.75, 0.3, 0.9], 0.016, P.metal);
      kit.box([0, 0.3, 0.9], [1.5, 0.04, 0.04], P.metal);
      kit.soft([0, -0.38, 0.6], [0.4, 0.1, 0.3], P.fabric, 0.03, C(0.25, 0.27, 0.32)); // harness
      screen(0.14, 0.09, 'treadmill', new THREE.Matrix4().makeTranslation(0.6, 0.3, 0.925));
      kit.pop();
    },
    resistiveDevice(p) {
      kit.frame(p.p, p.facing, [1, 0, 0]);
      kit.box([0, 0.05, 0], [1.1, 0.1, 0.6], P.metal);
      for (const s of [-1, 1]) { kit.cyl([s * 0.4, 0.1, 0], [s * 0.4, 0.55, 0], 0.07, P.darkMetal, 16); kit.cyl([s * 0.4, 0.55, 0], [s * 0.4, 0.62, 0], 0.025, P.metal); }
      kit.cyl([-0.55, 0.62, 0], [0.55, 0.62, 0], 0.02, P.metal);
      kit.box([0, 0.12, 0.2], [0.5, 0.03, 0.15], P.plastic);
      kit.pop();
    },
    toilet(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.15], [0.6, 1.4, 0.3], P.white);
      kit.cyl([0, -0.2, 0.3], [0, -0.2, 0.4], 0.12, P.metal, 16);
      kit.tube([[0.15, 0.2, 0.3], [0.25, 0.0, 0.45], [0.2, -0.25, 0.5]], 0.025, P.cable, C(0.9, 0.9, 0.88));
      kit.soft([0, 0.55, 0.32], [0.5, 0.25, 0.06], P.fabric, 0.02, C(0.85, 0.85, 0.82));
      kit.pop();
    },
    lifeSupport(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, -0.14, 0.08], [0.9, 1.4, 0.14], P.white);
      kit.box([0, 0.32, 0.16], [0.6, 0.36, 0.04], P.metal);
      for (let i = 0; i < 5; i++) kit.cyl([-0.3 + i * 0.15, -0.6, 0.16], [-0.3 + i * 0.15, -0.6, 0.2], 0.035, P.darkMetal, 12);
      screen(0.2, 0.12, 'eclss', new THREE.Matrix4().makeTranslation(0, 0, 0.1505));
      panelLEDs(0.8, 1.1, 12, 0.152);
      kit.pop();
    },
    suit(p) {
      // a spacesuit stowed upright on its mount: torso, helmet, arms, gloves, legs
      kit.frame(p.p, p.facing);
      kit.soft([0, 0.1, 0.25], [0.55, 0.6, 0.35], P.fabric, 0.12, C(0.92, 0.92, 0.9));
      kit.sphere([0, 0.55, 0.28], 0.17, P.fabric, C(0.92, 0.92, 0.9), 20);
      kit.sphere([0, 0.55, 0.36], 0.125, P.glassDark, null, 16);
      for (const s of [-1, 1]) {
        kit.cyl([s * 0.3, 0.3, 0.25], [s * 0.42, -0.15, 0.3], 0.075, P.fabric, 12, C(0.92, 0.92, 0.9));
        kit.sphere([s * 0.44, -0.22, 0.3], 0.06, P.fabric, C(0.3, 0.3, 0.32));
        kit.cyl([s * 0.13, -0.2, 0.25], [s * 0.16, -0.9, 0.28], 0.09, P.fabric, 12, C(0.92, 0.92, 0.9));
      }
      kit.box([0, 0.1, 0.03], [0.5, 0.65, 0.12], P.white); // backpack / mount
      kit.box([0, -0.05, 0.43], [0.22, 0.15, 0.06], P.white); // display & control module
      kit.box([0.25, 0.35, 0.4], [0.1, 0.03, 0.03], P.plastic, null, C(0.75, 0.12, 0.1)); // stripe marker
      kit.pop();
    },
    depressPanel(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.04], [0.5, 0.4, 0.06], P.white);
      kit.cyl([0, 0.05, 0.07], [0, 0.05, 0.1], 0.07, P.darkMetal, 20);
      kit.cyl([-0.04, 0.05, 0.1], [0.04, 0.05, 0.1], 0.012, P.metal);
      screen(0.12, 0.07, 'airlock', new THREE.Matrix4().makeTranslation(0, -0.12, 0.0705));
      panelLEDs(0.4, 0.05, 4, 0.071);
      kit.pop();
    },
  };
  for (const p of station.props) (B[p.type] || (() => {}))(p);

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
          const sag = i % 2 ? r.range(0.0, 0.06) : 0;
          pts.push(F.p(u, base[0] + off[0] - sv * sag, base[1] + off[1] - sw * sag));
        }
        kit.tube(pts, r.range(0.005, 0.011), P.cable, r.pick(CABLE_COLORS), 5);
      }
      // cable clamps every ~0.6 m
      for (let u = -L + 0.3; u < L; u += 0.6) {
        kit.frame(F.p(u, base[0], base[1]), F.A, F.U);
        kit.box([0, 0, 0], [0.09, 0.09, 0.03], P.metal);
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
        kit.tube([start, mid, at(0.075), at(0.025)], rad, P.cable, r.pick(CABLE_COLORS), 7);
      }
    }
    // stowage bags strapped to rack faces, clear of doorways, windows, curtains, equipment and each other
    const nBags = mod.kind === 'lab' ? 3 : mod.kind === 'node' ? 5 : 2, taken = station.props.map((p) => [new THREE.Vector3(...p.p), 0.75]);
    const spotFor = (across, along, depth, reach) => {
      for (let t = 0; t < 40; t++) {
        const [sv, sw] = r.pick([[0, 1], [0, -1], [1, 0], [-1, 0]]), u = r.range(-L + 0.4, L - 0.4), c = r.range(-reach, reach);
        const face = sv ? (sv > 0 ? '+v' : '-v') : sw > 0 ? '+w' : '-w';
        if (mod.openings.some((o) => o.face === face && Math.abs(u - o.u) < (o.size[0] + along) / 2 + 0.06 && Math.abs(c) < (o.size[1] + across) / 2 + 0.06)) continue;
        const pos = F.p(u, sv * (W - depth / 2 - 0.03) + (sv ? 0 : c), sw * (W - depth / 2 - 0.03) + (sw ? 0 : c)), P0 = new THREE.Vector3(...pos);
        if (taken.some(([q, d]) => q.distanceTo(P0) < d + along / 2)) continue;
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
    for (let i = 0; i < (mod.kind === 'lab' ? 12 : mod.kind === 'node' ? 7 : 3); i++) {
      const where = spotFor(0.2, 0.2, 0.02, 0.55);
      if (!where) continue;
      kit.frame(where[0], where[1], [0, 1, 0]);
      kit.push(new THREE.Matrix4().makeRotationZ(r.range(-0.12, 0.12)));
      kit.box([0, 0, -0.012], [0.05, 0.05, 0.02], P.fabric, null, C(0.86, 0.85, 0.8));
      const kind = r.int(0, 5);
      if (kind === 0) { kit.box([0, 0, 0.004], [0.25, 0.175, 0.009], P.plastic); screen(0.225, 0.15, r.chance(0.5) ? 'lab0' : 'lab1', new THREE.Matrix4().makeTranslation(0, 0, 0.0089)); }
      else if (kind === 1) for (let k = 0; k < 3; k++) kit.box([-0.05 + k * 0.045, r.range(-0.03, 0.03), 0.001 + k * 0.0012], [0.076, 0.076, 0.001], P.fabric, [r.range(-0.14, 0), 0, r.range(-0.2, 0.2)], r.pick([C(0.95, 0.86, 0.3), C(0.6, 0.85, 0.9), C(0.95, 0.6, 0.55)]));
      else if (kind === 2) { kit.box([0, 0, 0.004], [0.15, 0.03, 0.012], P.fabric, null, C(0.2, 0.22, 0.28)); for (let k = 0; k < 4; k++) { const x = -0.055 + k * 0.036, c = r.pick([C(0.1, 0.18, 0.6), C(0.6, 0.08, 0.06), C(0.05, 0.05, 0.05)]); kit.cyl([x, -0.055, 0.014], [x, 0.07, 0.014], 0.0045, P.plastic, 10, c); kit.cyl([x, 0.07, 0.014], [x, 0.085, 0.014], 0.0048, P.plastic, 10, C(0.8, 0.8, 0.8), 0.003); } }
      else if (kind === 3) { kit.soft([0, 0, 0.028], [0.19, 0.1, 0.055], P.fabric, 0.018, C(0.55, 0.72, 0.82), i); kit.box([0, 0, 0.057], [0.07, 0.035, 0.003], P.white); kit.soft([0.0, 0.005, 0.068], [0.05, 0.03, 0.03], P.fabric, 0.012, C(0.95, 0.95, 0.95), i + 3); }
      else if (kind === 4) { kit.box([0, 0, 0.004], [0.16, 0.225, 0.01], P.white); kit.box([0, 0.105, 0.012], [0.06, 0.018, 0.008], P.metal); for (let k = 0; k < 8; k++) kit.box([-0.01 + 0.01 * (k % 2), 0.07 - k * 0.02, 0.0093], [0.11 - 0.02 * (k % 2), 0.0025, 0.0006], P.darkMetal); }
      else { kit.soft([0, 0, 0.012], [0.1, 0.16, 0.026], P.fabric, 0.01, C(0.84, 0.84, 0.82), i); kit.cyl([0, 0.075, 0.012], [0, 0.115, 0.012], 0.0045, P.plastic, 10, C(0.85, 0.85, 0.85)); kit.box([0, 0.105, 0.012], [0.022, 0.012, 0.012], P.plastic, null, C(0.75, 0.15, 0.1)); kit.box([0, -0.02, 0.027], [0.06, 0.05, 0.001], P.white); }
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
      const at = (s, z) => s.p.clone().addScaledVector(s.n, z).toArray();
      for (const s of [a, b]) {
        kit.cyl(at(s, 0.006), at(s, 0.03), s.r * 0.98, P.metal, 16);
        kit.cyl(at(s, 0.03), at(s, 0.043), s.r * 0.72, P.plastic, 12, null, rad * 1.3);
      }
      const mid = (t, z) => a.p.clone().lerp(b.p, t).addScaledVector(a.n, z).addScaledVector(a.up, r.range(-0.3, 0.12) * d).toArray();
      kit.tube([at(a, 0.035), at(a, 0.06), mid(0.33, out), mid(0.68, out * r.range(0.8, 1.1)), at(b, 0.06), at(b, 0.035)], rad, P.cable, col, 7);
    }
  }

  // ---- personal traces in the crew quarters and the lab
  const crew = station.props.filter((p) => p.type === 'crewQuarters');
  crew.forEach((cq, i) => {
    kit.frame(cq.p, cq.n, cq.ex);
    kit.push(new THREE.Matrix4().makeTranslation(0.0, 0, -0.5));
    kit.soft([0, -0.12, -0.2], [0.6, 1.5, 0.12], P.fabric, 0.05, [C(0.2, 0.28, 0.45), C(0.35, 0.18, 0.15), C(0.25, 0.35, 0.25), C(0.4, 0.4, 0.42)][i % 4]); // sleeping bag
    for (let k = 0; k < 3; k++) kit.box([rng.range(-0.25, 0.25), rng.range(0.2, 0.6), -0.33], [0.1, 0.07, 0.002], P.white); // photos
    laptop(`cq${i}`, 1.7);
    kit.pop();
    kit.pop();
  });

  // ---- floating objects (dynamic, simulated in the physics worker)
  const floatDefs = [
    { name: 'pen', make: (k) => { k.cyl([0, -0.07, 0], [0, 0.07, 0], 0.005, P.plastic, 8, C(0.1, 0.2, 0.7)); }, r: 0.07, m: 0.01 },
    { name: 'tape roll', make: (k) => { k.cyl([0, -0.025, 0], [0, 0.025, 0], 0.05, P.fabric, 16, C(0.55, 0.56, 0.58)); }, r: 0.055, m: 0.12 },
    { name: 'flashlight', make: (k) => { k.cyl([0, -0.09, 0], [0, 0.09, 0], 0.016, P.darkMetal, 12); k.cyl([0, 0.09, 0], [0, 0.11, 0], 0.022, P.metal, 12); }, r: 0.1, m: 0.2 },
    { name: 'drink pouch', make: (k) => { k.soft([0, 0, 0], [0.09, 0.14, 0.02], P.fabric, 0.008, C(0.85, 0.82, 0.75)); k.cyl([0, 0.07, 0], [0, 0.1, 0], 0.006, P.plastic, 8, C(0.9, 0.9, 0.9)); }, r: 0.08, m: 0.15 },
    { name: 'checklist', make: (k) => { k.box([0, 0, 0], [0.15, 0.21, 0.01], P.white); k.box([0, 0.1, 0.006], [0.04, 0.015, 0.006], P.metal); }, r: 0.13, m: 0.1 },
    { name: 'wrench', make: (k) => { k.box([0, 0, 0], [0.012, 0.18, 0.006], P.metal); k.box([0, 0.095, 0], [0.035, 0.03, 0.006], P.metal); }, r: 0.1, m: 0.15 },
    { name: 'camera', make: (k) => { k.box([0, 0, 0], [0.14, 0.1, 0.08], P.plastic); k.cyl([0, 0, 0.04], [0, 0, 0.12], 0.035, P.darkMetal, 14); }, r: 0.1, m: 1.2 },
    { name: 'headphones', make: (k) => { k.tube([[-0.07, 0, 0], [-0.06, 0.07, 0], [0, 0.1, 0], [0.06, 0.07, 0], [0.07, 0, 0]], 0.006, P.cable, C(0.1, 0.1, 0.1), 6); k.cyl([-0.075, -0.01, -0.015], [-0.075, -0.01, 0.015], 0.03, P.plastic, 12); k.cyl([0.075, -0.01, -0.015], [0.075, -0.01, 0.015], 0.03, P.plastic, 12); }, r: 0.1, m: 0.25 },
    { name: 'notebook', make: (k) => { k.box([0, 0, 0], [0.15, 0.2, 0.015], P.fabric, null, C(0.6, 0.15, 0.12)); }, r: 0.13, m: 0.2 },
    { name: 'food packet', make: (k) => { k.soft([0, 0, 0], [0.11, 0.14, 0.03], P.fabric, 0.01, C(0.85, 0.76, 0.55)); }, r: 0.09, m: 0.12 },
  ];
  const spots = [
    ['destiny', 1.6, 0.25, 0.2], ['destiny', -0.8, -0.3, -0.4], ['destiny', 0.4, 0.5, 0.45], ['destiny', 2.9, -0.2, 0.5], ['destiny', -2.3, 0.3, -0.2],
    ['unity', 0.6, 0.3, 0.4], ['unity', -1.2, -0.2, -0.5], ['unity', -0.9, 0.5, 0.3],
    ['harmony', -1.6, 0.2, 0.3], ['harmony', 0.0, -0.4, -0.3],
    ['tranquility', 1.5, 0.1, 0.3], ['tranquility', 0.6, -0.5, -0.4], ['quest', 0.2, 0.3, 0.2],
  ];
  spots.forEach(([mid, u, v, w], i) => {
    const def = floatDefs[i % floatDefs.length];
    const k = new Kit();
    def.make(k);
    const group = k.build(def.name);
    const F = station.frames[mid];
    floating.push({ name: def.name, object: group, p: F.p(u, v, w), radius: def.r, mass: def.m, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6))).toArray() });
  });

  const root = kit.build('props');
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
