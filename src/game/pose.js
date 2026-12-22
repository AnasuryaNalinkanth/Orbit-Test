// Posing helpers for the figure: finger curls and two-bone reaching.
import * as THREE from 'three';
import { BONES, BONE_INDEX, HAND_REST, HAND, FINGERS, joint } from '../scene/skeleton.js';

const v3 = (a) => new THREE.Vector3(...a);
/** Orientation of the hand frame (fingers -Z, back +Y) in the rest pose, for each side. The left hand's frame mirrors X. */
export const HAND_BASIS = Object.fromEntries(['R', 'L'].map((s) => {
  const e = s === 'R' ? 1 : -1, y = v3(HAND_REST.y), z = v3(HAND_REST.z); y.x *= e; z.x *= e;
  const x = new THREE.Vector3().crossVectors(y, z); // proper rotation: +X is the little-finger side on the right, the thumb side on the left
  return [s, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))];
}));
const CURL_AXIS = {}, SPREAD_AXIS = {}, TWIST_AXIS = {}; // in model rest space
for (const s of ['R', 'L']) for (const f of FINGERS) {
  const e = s === 'R' ? 1 : -1, d = v3(HAND[f].dir).normalize();
  const flat = f === 'thumb' ? new THREE.Vector3(-0.35, 0.55, 0.75).normalize() : new THREE.Vector3(0, 1, 0); // side that faces away from the curl
  const axis = new THREE.Vector3().crossVectors(d, flat).normalize().negate(), up = new THREE.Vector3().crossVectors(axis, d);
  const toModel = (v) => { const o = new THREE.Vector3(); for (const [k, c] of [['x', v.x], ['y', v.y], ['z', v.z]]) o.addScaledVector(v3(HAND_REST[k]), c); return o; };
  const a = toModel(axis), u = toModel(up), t = toModel(d);
  if (e < 0) { a.set(a.x, -a.y, -a.z); u.set(u.x, -u.y, -u.z); t.set(t.x, -t.y, -t.z); } // mirrored rotation axes
  CURL_AXIS[f + s] = a; SPREAD_AXIS[f + s] = u; TWIST_AXIS[f + s] = t;
}
const q1 = new THREE.Quaternion();
/** curl: { index: [base, middle, tip, spread, twist], ... } in radians; the last two turn the whole finger sideways and about itself, and may be left out. */
export function poseFingers(fig, side, curl) {
  for (const f of FINGERS) for (let k = 0; k < 3; k++) {
    const b = fig.bone[f + k + side], c = curl[f]; b.quaternion.setFromAxisAngle(CURL_AXIS[f + side], c?.[k] ?? 0);
    if (k === 0 && c?.[3]) b.quaternion.premultiply(q1.setFromAxisAngle(SPREAD_AXIS[f + side], c[3]));
    if (k === 0 && c?.[4]) b.quaternion.multiply(q1.setFromAxisAngle(TWIST_AXIS[f + side], c[4]));
  }
}
export const GRIPS = {
  relaxed: { curl: { index: [0.28, 0.42, 0.24], middle: [0.38, 0.5, 0.28], ring: [0.46, 0.56, 0.3], pinky: [0.52, 0.6, 0.32], thumb: [0.12, 0.2, 0.18] } },
  flat: { curl: { index: [-0.06, 0.08, 0.04], middle: [-0.06, 0.08, 0.04], ring: [-0.06, 0.09, 0.04], pinky: [-0.08, 0.1, 0.05], thumb: [-0.18, 0.02, 0.0] } },
  bar: { curl: { index: [0.95, 1.45, 0.85], middle: [1.0, 1.5, 0.85], ring: [1.05, 1.5, 0.85], pinky: [1.1, 1.45, 0.8], thumb: [0.55, 0.55, 0.5] } },
  point: { curl: { index: [0.05, 0.12, 0.06], middle: [1.15, 1.45, 0.8], ring: [1.25, 1.5, 0.8], pinky: [1.3, 1.45, 0.8], thumb: [0.6, 0.6, 0.4] } },
  hold: { curl: { index: [0.5, 0.7, 0.4], middle: [0.55, 0.75, 0.42], ring: [0.6, 0.8, 0.42], pinky: [0.62, 0.8, 0.4], thumb: [0.35, 0.35, 0.3] } },
};
export function mixGrip(out, a, b, t) { for (const f of FINGERS) { out.curl[f] ??= [0, 0, 0, 0, 0]; for (let k = 0; k < 5; k++) { const x = a.curl[f][k] ?? 0; out.curl[f][k] = x + ((b.curl[f][k] ?? 0) - x) * t; } } return out; }
