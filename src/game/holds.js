// How a person would hold each thing: which fingers touch it, roughly how it lies in the right hand, and how it is
// carried in front of the eyes. tools/make-grasps.mjs turns this into exact joint angles (grasps.json).
// Hand frame: fingers along -Z, palm towards -Y, thumb side towards -X, wrist at the origin. Metres and radians.
const D = [0, -0.56, -0.83], N = [0, -0.83, 0.56]; // the way slightly bent fingers point, and the way their pads face
const at = (o, d = 0, n = 0) => o.map((v, k) => v + D[k] * d + N[k] * n);
const euler = (x, y, z) => { const c = (v) => Math.max(-1, Math.min(1, v)); return Math.abs(z[0]) < 0.99999 ? [Math.atan2(-z[1], z[2]), Math.asin(c(z[0])), Math.atan2(-y[0], x[0])] : [Math.atan2(y[2], y[1]), Math.asin(c(z[0])), 0]; };
const ALL = ['thumb2', 'index2', 'middle2', 'ring2', 'pinky2'], back = D.map((v) => -v);
// flat things: thumb on the front, fingers behind, the object's right edge near the web of the thumb and its top on the thumb's side
const SHEET = { sheet: true, r: euler(back, [-1, 0, 0], N), touch: ['thumb2', 'index2', 'middle2', 'ring2'], curl: { index: [0.42, 0.3, 0.16], middle: [0.5, 0.32, 0.17], ring: [0.55, 0.36, 0.2], pinky: [0.6, 0.42, 0.22], thumb: [0.1, 0.15, 0.1] } };
const READ = { at: [0.05, -0.1, -0.4], fingers: [-0.78, 0.3, -0.5], thumb: [0.28, 0.93, 0.1] };
const FIST = { index: [0.95, 1.35, 0.7], middle: [1.0, 1.4, 0.75], ring: [1.05, 1.4, 0.75], pinky: [1.1, 1.35, 0.7], thumb: [0.4, 0.45, 0.4] };
const Q = Math.PI / 2;

