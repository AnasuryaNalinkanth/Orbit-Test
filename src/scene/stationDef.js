// The station definition: one seeded, pure-data description of the pressurised
// US-segment interior and its exterior structure. It is consumed by
//   - the real-time renderer (render/stationBuilder.js),
//   - the collision world and physics (sim/physics.js),
//   - the offline lighting bake (tools/export-scene.mjs -> baker/),
// so baked light, collisions and visuals always agree.
//
// Coordinates: metres, station body frame (+X along-track/forward,
// +Y zenith/"overhead", +Z = X × Y, i.e. starboard). Layout follows the
// real ISS US segment in simplified form: Unity – Destiny – Harmony along X,
// Tranquility (with the Cupola on its nadir port) to port of Unity, and the
// Quest airlock to starboard of Unity.

import { RNG, hash32 } from '../core/rng.js';

export const STATION_SEED = 1998; // year the first module was launched

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A module frame: world = origin + A*u + U*v + S*w */
export function makeFrame(origin, A, U) {
  const S = cross(A, U);
  return {
    origin, A, U, S,
    p(u, v, w) { return add(add(add(origin, mul(A, u)), mul(U, v)), mul(S, w)); },
    d(u, v, w) { return add(add(mul(A, u), mul(U, v)), mul(S, w)); },
  };
}

/** Planar surface helper: ex in-plane, n facing the viewer side. ey = n × ex. */
function plane(origin, ex, n) {
  ex = nrm(ex); n = nrm(n);
  const ey = cross(n, ex);
  return { origin, ex, ey, n };
}
function to2D(pl, P) { const d = sub(P, pl.origin); return [dot(d, pl.ex), dot(d, pl.ey)]; }
function rect(x0, y0, x1, y1) { return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
function roundedRect(cx, cy, hw, hh, r, seg = 3) {
  const pts = [];
  const corners = [[cx + hw - r, cy - hh + r, -Math.PI / 2], [cx + hw - r, cy + hh - r, 0], [cx - hw + r, cy + hh - r, Math.PI / 2], [cx - hw + r, cy - hh + r, Math.PI]];
  for (const [x, y, a0] of corners) for (let i = 0; i <= seg; i++) {
    const a = a0 + (i / seg) * (Math.PI / 2);
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return pts;
}
function circle(cx, cy, r, n = 32) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return pts;
}
const isCCW = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s > 0; };
const ccw = (p) => (isCCW(p) ? p : p.slice().reverse());
const cw = (p) => (isCCW(p) ? p.slice().reverse() : p);

// ---------------------------------------------------------------------------
// Module catalogue
// ---------------------------------------------------------------------------

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], NX = [-1, 0, 0], NZ = [0, 0, -1], NY = [0, -1, 0];

export const MODULES = [
  {
    id: 'destiny', name: 'Destiny — U.S. Laboratory', kind: 'lab', axis: X, up: Y, center: [0, 0, 0], length: 8.0, W: 1.05, C: 0.26,
    hullR: 2.13, light: [1.0, 0.97, 0.92], acoustic: { size: 0.55, damp: 0.6, fan: 92 },
    openings: [
      { face: 'end0', size: [1.1, 1.1] }, { face: 'end1', size: [1.1, 1.1] },
      { face: '-v', u: 2.6, size: [0.56, 0.56], kind: 'window', id: 'destiny-window' },
    ],
  },
  {
    id: 'unity', name: 'Unity — Node 1', kind: 'node', axis: X, up: Y, center: [-7.2, 0, 0], length: 5.2, W: 1.1, C: 0.3,
    hullR: 2.28, light: [1.0, 0.95, 0.88], acoustic: { size: 0.45, damp: 0.5, fan: 78 },
    openings: [
      { face: 'end1', size: [1.1, 1.1] },
      { face: '-w', u: 0, size: [1.1, 1.1] }, // port -> Tranquility (S = +Z so -w = -Z)
      { face: '+w', u: 0, size: [1.1, 1.1] }, // starboard -> Quest
    ],
  },
  {
    id: 'harmony', name: 'Harmony — Node 2 & Crew Quarters', kind: 'node', axis: X, up: Y, center: [7.4, 0, 0], length: 5.6, W: 1.1, C: 0.3,
    hullR: 2.28, light: [1.0, 0.93, 0.84], acoustic: { size: 0.5, damp: 0.75, fan: 70 },
    openings: [
      { face: 'end0', size: [1.1, 1.1] }, { face: 'end1', size: [1.0, 1.0] },
      { face: '+v', u: 1.1, size: [1.7, 0.78], kind: 'cq', id: 'cq-overhead' },
      { face: '-v', u: 1.1, size: [1.7, 0.78], kind: 'cq', id: 'cq-deck' },
      { face: '+w', u: 1.1, size: [1.7, 0.78], kind: 'cq', id: 'cq-starboard' },
      { face: '-w', u: 1.1, size: [1.7, 0.78], kind: 'cq', id: 'cq-port' },
    ],
  },
  {
    id: 'tranquility', name: 'Tranquility — Node 3', kind: 'node', axis: NZ, up: Y, center: [-7.2, 0, -4.9], length: 6.4, W: 1.1, C: 0.3,
    hullR: 2.28, light: [0.96, 0.97, 1.0], acoustic: { size: 0.6, damp: 0.45, fan: 110 },
    openings: [
      { face: 'end0', size: [1.1, 1.1] },
      { face: '-v', u: -0.4, size: [0.82, 0.82], kind: 'cupola' },
    ],
  },
  {
    id: 'quest', name: 'Quest — Joint Airlock (Equipment Lock)', kind: 'airlock', axis: Z, up: Y, center: [-7.2, 0, 3.2], length: 3.0, W: 1.0, C: 0.32,
    hullR: 2.0, light: [0.95, 0.96, 1.0], acoustic: { size: 0.35, damp: 0.35, fan: 95 },
    openings: [{ face: 'end0', size: [1.1, 1.1] }, { face: 'end1', size: [0.95, 0.95] }],
  },
  {
    id: 'crewlock', name: 'Quest — Crew Lock', kind: 'crewlock', axis: Z, up: Y, center: [-7.2, 0, 6.15], length: 2.3, W: 0.8, C: 0.28,
    hullR: 1.6, light: [0.92, 0.95, 1.0], acoustic: { size: 0.25, damp: 0.3, fan: 60 },
    openings: [{ face: 'end0', size: [0.95, 0.95] }, { face: 'end1', size: [0.98, 0.98], kind: 'evahatch' }],
  },
];

