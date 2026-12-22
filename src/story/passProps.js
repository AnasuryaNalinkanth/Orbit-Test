// What the first pass looks like from inside: the air glowing under the station, and a solar wing tearing off.
import * as THREE from 'three';

const V = (...a) => new THREE.Vector3(...a);
const GLOW = {
  vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  // thin air heated by the station: long streaks blown back from the nose (+x towards -x), brightest close to the metal
  fragmentShader: /* glsl */ `
    precision highp sampler3D; varying vec3 vW; uniform sampler3D uNoise; uniform float uTime, uHeat, uFlash;
    void main() {
      vec3 d = normalize(vW - cameraPosition), L = vec3(0.0); if (uHeat < 0.002 && uFlash < 0.002) discard;
      float under = smoothstep(0.35, -0.55, d.y), hug = exp(-pow(max(0.0, -d.y - 0.12) * 1.15, 2.0));
      for (int i = 0; i < 4; i++) { // four sheets of it, near to far
        float r = 1.6 + 1.7 * float(i); vec3 p = cameraPosition + d * r / max(0.25, length(d.yz));
        vec3 q = vec3(p.x * 0.030 + uTime * (1.5 - 0.22 * float(i)), p.y * 0.33 + float(i) * 0.37, p.z * 0.33);
        float n = texture(uNoise, q).r, m = texture(uNoise, q * vec3(1.9, 3.1, 3.1) + 0.4).r, s = smoothstep(0.46, 0.80, n * 0.62 + m * 0.50);
        L += mix(vec3(1.0, 0.10, 0.010), vec3(1.0, 0.46, 0.17), s * s) * (0.035 + 1.7 * s * s) * (0.55 - 0.1 * float(i)); }
      vec3 edge = vec3(1.0, 0.26, 0.15) * hug * 0.40; float nose = 0.55 + 0.45 * d.x;
      gl_FragColor = vec4((L * nose + edge) * under * uHeat * uHeat * 1.15 + vec3(1.0, 0.62, 0.34) * uFlash * under, 0.0); }`,
};

export function buildPass(burst, exterior, cu, mats) {
  const root = new THREE.Group(); root.name = 'first-pass'; root.visible = false; const noise = burst.clouds[0].m.material.uniforms.uNoise;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), new THREE.ShaderMaterial({ ...GLOW, uniforms: { uNoise: noise, uTime: { value: 0 }, uHeat: { value: 0 }, uFlash: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); glow.position.set(cu[0], cu[1], cu[2]); glow.frustumCulled = false; glow.renderOrder = 5; root.add(glow);

  // the wing itself: a copy of the lower port one, which is gone from the truss afterwards
  const real = exterior.wings[3], wing = new THREE.Group(), hot = new Map(); { const c = real.clone(true); c.position.set(0, 17, 0); c.rotation.set(0, 0, 0); c.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (!hot.has(m)) { const k = m.clone(); k.onBeforeCompile = m.onBeforeCompile; k.customProgramCacheKey = m.customProgramCacheKey; k.emissive = new THREE.Color(1.0, 0.16, 0.025); k.emissiveMap = null; k.emissiveIntensity = 0; k.userData = { ...m.userData, hot: m === mats.exterior?.solar || /solar/i.test(m.name) || m.map ? 0.012 : 0.8 }; hot.set(m, k); } o.material = hot.get(m); o.frustumCulled = false; }); wing.add(c); } wing.visible = false; root.add(wing);
  const fires = [[0, 15, 0, 5.2], [1.5, 4, 2.6, 4.0], [-1, -8, -2.4, 4.6], [0.5, -16, 1.5, 3.4]].map(([x, y, z, r], i) => { const m = burst.clouds[i].m.clone(); m.material = burst.clouds[i].m.material.clone(); m.material.uniforms.uNoise = noise; m.material.uniforms.uGrow.value = 0.35; m.material.uniforms.uGain.value = 2.2; m.position.set(x, y, z); m.scale.set(r, r * 1.5, r); m.frustumCulled = false; wing.add(m); return m; });
  // from the truss, down past the Cupola, and away behind
  const path = new THREE.CatmullRomCurve3([V(9, -10, -44), V(5, -19, -25), V(-2.2, -26, -7), V(-14, -32, 6), V(-55, -44, 24), V(-150, -70, 60)]), LONG = 6.2, spin = V(0.75, 0.30, 0.60).normalize(), q0 = new THREE.Quaternion();
  return {
    root, materials: [...hot.values()], real,
    /** heat, flash: 0 to 1. gone: seconds since the wing tore off, or null. */
    update(time, heat, flash, gone, eye) {
      const u = glow.material.uniforms; u.uTime.value = time; u.uHeat.value = heat; u.uFlash.value = flash; glow.visible = heat > 0.002 || flash > 0.002; wing.visible = gone !== null && gone < LONG; if (!wing.visible) return;
      wing.position.copy(path.getPoint(Math.min(1, (gone / LONG) ** 1.25))); wing.quaternion.copy(q0.setFromAxisAngle(spin, 0.5 + gone * 1.25)); wing.updateMatrixWorld(true); for (const m of hot.values()) m.emissiveIntensity = m.userData.hot * (0.6 + 1.3 * Math.min(1, gone / 2));
      for (const f of fires) f.worldToLocal(f.material.uniforms.uEyeL.value.copy(eye));
    },
    wingAt: () => wing.position,
  };
}
