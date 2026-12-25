// Live ray tracing. For every pixel at half resolution a ray leaves the visible surface in its mirror direction,
// finds the first thing in its way, and lights it with the baked probes plus a second ray towards the sun.
// Glossy materials mix the result in by roughness (materials.js); dull ones keep the captured reflections.
// This runs every frame, unlike the baked lighting, which the C++ path tracer computed once.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { lighting, POWER_GLSL, ZONES_GLSL } from './materials.js';
import { SANE_GLSL } from './sane.js';
import { SPARE } from './bvhPack.js';

const W = 2048, CAPS = 30;
const pack = (r, g, b) => { const q = (v) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255); return q(r) * 65536 + q(g) * 256 + q(b); };

/** A small readable copy of a texture, so each triangle can take its colour from its own spot on it. */
const small = new Map();
function pixels(t) {
  if (!t?.image) return null; if (small.has(t)) return small.get(t);
  const S = 128, c = new OffscreenCanvas(S, S), g = c.getContext('2d', { willReadFrequently: true }); let out = null;
  try { g.drawImage(t.image, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data; out = (u, v) => { const x = Math.floor((u - Math.floor(u)) * S), y = Math.floor((t.flipY ? 1 - (v - Math.floor(v)) : v - Math.floor(v)) * S), i = (Math.min(S - 1, y) * S + Math.min(S - 1, x)) * 4; return [0, 1, 2].map((k) => (d[i + k] / 255) ** 2.2); }; } catch { /* data textures have no picture to read */ }
  small.set(t, out); return out;
}

/** Everything fixed in the scene as triangles, each with a colour and a glow. */
export function gather(scene, skip, own = false) { // own: one mesh by itself, in its own space, whatever it hangs on
  const parts = []; let n = 0;
  const take = (o) => {
    if (!o.isMesh || o.isSkinnedMesh || skip(o)) return; const m = o.material; if (!m || m.isShaderMaterial || m.transparent || Array.isArray(m)) return;
    const g = o.geometry, c = g.index ? g.index.count : g.attributes.position.count, k = o.isInstancedMesh ? o.count : 1; parts.push({ o, g, m, c, k: own ? 1 : k }); n += (c / 3) * (own ? 1 : k);
  };
  if (own) take(scene); else { scene.updateMatrixWorld(true); scene.traverseVisible(take); }
  const tri = new Float32Array(n * 9), look = new Float32Array(n * 3), v = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), ic = new THREE.Color(); let t = 0;
  for (const { o, g, m, c, k } of parts) {
    const P = g.attributes.position, U = g.attributes.uv, C = m.vertexColors && g.attributes.color, map = pixels(m.map), em = pixels(m.emissiveMap), basic = m.isMeshBasicMaterial;
    for (let q = 0; q < k; q++) {
      if (own) M.identity(); else M.copy(o.matrixWorld); ic.set(1, 1, 1); if (o.isInstancedMesh) { if (!own) { o.getMatrixAt(q, I); M.multiply(I); } if (o.instanceColor) o.getColorAt(q, ic); }
      for (let i = 0; i < c; i += 3, t++) {
        let u = 0, w = 0, r = 0, gr = 0, b = 0;
        for (let j = 0; j < 3; j++) { const a = g.index ? g.index.getX(i + j) : i + j; v.fromBufferAttribute(P, a).applyMatrix4(M); v.toArray(tri, t * 9 + j * 3); if (U) { u += U.getX(a) / 3; w += U.getY(a) / 3; } if (C) { r += C.getX(a) / 3; gr += C.getY(a) / 3; b += C.getZ(a) / 3; } }
        if (!C) r = gr = b = 1; const x = map ? map(u, w) : [1, 1, 1], col = [r * ic.r * m.color.r * x[0], gr * ic.g * m.color.g * x[1], b * ic.b * m.color.b * x[2]]; look[t * 3] = pack(...col);
        const e = basic ? col : m.emissive ? (em ? em(u, w) : [1, 1, 1]).map((s, z) => s * [m.emissive.r, m.emissive.g, m.emissive.b][z] * m.emissiveIntensity) : [0, 0, 0], top = Math.max(...e, 1e-6);
        look[t * 3 + 1] = pack(e[0] / top, e[1] / top, e[2] / top); look[t * 3 + 2] = top < 1e-3 ? 0 : top;
      }
    }
  }
  return { tri, look, count: n, from: new Set(parts.map((p) => p.o)) };
}

