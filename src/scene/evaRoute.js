// The spacewalk route: yellow rails from the airlock hatch over a short boom to the truss, tether
// anchors along it, and the worksite with its foot plate and power unit. Pure data (station frame, metres),
// shared by the drawing, collision, body and mission code.
import { MODULES } from './stationDef.js';

const lock = MODULES.find((m) => m.id === 'crewlock'), X = lock.center[0];
const HATCH_Z = lock.center[2] + lock.length / 2, FACE = HATCH_Z + 0.16, TOP = lock.hullR + 0.06; // hatch plane, outer face and top of the crew lock
export const RAIL_OUT = 0.08; // the bar stands this far off its mounting line
export const BOOM = { min: [X - 0.12, 2.36, 6.18], max: [-1.5, 2.56, 6.42] };
export const SITE = { p: [-1.62, 3.9, 9.6], n: [-1, 0, 0], size: [0.34, 0.62, 0.8] }; // power unit on the truss side facing the airlock
export const FOOT = { p: [-2.62, 2.35, 9.6], eye: [-2.54, 3.98, 9.6], look: [-1.62, 3.85, 9.6] };
export const SPARE = { p: [-1.76, 3.55, 10.75] }; // stowage bracket for the new unit, then for the old one

const rails = [];
const run = (a, b, n, len = 0.62, gap = 0.16) => {
  const d = b.map((v, i) => v - a[i]), L = Math.hypot(...d), k = Math.max(1, Math.round(L / (len + gap)));
  for (let i = 0; i < k; i++) { const at = (t) => a.map((v, j) => v + d[j] * t); rails.push({ a: at((i + 0.5 * gap / (len + gap)) / k), b: at((i + 1 - 0.5 * gap / (len + gap)) / k), n, out: RAIL_OUT }); }
};
run([X - 0.75, -0.4, FACE], [X - 0.75, 0.4, FACE], [0, 0, 1]); run([X + 0.75, -0.4, FACE], [X + 0.75, 0.4, FACE], [0, 0, 1]); // either side of the hatch
run([X - 0.4, 1.1, FACE], [X + 0.4, 1.1, FACE], [0, 0, 1]);
run([X, TOP, HATCH_Z - 0.05], [X, TOP, 6.5], [0, 1, 0]);                      // over the crew lock
run([X, 2.05, BOOM.max[2]], [X, 2.5, BOOM.max[2]], [0, 0, 1]);                      // up the post
run([X + 0.12, BOOM.max[1], 6.3], [BOOM.max[0] - 0.1, BOOM.max[1], 6.3], [0, 1, 0]); // along the boom
run([-1.6, 3.0, 6.3], [-1.6, 3.0, 10.9], [-1, 0, 0]); run([-1.6, 4.55, 8.7], [-1.6, 4.55, 10.9], [-1, 0, 0]); // along the truss
export const ROUTE_RAILS = rails;

/** Tether anchors in the order you meet them. */
export const ANCHORS = [[X + 0.95, 0.6, FACE + 0.02], [X + 0.1, 2.6, 6.2], [-4.4, 2.6, 6.2], [-1.66, 3.25, 6.6], [-1.66, 3.25, 9.0]];
export const HOOK_LENGTH = 4.2; // from an anchor to the suit, a little more than the gap between anchors
export const REEL_LENGTH = 25.9; // 85 ft

/** Four bolts on the face of the power unit, and its cable plug. */
export const BOLTS = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([z, y]) => [SITE.p[0] - SITE.size[0] - 0.01, SITE.p[1] + y * 0.24, SITE.p[2] + z * 0.32]);
export const PLUG = [SITE.p[0] - 0.12, SITE.p[1] - 0.48, SITE.p[2] - 0.25];
export const HATCH = { x: X, y: 0, z: HATCH_Z };

export const ROUTE_BOXES = [
  { min: BOOM.min, max: BOOM.max }, { min: [X - 0.12, TOP, 6.18], max: [X + 0.12, 2.56, 6.42] },
  { min: [SITE.p[0] - SITE.size[0], SITE.p[1] - SITE.size[1] / 2, SITE.p[2] - SITE.size[2] / 2], max: [SITE.p[0] + 0.1, SITE.p[1] + SITE.size[1] / 2, SITE.p[2] + SITE.size[2] / 2] },
];
