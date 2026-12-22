// The human skeleton shared by the body sculptor (tools/make-body.mjs) and the game (game/body.js).
// Metres. Model space: +Y up, -Z forward, +X to the body's right. Origin just above the
// brow; the eyes are at EYE. Rest pose: arms out and down at 45
// degrees, palms facing in, thumbs forward, legs straight.

const S = Math.SQRT1_2;
const add = (a, b) => a.map((v, i) => v + b[i]), mul = (a, s) => a.map((v) => v * s);

/** Right hand in its own frame: fingers along -Z, palm towards -Y, thumb towards -X, wrist at 0. */
export const HAND = {
  index: { base: [-0.027, 0.003, -0.090], dir: [-0.07, -0.02, -1], len: [0.044, 0.026, 0.021], r: [0.0102, 0.0090, 0.0080, 0.0066] },
  middle: { base: [-0.005, 0.005, -0.094], dir: [-0.015, -0.02, -1], len: [0.049, 0.030, 0.022], r: [0.0104, 0.0092, 0.0082, 0.0068] },
  ring: { base: [0.016, 0.003, -0.088], dir: [0.05, -0.02, -1], len: [0.045, 0.028, 0.022], r: [0.0100, 0.0087, 0.0077, 0.0064] },
  pinky: { base: [0.034, -0.002, -0.078], dir: [0.13, -0.03, -1], len: [0.036, 0.020, 0.019], r: [0.0088, 0.0076, 0.0068, 0.0057] },
  thumb: { base: [-0.020, -0.010, -0.022], dir: [-0.62, -0.22, -0.78], len: [0.045, 0.033, 0.026], r: [0.0150, 0.0118, 0.0108, 0.0084] },
};
export const FINGERS = Object.keys(HAND);

const SHOULDER = [0.178, -0.265, 0.085], UPPER = 0.285, FORE = 0.26;
const ARM = [S, -S, 0]; // direction of the rest arm, right side
/** Hand frame in the rest pose (columns x, y, z in model space): fingers continue the arm, back of the hand up and out. */
export const HAND_REST = { x: [0, 0, 1], y: [S, S, 0], z: [-S, S, 0] };
const handToModel = (p, wrist) => add(wrist, [0, 1, 2].map((i) => HAND_REST.x[i] * p[0] + HAND_REST.y[i] * p[1] + HAND_REST.z[i] * p[2]));

function build() {
  const bones = []; // { name, parent, p } with p the joint position in the rest pose
  const bone = (name, parent, p) => { bones.push({ name, parent, p }); return p; };
  bone('pelvis', null, [0, -0.80, 0.10]);
  bone('spine', 'pelvis', [0, -0.66, 0.11]);
  bone('chest', 'spine', [0, -0.48, 0.115]);
  bone('neck', 'chest', [0, -0.225, 0.10]);
  bone('head', 'neck', [0, -0.13, 0.08]);
  for (const [s, side] of [[1, 'R'], [-1, 'L']]) {
    const m = (p) => [p[0] * s, p[1], p[2]];
    const sh = SHOULDER, el = add(sh, mul(ARM, UPPER)), wr = add(el, mul(ARM, FORE));
    bone('clav' + side, 'chest', m([0.03, -0.25, 0.07]));
    bone('upper' + side, 'clav' + side, m(sh));
    bone('fore' + side, 'upper' + side, m(el));
    bone('twist' + side, 'fore' + side, m(add(el, mul(ARM, FORE * 0.5)))); // spreads wrist rotation along the forearm
    bone('hand' + side, 'twist' + side, m(wr));
    for (const f of FINGERS) {
      const h = HAND[f], l = Math.hypot(...h.dir), d = h.dir.map((v) => v / l);
      let p = h.base, parent = 'hand' + side;
      for (let k = 0; k < 3; k++) { bone(f + k + side, parent, m(handToModel(p, wr))); parent = f + k + side; p = add(p, mul(d, h.len[k])); }
    }
    bone('thigh' + side, 'pelvis', m([0.092, -0.86, 0.10]));
    bone('shin' + side, 'thigh' + side, m([0.098, -1.285, 0.095]));
    bone('foot' + side, 'shin' + side, m([0.10, -1.69, 0.115]));
    bone('toe' + side, 'foot' + side, m([0.105, -1.75, -0.015]));
  }
  return bones;
}
export const EYE = [0, -0.045, 0.0];
export const BONES = build();
export const BONE_INDEX = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
export const joint = (name) => BONES[BONE_INDEX[name]].p;
export const LENGTH = { upper: UPPER, fore: FORE, thigh: Math.hypot(0.006, 0.425, 0.005), shin: Math.hypot(0.002, 0.405, 0.02) };
export { handToModel };