export const HOW = {
  rail: { p: [0.004, -0.034, -0.082], r: [0, 0, 0], free: [0, 0.012, 0.015], turn: [0, 0.12, 0.06], from: 'bar', curl: FIST, touch: ['palm', 'index1', 'index2', 'middle1', 'middle2', 'ring1', 'ring2', 'pinky1', 'pinky2', 'thumb2'] },
  wall: { p: [0, -0.019, -0.08], r: [0, 0, 0], free: [0, 0.02, 0], turn: [0.16, 0, 0.1], from: 'flat', touch: ['palm', ...ALL] },
  'medical shears': { p: [-0.026, -0.045, -0.114], r: [0, 0.6, 0], free: [0.03, 0.03, 0.03], turn: [0.3, 0.45, 0.3], keep: 0.5, curl: { index: [0.6, 0.75, 0.35], middle: [0.75, 0.85, 0.4], ring: [0.8, 0.9, 0.42], pinky: [0.95, 1.05, 0.5], thumb: [0.2, 0.35, 0.3] },
    through: { middle1: [0.029, 0, -0.002, 0.004], ring1: [0.029, 0, 0.026, 0.006], thumb2: [-0.0275, 0, 0.005, 0.003] }, touch: ['thumb2', 'middle1', 'ring1', 'index2'], view: { at: [0.09, -0.1, -0.45], fingers: [-0.55, 0.05, -0.83], thumb: [-0.55, 0.78, 0.3] } },
  pen: { p: [-0.045, -0.025, -0.088], r: [0.92, 0, 0], free: [0.03, 0.03, 0.03], turn: [0.5, 0.5, 0.5], keep: 0.4, curl: { index: [0.7, 0.75, 0.35], middle: [0.9, 0.95, 0.5], ring: [1.05, 1.15, 0.6], pinky: [1.1, 1.15, 0.6], thumb: [0.3, 0.4, 0.3] }, touch: ['thumb2', 'index2', 'middle2'], view: { at: [0.09, -0.11, -0.4], fingers: [-0.55, 0.12, -0.82], thumb: [-0.55, 0.65, 0.4] } },
  flashlight: { p: [-0.016, -0.031, -0.083], r: [0, 0.35, Q], turn: [0.2, 0.3, 0.2], from: 'bar', curl: FIST, touch: ['palm', 'index1', 'index2', 'middle1', 'middle2', 'ring2', 'pinky2', 'thumb2'], view: { at: [0.12, -0.13, -0.42], fingers: [-0.5, -0.45, -0.72], thumb: [-0.25, 0.62, -0.74] } },
  wrench: { p: [0, -0.024, -0.084], r: [0, 0.25, Q], turn: [0.6, 0.3, 0.2], from: 'bar', curl: { ...FIST, index: [1.05, 1.55, 0.8], middle: [1.1, 1.6, 0.85], ring: [1.15, 1.6, 0.85], pinky: [1.2, 1.5, 0.8] }, touch: ['palm', 'index2', 'middle2', 'ring2', 'pinky2', 'thumb2'], view: { at: [0.12, -0.1, -0.44], fingers: [-0.5, 0.25, -0.83], thumb: [-0.1, 0.93, 0.25] } },
  camera: { p: [0, -0.089, -0.065], r: euler([0, 1, 0], [-1, 0, 0], [0, 0, 1]), turn: [0.25, 0.25, 0.25], from: 'bar', curl: { index: [0.55, 0.7, 0.4], middle: [0.8, 1.2, 0.6], ring: [0.85, 1.25, 0.65], pinky: [0.9, 1.25, 0.65], thumb: [0, 0.2, 0.2] }, touch: ['palm', ...ALL], view: { at: [0.05, -0.12, -0.4], fingers: [-0.1, 0.1, -0.98], thumb: [0, 1, 0.1] } },
  headphones: { p: [0, -0.1245, -0.085], r: [0, 0, 0], turn: [0.3, 0.2, 0.2], from: 'bar', curl: { ...FIST, index: [1, 1.5, 0.8], middle: [1.05, 1.55, 0.8], ring: [1.1, 1.55, 0.8], pinky: [1.15, 1.5, 0.8] }, touch: ['palm', 'index2', 'middle2', 'ring2', 'pinky2', 'thumb2'], view: { at: [0.08, -0.16, -0.43], fingers: [-0.55, 0.12, -0.82], thumb: [-0.75, 0.3, 0.55] } },
  notebook: { ...SHEET, p: at([0, -0.022, -0.075], 0.068, 0.018), view: READ }, checklist: { ...SHEET, p: at([0, -0.022, -0.075], 0.072, 0.014), view: READ },
  'gauze pack': { ...SHEET, p: at([0, -0.022, -0.085], 0.034, 0.014), touch: ['thumb2', 'index2', 'middle2'], view: READ }, dressing: { ...SHEET, p: at([0, -0.022, -0.082], 0.044, 0.014), view: READ },
  'drink pouch': { ...SHEET, p: at([0, -0.014, -0.075], 0.046, 0.026), view: READ }, 'food packet': { ...SHEET, p: at([0, -0.014, -0.075], 0.056, 0.024), view: READ },
  'tape roll': { p: at([0, -0.004, -0.076], 0.052, 0.034), r: euler([1, 0, 0], N, D), curl: { index: [0.25, 0.35, 0.18], middle: [0.3, 0.38, 0.2], ring: [0.36, 0.42, 0.22], pinky: [0.4, 0.46, 0.24], thumb: [-0.1, 0.1, 0.1] }, touch: ['thumb2', 'index2', 'middle2', 'ring2'], view: { ...READ, at: [0.07, -0.1, -0.42], fingers: [-0.6, 0.35, -0.7] } },
  tape: { p: at([-0.012, -0.005, -0.088], 0.03, 0.02), r: euler([1, 0, 0], N, D), curl: { ...SHEET.curl, ring: [0.8, 0.8, 0.4], pinky: [0.9, 0.9, 0.45] }, touch: ['thumb2', 'index2', 'middle2'], view: { ...READ, at: [0.08, -0.1, -0.41], fingers: [-0.6, 0.35, -0.7] } },
  'bandage roll': { p: [0, -0.05, -0.1], r: [0, 0.2, Q], turn: [0.4, 0.3, 0.3], touch: ['thumb2', 'index2', 'middle2', 'ring2'], view: { at: [0.1, -0.1, -0.42], fingers: [-0.65, 0.35, -0.65], thumb: [0.05, 0.9, 0.3] } },
  'bandage long': { p: [0, -0.043, -0.095], r: [0, 0.2, Q], turn: [0.4, 0.3, 0.3], touch: ['thumb2', 'index2', 'middle2', 'ring2', 'pinky2'], view: { at: [0.1, -0.1, -0.42], fingers: [-0.65, 0.35, -0.65], thumb: [0.05, 0.9, 0.3] } },
  'pill bottle': { p: [0.004, -0.044, -0.105], r: [0, 0.15, Q], turn: [0.4, 0.3, 0.3], curl: { index: [0.6, 0.85, 0.42], middle: [0.65, 0.9, 0.45], ring: [0.72, 0.95, 0.48], pinky: [0.8, 1, 0.5], thumb: [0.25, 0.35, 0.3] }, touch: ['thumb2', 'index2', 'middle2', 'ring2'], view: { at: [0.08, -0.1, -0.38], fingers: [-0.65, 0.3, -0.68], thumb: [0.05, 0.92, 0.3] } },
};
