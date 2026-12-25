// Specks of dust hanging in the cabin air. They fill a small box that wraps around the camera, so there are
// always some nearby, drift with the ventilation, and are lit by the baked light where they float.
import * as THREE from 'three';
import { lighting, POWER_GLSL, ZONES_GLSL } from './materials.js';
import { GLASS_LAYER } from './layers.js';

export function createDust(count = 500, size = 2.4) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3), r = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = Math.random() * size; r[i * 2] = Math.random(); r[i * 2 + 1] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aRand', new THREE.BufferAttribute(r, 2));
  const L = lighting, m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPx: { value: 1 }, uProbe0: L.uProbe0, uProbeMin: L.uProbeMin, uProbeSize: L.uProbeSize, uLightScale: L.uLightScale, uEarthshine: L.uEarthshine, uZoneN: L.uZoneN, uZoneMin: L.uZoneMin, uZoneMax: L.uZoneMax, uPowerOn: L.uPowerOn, uPower: L.uPower, uPool: L.uPool },
    vertexShader: `attribute vec2 aRand; uniform vec3 uEye, uProbeMin, uProbeSize, uEarthshine; uniform float uTime, uPx, uLightScale; uniform highp sampler3D uProbe0; varying vec3 vCol; ${ZONES_GLSL} ${POWER_GLSL}
      void main() {
        vec3 w = position + vec3(sin(uTime * 0.11 + aRand.x * 40.0), cos(uTime * 0.09 + aRand.y * 40.0), sin(uTime * 0.07 + aRand.x * 90.0)) * 0.12 + uTime * vec3(0.012, 0.003, 0.008);
        w = uEye + mod(w - uEye, ${size.toFixed(1)}) - ${(size / 2).toFixed(1)};
        vec4 v = viewMatrix * vec4(w, 1.0); float d = -v.z, s = mix(0.0004, 0.0011, aRand.y) * uPx / max(d, 0.05);
        vec4 e = texture(uProbe0, (w - uProbeMin) / uProbeSize); float near = smoothstep(0.12, 0.35, d) * (1.0 - smoothstep(0.7, 1.15, length(w - uEye)));
        vCol = (e.rgb * uLightScale * lampPower(w) + max(e.w, 0.0) * uEarthshine) * 0.09 * near * min(1.0, s * s) * (0.5 + 0.5 * sin(uTime * (0.5 + aRand.x) + aRand.y * 60.0));
        gl_Position = projectionMatrix * v; gl_PointSize = clamp(s, 1.0, 5.0);
      }`,
    fragmentShader: 'varying vec3 vCol; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; gl_FragColor = vec4(vCol * max(0.0, 1.0 - dot(q, q)), 1.0); }',
  });
  const mesh = new THREE.Points(g, m); mesh.frustumCulled = false; mesh.layers.set(GLASS_LAYER);
  return { mesh, update(camera, time, height, inside) { mesh.visible = inside; m.uniforms.uEye.value.copy(camera.position); m.uniforms.uTime.value = time; m.uniforms.uPx.value = height / (2 * Math.tan(camera.fov * Math.PI / 360)); } };
}
