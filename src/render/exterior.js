// Exterior of the station: integrated truss, sun-tracking solar array wings,
// thermal radiators, a robotic arm, EVA handrails, a docked crew vehicle and
// the aft segment. Moving parts are updated from the orbit every frame.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { RNG } from '../core/rng.js';
import { buildVehicle, equipment, railBar, railFoot, railPad, railPost, trussNode } from './exteriorParts.js';
import { ANCHORS, BOLTS, BOOM, FOOT, PLUG, RAIL_OUT, ROUTE_RAILS, SITE, SPARE } from '../scene/evaRoute.js';
import { MOUNTS } from '../scene/railMounts.js';

export const TRUSS = { y: 3.9, half: 1.55, z0: -52, z1: 52, bay: 3.0 };
export const ARRAYS = [-58, -43, 43, 58]; // SARJ outboard wing-pair stations along z

export function buildExterior(mats, station, seed = 1998) {
  const rng = new RNG(seed).fork('exterior');
  const P = mats.exterior;
  const root = new THREE.Group(); root.name = 'exterior';
  const kit = new Kit();

  // ---- integrated truss: instanced struts
  const struts = [];
  const { y, half: h, z0, z1, bay } = TRUSS;
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (let z = z0; z < z1 - 1e-6; z += bay) {
    for (let c = 0; c < 4; c++) {
      const [ax, ay] = corners[c], [bx, by] = corners[(c + 1) % 4];
      struts.push([[ax, y + ay, z], [ax, y + ay, z + bay], 0.07]);          // longeron
      struts.push([[ax, y + ay, z], [bx, y + by, z], 0.045]);               // frame
      struts.push([[ax, y + ay, z], [bx, y + by, z + bay], 0.035]);         // diagonal
    }
  }
  const unit = new THREE.CylinderGeometry(1, 1, 1, 20, 1);
  const im = new THREE.InstancedMesh(unit, P.metal, struts.length);
  const m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  struts.forEach(([a, b, r], i) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    m4.compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(r, d.length(), r));
    im.setMatrixAt(i, m4);
  });
  im.castShadow = true; im.receiveShadow = true; im.name = 'truss';
  root.add(im);
  { // machined joints where the struts meet
    const at = []; for (let z = z0; z < z1 + 1e-6; z += bay) for (const [ax, ay] of corners) at.push([ax, y + ay, z]);
    const nodes = new THREE.InstancedMesh(trussNode(), P.metal, at.length); at.forEach((p, i) => nodes.setMatrixAt(i, m4.makeTranslation(...p))); nodes.castShadow = nodes.receiveShadow = true; nodes.name = 'truss-joints'; root.add(nodes);
  }
  // truss segment boxes: avionics, MLI-wrapped equipment, the centre segment attachment to the lab
  for (let z = z0 + 1.5; z < z1; z += bay * 2) {
    if (rng.chance(0.6)) { const c = [rng.range(-0.6, 0.6), y + rng.range(-0.6, 0.6), z], size = [rng.range(0.8, 1.6), rng.range(0.6, 1.2), rng.range(1.0, 2.4)]; rng.chance(0.5); equipment(kit, P, c, size, z, Math.abs(z) < 16); }
  }
  kit.box([0, 2.95, 0], [1.4, 1.1, 2.0], P.metal); // lab cradle
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 3; c++) { const w = rng.range(0.92, 1.22), t = rng.range(0.92, 1.16), l = rng.range(1.25, 1.52); equipment(kit, P, [(a - 0.5) * 1.3, y + (b - 0.5) * 1.3 - (1.2 - t) / 2, (c - 1) * 1.66], [w, t, l], 3 + a * 7 + b * 13 + c * 29, true); }
  // rotary joints
  for (const z of [-30, 30]) kit.cyl([0, y, z - 0.8], [0, y, z + 0.8], 2.2, P.metal, 32);

  // ---- radiators (edge-on to the sun)
  const radiators = [];
  for (const z of [-14, 14]) {
    const g = new THREE.Group();
    g.position.set(0, y, z);
    const k = new Kit();
    for (let i = 0; i < 6; i++) k.box([0, -2.2 - i * 2.4, 0], [0.12, 2.3, 3.4], P.white);
    k.cyl([0, -1.2, 0], [0, -1.6 - 6 * 2.4, 0], 0.08, P.metal);
    g.add(k.build('radiator'));
    root.add(g); radiators.push(g);
  }

  // ---- solar array wings: two blankets per wing, a mast, a beta gimbal per wing
  const solarMat = P.solar;
  const wings = [];
  for (const z of ARRAYS) {
    const alpha = new THREE.Group(); alpha.position.set(0, y, z); alpha.name = `sarj${z}`;
    for (const side of [1, -1]) {
      const beta = new THREE.Group(); beta.position.set(0, side * 1.8, 0);
      const k = new Kit();
      const len = 33, wid = 4.6;
      for (const off of [-2.75, 2.75]) {
        // blanket with a slight grid of panel seams (geometry) and the solar texture
        k.box([0, side * (len / 2 + 1.2), off], [0.03, len, wid], solarMat);
      }
      k.cyl([0, side * 1.2, 0], [0, side * (len + 1.4), 0], 0.11, P.metal, 10); // mast
      k.box([0, side * (len + 1.5), 0], [0.3, 0.4, 10.4], P.hull);           // tip box
      k.box([0, side * 0.9, 0], [0.5, 0.8, 10.4], P.hull);                   // storage box
      beta.add(k.build('wing'));
      alpha.add(beta);
      wings.push(beta);
    }
    root.add(alpha);
  }

  // ---- robotic arm (two booms, wrist, end effector) on a mobile base
  const arm = new THREE.Group(); arm.name = 'robotic-arm';
  arm.position.set(0, y + h + 0.2, 6);
  const joints = [];
  const link = (len, r) => { const k = new Kit(); k.cyl([0, 0, 0], [0, len, 0], r, P.hull, 16); k.cyl([0, -0.25, 0], [0, 0.25, 0], r * 1.35, P.metal, 16); return k.build('boom'); };
  {
    const kb = new Kit(); kb.box([0, 0, 0], [2, 0.6, 2.4], P.metal); kb.cyl([0, 0.3, 0], [0, 0.9, 0], 0.35, P.metal, 16); arm.add(kb.build('base'));
    const shoulder = new THREE.Group(); shoulder.position.y = 1.0; arm.add(shoulder);
    const boom1 = link(8.5, 0.19); shoulder.add(boom1);
    const elbow = new THREE.Group(); elbow.position.y = 8.5; shoulder.add(elbow);
    const boom2 = link(8.5, 0.19); elbow.add(boom2);
    const wrist = new THREE.Group(); wrist.position.y = 8.5; elbow.add(wrist);
    const kw = new Kit(); kw.cyl([0, 0, 0], [0, 1.2, 0], 0.26, P.metal, 14); kw.cyl([0, 1.2, 0], [0, 1.6, 0], 0.4, P.darkMetal, 18); kw.box([0.35, 0.8, 0], [0.18, 0.18, 0.3], P.plastic); wrist.add(kw.build('wrist'));
    joints.push(shoulder, elbow, wrist);
  }
  root.add(arm);

  // ---- docked crew vehicle at the forward port (generic capsule) + adapter
  let pod, podHatch;
  {
    const v = buildVehicle(P, 11.85); root.add(v.dock); pod = new THREE.Group(); pod.name = 'pod-hull'; pod.add(v.pod, v.hatch, v.shed); podHatch = v.hatch;
  }
  // ---- aft segment (generic): adapter + two modules with small arrays
  {
    const k = new Kit();
    k.cyl([-10.0, 0, 0], [-11.6, 0, 0], 1.0, P.hull, 24, null, 0.75);
    k.cyl([-11.6, 0, 0], [-24, 0, 0], 2.05, P.hull, 32);
    k.cyl([-24, 0, 0], [-25.5, 0, 0], 1.3, P.hull, 24, null, 2.05);
    k.cyl([-25.5, 0, 0], [-38, 0, 0], 2.1, P.hull, 32);
    for (const s of [1, -1]) { k.box([-17, 0, s * 7.5], [2.8, 0.05, 10], solarMat); k.cyl([-17, 0, s * 2], [-17, 0, s * 12.5], 0.06, P.metal); k.box([-31, 0, s * 9], [3.2, 0.05, 13], solarMat); }
    root.add(k.build('aft'));
  }

  // ---- hull details: EVA handrails (yellow), lights, grapple fixtures, debris shields
  {
    let rails = [...ROUTE_RAILS];
    const addRail = (a, b, n) => rails.push({ a, b, n, out: RAIL_OUT });
    for (const [cx, R, len] of [[0, 2.2, 8], [-7.2, 2.35, 5], [7.4, 2.35, 5.4]]) {
      for (const ang of [0.5, 2.6, -0.6, -2.5]) for (let u = -len / 2 + 0.5; u < len / 2 - 0.6; u += 0.8) { const n = [0, Math.cos(ang), Math.sin(ang)]; addRail([cx + u, n[1] * R, n[2] * R], [cx + u + 0.55, n[1] * R, n[2] * R], n); }
    }
    for (let z = 2.2; z < 4.2; z += 0.8) for (const ang of [0.9, -0.9, 2.4]) { const n = [Math.sin(ang), Math.cos(ang), 0]; addRail([-7.2 + n[0] * 2.05, n[1] * 2.05, z], [-7.2 + n[0] * 2.05, n[1] * 2.05, z + 0.55], n); }
    // from the airlock to the pod: round the crew lock and Quest, along the side of Unity, the Lab and Harmony, and down onto the pod's docking cone
    { const s = [0.866, 0.5, 0], q = (r, z) => [-7.2 + s[0] * r, s[1] * r, z], h = (a, r, x) => [x, Math.cos(a) * r, Math.sin(a) * r], line = (x0, x1, r0, r1 = r0, a0 = 1.3, a1 = a0) => { const m = (a0 + a1) / 2, t = (r0 - r1) / (x1 - x0), l = Math.hypot(1, t); addRail(h(a0, r0, x0), h(a1, r1, x1), [t / l, Math.cos(m) / l, Math.sin(m) / l]); };
      for (const [a, b, r] of [[7.22, 6.98, 1.62], [6.76, 6.20, 1.62], [6.02, 5.46, 1.62], [5.30, 4.86, 1.62], [4.52, 3.97, 2.05], [3.77, 3.22, 2.05], [3.02, 2.55, 2.05]]) addRail(q(r, a), q(r, b), s);
      addRail([-6.66, 1.02, 7.46], [-6.04, 0.86, 7.46], [0, 0, 1]); line(-5.06, -4.52, 2.33); for (let i = 0; i < 10; i++) line(-4.02 + i * 0.8, -3.47 + i * 0.8, 2.19); for (let i = 0; i < 7; i++) line(4.48 + i * 0.8, 5.03 + i * 0.8, 2.34);
      line(10.06, 10.50, 2.34); line(10.72, 11.36, 2.12, 1.52, 1.2, 0.98); line(11.52, 12.26, 1.38, 1.08, 0.92, 0.80); line(12.42, 13.02, 1.03, 0.90, 0.80); }
    station.evaRailsRaw = rails; // as laid out; below, each foot goes down onto the hull, or gets a post to the nearest structure
    if (MOUNTS.length !== rails.length) throw new Error('outside rails changed: run tools/make-rail-mounts.mjs');
    const down = (p, n, g) => typeof g === 'number' ? p.map((v, k) => v - n[k] * g) : p, posts = [];
    rails = rails.map((r, i) => { const [g, h] = MOUNTS[i], q = { ...r, a: down(r.a, r.n, g), b: down(r.b, r.n, h) }, len = Math.hypot(...q.b.map((v, k) => v - q.a[k])); [g, h].forEach((to, k) => { if (typeof to !== 'number') posts.push({ i, from: q.a.map((v, c) => v + (q.b[c] - v) * (k ? 1 - 0.03 / len : 0.03 / len)), to }); }); return q; });
    const ri = new THREE.InstancedMesh(railBar(), P.rail, rails.length), feet = new THREE.InstancedMesh(railFoot(RAIL_OUT), P.rail, rails.length * 2), one = new THREE.Vector3(1, 1, 1);
    rails.forEach((r, i) => {
      const A = new THREE.Vector3(...r.a), B = new THREE.Vector3(...r.b), n = new THREE.Vector3(...r.n), d = B.clone().sub(A), len = d.length(); d.divideScalar(len);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(n, d), n, d));
      m4.compose(A.clone().add(B).multiplyScalar(0.5).addScaledVector(n, r.out), q, new THREE.Vector3(1, 1, len)); ri.setMatrixAt(i, m4);
      [0.03 / len, 1 - 0.03 / len].forEach((t, k) => { m4.compose(A.clone().lerp(B, t).addScaledVector(n, r.out), q, one); feet.setMatrixAt(i * 2 + k, m4); });
    });
    const stems = new THREE.InstancedMesh(railPost(), P.rail, posts.length), pads = new THREE.InstancedMesh(railPad(), P.rail, posts.length);
    posts.forEach(({ from, to }, i) => { const A = new THREE.Vector3(...from), B = new THREE.Vector3(...to), d = A.clone().sub(B), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(up, d.divideScalar(len)); m4.compose(B, q, new THREE.Vector3(1, len, 1)); stems.setMatrixAt(i, m4); m4.compose(B, q, one); pads.setMatrixAt(i, m4); });
    ri.castShadow = feet.castShadow = stems.castShadow = true; ri.name = 'eva-rails'; stems.name = 'eva-posts'; pads.name = 'eva-pads';
    root.add(ri, feet, stems, pads);
    station.evaRails = rails; feet.name = 'eva-feet';
    const kept = rails.map((_, i) => { const m = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]; ri.getMatrixAt(i, m[0]); feet.getMatrixAt(i * 2, m[1]); feet.getMatrixAt(i * 2 + 1, m[2]); return m; }), none = new THREE.Matrix4().makeScale(0, 0, 0), held = posts.map((_, i) => { const m = [new THREE.Matrix4(), new THREE.Matrix4()]; stems.getMatrixAt(i, m[0]); pads.getMatrixAt(i, m[1]); return m; });
    /** Rails torn off, or put back. which: (rail) => true for those that go. */
    station.tearRails = (which) => { rails.forEach((r, i) => { const off = which?.(r); ri.setMatrixAt(i, off ? none : kept[i][0]); feet.setMatrixAt(i * 2, off ? none : kept[i][1]); feet.setMatrixAt(i * 2 + 1, off ? none : kept[i][2]); }); posts.forEach((q, j) => { const off = which?.(rails[q.i]); stems.setMatrixAt(j, off ? none : held[j][0]); pads.setMatrixAt(j, off ? none : held[j][1]); }); ri.instanceMatrix.needsUpdate = feet.instanceMatrix.needsUpdate = stems.instanceMatrix.needsUpdate = pads.instanceMatrix.needsUpdate = true; return rails.filter((r) => !which?.(r)); };
  }
  const site = buildWorksite(P, kit, root);
  root.add(kit.build('truss-equipment'));

  const tmpV = new THREE.Vector3();
  return {
    pod, podHatch, root, wings, radiators, arm, joints, site,
    /** Track the sun with the arrays (alpha about z, beta about the wing axis). */
    update(sunDir, armPose) {
      const az = Math.atan2(sunDir.x, sunDir.y); // sun direction projected on the x–y plane, from +y
      for (const g of root.children) if (g.name.startsWith('sarj')) g.rotation.z = Math.PI / 2 - az;
      const beta = Math.asin(THREE.MathUtils.clamp(sunDir.z, -1, 1));
      for (const w of wings) w.rotation.y = 0; // blankets are in the y–z plane; normal is local x
      // after the alpha rotation, local x points toward the projected sun; tilt about local y for beta
      for (const w of wings) w.rotation.y = -beta;
      for (const r of radiators) r.rotation.z = Math.PI - az; // keep radiators edge-on
      if (armPose) { joints[0].rotation.set(armPose[0], armPose[1], 0); joints[1].rotation.x = armPose[2]; joints[2].rotation.set(armPose[3], 0, armPose[4]); }
      return tmpV;
    },
  };
}

