// Works out how the hand holds each thing: node tools/make-grasps.mjs [name...]
// Every object is turned into a distance field, and the real skin (or glove) of the hand is closed round it: the listed
// fingers must touch, nothing may go inside, joints stay within human limits. Result: src/game/grasps.json
import fs from 'node:fs';
import * as THREE from 'three';
import { Kit } from '../src/render/kit.js';
import { LOOSE } from '../src/render/looseItems.js';
import { medicalItems } from '../src/story/harmonyProps.js';
import { createFigure } from '../src/render/bodyMesh.js';
import { HAND_BASIS, GRIPS, poseFingers } from '../src/game/pose.js';
import { BONES, BONE_INDEX, HAND, FINGERS, joint } from '../src/scene/skeleton.js';
import { RNG } from '../src/core/rng.js';
import { HOW } from '../src/game/holds.js';

const V = (...a) => new THREE.Vector3(...a), P = new Proxy({}, { get: (t, k) => (t[k] ??= Object.assign(new THREE.MeshBasicMaterial({ vertexColors: true }), { name: String(k) })) });
const parts = new WeakMap(), build = Kit.prototype.build; Kit.prototype.build = function (...a) { const g = build.apply(this, a); parts.set(g, [...this.buckets.values()].flat()); return g; };

// ---------------------------------------------------------------- the hand's surface, right side
function loadPart(name) {
  const b = fs.readFileSync(new URL('../public/models/body.bin', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), files = [b]; try { files.push(fs.readFileSync('public/models/suit.bin')); } catch { /* one file */ }
  for (const buf of files) { const n = buf.readUInt32LE(0), h = JSON.parse(buf.subarray(4, 4 + n)), p = h.parts.find((q) => q.name === name); if (!p) continue; const at = (T, o, c) => new T(buf.buffer.slice(buf.byteOffset + 4 + n + o, buf.byteOffset + 4 + n + o + c * T.BYTES_PER_ELEMENT)); return { n: p.vertices, pos: at(Float32Array, p.position, p.vertices * 3), nor: at(Int16Array, p.normal, p.vertices * 4), si: at(Uint8Array, p.skinIndex, p.vertices * 4), sw: at(Uint8Array, p.skinWeight, p.vertices * 4) }; }
  throw new Error('no part ' + name);
}
const HB = HAND_BASIS.R.clone().invert(), W0 = V(...joint('handR'));
function surface(name, step) {
  const d = loadPart(name), names = BONES.map((b) => b.name), out = [], seen = new Set();
  for (let i = 0; i < d.n; i++) {
    let best = 0; for (let k = 1; k < 4; k++) if (d.sw[i * 4 + k] > d.sw[i * 4 + best]) best = k; const bone = names[d.si[i * 4 + best]]; if (!/^(hand|index|middle|ring|pinky|thumb)/.test(bone) || !bone.endsWith('R')) continue;
    const p = V(d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]), key = `${bone}${Math.round(p.x / step)},${Math.round(p.y / step)},${Math.round(p.z / step)}`; if (seen.has(key)) continue; seen.add(key);
    const n = V(d.nor[i * 4], d.nor[i * 4 + 1], d.nor[i * 4 + 2]).normalize(), h = n.clone().applyQuaternion(HB); // in the hand's frame: palm is -Y
    out.push({ p, bone: bone.slice(0, -1), pad: bone.startsWith('thumb') ? true : h.y < -0.35, w: [0, 1, 2, 3].map((k) => [d.si[i * 4 + k], d.sw[i * 4 + k] / 255]).filter((w) => w[1] > 0.02) });
  } return out;
}
const fig = createFigure({}, {}), bones = BONES.map((b) => fig.bone[b.name]), restInv = BONES.map((b) => new THREE.Matrix4().makeTranslation(-b.p[0], -b.p[1], -b.p[2]));
const handAt = new THREE.Matrix4(), toHand = new THREE.Matrix4().compose(W0, HAND_BASIS.R, V(1, 1, 1)).invert(), HANDBONES = BONES.map((b, i) => i).filter((i) => /^(hand|index|middle|ring|pinky|thumb|twist|fore)/.test(BONES[i].name) && BONES[i].name.endsWith('R'));
/** Where the hand's points are, in the hand frame, for these finger angles. */
function skin(verts, curl, out) {
  poseFingers(fig, 'R', curl); fig.bone.handR.updateMatrixWorld(true);
  const M = []; for (const i of HANDBONES) M[i] = new THREE.Matrix4().multiplyMatrices(toHand, bones[i].matrixWorld).multiply(restInv[i]).elements;
  for (let v = 0; v < verts.length; v++) { let x = 0, y = 0, z = 0, s = 0; const q = verts[v], { x: a, y: b, z: c } = q.p; for (const [i, w] of q.w) { const e = M[i]; if (!e) continue; x += w * (e[0] * a + e[4] * b + e[8] * c + e[12]); y += w * (e[1] * a + e[5] * b + e[9] * c + e[13]); z += w * (e[2] * a + e[6] * b + e[10] * c + e[14]); s += w; } out[v * 3] = x / s; out[v * 3 + 1] = y / s; out[v * 3 + 2] = z / s; }
  const at = (n) => { const m = new THREE.Matrix4().multiplyMatrices(toHand, fig.bone[n + 'R'].matrixWorld); return V().setFromMatrixPosition(m); }, seg = {};
  for (const f of FINGERS) { const a = [0, 1, 2].map((k) => at(f + k)), l = HAND[f].len, e = a[2].clone().add(a[2].clone().sub(a[1]).normalize().applyAxisAngle(V(1, 0, 0), 0).multiplyScalar(l[2] * 0.7)); seg[f] = [...a, e]; } return seg;
}

