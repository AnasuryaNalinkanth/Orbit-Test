// Exterior of the station: integrated truss, sun-tracking solar array wings,
// thermal radiators, a robotic arm, EVA handrails, a docked crew vehicle and
// the aft segment. Moving parts are updated from the orbit every frame.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { RNG } from '../core/rng.js';

export const TRUSS = { y: 3.9, half: 1.55, z0: -52, z1: 52, bay: 3.0 };
export const ARRAYS = [-58, -43, 43, 58]; // SARJ outboard wing-pair stations along z

export function buildExterior(mats, station, seed = 1998) {
  const rng = new RNG(seed).fork('exterior');
  const P = mats.props;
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
  const unit = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const im = new THREE.InstancedMesh(unit, P.metal, struts.length);
  const m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  struts.forEach(([a, b, r], i) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    m4.compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(r, d.length(), r));
    im.setMatrixAt(i, m4);
  });
  im.castShadow = true; im.receiveShadow = true; im.name = 'truss';
  root.add(im);
  // truss segment boxes: avionics, MLI-wrapped equipment, the centre segment attachment to the lab
  for (let z = z0 + 1.5; z < z1; z += bay * 2) {
    if (rng.chance(0.6)) kit.box([rng.range(-0.6, 0.6), y + rng.range(-0.6, 0.6), z], [rng.range(0.8, 1.6), rng.range(0.6, 1.2), rng.range(1.0, 2.4)], rng.chance(0.5) ? P.mli : P.hull);
  }
  kit.box([0, 2.95, 0], [1.4, 1.1, 2.0], P.metal); // lab cradle
  kit.box([0, y, 0], [2.6, 2.6, 5], P.mli);
  // rotary joints
  for (const z of [-30, 30]) kit.cyl([0, y, z - 0.8], [0, y, z + 0.8], 2.2, P.metal, 32);

  // ---- radiators (edge-on to the sun)
  const radiators = [];
  for (const z of [-14, 14]) {
    const g = new THREE.Group();
    g.position.set(0, y, z);
    const k = new Kit();
    for (let i = 0; i < 6; i++) k.box([0, -2.2 - i * 2.4, 0], [0.12, 2.3, 3.4], P.hull);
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
  {
    const k = new Kit();
    const x0 = 11.85;
    k.cyl([x0, 0, 0], [x0 + 1.6, 0, 0], 1.1, P.hull, 32, null, 0.8);        // pressurised mating adapter (cone)
    k.cyl([x0 + 1.6, 0, 0], [x0 + 2.0, 0, 0], 0.75, P.metal, 32);            // docking system ring
    k.cyl([x0 + 2.0, 0, 0], [x0 + 4.4, 0, 0], 1.95, P.white, 40, null, 0.8); // capsule (frustum)
    k.cyl([x0 + 4.4, 0, 0], [x0 + 4.6, 0, 0], 2.0, P.darkMetal, 40);         // heat shield edge
    k.cyl([x0 + 4.6, 0, 0], [x0 + 7.4, 0, 0], 1.95, P.hull, 40);             // trunk
    k.cyl([x0 + 5.0, 0, 0], [x0 + 7.0, 0, 0], 1.97, solarMat, 40);           // body-mounted cells
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box([x0 + 3.2, Math.cos(a) * 1.5, Math.sin(a) * 1.5], [0.25, 0.25, 0.25], P.darkMetal); }
    root.add(k.build('vehicle'));
  }
  // ---- aft segment (generic): adapter + two modules with small arrays
  {
    const k = new Kit();
    k.cyl([-9.8, 0, 0], [-11.6, 0, 0], 1.0, P.hull, 24, null, 0.75);
    k.cyl([-11.6, 0, 0], [-24, 0, 0], 2.05, P.hull, 32);
    k.cyl([-24, 0, 0], [-25.5, 0, 0], 1.3, P.hull, 24, null, 2.05);
    k.cyl([-25.5, 0, 0], [-38, 0, 0], 2.1, P.hull, 32);
    for (const s of [1, -1]) { k.box([-17, 0, s * 7.5], [2.8, 0.05, 10], solarMat); k.cyl([-17, 0, s * 2], [-17, 0, s * 12.5], 0.06, P.metal); k.box([-31, 0, s * 9], [3.2, 0.05, 13], solarMat); }
    root.add(k.build('aft'));
  }

  // ---- hull details: EVA handrails (yellow), lights, grapple fixtures, debris shields
  {
    const rails = [];
    const addRail = (a, b) => rails.push([a, b]);
    for (const [cx, R, len, axis] of [[0, 2.2, 8, 'x'], [-7.2, 2.35, 5, 'x'], [7.4, 2.35, 5.4, 'x']]) {
      for (const ang of [0.5, 2.6, -0.6, -2.5]) for (let u = -len / 2 + 0.5; u < len / 2 - 0.6; u += 0.8) addRail([cx + u, Math.cos(ang) * R, Math.sin(ang) * R], [cx + u + 0.55, Math.cos(ang) * R, Math.sin(ang) * R]);
    }
    // Quest exterior path to the truss
    for (let z = 3; z < 7.3; z += 0.8) for (const ang of [0.9, -0.9, 2.4]) addRail([-7.2 + Math.sin(ang) * 2.05, Math.cos(ang) * 2.05, z], [-7.2 + Math.sin(ang) * 2.05, Math.cos(ang) * 2.05, z + 0.55]);
    const ri = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), new THREE.MeshStandardMaterial({ color: 0xc9a020, roughness: 0.5 }), rails.length);
    rails.forEach(([a, b], i) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
      m4.compose(A.clone().add(B).multiplyScalar(0.5).addScaledVector(A.clone().setX(0).normalize(), 0.08), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(1, d.length(), 1));
      ri.setMatrixAt(i, m4);
    });
    ri.castShadow = true; ri.name = 'eva-rails';
    root.add(ri);
    station.evaRails = rails;
  }
  root.add(kit.build('truss-equipment'));

  const tmpV = new THREE.Vector3();
  return {
    root, wings, radiators, arm, joints,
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