const GLSL = /* glsl */ `
  precision highp float; precision highp sampler2D; precision highp sampler3D;
  uniform sampler2D tTri, tNode, tDepth, tNormal; uniform sampler3D uProbe0, uProbe1, uProbe2, uProbe3;
  uniform mat4 uInvP, uCam; uniform vec3 uEye, uProbeMin, uProbeSize, uEarthshine, uSunDir, uSunCol; uniform float uLightScale;
  uniform vec4 uCapA[${CAPS}], uCapB[${CAPS}]; uniform int uCaps, uLoose;
  varying vec2 vUv; ${ZONES_GLSL} ${POWER_GLSL} ${SANE_GLSL}
  vec4 tx(sampler2D t, int i) { return texelFetch(t, ivec2(i % ${W}, i / ${W}), 0); }
  vec3 unpack(float f) { vec3 c = vec3(floor(f / 65536.0), floor(mod(f, 65536.0) / 256.0), mod(f, 256.0)) / 255.0; return c * c; }
  float slab(int i, vec3 o, vec3 inv, float far) { vec3 a = (tx(tNode, i * 2).xyz - o) * inv, b = (tx(tNode, i * 2 + 1).xyz - o) * inv, lo = min(a, b), hi = max(a, b); float n = max(max(lo.x, lo.y), max(lo.z, 0.0)), f = min(min(hi.x, hi.y), min(hi.z, far)); return n <= f ? n : 1e9; }
  // nearest hit (or any hit): returns distance, and the triangle in id
  float trace(vec3 o, vec3 d, float far, bool any, out int id, out vec3 nrm) {
    vec3 inv = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-7); int stack[40]; int sp = 0, node = 0; id = -1; if (uLoose > 0) stack[sp++] = uLoose; /* a second tree: what moves */ nrm = vec3(0.0);
    for (int step = 0; step < 220; step++) {
      float a = tx(tNode, node * 2).w, c = tx(tNode, node * 2 + 1).w;
      if (c > 0.0) {
        for (int i = int(a); i < int(a + c); i++) {
          vec3 v0 = tx(tTri, i * 3).xyz, e1 = tx(tTri, i * 3 + 1).xyz, e2 = tx(tTri, i * 3 + 2).xyz, p = cross(d, e2); float det = dot(e1, p); if (abs(det) < 1e-12) continue;
          vec3 s = o - v0, q = cross(s, e1); float u = dot(s, p) / det, v = dot(d, q) / det, t = dot(e2, q) / det;
          if (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > 0.0 && t < far) { far = t; id = i; nrm = cross(e1, e2); if (any) return far; }
        }
      } else {
        int l = int(a); float dl = slab(l, o, inv, far), dr = slab(l + 1, o, inv, far); bool swap = dr < dl; int first = swap ? l + 1 : l, other = swap ? l : l + 1; float df = min(dl, dr), ds = max(dl, dr);
        if (df < 1e8) { if (ds < 1e8 && sp < 40) stack[sp++] = other; node = first; continue; }
      }
      if (sp == 0) break; node = stack[--sp];
    }
    return far;
  }
  // the player's body, as rounded limbs
  float capsule(vec3 o, vec3 d, vec4 A, vec4 B, out vec3 n) {
    vec3 ba = B.xyz - A.xyz, oa = o - A.xyz; float r = A.w, bb = dot(ba, ba), bd = dot(ba, d), bo = dot(ba, oa), od = dot(d, oa), oo = dot(oa, oa), a = bb - bd * bd, b = bb * od - bo * bd, c = bb * oo - bo * bo - r * r * bb, h = b * b - a * c, t = -1.0;
    if (h >= 0.0) { t = (-b - sqrt(h)) / a; float y = bo + t * bd; if (y <= 0.0 || y >= bb) { vec3 oc = y <= 0.0 ? oa : o - B.xyz; b = dot(d, oc); h = b * b - dot(oc, oc) + r * r; t = h > 0.0 ? -b - sqrt(h) : -1.0; } }
    vec3 p = oa + d * t; n = (p - ba * clamp(dot(p, ba) / bb, 0.0, 1.0)) / r; return t;
  }
  vec3 irradiance(vec3 p, vec3 n) { vec3 w = (p - uProbeMin) / uProbeSize; vec4 a = texture(uProbe0, w), b = texture(uProbe1, w), c = texture(uProbe2, w), e = texture(uProbe3, w); return max(a.rgb + b.rgb * n.x + c.rgb * n.y + e.rgb * n.z, 0.0) * uLightScale + max(a.w + b.w * n.x + c.w * n.y + e.w * n.z, 0.0) * uEarthshine; }
  void main() {
    float z = textureLod(tDepth, vUv, 0.0).r; gl_FragColor = vec4(0.0); if (z >= 1.0) return;
    vec4 v = uInvP * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec3 pv = v.xyz / v.w, nv = normalize(textureLod(tNormal, vUv, 0.0).xyz * 2.0 - 1.0);
    vec3 p = (uCam * vec4(pv, 1.0)).xyz, n = normalize(mat3(uCam) * nv), d = reflect(normalize(p - uEye), n); if (dot(d, n) < 0.0) d = normalize(d - 2.0 * dot(d, n) * n);
    vec3 o = p + n * (0.002 + 0.0015 * length(pv)); int id, id2; vec3 hn, x, lim; float t = trace(o, d, 60.0, false, id, hn); vec3 alb = vec3(0.0), glow = vec3(0.0);
    if (id >= 0) { alb = unpack(tx(tTri, id * 3).w); glow = unpack(tx(tTri, id * 3 + 1).w) * tx(tTri, id * 3 + 2).w; }
    for (int i = 0; i < uCaps; i++) { float c = capsule(o, d, uCapA[i], uCapB[i], x); if (c > 0.03 && c < t) { t = c; id = 0; hn = x; alb = unpack(uCapB[i].w); glow = vec3(0.0); } }
    if (id < 0) return; // out of a window: the captured sky and Earth are used
    hn = normalize(hn); if (dot(hn, d) > 0.0) hn = -hn; vec3 h = o + d * t; vec3 lamps = lampPower(h), E = irradiance(h + hn * 0.06, hn) * lamps; float s = dot(hn, uSunDir);
    if (s > 0.0 && uSunCol.g > 0.01) { trace(h + hn * 0.004, uSunDir, 60.0, true, id2, lim); if (id2 < 0) E += uSunCol * s; }
    vec3 seen = alb * E * 0.3183 + glow * lamps; if (!broken(seen)) gl_FragColor = vec4(min(seen, vec3(60.0)), 1.0);
  }`;