// Pressurised connections: tube between two module openings.
export const TUNNELS = [
  { id: 'destiny-unity', from: ['unity', 'end1'], to: ['destiny', 'end0'], half: 0.55 },
  { id: 'destiny-harmony', from: ['destiny', 'end1'], to: ['harmony', 'end0'], half: 0.55 },
  { id: 'unity-tranquility', from: ['unity', '-w'], to: ['tranquility', 'end0'], half: 0.55 },
  { id: 'unity-quest', from: ['unity', '+w'], to: ['quest', 'end0'], half: 0.55 },
  { id: 'quest-crewlock', from: ['quest', 'end1'], to: ['crewlock', 'end0'], half: 0.475 },
];

export const CUPOLA = {
  id: 'cupola', name: 'Cupola — Observation Module', host: 'tranquility',
  topY: -2.05, bottomY: -3.02, R0: 1.42, R1: 0.66, windowInset: 0.11, centerWindowR: 0.40,
  tunnelHalf: 0.41, hullR: 1.5, light: [0.9, 0.88, 0.84], acoustic: { size: 0.2, damp: 0.5, fan: 40 },
};

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

/** Octagonal cross-section in (v, w): returns faces with endpoints and inward normals. */
function sectionFaces(W, C) {
  const pts = [
    [-W, -W + C], [-W, W - C],          // deck
    [-W + C, W], [W - C, W],            // starboard wall (w=+W)
    [W, W - C], [W, -W + C],            // overhead
    [W - C, -W], [-W + C, -W],          // port wall (w=-W)
  ];
  const names = ['-v', 'c-v+w', '+w', 'c+v+w', '+v', 'c+v-w', '-w', 'c-v-w'];
  const faces = [];
  for (let i = 0; i < 8; i++) {
    const a = pts[i], b = pts[(i + 1) % 8];
    faces.push({ name: names[i], a, b });
  }
  return { faces, poly: pts };
}

function openingFor(mod, face) { return mod.openings.find((o) => o.face === face); }