/** The boom from the airlock to the truss, tether rings, foot plate, stowage bracket and the power unit being replaced. */
function buildWorksite(P, kit, root) {
  const mid = (a, b) => (a + b) / 2, [x0, y0, z0] = BOOM.min, [x1, y1, z1] = BOOM.max;
  // boom: two chords with lacing, a wrapped cable run, and a post down to the crew lock
  for (const z of [z0 + 0.03, z1 - 0.03]) for (const y of [y0 + 0.03, y1 - 0.03]) kit.box([mid(x0, x1), y, z], [x1 - x0, 0.045, 0.045], P.metal);
  for (let x = x0 + 0.1, i = 0; x < x1 - 0.3; x += 0.42, i++) for (const z of [z0 + 0.03, z1 - 0.03]) kit.cyl([x, i % 2 ? y0 + 0.03 : y1 - 0.03, z], [x + 0.42, i % 2 ? y1 - 0.03 : y0 + 0.03, z], 0.013, P.metal, 8);
  kit.box([mid(x0, x1), y1 - 0.02, mid(z0, z1)], [x1 - x0, 0.02, z1 - z0 - 0.03], P.hull);
  for (const s of [-1, 1]) kit.cyl([x0 + 0.12 + s * 0.08, 1.46, mid(z0, z1)], [x0 + 0.12 + s * 0.08, y0 + 0.03, mid(z0, z1)], 0.04, P.metal, 14);
  for (const s of [-1, 1]) { const X = x0 + 0.12 + s * 0.08; kit.cyl([X, 1.585, mid(z0, z1)], [X, 1.64, mid(z0, z1)], 0.058, P.metal, 28, null, 0.046); }
  kit.box([x0 + 0.12, 1.592, mid(z0, z1)], [0.36, 0.022, 0.20], P.metal); for (const a of [-1, 1]) for (const b of [-1, 1]) kit.cyl([x0 + 0.12 + a * 0.155, 1.60, mid(z0, z1) + b * 0.075], [x0 + 0.12 + a * 0.155, 1.616, mid(z0, z1) + b * 0.075], 0.011, P.darkMetal, 6);
  kit.tube([[x0 + 0.1, 1.6, z0 - 0.02], [x0 + 0.12, y0 - 0.04, z0 + 0.05], [-5, y0 - 0.03, z0 + 0.06], [-3, y0 - 0.045, z0 + 0.05], [x1, y0 - 0.02, z0 + 0.07]], 0.028, P.mli, null, 12);
  // tether rings
  for (const [x, y, z] of ANCHORS) { kit.box([x, y - 0.03, z - 0.015], [0.09, 0.05, 0.03], P.metal); kit.torus([x, y + 0.02, z + 0.01], 0.032, 0.006, P.metal, [0, 0, 1], null, 24); }
  // mounting plate on the truss side
  const [sx, sy, sz] = SITE.p;
  kit.box([sx + 0.05, sy, sz + 0.3], [0.05, 1.7, 2.9], P.hull); for (const z of [-0.95, 0.35, 1.55]) kit.box([sx + 0.02, sy, sz + z], [0.03, 1.72, 0.05], P.metal);
  for (const z of [-1, 1]) for (const y of [-1, 1]) kit.box([sx - 0.02, sy + y * (SITE.size[1] / 2 + 0.03), sz + z * 0.3], [0.1, 0.04, 0.14], P.metal); // guides
  for (let i = 0; i < 4; i++) kit.tube([[sx, sy + 0.55, sz - 0.5 + i * 0.09], [sx - 0.04, sy + 0.72, sz - 0.5 + i * 0.09], [sx + 0.02, sy + 0.86, sz - 0.45 + i * 0.1]], 0.014, i % 2 ? P.white : P.metal, null, 8);
  // foot plate on its arm: toe bars in front, heel clips behind
  const [fx, fy, fz] = FOOT.p;
  kit.cyl([-1.5, 2.45, fz + 0.36], [-1.95, 2.2, fz + 0.2], 0.03, P.metal, 14); kit.cyl([-1.95, 2.2, fz + 0.2], [fx, fy - 0.07, fz], 0.03, P.metal, 14); kit.sphere([-1.95, 2.2, fz + 0.2], 0.05, P.metal, null, 16);
  kit.cyl([fx, fy - 0.09, fz], [fx, fy - 0.03, fz], 0.06, P.darkMetal, 20); kit.box([fx + 0.02, fy - 0.02, fz], [0.36, 0.022, 0.46], P.hull);
  for (const s of [-1, 1]) { kit.tube([[fx + 0.1, fy - 0.01, fz + s * 0.045], [fx + 0.1, fy + 0.085, fz + s * 0.05], [fx + 0.1, fy + 0.085, fz + s * 0.18], [fx + 0.1, fy - 0.01, fz + s * 0.185]], 0.011, P.metal, null, 10); kit.box([fx - 0.15, fy + 0.02, fz + s * 0.115], [0.02, 0.06, 0.07], P.metal); }
  // stowage bracket
  const [bx, by, bz] = SPARE.p; kit.box([bx + 0.13, by, bz], [0.05, 0.5, 0.5], P.metal); for (const s of [-1, 1]) kit.box([bx - 0.02, by - 0.34, bz + s * 0.2], [0.3, 0.03, 0.05], P.metal);

  const box = (worn) => { // origin at the middle of the unit
    const k = new Kit(), [dx, dy, dz] = SITE.size, F = -dx / 2;
    k.box([0, 0, 0], [dx, dy, dz], P.white); k.box([F - 0.004, 0, 0], [0.012, dy - 0.06, dz - 0.06], worn ? P.hull : P.white);
    for (let i = 0; i < 9; i++) k.box([0.02, dy / 2 + 0.012, -dz / 2 + 0.09 + i * 0.078], [dx - 0.08, 0.026, 0.008], P.metal); // cooling fins
    for (const z of [-1, 1]) k.tube([[F, 0.13, z * 0.2], [F - 0.075, 0.12, z * 0.2], [F - 0.075, -0.12, z * 0.2], [F, -0.13, z * 0.2]], 0.012, P.rail, null, 10); // grab handles
    k.box([F - 0.012, 0.0, 0], [0.004, 0.11, 0.2], P.darkMetal); k.box([F - 0.015, 0.03, 0], [0.003, 0.02, 0.16], P.white); k.box([F - 0.015, -0.012, -0.02], [0.003, 0.014, 0.12], P.white);
    const g = k.build(worn ? 'old-unit' : 'new-unit'); root.add(g); return g;
  };
  const bolts = BOLTS.map((p) => {
    const g = new THREE.Group(), k = new Kit(); k.cyl([0.012, 0, 0], [0, 0, 0], 0.03, P.darkMetal, 20); k.cyl([0, 0, 0], [-0.022, 0, 0], 0.016, P.metal, 6); k.cyl([0.012, 0, 0], [0.1, 0, 0], 0.008, P.metal, 10);
    g.add(k.build('bolt')); g.position.set(...p); root.add(g); return g;
  });
  const plug = (() => { const g = new THREE.Group(), k = new Kit(); k.cyl([0, 0.0, 0], [0, 0.075, 0], 0.032, P.metal, 20); k.cyl([0, -0.05, 0], [0, 0.0, 0], 0.026, P.darkMetal, 20); k.tube([[0, -0.05, 0], [-0.01, -0.14, 0], [0.06, -0.22, 0.05], [0.13, -0.2, 0.16]], 0.013, P.plastic, null, 10); g.add(k.build('plug')); g.position.set(...PLUG); root.add(g); return g; })();
  const oldUnit = box(true), newUnit = box(false), slot = new THREE.Vector3(sx - SITE.size[0] / 2, sy, sz), rack = new THREE.Vector3(bx - 0.08, by, bz);
  return {
    bolts, plug, oldUnit, newUnit, slot, rack,
    /** Place everything for a Spacewalk state; the carried unit follows `hand` (a Matrix4) when given. */
    sync(w, hand) {
      for (const [g, k] of [[oldUnit, 'old'], [newUnit, 'new']]) {
        if (w.carry === k && hand) { hand.decompose(g.position, g.quaternion, new THREE.Vector3()); continue; }
        g.quaternion.identity(); g.position.copy(w.unit === k ? slot : rack); g.visible = w.unit === k || w.bracket === k || w.carry === k;
        if (w.unit !== k) g.scale.setScalar(1);
      }
      bolts.forEach((b, i) => { const turning = w.hold === 'bolt' + i ? w.progress : 0, tight = w.bolts[i] > 0, out = tight ? turning : 1 - turning; b.position.set(BOLTS[i][0] - 0.035 * out, BOLTS[i][1], BOLTS[i][2]); b.rotation.x = out * 40; b.visible = w.unit !== 'none'; });
      const pulled = w.plug ? (w.hold === 'plug' ? w.progress : 0) : 1 - (w.hold === 'plug' ? w.progress : 0); plug.position.set(PLUG[0] - 0.03 * pulled, PLUG[1] - 0.11 * pulled, PLUG[2]);
    },
  };
}