export class RayTracer {
  constructor({ gtao, camera, scale = 0.5 }) {
    this.camera = camera; this.scale = scale; this.ready = false; this.on = true; this.gtao = gtao;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    const L = lighting, V = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    this.u = { tTri: { value: null }, tNode: { value: null }, tDepth: { value: gtao.depthTexture }, tNormal: { value: gtao.normalRenderTarget.texture }, uProbe0: L.uProbe0, uProbe1: L.uProbe1, uProbe2: L.uProbe2, uProbe3: L.uProbe3, uProbeMin: L.uProbeMin, uProbeSize: L.uProbeSize, uEarthshine: L.uEarthshine, uLightScale: L.uLightScale, uZoneN: L.uZoneN, uZoneMin: L.uZoneMin, uZoneMax: L.uZoneMax, uPowerOn: L.uPowerOn, uPower: L.uPower, uPool: L.uPool,
      uInvP: { value: camera.projectionMatrixInverse }, uCam: { value: camera.matrixWorld }, uEye: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(0, 0, 0) }, uCapA: { value: V(CAPS) }, uCapB: { value: V(CAPS) }, uCaps: { value: 0 }, uLoose: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: GLSL, depthTest: false, depthWrite: false }));
    lighting.uRt.value = this.target.texture;
  }
  /** Build the tree in the background; reflections switch over when it is done. */
  build(scene, skip) {
    const t0 = performance.now(), g = gather(scene, skip), t1 = performance.now(), w = new Worker(new URL('./bvhWorker.js', import.meta.url), { type: 'module' });
    this.known = g.from; this.done = new Promise((ok) => { w.onmessage = ({ data }) => {
      const make = (a) => { const t = new THREE.DataTexture(a, W, a.length / 4 / W, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
      this.u.tTri.value = make(data.T); this.u.tNode.value = make(data.N); this.tree = data; this.rowT = Math.floor((data.T.length / 4 / W - SPARE.T) / 3) * 3; this.rowN = data.N.length / 4 / W - SPARE.N; this.ready = true; w.terminate();
      this.stats = { triangles: data.count, depth: data.depth, gatherMs: Math.round(t1 - t0), buildMs: Math.round(performance.now() - t1), megabytes: Math.round((data.T.byteLength + data.N.byteLength) / 1e6) }; ok(this.stats);
    }; });
    w.postMessage({ tri: g.tri, look: g.look }, [g.tri.buffer, g.look.buffer]); return this.done;
  }
  /** caps: [[ax, ay, az], [bx, by, bz], radius, packed colour] */
  body(caps) { this.u.uCaps.value = Math.min(CAPS, caps.length); caps.slice(0, CAPS).forEach(([a, b, r, c], i) => { this.u.uCapA.value[i].set(...a, r); this.u.uCapB.value[i].set(...b, c); }); }
  setSize(w, h) { this.target.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale))); }
  render(gl) {
    const now = performance.now(); this.since ??= this.ready ? now : null; lighting.uRtOn.value = this.ready && this.on ? Math.min(1, this.instant ? 1 : (now - this.since) / 1500) : 0; // fades in, so nothing jumps on the walls when the tree is done
    if (!this.ready || !this.on) return;
    this.u.uEye.value.setFromMatrixPosition(this.camera.matrixWorld); const rt = gl.getRenderTarget(); gl.setRenderTarget(this.target); this.quad.render(gl); gl.setRenderTarget(rt);
  }
}
export const packColour = pack;

/** The same triangles without the picture part, when the live rays are off. */
export function treeOf(scene, skip) { const g = gather(scene, skip), w = new Worker(new URL('./bvhWorker.js', import.meta.url), { type: 'module' }); return new Promise((ok) => { w.onmessage = ({ data }) => { w.terminate(); ok(data); }; w.postMessage({ tri: g.tri, look: g.look }, [g.tri.buffer, g.look.buffer]); }); }
