// Tileable cloud volume, drawn once on the graphics card. Method: Schneider, "The Real-time Volumetric Cloudscapes
// of Horizon Zero Dawn" (2015): smooth gradient noise swollen by inverted cell noise gives connected, billowing shapes.
// r: billowing base   g: small billows for eating into edges   b: large round cells   a: smooth gradient noise
import * as THREE from 'three';

const FRAG = /* glsl */ `
  precision highp float; varying vec2 vUv; uniform float uZ;
  uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
  vec3 rnd(vec3 c, float n, float s) { return vec3(pcg(uvec3(mod(c, n)) + uvec3(s * 131.0, s * 57.0, s * 311.0))) / 4294967295.0; }
  float cells(vec3 p, float n, float s) { // 1 at the middle of a cell, 0 far from any
    p *= n; vec3 c = floor(p), f = p - c; float d = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), q = o + rnd(c + o + n, n, s) - f; d = min(d, dot(q, q)); }
    return 1.0 - sqrt(d);
  }
  float grad(vec3 p, float n, float s) {
    p *= n; vec3 c = floor(p), f = p - c, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float v[8];
    for (int i = 0; i < 8; i++) { vec3 o = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1); v[i] = dot(normalize(rnd(c + o + n, n, s) * 2.0 - 1.0 + 1e-4), f - o); }
    return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z);
  }
  void main() {
    vec3 p = vec3(vUv, uZ);
    float g = 0.0, a = 1.0; for (int i = 0; i < 5; i++) { g += a * grad(p, 4.0 * exp2(float(i)), float(i) + 1.0); a *= 0.55; }
    g = clamp(0.5 + g * 0.75, 0.0, 1.0);
    float w = cells(p, 6.0, 7.0) * 0.625 + cells(p, 12.0, 8.0) * 0.25 + cells(p, 24.0, 9.0) * 0.125;
    float e = cells(p, 10.0, 11.0) * 0.55 + cells(p, 20.0, 12.0) * 0.3 + cells(p, 40.0, 13.0) * 0.15;
    gl_FragColor = vec4(clamp(mix(g, w, 0.55), 0.0, 1.0), e, cells(p, 5.0, 15.0), g);
  }`;

export function createCloudNoise(gl, size = 128) {
  const rt = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const t = rt.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  const mat = new THREE.ShaderMaterial({ uniforms: { uZ: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera();
  quad.frustumCulled = false; scene.add(quad);
  const old = gl.getRenderTarget();
  for (let i = 0; i < size; i++) { mat.uniforms.uZ.value = (i + 0.5) / size; gl.setRenderTarget(rt, i); gl.render(scene, cam); }
  gl.setRenderTarget(old); quad.geometry.dispose(); mat.dispose();
  return t;
}
