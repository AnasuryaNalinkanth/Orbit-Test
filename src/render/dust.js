// Specks of dust and lint hanging in the cabin air. Each one is really moved: the ventilation carries it, small eddies turn it,
// and Dev pushes it aside and drags it along behind him. They wrap around the camera, so there are always some nearby.
import * as THREE from 'three';
import { lighting, POWER_GLSL, ZONES_GLSL } from './materials.js';
import { GLASS_LAYER } from './layers.js';
import { swirl } from '../story/vapour.js';

export function createDust(count = 700, size = 2.4) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3), v = new Float32Array(count * 3), r = new Float32Array(count * 3), half = size / 2;
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = Math.random() * size; r[i * 3 + k] = Math.random(); }
  const place = new THREE.BufferAttribute(p, 3); place.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', place); g.setAttribute('aRand', new THREE.BufferAttribute(r, 3));
  const L = lighting, m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPx: { value: 1 }, uProbe0: L.uProbe0, uProbeMin: L.uProbeMin, uProbeSize: L.uProbeSize, uLightScale: L.uLightScale, uEarthshine: L.uEarthshine, uZoneN: L.uZoneN, uZoneMin: L.uZoneMin, uZoneMax: L.uZoneMax, uPowerOn: L.uPowerOn, uPower: L.uPower, uPool: L.uPool },
    vertexShader: `attribute vec3 aRand; uniform vec3 uEye, uProbeMin, uProbeSize, uEarthshine; uniform float uTime, uPx, uLightScale; uniform highp sampler3D uProbe0; varying vec3 vCol; varying vec3 vShape; ${ZONES_GLSL} ${POWER_GLSL}
      void main() {
        vec3 w = position; vec4 v = viewMatrix * vec4(w, 1.0); float d = max(-v.z, 0.05), lint = step(0.86, aRand.z);
        float s = mix(mix(0.0004, 0.0011, aRand.y * aRand.y), 0.0034, lint) * uPx / d, blur = 0.0011 * uPx * max(0.0, 1.0 / d - 2.2), px = clamp(s + blur, 1.0, 14.0); // close to the eye it is out of focus: wider and fainter
        float turn = uTime * (0.3 + 1.1 * aRand.x) + aRand.y * 60.0, face = 0.35 + 0.65 * pow(abs(sin(turn)), 3.0); // it flashes as its flat side turns to the light
        vec4 e = texture(uProbe0, (w - uProbeMin) / uProbeSize); float near = smoothstep(0.10, 0.30, -v.z) * (1.0 - smoothstep(0.7, 1.15, length(w - uEye)));
        vCol = (e.rgb * uLightScale * lampPower(w) + max(e.w, 0.0) * uEarthshine) * 0.10 * near * min(1.0, s * s) * min(1.0, s * s / (px * px) * 1.6) * face;
        vShape = vec3(cos(turn * 0.4), sin(turn * 0.4), mix(1.0, 5.0, lint * smoothstep(3.0, 6.0, px)));
        gl_Position = projectionMatrix * v; gl_PointSize = px;
      }`,
    fragmentShader: 'varying vec3 vCol; varying vec3 vShape; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; q = vec2(q.x * vShape.x + q.y * vShape.y, (q.y * vShape.x - q.x * vShape.y) * vShape.z); q.y += (vShape.z - 1.0) * 0.12 * (1.0 - 3.0 * q.x * q.x); float a = max(0.0, 1.0 - dot(q, q)); gl_FragColor = vec4(vCol * a * (2.0 - a), 1.0); }',
  });
  const mesh = new THREE.Points(g, m), W = new THREE.Vector3(), P = new THREE.Vector3(), was = new THREE.Vector3(), his = new THREE.Vector3(); mesh.frustumCulled = false; mesh.layers.set(GLASS_LAYER); let last = null;
  return { mesh, update(camera, time, height, inside) {
    mesh.visible = inside; const eye = camera.position; m.uniforms.uEye.value.copy(eye); m.uniforms.uTime.value = time; m.uniforms.uPx.value = height / (2 * Math.tan(camera.fov * Math.PI / 360));
    const dt = last === null ? 0 : Math.min(0.05, Math.max(0, time - last)); last = time; if (dt > 0) { his.copy(eye).sub(was).divideScalar(dt); if (his.length() > 6) his.set(0, 0, 0); } was.copy(eye); if (!inside) return;
    const slow = 1 - Math.exp(-1.3 * dt), air = [0.022, 0.004, 0.012], h = [his.x, his.y, his.z], e = [eye.x, eye.y, eye.z];
    for (let i = 0; i < count; i++) {
      const j = i * 3; P.set(p[j], p[j + 1], p[j + 2]); swirl(P, time * 0.35, W); const dx = P.x - eye.x, dy = P.y - eye.y, dz = P.z - eye.z, l = Math.hypot(dx, dy, dz), k = l < 0.7 ? 1 - l / 0.7 : 0, o = [dx, dy, dz], c = [W.x, W.y, W.z], speed = Math.hypot(...h);
      for (let a = 0; a < 3; a++) { const to = air[a] + c[a] * (0.010 + 0.10 * k * speed) + h[a] * 0.75 * k; v[j + a] += (to - v[j + a]) * (k > 0 ? Math.min(1, slow + dt * 5 * k) : slow) + (k > 0 ? o[a] / (l + 0.05) * speed * k * dt * 1.2 : 0); let q = p[j + a] + v[j + a] * dt - e[a]; q -= size * Math.floor((q + half) / size); p[j + a] = q + e[a]; }
    } place.needsUpdate = true;
  } };
}
