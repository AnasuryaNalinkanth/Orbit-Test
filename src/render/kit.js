// Kit-bashing helper: accumulate primitives in a local frame, then merge them
// into one mesh per material (spatial batching keeps draw calls low).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WHITE = new THREE.Color(1, 1, 1);

export class Kit {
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
    if (mat.vertexColors) {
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
    const g = new THREE.BoxGeometry(s[0], s[1], s[2]);
    // box UVs in metres so tiled materials keep their scale
    scaleUV(g, s);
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
    const len = A.distanceTo(B);
    const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    return this.add(g, mat, m, color);
  }
  tube(points, r, mat, color = null, seg = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, Math.max(4, points.length * 6), r, seg, false);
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

function scaleUV(g, s) {
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; each with 4 verts (more with segments)
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [su, sv] = ax > 0.5 ? [s[2], s[1]] : ay > 0.5 ? [s[0], s[2]] : [s[0], s[1]];
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
}
