// Kit-bashing helper: accumulate primitives in a local frame, then merge them
// into one mesh per material (spatial batching keeps draw calls low).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WHITE = new THREE.Color(1, 1, 1);

export class Kit {
  static plain = false; // the light bake needs no rounded edges
  constructor() {
    this.buckets = new Map(); // material -> geometries
    this.stack = [new THREE.Matrix4()];
  }
  get M() { return this.stack[this.stack.length - 1]; }
  push(m) { this.stack.push(this.M.clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  /** Enter a local frame: origin p, forward f (local +Z), up hint u (local +Y). */
  frame(p, f, u = [0, 1, 0]) {
    const F = new THREE.Vector3(...f).normalize();
    let U = new THREE.Vector3(...u);
    if (Math.abs(U.dot(F)) > 0.95) U = Math.abs(F.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const R = new THREE.Vector3().crossVectors(U, F).normalize();
    U = new THREE.Vector3().crossVectors(F, R).normalize();
    const m = new THREE.Matrix4().makeBasis(R, U, F).setPosition(new THREE.Vector3(...p));
    return this.push(m);
  }
  add(geo, mat, local = null, color = null) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (local) g.applyMatrix4(local);
    g.applyMatrix4(this.M);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (mat.vertexColors && (color || !g.attributes.color)) {
      const c = color || mat.userData?.base || WHITE, n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
    return this;
  }
  box(c, s, mat, rot = null, color = null) {
    const m = new THREE.Matrix4();
    if (rot) m.makeRotationFromEuler(new THREE.Euler(...rot));
    m.setPosition(new THREE.Vector3(...c));
    const g = bevelledBox(s, Kit.plain);
    return this.add(g, mat, m, color);
  }
  /** Rounded "soft" box for bags and padding. */
  soft(c, s, mat, r = 0.03, color = null, seed = 0) {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2], 6, 6, 6);
    const p = g.attributes.position, v = new THREE.Vector3();
    const h = [s[0] / 2, s[1] / 2, s[2] / 2];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const inner = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -h[0] + r, h[0] - r), THREE.MathUtils.clamp(v.y, -h[1] + r, h[1] - r), THREE.MathUtils.clamp(v.z, -h[2] + r, h[2] - r));
      const d = v.clone().sub(inner);
      if (d.lengthSq() > 1e-10) v.copy(inner.add(d.setLength(r)));
      // fabric puffiness
      const puff = 1 + 0.03 * Math.sin(v.x * 23 + seed) * Math.sin(v.y * 19 + seed * 1.7) * Math.sin(v.z * 17);
      p.setXYZ(i, v.x * puff, v.y * puff, v.z * puff);
    }
    g.computeVertexNormals();
    scaleUV(g, s);
    return this.add(g, mat, new THREE.Matrix4().setPosition(new THREE.Vector3(...c)), color);
  }
  cyl(a, b, r, mat, seg = 12, color = null, r2 = null) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B); seg = Math.max(seg, seg < 8 ? seg : r > 0.05 ? 48 : r > 0.014 ? 28 : seg); // small counts are meant: hexagon bolts
    const g = turnedRod(r, r2 ?? r, len, seg);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    return this.add(g, mat, m, color);
  }
  tube(points, r, mat, color = null, seg = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, Math.max(4, points.length * (r > 0.008 ? 10 : 6)), r, r > 0.008 ? Math.max(seg, 14) : seg, false);
    if (mat?.userData?.cable) for (const i of [0, points.length - 1]) (Kit.ends ??= []).push({ p: new THREE.Vector3(...points[i]).applyMatrix4(this.M), r }); // checked by dev/cable-check.mjs: no cable may end in the air
    return this.add(g, mat, null, color);
  }
  /** Cloth tube whose radius varies along its length: r(t) with t from 0 to 1. */
  sleeve(points, r, mat, color = null, seg = 16, along = 40) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, along, 1, seg, false), p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= along; i++) {
      curve.getPointAt(i / along, c);
      for (let j = 0; j <= seg; j++) { const k = i * (seg + 1) + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r(i / along, (j / seg) * Math.PI * 2)).add(c); p.setXYZ(k, v.x, v.y, v.z); }
    }
    g.computeVertexNormals();
    const uv = g.attributes.uv, len = curve.getLength(), around = Math.PI * 2 * r(0.5, 0.8); // cloth weave keeps its real size
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len, uv.getY(i) * around);
    return this.add(g, mat, null, color);
  }
  torus(c, r, t, mat, dir = [0, 0, 1], color = null, seg = 32) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize());
    return this.add(new THREE.TorusGeometry(r, t, 10, seg), mat, new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(1, 1, 1)), color);
  }
  sphere(c, r, mat, color = null, seg = 12) {
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), mat, new THREE.Matrix4().setPosition(new THREE.Vector3(...c)), color);
  }
  plane(c, s, mat, rot = null) {
    const m = new THREE.Matrix4();
    if (rot) m.makeRotationFromEuler(new THREE.Euler(...rot));
    m.setPosition(new THREE.Vector3(...c));
    return this.add(new THREE.PlaneGeometry(s[0], s[1]), mat, m);
  }
  build(name = 'kit', { cast = true, receive = true } = {}) {
    const group = new THREE.Group(); group.name = name;
    for (const [mat, list] of this.buckets) {
      const g = mergeGeometries(list, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.name = `${name}:${mat.name || mat.type}`;
      group.add(mesh);
    }
    return group;
  }
}