export function buildStation(seed = STATION_SEED) {
  const rng = new RNG(seed);
  const surfaces = [];   // planar polygons (baked, rendered, collided)
  const colliders = [];  // extra solid boxes
  const lights = [];     // area lights (baked) + metadata
  const rails = [];      // handrail segments
  const windows = [];    // glass panes
  const props = [];      // major props (functional items)
  const zones = [];      // per-module AABBs for audio/HUD/probes
  const interactables = [];
  const frames = {};

  const S = (o) => { surfaces.push(o); return o; };

  for (const mod of MODULES) {
    const A = mod.axis, U = mod.up;
    const F = makeFrame(mod.center, A, U);
    frames[mod.id] = F;
    const L = mod.length / 2, W = mod.W, C = mod.C;
    const sec = sectionFaces(W, C);
    for (const f of sec.faces) {
      // inward normal in (v,w): rotate edge direction
      const dv = f.b[0] - f.a[0], dw = f.b[1] - f.a[1];
      // polygon is ordered CCW in (v,w); inward normal is (+dw, -dv) for this winding
      let nv = dw, nw = -dv; const l = Math.hypot(nv, nw); nv /= l; nw /= l;
      const mid = [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2];
      // make sure the normal points toward the axis
      if (nv * mid[0] + nw * mid[1] > 0) { nv = -nv; nw = -nw; }
      const n = F.d(0, nv, nw);
      const pl = plane(F.p(0, mid[0], mid[1]), A, n);
      const pa = to2D(pl, F.p(-L, f.a[0], f.a[1])), pb = to2D(pl, F.p(L, f.b[0], f.b[1]));
      const x0 = Math.min(pa[0], pb[0]), x1 = Math.max(pa[0], pb[0]);
      const y0 = Math.min(pa[1], pb[1]), y1 = Math.max(pa[1], pb[1]);
      const holes = [];
      for (const op of mod.openings) {
        if (op.face !== f.name) continue;
        const c2 = to2D(pl, F.p(op.u, mid[0], mid[1]));
                // size: [along axis, across]
        const ha = op.size[0] / 2, hb = op.size[1] / 2;
        if (op.kind === 'cq') holes.push(cw(rect(c2[0] - ha, c2[1] - hb, c2[0] + ha, c2[1] + hb)));
        else holes.push(cw(roundedRect(c2[0], c2[1], ha, hb, Math.min(ha, hb) * 0.28)));
        op._face = { pl, c2, n, F, mid, nv, nw };
      }
      const isChamfer = f.name.startsWith('c');
      S({
        id: `${mod.id}:${f.name}`, module: mod.id, ...pl, outer: ccw(rect(x0, y0, x1, y1)), holes,
        mat: isChamfer ? 'standoff' : f.name === '-v' ? 'deck' : f.name === '+v' ? 'overhead' : 'rackwall',
        bake: true, collide: holes.length ? 'cells' : 'full', thickness: 0.35, uvScale: 1,
      });
      // lights on the overhead chamfers
      if (isChamfer && f.name.includes('+v') && mod.kind !== 'crewlock') {
        const count = Math.max(1, Math.round(mod.length / 1.75));
        for (let i = 0; i < count; i++) {
          const u = -L + (i + 0.5) * (mod.length / count);
          const P = add(F.p(u, mid[0], mid[1]), mul(n, 0.012));
          lights.push({ id: `${mod.id}:gla:${f.name}:${i}`, module: mod.id, p: P, n, ex: A, size: [0.56, 0.15], color: mod.light, radiance: 9.0 });
        }
      }
      if (mod.kind === 'crewlock' && f.name === 'c+v+w') {
        const P = add(F.p(0, mid[0], mid[1]), mul(n, 0.012));
        lights.push({ id: `${mod.id}:gla`, module: mod.id, p: P, n, ex: A, size: [0.5, 0.14], color: mod.light, radiance: 9.0 });
      }
    }
    // end walls
    for (const end of ['end0', 'end1']) {
      const u = end === 'end0' ? -L : L;
      const n = end === 'end0' ? A : mul(A, -1);
      const pl = plane(F.p(u, 0, 0), F.S, n);
      const outer = ccw(sec.poly.map(([v, w]) => to2D(pl, F.p(u, v, w))));
      const op = openingFor(mod, end);
      const holes = [];
      if (op) {
        const hw = op.size[0] / 2;
        holes.push(cw(roundedRect(0, 0, hw, hw, hw * 0.3)));
        op._face = { pl, c2: [0, 0], n, F, u };
      }
      S({
        id: `${mod.id}:${end}`, module: mod.id, ...pl, outer, holes, mat: 'bulkhead', bake: true,
        collide: holes.length ? 'cells' : 'full', thickness: 0.35, uvScale: 1,
      });
      if (op) {
        props.push({ type: 'hatchRim', module: mod.id, p: add(pl.origin, mul(n, 0.005)), n, ex: pl.ex, half: op.size[0] / 2, closed: op.kind === 'evahatch' ? 'eva' : false });
      }
    }
    // zone
    const corners = [];
    for (const su of [-L, L]) for (const sv of [-W, W]) for (const sw of [-W, W]) corners.push(F.p(su, sv, sw));
    zones.push({ id: mod.id, name: mod.name, min: [0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))), max: [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k]))), acoustic: mod.acoustic, light: mod.light });

    // handrails: along the axis on deck, overhead and both walls, plus around hatches
    const rr = rng.fork(mod.id + ':rails');
    const railFaces = [['-v', [-W + 0.04, 0]], ['+v', [W - 0.04, 0]], ['+w', [0, W - 0.04]], ['-w', [0, -W + 0.04]]];
    for (const [fname, [v0, w0]] of railFaces) {
      const n = fname === '-v' ? U : fname === '+v' ? mul(U, -1) : fname === '+w' ? mul(F.S, -1) : F.S;
      for (const lateral of [-0.55, 0.55]) {
        const bays = Math.floor(mod.length / 1.05);
        for (let b = 0; b < bays; b++) {
          if (!rr.chance(mod.kind === 'node' ? 0.45 : 0.6)) continue;
          const uc = -L + (b + 0.5) * (mod.length / bays);
          // avoid openings on this face
          if (mod.openings.some((o) => o.face === fname && Math.abs((o.u ?? 99) - uc) < 1.0)) continue;
          const len = rr.pick([0.42, 0.6, 0.8]);
          const v = fname.includes('v') ? v0 : lateral, w = fname.includes('v') ? lateral : w0;
          rails.push({ module: mod.id, a: F.p(uc - len / 2, v, w), b: F.p(uc + len / 2, v, w), n, color: 'blue' });
        }
      }
    }
  }

  const connections = []; // the clear space inside every tunnel
  // --- tunnels (vestibules) between openings ---------------------------------
  const modById = Object.fromEntries(MODULES.map((m) => [m.id, m]));
  for (const t of TUNNELS) {
    const oa = openingFor(modById[t.from[0]], t.from[1])._face;
    const ob = openingFor(modById[t.to[0]], t.to[1])._face;
    const pa = add(oa.pl.origin, mul(oa.pl.ex, oa.c2[0])), pa2 = add(pa, mul(oa.pl.ey, oa.c2[1]));
    const pb = add(ob.pl.origin, mul(ob.pl.ex, ob.c2[0])), pb2 = add(pb, mul(ob.pl.ey, ob.c2[1]));
    const axis = nrm(sub(pb2, pa2));
    const len = Math.hypot(...sub(pb2, pa2));
    const up = Math.abs(axis[1]) > 0.9 ? X : Y;
    const F = makeFrame(mul(add(pa2, pb2), 0.5), axis, up);
    tube(F, len, t.half, 'tunnel', t.id, (t.from[0] === 'unity' ? 'unity' : t.from[0]));
    // hatch rims at both ends of tube already from openings
  }

  function tube(F, len, half, mat, id, module, { capEnd = false } = {}) {
    { const a = F.p(-len / 2, -half * 0.98, -half * 0.98), b = F.p(len / 2, half * 0.98, half * 0.98); connections.push({ id, min: a.map((v, i) => Math.min(v, b[i])), max: a.map((v, i) => Math.max(v, b[i])) }); }
    const sides = [
      { n: F.U, v: -half, name: 'floor' }, { n: mul(F.U, -1), v: half, name: 'ceil' },
      { n: F.S, w: -half, name: 'left' }, { n: mul(F.S, -1), w: half, name: 'right' },
    ];
    for (const s of sides) {
      const P = s.v !== undefined ? F.p(0, s.v, 0) : F.p(0, 0, s.w);
      const pl = plane(P, F.A, s.n);
      S({ id: `${id}:${s.name}`, module, ...pl, outer: ccw(rect(-len / 2, -half, len / 2, half)), holes: [], mat, bake: true, collide: 'full', thickness: 0.3, uvScale: 1 });
    }
  }

  // --- PMA-2 forward of Harmony and the docked vehicle hatch ------------------
  {
    const h = openingFor(modById.harmony, 'end1')._face;
    const start = h.pl.origin; // centre of Harmony forward wall
    const len = 1.6, half = 0.5;
    const F = makeFrame(add(start, [len / 2, 0, 0]), X, Y);
    tube(F, len, half, 'tunnel', 'pma2', 'harmony');
    const pl = plane(F.p(len / 2, 0, 0), Z, NX);
    S({ id: 'pma2:vehiclehatch', module: 'harmony', ...pl, outer: ccw(rect(-half, -half, half, half)), holes: [], mat: 'vehiclehatch', bake: true, collide: 'full', thickness: 0.3, uvScale: 1 });
    interactables.push({ id: 'vehicle-hatch', kind: 'sign', p: F.p(len / 2 - 0.05, 0, 0), label: 'Visiting vehicle hatch', text: 'Crew vehicle docked at the forward port. Hatch closed and leak-checked; vehicle in quiescent mode.' });
    lights.push({ id: 'pma2:light', module: 'harmony', p: F.p(0, half - 0.01, 0), n: NY, ex: X, size: [0.4, 0.12], color: [1, 0.95, 0.85], radiance: 5.0 });
  }

  // --- Cupola ---------------------------------------------------------------
  {
    const host = modById.tranquility;
    const op = openingFor(host, '-v')._face;
    const c = add(op.pl.origin, add(mul(op.pl.ex, op.c2[0]), mul(op.pl.ey, op.c2[1])));
    const cx = c[0], cz = c[2];
    const cu = CUPOLA;
    const deckY = -host.W;
    // short tunnel from the Node 3 deck down to the cupola ceiling
    {
      const len = deckY - cu.topY;
      const F = makeFrame([cx, (deckY + cu.topY) / 2, cz], NY, X);
      tube(F, len, cu.tunnelHalf, 'tunnel', 'cupola-tunnel', 'cupola');
    }
    const hexTop = [], hexBot = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      hexTop.push([cx + Math.cos(a) * cu.R0, cu.topY, cz + Math.sin(a) * cu.R0]);
      hexBot.push([cx + Math.cos(a) * cu.R1, cu.bottomY, cz + Math.sin(a) * cu.R1]);
    }
    // ceiling ring (faces down into the cupola) with the hatch opening
    {
      const pl = plane([cx, cu.topY, cz], X, NY);
      const outer = ccw(hexTop.map((P) => to2D(pl, P)));
      const holes = [cw(rect(-cu.tunnelHalf, -cu.tunnelHalf, cu.tunnelHalf, cu.tunnelHalf))];
      S({ id: 'cupola:ceiling', module: 'cupola', ...pl, outer, holes, mat: 'cupolaFrame', bake: true, collide: 'cells', thickness: 0.3, uvScale: 1 });
    }
    // six trapezoid side panels, each with a window
    for (let k = 0; k < 6; k++) {
      const a0 = hexTop[k], a1 = hexTop[(k + 1) % 6], b0 = hexBot[k], b1 = hexBot[(k + 1) % 6];
      const ex = nrm(sub(a1, a0));
      const centroid = mul(add(add(a0, a1), add(b0, b1)), 0.25);
      let n = nrm(cross(ex, sub(b0, a0)));
      if (dot(n, sub([cx, (cu.topY + cu.bottomY) / 2, cz], centroid)) < 0) n = mul(n, -1);
      const pl = plane(centroid, ex, n);
      const q = [a0, a1, b1, b0].map((P) => to2D(pl, P));
      // inset trapezoid window
      const cen = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
      const inset = q.map((p) => { const d = [p[0] - cen[0], p[1] - cen[1]]; const l = Math.hypot(...d); const k2 = (l - cu.windowInset * 1.6) / l; return [cen[0] + d[0] * k2, cen[1] + d[1] * k2]; });
      S({ id: `cupola:side${k}`, module: 'cupola', ...pl, outer: ccw(q), holes: [cw(inset)], mat: 'cupolaFrame', bake: true, collide: 'full', thickness: 0.25, uvScale: 1 });
      windows.push({ id: `cupola-w${k}`, module: 'cupola', ...pl, poly: ccw(inset), offset: -0.03, panes: 4 });
    }
    // bottom (nadir) plate with the large circular window
    {
      const pl = plane([cx, cu.bottomY, cz], X, Y);
      const outer = ccw(hexBot.map((P) => to2D(pl, P)));
      S({ id: 'cupola:floor', module: 'cupola', ...pl, outer, holes: [cw(circle(0, 0, cu.centerWindowR, 40))], mat: 'cupolaFrame', bake: true, collide: 'full', thickness: 0.25, uvScale: 1 });
      windows.push({ id: 'cupola-w-nadir', module: 'cupola', ...pl, poly: ccw(circle(0, 0, cu.centerWindowR, 48)), offset: -0.03, panes: 4 });
    }
    const center = [cx, (cu.topY + cu.bottomY) / 2, cz];
    zones.push({ id: 'cupola', name: CUPOLA.name, min: [cx - cu.R0, cu.bottomY - 0.1, cz - cu.R0], max: [cx + cu.R0, deckY, cz + cu.R0], acoustic: cu.acoustic, light: cu.light, center });
    // dim task lights on the ceiling ring
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      lights.push({ id: `cupola:light${k}`, module: 'cupola', p: [cx + Math.cos(a) * 0.95, cu.topY - 0.012, cz + Math.sin(a) * 0.95], n: NY, ex: [-Math.sin(a), 0, Math.cos(a)], size: [0.3, 0.08], color: [1, 0.92, 0.8], radiance: 3.0 });
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      rails.push({ module: 'cupola', a: [cx + Math.cos(a) * 1.0, cu.topY - 0.06, cz + Math.sin(a) * 1.0], b: [cx + Math.cos(a + 0.6) * 1.0, cu.topY - 0.06, cz + Math.sin(a + 0.6) * 1.0], n: NY, color: 'blue' });
    }
    props.push({ type: 'roboticsWorkstation', module: 'cupola', p: [cx - 0.75, cu.topY - 0.25, cz - 0.62], facing: nrm([0.6, -0.4, 0.5]) });
    props.push({ type: 'cupolaBag', module: 'cupola', p: [cx + 0.5, cu.topY - 0.08, cz + 0.85] });
    interactables.push({ id: 'cupola-camera', kind: 'camera', p: [cx + 0.55, cu.topY - 0.35, cz - 0.55], label: 'Telephoto camera', text: 'Earth-observation camera with 400 mm lens, pointing straight down.' });
    interactables.push({ id: 'robotics', kind: 'robotics', p: [cx - 0.75, cu.topY - 0.3, cz - 0.62], label: 'Robotics workstation', text: 'Hand controllers for the station robotic arm.' });
  }

  // --- Destiny nadir science window ----------------------------------------
  {
    const op = MODULES[0].openings.find((o) => o.id === 'destiny-window')._face;
    const c = add(op.pl.origin, add(mul(op.pl.ex, op.c2[0]), mul(op.pl.ey, op.c2[1])));
    const depth = 1.12; // through the rack and pressure shell to the hull
    const F = makeFrame([c[0], c[1] - depth / 2, c[2]], NY, X);
    tube(F, depth, 0.28, 'tunnel', 'destiny-window-shaft', 'destiny');
    const pl = plane([c[0], c[1] - depth, c[2]], X, Y);
    windows.push({ id: 'destiny-window', module: 'destiny', ...pl, poly: ccw(circle(0, 0, 0.25, 36)), offset: 0, panes: 4 });
    S({ id: 'destiny-window:frame', module: 'destiny', ...pl, outer: ccw(rect(-0.28, -0.28, 0.28, 0.28)), holes: [cw(circle(0, 0, 0.25, 36))], mat: 'cupolaFrame', bake: true, collide: 'full', thickness: 0.2, uvScale: 1 });
    interactables.push({ id: 'destiny-window', kind: 'window', p: [c[0], c[1] - 0.1, c[2]], label: 'Nadir science window', text: 'A window in the floor, clear enough for Earth science pictures. Look through it and press G to name the place below.' });
  }

  // --- Crew quarters recesses in Harmony ------------------------------------
  {
    const mod = modById.harmony;
    for (const op of mod.openings.filter((o) => o.kind === 'cq')) {
      const { pl, c2, n } = op._face;
      const centre = add(pl.origin, add(mul(pl.ex, c2[0]), mul(pl.ey, c2[1])));
      const depth = 0.85;
      const sx = op.size[0], sy = op.size[1];
      const inward = mul(n, -1); // into the wall
      // back wall
      const back = plane(add(centre, mul(inward, depth)), pl.ex, n);
      S({ id: `${op.id}:back`, module: 'harmony', ...back, outer: ccw(rect(-sx / 2, -sy / 2, sx / 2, sy / 2)), holes: [], mat: 'cq', bake: true, collide: 'full', thickness: 0.2, uvScale: 1 });
      // 4 side walls
      const sides = [[pl.ex, sx / 2, sy], [mul(pl.ex, -1), sx / 2, sy], [pl.ey, sy / 2, sx], [mul(pl.ey, -1), sy / 2, sx]];
      sides.forEach(([dir, off, span], si) => {
        const pc = add(add(centre, mul(dir, off)), mul(inward, depth / 2));
        const ex2 = si < 2 ? pl.ey : pl.ex;
        const sp = plane(pc, ex2, mul(dir, -1));
        S({ id: `${op.id}:side${si}`, module: 'harmony', ...sp, outer: ccw(rect(-span / 2, -depth / 2, span / 2, depth / 2)), holes: [], mat: 'cq', bake: true, collide: 'full', thickness: 0.2, uvScale: 1 });
      });
      lights.push({ id: `${op.id}:light`, module: 'harmony', p: add(add(centre, mul(inward, depth - 0.02)), mul(pl.ex, sx / 2 - 0.12)), n, ex: pl.ey, size: [0.25, 0.08], color: [1.0, 0.86, 0.68], radiance: 4.0 });
      props.push({ type: 'crewQuarters', module: 'harmony', id: op.id, p: centre, n, ex: pl.ex, ey: pl.ey, size: [sx, sy], depth, longAxis: 'ex' });
      interactables.push({ id: op.id, kind: 'cq', p: add(centre, mul(inward, 0.3)), label: 'Crew quarters', text: 'A cabin the size of a phone box: a sleeping bag tied to the wall, a laptop, a few things from home.' });
    }
  }

  // --- Major functional props (also bake occluders and colliders) ----------
  const F = frames;
  const P = (mod, u, v, w) => F[mod].p(u, v, w);
  props.push({ type: 'glovebox', module: 'destiny', p: P('destiny', -1.6, -0.05, 0.86), facing: [0, 0, -1] });
  props.push({ type: 'veggie', module: 'destiny', p: P('destiny', 1.0, 0.05, -0.88), facing: [0, 0, 1] });
  props.push({ type: 'fluidsRack', module: 'destiny', p: P('destiny', -0.2, 0.0, -0.9), facing: [0, 0, 1] });
  props.push({ type: 'bike', module: 'destiny', p: P('destiny', -3.2, -0.82, 0), facing: [0, 1, 0] });
  props.push({ type: 'workstation', module: 'destiny', p: P('destiny', 0.6, 0.30, 0.85), facing: [0, -0.3, -1] });
  props.push({ type: 'workstation', module: 'destiny', p: P('destiny', 3.2, 0.18, -0.84), facing: [0, -0.2, 1] });
  props.push({ type: 'galleyTable', module: 'unity', p: P('unity', -0.9, -0.55, 0), facing: [0, 1, 0] });
  props.push({ type: 'foodWarmer', module: 'unity', p: P('unity', -1.9, 0.2, 0.9), facing: [0, 0, -1] });
  props.push({ type: 'commsStation', module: 'unity', p: P('unity', 1.4, 0.9, -0.2), facing: [0, -1, 0] });
  props.push({ type: 'closedHatch', module: 'unity', p: P('unity', -2.6, 0, 0), facing: X, label: 'TO PMA-1 / FGB' });
  props.push({ type: 'treadmill', module: 'tranquility', p: F.tranquility.p(1.9, 0.02, 0.98), facing: [-1, 0, 0] });
  props.push({ type: 'resistiveDevice', module: 'tranquility', p: F.tranquility.p(-2.2, -0.75, 0), facing: [0, 1, 0] });
  props.push({ type: 'toilet', module: 'tranquility', p: F.tranquility.p(2.2, 0, -0.95), facing: [1, 0, 0] });
  props.push({ type: 'lifeSupport', module: 'tranquility', p: F.tranquility.p(-2.0, 0.1, 0.92), facing: [-1, 0, 0] });
  props.push({ type: 'closedHatch', module: 'tranquility', p: F.tranquility.p(3.2, 0, 0), facing: Z, label: 'PMM — STOWAGE' });
  props.push({ type: 'closedHatch', module: 'harmony', p: P('harmony', -1.3, 0, 1.1), facing: [0, 0, -1], label: 'COLUMBUS' });
  props.push({ type: 'closedHatch', module: 'harmony', p: P('harmony', -1.3, 0, -1.1), facing: [0, 0, 1], label: 'KIBO' });
  props.push({ type: 'suit', module: 'quest', p: F.quest.p(0.2, 0.05, 0.72), facing: [1, 0, 0], id: 'suit-a' });
  props.push({ type: 'suit', module: 'quest', p: F.quest.p(0.2, 0.05, -0.72), facing: [-1, 0, 0], id: 'suit-b' });
  props.push({ type: 'depressPanel', module: 'crewlock', p: F.crewlock.p(0.3, 0.2, 0.74), facing: [1, 0, 0] });

  interactables.push(
    { id: 'glovebox', kind: 'experiment', p: P('destiny', -1.6, 0.0, 0.55), label: 'Microgravity glovebox', text: 'A sealed box with gloves built into the front, for work that must not float loose: flames, fluids, fine powders.' },
    { id: 'veggie', kind: 'experiment', p: P('destiny', 1.0, 0.05, -0.6), label: 'Plant growth chamber', text: 'Lettuce under pink light. The roots grow in clay, and water creeps up to them through wicks.' },
    { id: 'fluids', kind: 'experiment', p: P('destiny', -0.2, 0.0, -0.6), label: 'Capillary flow experiment', text: 'Without weight, liquid climbs along sharp corners by itself. These vessels show how far and how fast.' },
    { id: 'ws-destiny-1', kind: 'terminal', p: P('destiny', 0.6, 0.30, 0.6), label: 'Station support computer', text: 'Station support computer.' },
    { id: 'ws-destiny-2', kind: 'terminal', p: P('destiny', 3.2, 0.18, -0.6), label: 'Orbit & navigation display', text: 'Where the station is, and how high.' },
    { id: 'comms', kind: 'comms', p: P('unity', 1.4, 0.65, -0.2), label: 'Amateur radio station', text: 'The crew talk to schools and radio amateurs on this set as the station passes over them.' },
    { id: 'galley', kind: 'galley', p: P('unity', -0.9, -0.3, 0), label: 'Galley table', text: 'Food pouches and drinks, held down by straps and hook tape. Warm water comes from the wall.' },
    { id: 'bike', kind: 'exercise', p: P('destiny', -3.2, -0.55, 0), label: 'Cycle ergometer', text: 'No seat: you clip your shoes in and hold on. It floats on soft mounts so the pedalling does not shake the station.' },
    { id: 'treadmill', kind: 'exercise', p: F.tranquility.p(1.9, 0.02, 0.7), label: 'Treadmill', text: 'It is bolted to the wall. A harness pulls you onto the belt, or your first step would send you away from it.' },
    { id: 'lifesupport', kind: 'terminal', p: F.tranquility.p(-2.0, 0.1, 0.66), label: 'Life-support rack', text: 'Makes oxygen from water and cleans carbon dioxide out of the air.' },
    { id: 'depress', kind: 'airlock', p: F.crewlock.p(0.3, 0.2, 0.55), label: 'Airlock depress panel', text: '' },
  );

  // --- Colliders from surfaces ------------------------------------------------
  for (const s of surfaces) {
    if (!s.collide) continue;
    for (const b of surfaceColliders(s)) colliders.push({ ...b, tag: s.id });
  }

  return {
    seed, surfaces, colliders, lights, rails, windows, props, zones, connections, interactables, frames,
    spawn: { p: P('destiny', 2.9, 0.1, 0.0), lookAt: P('destiny', -3, 0.0, 0) },
    cupolaCenter: zones.find((z) => z.id === 'cupola').center,
    evaHatch: { p: F.crewlock.p(1.15, 0, 0), n: Z },
    bounds: boundsOf(surfaces),
  };
}