// ---------------------------------------------------------------- the object as a distance field
export function field(geos, cell = 0.0015, pad = 0.03) {
  const box = new THREE.Box3(); for (const g of geos) box.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position)); box.expandByScalar(pad);
  const s = box.getSize(V()), N = [s.x, s.y, s.z].map((v) => Math.ceil(v / cell) + 1), D = new Float32Array(N[0] * N[1] * N[2]).fill(1), inside = new Uint8Array(D.length), o = [box.min.x, box.min.y, box.min.z], B = 0.0065, tri = new THREE.Triangle(), q = V(), c = V();
  for (const g of geos) {
    const p = g.attributes.position, n = g.index ? g.index.count : p.count, rows = new Map();
    for (let i = 0; i < n; i += 3) {
      const id = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k)); tri.a.fromBufferAttribute(p, id[0]); tri.b.fromBufferAttribute(p, id[1]); tri.c.fromBufferAttribute(p, id[2]);
      const lo = [0, 1, 2].map((k) => Math.max(0, Math.floor((Math.min(tri.a.getComponent(k), tri.b.getComponent(k), tri.c.getComponent(k)) - B - o[k]) / cell))), hi = [0, 1, 2].map((k) => Math.min(N[k] - 1, Math.ceil((Math.max(tri.a.getComponent(k), tri.b.getComponent(k), tri.c.getComponent(k)) + B - o[k]) / cell)));
      for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) { q.set(o[0] + x * cell, o[1] + y * cell, o[2] + z * cell); tri.closestPointToPoint(q, c); const d = c.distanceTo(q), k = x + N[0] * (y + N[1] * z); if (d < D[k]) D[k] = d; }
      // crossings of lines along x, to tell inside from outside
      const [ay, az, by, bz, cy, cz] = [tri.a.y, tri.a.z, tri.b.y, tri.b.z, tri.c.y, tri.c.z], area = (by - ay) * (cz - az) - (cy - ay) * (bz - az); if (Math.abs(area) < 1e-14) continue;
      for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) { const Y = o[1] + y * cell + 1.37e-5, Z = o[2] + z * cell + 2.11e-5, u = ((Y - ay) * (cz - az) - (cy - ay) * (Z - az)) / area, v = ((by - ay) * (Z - az) - (Y - ay) * (bz - az)) / area; if (u < 0 || v < 0 || u + v > 1) continue; const key = y + N[1] * z; let r = rows.get(key); if (!r) rows.set(key, r = []); r.push([tri.a.x + u * (tri.b.x - tri.a.x) + v * (tri.c.x - tri.a.x), Math.sign(area)]); }
    }
    for (const [key, r] of rows) { if (r.reduce((t, e) => t + e[1], 0) !== 0) continue; r.sort((a, b) => a[0] - b[0]); let w = 0; for (let i = 0; i + 1 < r.length; i++) { w += r[i][1]; if (!w) continue; for (let x = Math.max(0, Math.ceil((r[i][0] - o[0]) / cell)); x <= (r[i + 1][0] - o[0]) / cell && x < N[0]; x++) inside[x + N[0] * key] = 1; } }
  }
  const X = N[0], XY = N[0] * N[1], nb = []; for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (z * 9 + y * 3 + x < 0) nb.push([x, y, z, Math.hypot(x, y, z) * cell]);
  for (const e of [1, -1]) for (let zz = 0; zz < N[2]; zz++) for (let yy = 0; yy < N[1]; yy++) for (let xx = 0; xx < X; xx++) { const x = e > 0 ? xx : X - 1 - xx, y = e > 0 ? yy : N[1] - 1 - yy, z = e > 0 ? zz : N[2] - 1 - zz, k = x + X * y + XY * z; if (D[k] < B * 0.9) continue; for (const [a, b, d, l] of nb) { const i = x + e * a, j = y + e * b, m = z + e * d; if (i < 0 || j < 0 || m < 0 || i >= X || j >= N[1] || m >= N[2]) continue; const v = D[i + X * j + XY * m] + l; if (v < D[k]) D[k] = v; } }
  for (let i = 0; i < D.length; i++) if (inside[i]) D[i] = -D[i];
  return (x, y, z) => { const fx = (x - o[0]) / cell, fy = (y - o[1]) / cell, fz = (z - o[2]) / cell, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz); if (i < 0 || j < 0 || k < 0 || i >= X - 1 || j >= N[1] - 1 || k >= N[2] - 1) return pad; const a = fx - i, b = fy - j, c2 = fz - k, n = i + X * j + XY * k; const l = (u, v, t) => u + (v - u) * t; return l(l(l(D[n], D[n + 1], a), l(D[n + X], D[n + X + 1], a), b), l(l(D[n + XY], D[n + XY + 1], a), l(D[n + XY + X], D[n + XY + X + 1], a), b), c2); };
}

