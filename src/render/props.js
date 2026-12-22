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

export function buildProps(station, mats, screens, seed = 1998) {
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
    kit.box([0, 0, 0], [0.34, 0.022, 0.24], P.plastic);
    kit.box([0, 0.012, 0.02], [0.30, 0.002, 0.12], P.darkMetal); // keyboard
    kit.box([0, 0.012, 0.095], [0.1, 0.002, 0.06], P.darkMetal);
    const hinge = new THREE.Matrix4().makeTranslation(0, 0.011, -0.12).multiply(new THREE.Matrix4().makeRotationX(-open + Math.PI / 2));
    kit.push(hinge);
    kit.box([0, 0.11, -0.006], [0.34, 0.23, 0.012], P.plastic);
    screen(0.3, 0.19, slot, new THREE.Matrix4().makeTranslation(0, 0.115, 0.0005));
    kit.pop();
    // arm
    kit.cyl([0, -0.011, -0.05], [0, -0.06, -0.05], 0.012, P.metal, 8);
    kit.box([0, -0.07, -0.15], [0.04, 0.02, 0.22], P.metal);
    lights.push([kit.M.clone(), [0.12, 0.011, 0.11], C(0.2, 1.0, 0.3)]);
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
      // a soft privacy curtain with a label and a reading light inside
      const n = p.n, ex = p.ex;
      kit.frame(p.p, n, ex);
      kit.soft([0, 0, -0.02], [p.size[1] - 0.04, p.size[0] - 0.06, 0.03], P.fabric, 0.012, C(0.9, 0.9, 0.86), 7);
      kit.box([0, p.size[0] / 2 - 0.15, 0.0], [0.18, 0.05, 0.004], P.white);
      kit.pop();
    },
    glovebox(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.12], [0.9, 0.55, 0.25], P.white);
      kit.box([0, 0.05, 0.25], [0.8, 0.38, 0.01], P.glassDark);
      for (const x of [-0.2, 0.2]) { kit.cyl([x, -0.03, 0.25], [x, -0.03, 0.29], 0.07, P.darkMetal, 16); kit.cyl([x, -0.03, 0.28], [x, -0.1, 0.45], 0.05, P.fabric, 10, C(0.2, 0.2, 0.22)); }
      kit.box([0, -0.25, 0.26], [0.85, 0.05, 0.03], P.darkMetal);
      screen(0.12, 0.07, 'glovebox', new THREE.Matrix4().makeTranslation(0.33, -0.25, 0.2755));
      panelLEDs(0.2, 0.02, 4, 0.276);
      kit.pop();
    },
    veggie(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.12], [0.45, 0.5, 0.25], P.white);
      kit.box([0, 0, 0.245], [0.36, 0.36, 0.005], P.glassDark);
      // plant pillows with leaves under pink LEDs
      const lp = [];
      for (let i = 0; i < 6; i++) {
        const x = -0.12 + (i % 3) * 0.12, y = -0.08 + Math.floor(i / 3) * 0.14;
        kit.soft([x, y, 0.16], [0.06, 0.06, 0.04], P.fabric, 0.01, C(0.75, 0.68, 0.5));
        for (let l = 0; l < 4; l++) {
          const a = rng.range(0, Math.PI * 2), len = rng.range(0.03, 0.06);
          kit.box([x + Math.cos(a) * 0.02, y + Math.sin(a) * 0.02, 0.2], [len, 0.025, 0.003], P.plastic, [0, 0, a], C(0.15, 0.42, 0.1));
        }
      }
      lights.push([kit.M.clone(), [0, 0.17, 0.24], C(1.0, 0.2, 0.7), 2.5]);
      kit.pop();
    },
    fluidsRack(p) {
      kit.frame(p.p, p.facing);
      kit.box([0, 0, 0.06], [0.9, 1.36, 0.1], P.white);
      for (let i = 0; i < 4; i++) kit.box([0, -0.5 + i * 0.33, 0.12], [0.8, 0.27, 0.04], i % 2 ? P.metal : P.darkMetal);
      screen(0.2, 0.12, 'fluids', new THREE.Matrix4().makeTranslation(0.25, 0.5, 0.1405));
      panelLEDs(0.7, 1.24, 14, 0.141);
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
      // breakout cables drooping down to rack faces
      for (let k = 0; k < (mod.kind === 'lab' ? 4 : 2); k++) {
        const u = r.range(-L + 0.3, L - 0.3);
        const a = F.p(u, base[0], base[1]);
        const end = F.p(u + r.range(-0.4, 0.4), base[0] * r.range(0.2, 0.7), sw * (W - 0.02));
        const mid = F.p(u + r.range(-0.2, 0.2), base[0] * 0.6 - sv * 0.12, base[1] * 0.8);
        kit.tube([a, mid, end], r.range(0.004, 0.008), P.cable, r.pick(CABLE_COLORS), 5);
      }
    }
    // stowage bags strapped to rack faces (cargo transfer bags)
    const nBags = mod.kind === 'lab' ? 3 : mod.kind === 'node' ? 6 : 3;
    for (let i = 0; i < nBags; i++) {
      const side = r.pick([[0, 1], [0, -1], [1, 0], [-1, 0]]);
      const u = r.range(-L + 0.4, L - 0.4);
      const s = [r.range(0.3, 0.5), r.range(0.22, 0.4), r.range(0.18, 0.32)];
      const pos = F.p(u, side[0] * (W - s[2] / 2 - 0.02) + (side[0] ? 0 : r.range(-0.4, 0.4)), side[1] * (W - s[2] / 2 - 0.02) + (side[1] ? 0 : r.range(-0.4, 0.4)));
      const nrm = F.d(0, -side[0], -side[1]);
      kit.frame(pos, nrm, F.A);
      kit.soft([0, 0, 0], [s[0], s[1], s[2]], P.fabric, 0.035, r.pick([C(0.92, 0.91, 0.86), C(0.9, 0.88, 0.8), C(0.78, 0.8, 0.82)]), i);
      kit.box([0, s[1] / 2 - 0.05, s[2] / 2 + 0.002], [s[0] * 0.6, 0.06, 0.004], P.white); // label pocket
      kit.box([0, 0, s[2] / 2 + 0.004], [0.025, s[1] + 0.02, 0.004], P.fabric, null, C(0.2, 0.2, 0.22)); // strap
      kit.pop();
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
