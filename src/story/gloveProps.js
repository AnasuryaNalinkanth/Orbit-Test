// Chapter 9's things in the airlock: the window along the hull, the inner hatch, the places for the line's hooks, and the bent guide out on the pod's docking ring.
import * as THREE from 'three';
import { Kit } from '../render/kit.js';
import { lineHook } from './tomas.js';

const V = (...a) => new THREE.Vector3(...a);
export const PANE = V(-6.20, 0.43, 4.355), BENT = V(12.86, 0.80, 2.98), AXIS = V(13.2, 0.55, 2.35).sub(PANE).normalize(), RADIUS = 0.098, FLARE = 0.13; // the tube widens outwards
export const RINGS = [V(-6.77, -0.20, 4.86), V(-6.51, -0.30, 5.56), V(-7.89, 0.30, 6.74)], INNER = V(-7.75, 0, 5.03); // where the line can be hooked; the inner hatch's hinge

/** The same material with a round hole through it along the window's axis. */
function pierced(mat) {
  const m = mat.clone(), key = mat.customProgramCacheKey.bind(mat); m.onBeforeCompile = (s, r) => { mat.onBeforeCompile(s, r); const f = (v) => v.toArray().map((x) => x.toFixed(5)).join(', ');
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n{ vec3 hd = vWorldP - vec3(${f(PANE)}); float ht = dot(hd, vec3(${f(AXIS)})); if (ht > -0.25 && ht < 2.0 && length(hd - ht * vec3(${f(AXIS)})) < ${(RADIUS + 0.004).toFixed(4)} + ${FLARE.toFixed(4)} * max(ht, 0.0)) discard; }`); };
  m.customProgramCacheKey = () => key() + ':pane'; return m;
}

/** Cuts the window through whatever is in its way. meshes: the airlock's walls and hull. */
export function pierce(root) {
  const ray = new THREE.Ray(PANE.clone().addScaledVector(AXIS, -0.25), AXIS), box = new THREE.Box3(), done = new Map(); let n = 0;
  root.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.material.customProgramCacheKey || !/^quest|^hulls$/.test(o.parent?.name ?? '') && !/^quest:/.test(o.name)) return;
    o.updateWorldMatrix(true, false); box.setFromObject(o).expandByScalar(0.12); const hit = ray.intersectBox(box, V()); if (!hit || hit.distanceTo(ray.origin) > 1.6) return; if (!done.has(o.material)) done.set(o.material, pierced(o.material)); o.material = done.get(o.material); n++; });
  return [...done.values()].slice(0, n);
}

export function buildGlove(mats, door, glass) {
  const P = mats.props, X = mats.exterior, root = new THREE.Group(), out = new THREE.Group(), k = new Kit(), red = new THREE.Color(0.55, 0.07, 0.03), yellow = new THREE.Color(0.72, 0.50, 0.04); root.name = 'glove-story'; out.name = 'bent-guide';
  // ---- the window: a deep tube through the wall, a bolted ring, two panes, and a cover folded back
  const fixed = new THREE.Group(); fixed.name = 'pane'; { const w = new Kit(), z = AXIS.toArray(); w.frame(PANE.toArray(), AXIS.clone().negate().toArray()); const t = new THREE.CylinderGeometry(RADIUS - 0.0026, RADIUS + FLARE * 0.95, 0.97, 72, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.465); w.add(t, P.darkMetal); void z;
    w.add(new THREE.LatheGeometry([[RADIUS, -0.03], [RADIUS, 0.030], [RADIUS + 0.004, 0.034], [RADIUS + 0.040, 0.034], [RADIUS + 0.046, 0.028], [RADIUS + 0.046, -0.05]].map((p) => new THREE.Vector2(...p)), 96).rotateX(Math.PI / 2), P.metal); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; w.cyl([Math.cos(a) * (RADIUS + 0.024), Math.sin(a) * (RADIUS + 0.024), 0.033], [Math.cos(a) * (RADIUS + 0.024), Math.sin(a) * (RADIUS + 0.024), 0.040], 0.0062, P.darkMetal, 6); }
    w.torus([0, 0, -0.012], RADIUS - 0.004, 0.006, P.rubber ?? P.darkMetal, [0, 0, 1], null, 72); // seal
    { const h = RADIUS + 0.052; w.cyl([-0.03, h + 0.006, 0.030], [0.03, h + 0.006, 0.030], 0.0065, P.metal, 24); w.push(new THREE.Matrix4().makeTranslation(0, h + 0.006, 0.030).multiply(new THREE.Matrix4().makeRotationX(0.42))); w.cyl([0, RADIUS + 0.01, 0.004], [0, RADIUS + 0.01, 0.012], RADIUS + 0.008, P.metal, 64); w.torus([0, RADIUS + 0.01, 0.012], RADIUS + 0.004, 0.005, P.metal, [0, 0, 1], null, 64); w.pop(); }
    w.pop(); fixed.add(w.build('pane-frame')); { const o = new Kit(), r = RADIUS + FLARE * 0.95, c = PANE.clone().addScaledVector(AXIS, 0.93); o.torus(c.toArray(), r + 0.012, 0.024, X.metal, AXIS.toArray(), null, 72); fixed.add(o.build('pane-rim')); } for (const d of [0.012, 0.96]) { const g = new THREE.Mesh(new THREE.CircleGeometry(RADIUS + FLARE * d, 64), glass); g.position.copy(PANE).addScaledVector(AXIS, d); g.quaternion.setFromUnitVectors(V(0, 0, 1), AXIS.clone().negate()); g.renderOrder = 10; g.name = 'pane-glass'; fixed.add(g); } }

  // ---- places for the hook, each a yellow bracket with a ring
  RINGS.forEach((r, i) => { const n = [V(-1, 0, 0), V(-1, 0, 0), V(1, 0, 0)][i], wall = r.clone().addScaledVector(n, i === 0 ? -0.045 : -0.085); k.cyl(wall.toArray(), r.clone().addScaledVector(n, -0.018).toArray(), 0.0085, P.metal, 24); k.frame(wall.toArray(), n.toArray()); k.soft([0, 0, 0.004], [0.075, 0.095, 0.010], P.plastic, 0.004, yellow); for (const s of [-1, 1]) k.cyl([0, s * 0.036, 0.008], [0, s * 0.036, 0.014], 0.0065, P.metal, 6); k.pop(); k.torus(r.toArray(), 0.021, 0.0046, P.metal, [0, 0, 1], null, 40); });

  // ---- inner hatch: the same model as the others, hinged at the far side, standing open into the crew lock
  const inner = door.clone(true); inner.name = 'inner-hatch'; inner.position.copy(INNER); root.add(inner);
  for (const y of [-0.36, 0.36]) k.cyl([INNER.x, y - 0.05, INNER.z], [INNER.x, y + 0.05, INNER.z], 0.012, P.metal, 28); root.add(k.build('lock-fittings'));
  const hooks = [0, 1].map(() => { const h = lineHook(P); h.visible = false; root.add(h); return h; });

  // ---- out on the docking ring: a guide strut meant to lie along the cone, buckled outwards, its foot driven in over hook 7
  { const o = new Kit(), a = Math.atan2(BENT.z, BENT.y), R = Math.hypot(BENT.y, BENT.z), at = (x, r, s = 0) => [x, Math.cos(a) * r - Math.sin(a) * s, Math.sin(a) * r + Math.cos(a) * s], stripe = [X.white, X.accent ?? X.rail ?? X.metal];
    const limb = (p, q, r = 0.030) => { for (let i = 0; i < 6; i++) { const A = V(...p).lerp(V(...q), i / 6), B = V(...p).lerp(V(...q), (i + 1) / 6); o.cyl(A.toArray(), B.toArray(), r, stripe[i % 2], 20); } };
    for (const s of [-0.075, 0.075]) { limb(at(11.98, 1.12, s), at(12.58, 1.62, s * 0.9)); limb(at(12.58, 1.62, s * 0.9), at(BENT.x + s * 0.4, R, s * 0.5)); limb(at(BENT.x + s * 0.4, R, s * 0.5), at(13.34, 1.52, s * 0.7)); limb(at(13.34, 1.52, s * 0.7), at(13.50, 0.90, s * 0.4)); }
    for (const [x, r] of [[12.28, 1.37], [12.58, 1.62], [12.70, 2.20], [13.13, 2.20], [13.34, 1.52], [13.42, 1.20]]) o.cyl(at(x, r, -0.07), at(x, r, 0.07), 0.016, X.metal, 14); o.box(at(11.98, 1.12), [0.16, 0.12, 0.26], X.metal, [a - Math.PI / 2, 0, 0]);
    o.box(at(13.53, 0.90), [0.16, 0.10, 0.12], X.darkMetal, [a - Math.PI / 2, 0, 0.35]); out.add(o.build('guide')); }
  out.visible = false;
  for (const g of [root, fixed, out]) g.traverse((m) => { if (m.isMesh && m.name !== 'pane-glass') m.castShadow = m.receiveShadow = true; });
  return { root, fixed, out, inner, hooks };
}