/** A box whose edges are rounded a little, as every machined or moulded edge is: that is what catches the light. UVs in metres. */
function bevelledBox(s, plain) {
  const h = s.map((v) => v / 2), least = Math.min(...s), r = Math.min(0.0035, least * 0.22);
  if (plain || least < 0.0045 || Math.max(...s) < 0.02) { const g = new THREE.BoxGeometry(...s); scaleUV(g, s); return g; }
  const g = new THREE.BoxGeometry(s[0], s[1], s[2], 5, 5, 5), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, v = [0, 0, 0], q = [0, 0, 0], line = [-1, -0.5, 0, 0, 0.5, 1];
  for (let i = 0; i < p.count; i++) {
    const face = Math.abs(n.getX(i)) > 0.5 ? 0 : Math.abs(n.getY(i)) > 0.5 ? 1 : 2; v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
    // rows 0-2 and 3-5 of the grid gather inside the two rounded edges, leaving one flat panel between
    let l = 0; for (let k = 0; k < 3; k++) { if (k === face) { q[k] = Math.sign(v[k]) * (h[k] - r); v[k] = Math.sign(v[k]); } else { const j = Math.round((v[k] / h[k] + 1) * 2.5), side = j < 3 ? -1 : 1; q[k] = side * (h[k] - r); v[k] = Math.tan(line[j] * Math.PI / 4); } l += v[k] * v[k]; }
    l = Math.sqrt(l); for (let k = 0; k < 3; k++) v[k] /= l;
    p.setXYZ(i, q[0] + v[0] * r, q[1] + v[1] * r, q[2] + v[2] * r); n.setXYZ(i, v[0], v[1], v[2]);
    const a = face === 0 ? 2 : 0, b = face === 1 ? 2 : 1; uv.setXY(i, h[a] + q[a] + v[a] * r, h[b] + q[b] + v[b] * r);
  }
  return g;
}

/** A rod or disc along Y with softened rims. */
function turnedRod(r, r2, len, seg) {
  const b = Math.min(0.0022, r * 0.18, r2 * 0.18, len * 0.3); if (seg < 8 || b < 0.0004) return new THREE.CylinderGeometry(r2, r, len, seg, 1);
  const g = new THREE.CylinderGeometry(r2, r, len, seg, 3), p = g.attributes.position, n = g.attributes.normal, side = (seg + 1) * 4, y = [len / 2, len / 2 - b, -len / 2 + b, -len / 2], R = [r2 - b, r2, r, r - b], slope = (r - r2) / len;
  for (let i = 0; i < p.count; i++) {
    if (i < side) { const row = Math.floor(i / (seg + 1)), a = Math.atan2(p.getX(i), p.getZ(i)), x = Math.sin(a), z = Math.cos(a), ny = row === 0 ? 0.9 : row === 3 ? -0.9 : slope, l = Math.hypot(1, ny); p.setXYZ(i, x * R[row], y[row], z * R[row]); n.setXYZ(i, x / l, ny / l, z / l); }
    else { const k = p.getY(i) > 0 ? (r2 - b) / r2 : (r - b) / r; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  }
  return g;
}

function scaleUV(g, s) {
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; each with 4 verts (more with segments)
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [su, sv] = ax > 0.5 ? [s[2], s[1]] : ay > 0.5 ? [s[0], s[2]] : [s[0], s[1]];
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
}