// ---------------------------------------------------------------- closing the hand
const LIMIT = { index: [[-0.3, 1.5], [0, 1.8], [0, 1.15], [-0.28, 0.28], [0, 0]], thumb: [[-0.5, 0.9], [-0.2, 0.95], [-0.25, 1.2], [-0.75, 0.75], [-0.9, 0.9]] };
const seg2 = (p1, q1, p2, q2) => { const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b; let s = den > 1e-12 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0, t = (b * s + f) / e; if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); } return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t)); };
function solve(how, f, verts, glove, box) {
  const start = GRIPS[how.from ?? 'hold'].curl, x = [], lim = [], unit = [], x0 = []; const push = (v, lo, hi, u) => { x.push(v); x0.push(v); lim.push([lo, hi]); unit.push(u); };
  const e0 = how.r ?? [0, 0, 0]; how.p.forEach((v, k) => { const m = how.free?.[k] ?? 0.03; push(v, v - m, v + m, 0.004); }); e0.forEach((v, k) => { const m = how.turn?.[k] ?? 0.45; push(v, v - m, v + m, 0.08); });
  for (const n of FINGERS) for (let k = 0; k < 5; k++) { const L = (n === 'thumb' ? LIMIT.thumb : LIMIT.index)[k], v = how.curl?.[n]?.[k] ?? start[n][k] ?? 0; push(v, ...L, 0.12); }
  const pts = new Float32Array(verts.length * 3), groups = how.touch.map((t) => { const [n, k] = [t.replace(/\d$/, ''), t.match(/\d$/)?.[0]]; return verts.map((v, i) => i).filter((i) => (n === 'palm' ? verts[i].bone === 'hand' : verts[i].bone === n + k) && verts[i].pad); }), q = new THREE.Quaternion(), eu = new THREE.Euler(), m = new THREE.Matrix4(), soft = glove ? 0.0012 : 0.0007, through = Object.entries(how.through ?? {});
  let info = {};
  const cost = () => {
    let i = 6; const curl = {}; for (const n of FINGERS) { curl[n] = x.slice(i, i + 5); i += 5; } const seg = skin(verts, curl, pts);
    m.compose(V(x[0], x[1], x[2]), q.setFromEuler(eu.set(x[3], x[4], x[5])), V(1, 1, 1)); const e = m.clone().invert().elements, d = (v) => { const a = pts[v * 3], b = pts[v * 3 + 1], c = pts[v * 3 + 2]; const X = e[0] * a + e[4] * b + e[8] * c + e[12], Y = e[1] * a + e[5] * b + e[9] * c + e[13], Z = e[2] * a + e[6] * b + e[10] * c + e[14], s = f(X, Y, Z); if (!how.sheet || verts[v].bone === 'hand' || X < box.min.x || X > box.max.x || Y < box.min.y || Y > box.max.y) return s; const over = (Z - (box.min.z + box.max.z) / 2) * (verts[v].bone.startsWith('thumb') ? 1 : -1); return over < 0 ? Math.min(s, over) : s; }; // thin things: a finger must not come out on the other side
    let C = 0, deep = 0, n = 0; const D = new Float32Array(verts.length); for (let v = 0; v < verts.length; v++) { const s = (D[v] = d(v)); if (s < -soft) { const o = (-s - soft) * 1000; C += 3 * o * o; deep = Math.max(deep, -s); n++; } }
    const gaps = groups.map((g) => { let b = 1, c = 0; for (const v of g) { if (D[v] < b) b = D[v]; if (D[v] < 0.0015) c++; } const o = Math.max(0, b + 0.0002) * 1000; C += 2.2 * Math.min(o, 6) ** 2 + 8 * Math.max(0, o - 6) + 6 * Math.exp(-c / 6); return b; });
    // fingers that go through a loop: the middle of that bone passes near the loop's centre, along its axis
    for (const [t, [cx, cy, cz, slot = 0]] of through) { const s = seg[t.slice(0, -1)], k = +t.at(-1), a = s[k].clone().lerp(s[k + 1], 0.5), L = V(cx, cy, cz).applyMatrix4(m), ax = V(0, 1, 0).applyQuaternion(q), off = a.clone().sub(L); C += 0.5 * (Math.max(0, off.length() - slot) * 1000) ** 2 * 0.3; const dir = s[k + 1].clone().sub(s[k]).normalize(); C += 25 * (1 - Math.abs(dir.dot(ax))); }
    // fingers keep out of each other
    const R = glove ? 1.25 : 1; const pairs = [['index', 'middle'], ['middle', 'ring'], ['ring', 'pinky'], ['thumb', 'index'], ['thumb', 'middle'], ['thumb', 'ring']]; for (const [a, b] of pairs) for (let i = a === 'thumb' ? 1 : 0; i < 3; i++) for (let j = 0; j < 3; j++) { if (a !== 'thumb' && Math.abs(i - j) > 1) continue; if (a !== 'thumb' && i === 0 && j === 0) continue; const l = seg2(seg[a][i], seg[a][i + 1], seg[b][j], seg[b][j + 1]), o = Math.max(0, (HAND[a].r[i + 1] + HAND[b].r[j + 1]) * 0.93 * R - l) * 1000; C += 0.8 * o * o; }
    // comfort: stay near the pose asked for, last joint follows the middle one, neighbours agree
    for (let k = 0; k < x.length; k++) C += (k < 3 ? 0.35 : k < 6 ? 0.3 : 0.12) * ((x[k] - x0[k]) / unit[k]) ** 2 * (k < 6 ? 1 : how.keep ?? 1);
    for (const n of ['index', 'middle', 'ring', 'pinky']) { const c = curl[n]; C += 14 * Math.max(0, Math.abs(c[2] - 0.55 * c[1]) - 0.12) ** 2; } for (const [a, b] of [['middle', 'ring'], ['ring', 'pinky']]) for (let k = 0; k < 2; k++) C += 5 * Math.max(0, Math.abs(curl[a][k] - curl[b][k]) - 0.25) ** 2;
    info = { curl, deep, n, gaps }; return C;
  };
  let best = cost(), top = null; const rng = new RNG(5);
  for (let go = 0; go < 6; go++) { for (let k = 0; k < x.length; k++) x[k] = Math.min(lim[k][1], Math.max(lim[k][0], (go > 2 ? top.x[k] : x0[k]) + (go ? rng.range(-1, 1) * unit[k] * (go > 2 ? 0.8 : 1.6) : 0))); best = cost(); const step = unit.map((u) => u * 2.2);
  for (let pass = 0; pass < 46; pass++) { let any = false; for (let k = 0; k < x.length; k++) { if (step[k] < unit[k] * 0.015) continue; let moved = false; for (const s of [1, -1]) { const was = x[k], v = Math.min(lim[k][1], Math.max(lim[k][0], was + s * step[k])); if (v === was) continue; x[k] = v; const c = cost(); if (c < best - 1e-6) { best = c; moved = any = true; break; } x[k] = was; } step[k] *= moved ? 1.25 : 0.6; } if (!any && step.every((s, k) => s < unit[k] * 0.03)) break; }
  if (!top || best < top.best) top = { best, x: x.slice() }; } x.splice(0, x.length, ...top.x); best = top.best;
  cost(); const R4 = (v) => +v.toFixed(4), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x[3], x[4], x[5]));
  return { p: x.slice(0, 3).map(R4), q: Q.toArray().map(R4), curl: Object.fromEntries(FINGERS.map((n) => [n, info.curl[n].map(R4)])), check: { deepest: +(info.deep * 1000).toFixed(2), inside: info.n, gaps: info.gaps.map((g) => +(g * 1000).toFixed(1)), cost: +best.toFixed(1) } };
}