/** Convert a planar surface into solid boxes behind it (outside the cabin). */
export function surfaceColliders(s) {
  const t = s.thickness ?? 0.3;
  const boxes = [];
  const quat = basisToQuat(s.ex, s.ey, s.n);
  const make = (x0, y0, x1, y1) => {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const c = add(add(add(s.origin, mul(s.ex, cx)), mul(s.ey, cy)), mul(s.n, -t / 2));
    boxes.push({ c, h: [(x1 - x0) / 2, (y1 - y0) / 2, t / 2], q: quat });
  };
  const xs = s.outer.map((p) => p[0]), ys = s.outer.map((p) => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  if (s.collide === 'full' || !s.holes.length) { make(bx0, by0, bx1, by1); return boxes; }
  // cell decomposition around holes, merged greedily into rectangles
  const res = 0.05;
  const nx = Math.ceil((bx1 - bx0) / res), ny = Math.ceil((by1 - by0) / res);
  const solid = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = [bx0 + (i + 0.5) * res, by0 + (j + 0.5) * res];
    solid[j * nx + i] = pointInPoly(p, s.outer) && !s.holes.some((h) => pointInPoly(p, h)) ? 1 : 0;
  }
  const used = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!solid[j * nx + i] || used[j * nx + i]) continue;
    let w = 1; while (i + w < nx && solid[j * nx + i + w] && !used[j * nx + i + w]) w++;
    let h = 1;
    outer: while (j + h < ny) { for (let k = 0; k < w; k++) if (!solid[(j + h) * nx + i + k] || used[(j + h) * nx + i + k]) break outer; h++; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used[(j + y) * nx + i + x] = 1;
    make(bx0 + i * res, by0 + j * res, bx0 + (i + w) * res, by0 + (j + h) * res);
  }
  return boxes;
}

export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Quaternion [x,y,z,w] whose rotation maps local x,y,z onto ex,ey,ez. */
export function basisToQuat(ex, ey, ez) {
  const m00 = ex[0], m01 = ey[0], m02 = ez[0], m10 = ex[1], m11 = ey[1], m12 = ez[1], m20 = ex[2], m21 = ey[2], m22 = ez[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y, z, w];
}

function boundsOf(surfaces) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const s of surfaces) for (const p of s.outer) {
    const P = add(add(s.origin, mul(s.ex, p[0])), mul(s.ey, p[1]));
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[k]); max[k] = Math.max(max[k], P[k]); }
  }
  return { min, max };
}

export function surfacePoint(s, p2) { return add(add(s.origin, mul(s.ex, p2[0])), mul(s.ey, p2[1])); }
export const vec = { add, sub, mul, dot, cross, nrm };
export { hash32 };
