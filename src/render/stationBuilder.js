// Builds the renderable station from the definition: lightmapped interior
// shell batched per module × material, luminaires, handrails (instanced),
// hatch rims, windows with frame reveals, and the MLI-wrapped pressure hulls.

import { patchLamps } from './materials.js';
import * as THREE from 'three';
import { buildSurfaceMeshes, lightQuads } from '../scene/geometry.js';
import { MODULES, CUPOLA, makeFrame } from '../scene/stationDef.js';

export function buildStationMeshes(station, mats, { glassMaterial }) {
  const root = new THREE.Group(); root.name = 'Station';
  const perModule = {};
  const moduleGroup = (id) => {
    if (!perModule[id]) { const g = new THREE.Group(); g.name = id; perModule[id] = g; root.add(g); }
    return perModule[id];
  };

  // ---- interior shell, merged per module × material (spatial batching)
  const built = buildSurfaceMeshes(station);
  const buckets = new Map();
  for (const m of built.meshes) {
    const key = `${m.surface.module}|${m.surface.mat}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(m);
  }
  for (const [key, list] of buckets) {
    const [module, mat] = key.split('|');
    const g = mergeRaw(list);
    const mesh = new THREE.Mesh(g, mats.surfaces[mat] || mats.surfaces.bulkhead);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = key;
    moduleGroup(module).add(mesh);
  }

  // ---- luminaires: emissive panels whose radiance matches the bake
  {
    const quads = lightQuads(station);
    const pos = [], col = [], idx = [];
    for (const q of quads) {
      const b = pos.length / 3;
      for (const c of q.corners) { pos.push(...c); col.push(...q.emission); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, patchLamps(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    mesh.name = 'luminaires';
    root.add(mesh);
    // housings around each luminaire, set just behind the glowing panel
    const housing = new THREE.BoxGeometry(1, 1, 1);
    const im = new THREE.InstancedMesh(housing, mats.props.white, quads.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), basis = new THREE.Matrix4();
    quads.forEach((qq, i) => {
      const L = qq.light;
      const n = new THREE.Vector3(...L.n), ex = new THREE.Vector3(...L.ex), ey = new THREE.Vector3().crossVectors(n, ex);
      basis.makeBasis(ex, ey, n); q.setFromRotationMatrix(basis);
      m4.compose(new THREE.Vector3(...L.p).addScaledVector(n, -0.017), q, new THREE.Vector3(L.size[0] + 0.05, L.size[1] + 0.05, 0.03));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = false; im.receiveShadow = true;
    root.add(im);
  }

  // ---- handrails (instanced bars + standoff brackets)
  {
    const bar = new THREE.CylinderGeometry(0.016, 0.016, 1, 10, 1);
    const im = new THREE.InstancedMesh(bar, mats.props.blueRail, station.rails.length);
    const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.05, 0.03), mats.props.blueRail, station.rails.length * 2);
    const m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    station.rails.forEach((r, i) => {
      const a = new THREE.Vector3(...r.a), b = new THREE.Vector3(...r.b), n = new THREE.Vector3(...r.n);
      const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(n, 0.05);
      const dir = b.clone().sub(a); const len = dir.length(); dir.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
      m4.compose(mid, q, new THREE.Vector3(1, len, 1)); im.setMatrixAt(i, m4);
      const ql = new THREE.Quaternion().setFromUnitVectors(up, n);
      for (const [k, t] of [[0, 0.08], [1, 0.92]]) {
        const p = a.clone().lerp(b, t).addScaledVector(n, 0.025);
        m4.compose(p, ql, new THREE.Vector3(1, 1, 1)); legs.setMatrixAt(i * 2 + k, m4);
      }
    });
    im.castShadow = true; im.receiveShadow = true; legs.castShadow = true;
    im.name = 'handrails';
    root.add(im, legs);
  }

  // ---- hatch rims: rounded square frames with blue trim
  for (const p of station.props.filter((x) => x.type === 'hatchRim')) {
    const n = new THREE.Vector3(...p.n), ex = new THREE.Vector3(...p.ex), ey = new THREE.Vector3().crossVectors(n, ex);
    const h = p.half;
    const shape = roundedRectShape(h + 0.1, h + 0.1, 0.18);
    shape.holes.push(roundedRectShape(h, h, h * 0.3, true));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 });
    { const q = geo.attributes.position, col = new Float32Array(q.count * 3); // rubbed darker at the opening
      for (let i = 0; i < q.count; i++) { const d = Math.max(Math.abs(q.getX(i)), Math.abs(q.getY(i))) - h; const w = Math.max(0, 1 - d / 0.07) * (0.7 + 0.3 * Math.sin(i * 12.9)); col.set([1 - 0.34 * w, 1 - 0.36 * w, 1 - 0.40 * w], i * 3); }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const mesh = new THREE.Mesh(geo, mats.props.rim);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(ex, ey, n).setPosition(new THREE.Vector3(...p.p));
    mesh.castShadow = true; mesh.receiveShadow = true;
    const trim = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const s = roundedRectShape(h + 0.03, h + 0.03, h * 0.32); s.holes.push(roundedRectShape(h, h, h * 0.3, true)); return s; })(), { depth: 0.075, bevelEnabled: false, curveSegments: 6 }), mats.props.blueRail);
    trim.matrixAutoUpdate = false; trim.matrix.copy(mesh.matrix);
    moduleGroup(p.module).add(mesh, trim);
  }

  // ---- windows: glass panes + frame reveals
  const windows = [];
  for (const w of station.windows) {
    const origin = new THREE.Vector3(...w.origin), ex = new THREE.Vector3(...w.ex), ey = new THREE.Vector3(...w.ey), n = new THREE.Vector3(...w.n);
    const basis = new THREE.Matrix4().makeBasis(ex, ey, n);
    const shape = new THREE.Shape(w.poly.map(([x, y]) => new THREE.Vector2(x, y)));
    const depth = w.id.startsWith('cupola') ? 0.16 : 0.05;
    // reveal: quads from the inner surface outward
    {
      const pos = [], nor = [];
      for (let i = 0; i < w.poly.length; i++) {
        const a = w.poly[i], b = w.poly[(i + 1) % w.poly.length];
        const A = new THREE.Vector3(a[0], a[1], 0), B = new THREE.Vector3(b[0], b[1], 0);
        const A2 = A.clone().setZ(-depth), B2 = B.clone().setZ(-depth);
        const e = B.clone().sub(A); const inward = new THREE.Vector3(-e.y, e.x, 0).normalize();
        pos.push(...A.toArray(), ...B.toArray(), ...B2.toArray(), ...A.toArray(), ...B2.toArray(), ...A2.toArray());
        for (let k = 0; k < 6; k++) nor.push(...inward.toArray());
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
      const mesh = new THREE.Mesh(g, mats.props.darkMetal);
      mesh.material.side = THREE.DoubleSide;
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(basis).setPosition(origin);
      mesh.castShadow = true; mesh.receiveShadow = true;
      moduleGroup(w.module).add(mesh);
    }
    // two panes for parallax in reflections (inner scratch pane + outer pressure pane)
    for (const z of [-0.02, -depth + 0.01]) {
      const g = new THREE.ShapeGeometry(shape);
      const mesh = new THREE.Mesh(g, glassMaterial);
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(basis).setPosition(origin.clone().addScaledVector(n, z));
      mesh.renderOrder = 10;
      moduleGroup(w.module).add(mesh);
    }
    windows.push({ id: w.id, center: origin.clone(), normal: n.clone() });
  }

  // ---- pressure hulls (exterior), with cut-outs for windows and hatches
  const hullGroup = new THREE.Group(); hullGroup.name = 'hulls';
  const cutouts = [
    { c: new THREE.Vector3(...station.cupolaCenter).setY(-2.2), r: 1.62 },
    { c: new THREE.Vector3(2.6, -2.13, 0), r: 0.34 },
  ];
  for (const m of MODULES) {
    const F = makeFrame(m.center, m.axis, m.up);
    const g = hullGeometry(F, m.hullR, m.length + (m.kind === 'node' ? 0.6 : 0.3), cutouts, m.kind === 'crewlock' ? 0.55 : 0);
    const mesh = new THREE.Mesh(g, mats.exterior.hullDS);
    mesh.castShadow = true; mesh.receiveShadow = true;
    hullGroup.add(mesh);
  }
  // cupola outer shell: hexagonal frustum with window openings, offset outward
  {
    const c = station.cupolaCenter;
    const shell = cupolaShell(c[0], c[2], CUPOLA);
    const mesh = new THREE.Mesh(shell, mats.exterior.hullDS);
    mesh.castShadow = true; mesh.receiveShadow = true;
    hullGroup.add(mesh);
  }
  // no hull may cut into a neighbouring module's cabin (node end caps reach into each other)
  const cabins = station.zones.map((z) => new THREE.Box3(new THREE.Vector3(...z.min), new THREE.Vector3(...z.max)).expandByScalar(0.06));
  // nor close a doorway: the way through every hatch stays clear
  for (const c of station.connections) cabins.push(new THREE.Box3().setFromPoints([new THREE.Vector3(...c.min), new THREE.Vector3(...c.max)]));
  for (const mesh of hullGroup.children) {
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index.array, keep = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
      m.copy(a).add(b).add(c).divideScalar(3);
      if (![a, b, c, m].some((p) => cabins.some((box) => box.containsPoint(p)))) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    g.setIndex(keep);
  }
  root.add(hullGroup);

  return { root, perModule, windows, atlas: built.atlas, hulls: hullGroup };
}

function mergeRaw(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.positions.length / 3; ni += m.indices.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), uv1 = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const m of list) {
    pos.set(m.positions, vo * 3); nor.set(m.normals, vo * 3); uv.set(m.uvs, vo * 2); uv1.set(m.uv1s, vo * 2);
    for (let i = 0; i < m.indices.length; i++) idx[io + i] = m.indices[i] + vo;
    vo += m.positions.length / 3; io += m.indices.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function roundedRectShape(hw, hh, r, asPath = false) {
  const s = asPath ? new THREE.Path() : new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r); s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh); s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/** Cylinder along the frame axis with end caps; triangles inside cut-out spheres are removed. */
function hullGeometry(F, R, length, cutouts, endHoleR) {
  const nA = 96, nL = Math.max(4, Math.ceil(length / 0.25));
  const pos = [], nor = [], uv = [], idx = [];
  const ring = (u) => { const out = []; for (let i = 0; i <= nA; i++) { const a = (i / nA) * Math.PI * 2; out.push([Math.cos(a), Math.sin(a), a]); } return out; };
  const r0 = ring();
  for (let j = 0; j <= nL; j++) {
    const u = -length / 2 + (j / nL) * length;
    for (const [c, s, a] of r0) {
      const P = F.p(u, c * R, s * R); pos.push(...P); nor.push(...F.d(0, c, s)); uv.push((a * R) / 2, u / 2);
    }
  }
  const P3 = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  for (let j = 0; j < nL; j++) for (let i = 0; i < nA; i++) {
    const a = j * (nA + 1) + i, b = a + 1, c = a + nA + 1, d = c + 1;
    const center = P3(a).add(P3(d)).multiplyScalar(0.5);
    if (cutouts.some((k) => center.distanceTo(k.c) < k.r)) continue;
    idx.push(a, b, c, b, d, c);
  }
  // end caps (shallow domes), optional central hatch hole on the +u end
  for (const sgn of [-1, 1]) {
    const base = pos.length / 3;
    const rings = 24;
    for (let rr = 0; rr <= rings; rr++) {
      const t = rr / rings, rad = R * (1 - t), bulge = 0.35 * Math.sin(t * Math.PI / 2);
      for (const [c, s, a] of r0) { pos.push(...F.p(sgn * (length / 2 + bulge), c * rad, s * rad)); nor.push(...F.d(sgn * (0.3 + t), c * (1 - t), s * (1 - t))); uv.push(c * rad / 2, s * rad / 2); }
    }
    for (let rr = 0; rr < rings; rr++) for (let i = 0; i < nA; i++) {
      const a = base + rr * (nA + 1) + i, b = a + 1, c = a + nA + 1, d = c + 1;
      const rad = R * (1 - (rr + 0.5) / rings);
      if (sgn > 0 && endHoleR && rad < endHoleR) continue;
      if (sgn > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.normalizeNormals?.();
  return g;
}

/** Outer shell of the Cupola: frustum panels with window openings, 8 cm outside the inner frame. */
function cupolaShell(cx, cz, cu) {
  const off = 0.09, shapes = [];
  const pos = [], nor = [], uv = [], idx = [];
  const top = [], bot = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    top.push(new THREE.Vector3(cx + Math.cos(a) * (cu.R0 + off), cu.topY + 0.25, cz + Math.sin(a) * (cu.R0 + off)));
    bot.push(new THREE.Vector3(cx + Math.cos(a) * (cu.R1 + off), cu.bottomY - off, cz + Math.sin(a) * (cu.R1 + off)));
  }
  const center = new THREE.Vector3(cx, (cu.topY + cu.bottomY) / 2, cz);
  const quadWithHole = (A, B, C, D, insetK) => {
    // ring of 4 trapezoids around an inset hole (outer A,B,C,D clockwise)
    const cen = A.clone().add(B).add(C).add(D).multiplyScalar(0.25);
    const ins = [A, B, C, D].map((P) => cen.clone().lerp(P, insetK));
    const outer = [A, B, C, D];
    for (let i = 0; i < 4; i++) {
      const o0 = outer[i], o1 = outer[(i + 1) % 4], i0 = ins[i], i1 = ins[(i + 1) % 4];
      const b = pos.length / 3;
      for (const P of [o0, o1, i1, i0]) pos.push(P.x, P.y, P.z);
      const n = new THREE.Vector3().subVectors(o1, o0).cross(new THREE.Vector3().subVectors(i0, o0)).normalize();
      if (n.dot(cen.clone().sub(center)) < 0) n.negate();
      for (let k = 0; k < 4; k++) { nor.push(n.x, n.y, n.z); uv.push(k & 1, k >> 1); }
      const flip = new THREE.Vector3().subVectors(o1, o0).cross(new THREE.Vector3().subVectors(i1, o0)).dot(n) < 0;
      if (flip) idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  };
  for (let k = 0; k < 6; k++) quadWithHole(top[k], top[(k + 1) % 6], bot[(k + 1) % 6], bot[k], 0.72);
  // bottom ring around the nadir window
  {
    const cb = new THREE.Vector3(cx, cu.bottomY - off, cz);
    const seg = 36;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const r = cu.centerWindowR + 0.03, R = cu.R1 + off;
      const b = pos.length / 3;
      for (const [a, rad] of [[a0, r], [a1, r], [a1, R], [a0, R]]) pos.push(cb.x + Math.cos(a) * rad, cb.y, cb.z + Math.sin(a) * rad);
      for (let k = 0; k < 4; k++) { nor.push(0, -1, 0); uv.push(0, 0); }
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Window glass: Fresnel reflection of the cabin (cube capture), faint smudges, slight blue-green tint. */
export function createGlassMaterial(smudgeTex) {
  return new THREE.ShaderMaterial({
    uniforms: { uEnv: { value: null }, uBoxMin: { value: new THREE.Vector3() }, uBoxMax: { value: new THREE.Vector3() }, uBoxPos: { value: new THREE.Vector3() }, uSmudge: { value: smudgeTex }, uReflect: { value: 1.0 }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = position.xy; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBoxMin, uBoxMax, uBoxPos;
      // the capture was taken from the middle of the Cupola: follow the ray to the cabin wall it really meets
      vec3 boxed(vec3 p, vec3 r) {
        if (any(lessThan(p, uBoxMin - 0.3)) || any(greaterThan(p, uBoxMax + 0.3))) return r;
        vec3 far = max((uBoxMin - p) / r, (uBoxMax - p) / r);
        return p + r * max(min(far.x, min(far.y, far.z)), 0.0) - uBoxPos;
      }
      uniform samplerCube uEnv; uniform sampler2D uSmudge; uniform float uReflect; uniform vec3 uSunDir, uSunCol;
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
        float c = clamp(dot(N, V), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - c, 5.0);
        float sm = texture2D(uSmudge, vUv * 1.7).r;
        vec3 R = reflect(-V, N);
        vec3 Q = normalize(boxed(vW, R)), T = normalize(cross(Q, vec3(0.31, 0.87, 0.38))), B = cross(Q, T), env = vec3(0.0);
        // a small soft kernel; bright lamps are held back so their edges stay smooth
        for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; env += min(textureLod(uEnv, Q + (T * cos(a) + B * sin(a)) * 0.0045, 1.0).rgb, vec3(5.0)); }
        env /= 6.0;
        vec3 refl = env * F * uReflect;
        // smudges scatter a little light toward the viewer (visible when sunlit)
        float sunGlow = pow(max(dot(-V, uSunDir), 0.0), 4.0);
        vec3 haze = sm * (0.015 * env + uSunCol * 0.004 * sunGlow);
        float absorb = 0.06; // slight darkening & tint of the transmitted view
        gl_FragColor = vec4(refl + haze, absorb + F * 0.3);
        gl_FragColor.rgb += vec3(0.0, 0.004, 0.003) * 0.0;
      }
    `,
  });
}