const objects = {}; for (const [n, d] of Object.entries(LOOSE)) { const k = new Kit(); d.make(k, P); objects[n] = parts.get(k.build(n)); } for (const it of medicalItems(P)) objects[it.hold ?? it.name] ??= parts.get(it.object);
{ const k = new Kit(); k.cyl([-0.09, 0, 0], [0.09, 0, 0], 0.016, P.metal, 40); objects.rail = parts.get(k.build('rail')); } { const g = new THREE.BoxGeometry(0.4, 0.02, 0.4, 20, 2, 20); g.translate(0, -0.01, 0); objects.wall = [g]; }
const only = process.argv.slice(2), file = 'src/game/grasps.json', out = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
const sets = { skin: surface('skin', 0.0045), glove: surface('gloves', 0.0055) }; console.log('points', sets.skin.length, sets.glove.length);
for (const [name, how] of Object.entries(HOW)) {
  if (only.length && !only.includes(name)) continue; const t = Date.now(), g = objects[name]; if (!g) throw new Error('no object ' + name); const f = field(g), r = {};
  for (const [s, v] of Object.entries(sets)) { r[s] = solve({ ...how, ...(s === 'glove' ? how.glove : {}) }, f, v, s === 'glove', g.reduce((b, q) => b.union(new THREE.Box3().setFromBufferAttribute(q.attributes.position)), new THREE.Box3())); console.log(name.padEnd(16), s.padEnd(6), JSON.stringify(r[s].check), `${((Date.now() - t) / 1000).toFixed(1)}s`); } out[name] = r;
}
fs.writeFileSync(file, JSON.stringify(out).replace(/("[^"]+":\{"skin")/g, '\n$1'));
