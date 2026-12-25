// Cold white gas. It leaves a crack as fast, thin streaks, slows as it drags the cabin air along, and breaks into curls that
// spread over whatever they meet, get stirred by Dev and thin out from the edges. It is lit by the room it hangs in.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { lighting, POWER_GLSL, ZONES_GLSL } from '../render/materials.js';
import { GLASS_LAYER } from '../render/layers.js';

const V = (...a) => new THREE.Vector3(...a);
/** Swirling that neither gathers nor spreads the gas (the curl of three waves). */
export function swirl(p, t, out) {
  const a = 5.1, b = 9.7;
  out.x = Math.cos(p.y * a + t * 0.9) - Math.sin(p.z * a - t * 0.7) + 0.5 * (Math.cos(p.y * b - t * 1.7) - Math.sin(p.z * b + t));
  out.y = Math.cos(p.z * a + t * 0.8) - Math.sin(p.x * a + t * 0.6) + 0.5 * (Math.cos(p.z * b + t * 1.3) - Math.sin(p.x * b - t * 1.1));
  out.z = Math.cos(p.x * a - t * 0.7) - Math.sin(p.y * a + t) + 0.5 * (Math.cos(p.x * b + t * 1.5) - Math.sin(p.y * b - t * 1.2)); return out;
}
export class Vapour {
  /** walls: half the width of the room it is in, as [[min], [max]]. */
  constructor(noise, { count = 460, walls = [[-9, -0.97, -0.97], [9, 0.97, 0.97]], seed = 77 } = {}) {
    this.max = count; this.walls = walls; const L = lighting, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.place = at('aPlace', 4); this.look = at('aLook', 4); this.pull = at('aPull', 3); g.instanceCount = 0; this.lit = { value: V(0.02, 0.022, 0.025) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uNoise: { value: noise }, uLit: this.lit, uDepth: L.uDepth, uDepthOn: L.uDepthOn, uProbe0: L.uProbe0, uProbeMin: L.uProbeMin, uProbeSize: L.uProbeSize, uProbeOn: L.uProbeOn, uLightScale: L.uLightScale, uZoneN: L.uZoneN, uZoneMin: L.uZoneMin, uZoneMax: L.uZoneMax, uPowerOn: L.uPowerOn, uPower: L.uPower, uPool: L.uPool },
      vertexShader: `attribute vec4 aPlace, aLook; attribute vec3 aPull; uniform vec3 uProbeMin, uProbeSize, uLit; uniform float uLightScale, uProbeOn; uniform highp sampler3D uProbe0; varying vec2 vQ; varying vec4 vLook; varying vec4 vClip; varying vec3 vLight; varying float vDist, vLong; ${ZONES_GLSL} ${POWER_GLSL}
        void main() {
          vec4 p = viewMatrix * vec4(aPlace.xyz, 1.0); vec2 d = (viewMatrix * vec4(aPull, 0.0)).xy; float l = length(d), a = aLook.y * 6.2832; vec2 x = l > 1e-4 ? d / l : vec2(cos(a), sin(a));
          vLong = 1.0 + l; vQ = position.xy; p.xy += (x * position.x * vLong + vec2(-x.y, x.x) * position.y / sqrt(vLong)) * aPlace.w; // pulled out along its flight, and thinner for it
          vLook = aLook; vLook.x *= smoothstep(0.06, 0.45, -p.z); vDist = -p.z;
          vLight = uLit + (uProbeOn > 0.5 ? max(texture(uProbe0, (aPlace.xyz - uProbeMin) / uProbeSize).rgb, vec3(0.0)) * uLightScale * lampPower(aPlace.xyz) * 0.30 : vec3(0.0));
          gl_Position = projectionMatrix * p; vClip = gl_Position; }`,
      fragmentShader: `precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uDepth; uniform float uDepthOn; uniform mat4 projectionMatrix; varying vec2 vQ; varying vec4 vLook; varying vec4 vClip; varying vec3 vLight; varying float vDist, vLong;
        float puff(vec2 q) { // lumps inside lumps, bent by a slower noise, turning over as they age
          float s = vLook.y, t = vLook.z; vec3 w = texture(uNoise, vec3(q * 0.22 + s * 5.0, t * 0.05 + s)).rrr; w.y = texture(uNoise, vec3(q.yx * 0.22 + s * 9.0, t * 0.06)).r; vec2 b = q + (w.xy - 0.5) * 1.3; b.x *= mix(1.0, 0.55, clamp((vLong - 1.0) * 0.4, 0.0, 1.0));
          return texture(uNoise, vec3(b * 0.30 + s * 7.0, t * 0.09 + s)).r * 0.60 + texture(uNoise, vec3(b * 0.78 + s * 3.0, t * 0.16)).r * 0.30 + texture(uNoise, vec3(b * 1.9 + s * 11.0, t * 0.3)).r * 0.16; }
        void main() {
          float r = length(vQ); if (r > 1.0) discard; float a;
          if (vLook.w > 0.5) { a = vLook.x * smoothstep(1.0, 0.1, r); gl_FragColor = vec4(vLight * 5.0 * a, a * 0.6); return; } // a grain of ice, catching the light
          float worn = clamp(vLook.w * 2.0, 0.0, 1.0), n = puff(vQ), cut = mix(0.36, 0.60, worn); a = vLook.x * (1.0 - smoothstep(0.25, 1.0, r)) * smoothstep(cut, cut + 0.20, n); if (a < 0.002) discard;
          if (uDepthOn > 0.5) { float z = texture2D(uDepth, vClip.xy / vClip.w * 0.5 + 0.5).r * 2.0 - 1.0, far = projectionMatrix[3][2] / (z + projectionMatrix[2][2]); a *= smoothstep(0.0, 0.16, far - vDist); } // no hard edge where it meets a wall
          float side = puff(vQ + vec2(0.16, 0.24)); gl_FragColor = vec4(vLight * (0.62 + 2.6 * clamp(n - side, -0.12, 0.30) + 0.35 * (1.0 - a)) * a, a); }` }));
    this.mesh.frustumCulled = false; this.mesh.name = 'vapour'; this.mesh.layers.set(GLASS_LAYER); this.mesh.visible = false; this.rng = new RNG(seed); this.puffs = []; this.due = {}; this.time = 0; this.W = V(); this.D = V();
  }
  clear() { this.puffs.length = 0; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; }
  /** curl: how much the cabin air twists it; ice: a grain, not a puff; to: a place that draws it in. */
  add(p, v, from, to, life, alpha, drag, more) { if (this.puffs.length < this.max) this.puffs.push({ p, v, from, to, life, alpha, drag, curl: 0.35, t: 0, seed: this.rng.next(), ...more }); }
  any(s) { const R = this.rng; return V(R.range(-s, s), R.range(-s, s), R.range(-s, s)); }
  every(key, rate, dt, make) { let d = rate > 0 ? (this.due[key] ?? 0) + dt * rate : 0; while (d >= 1) { d--; make(); } this.due[key] = d; }
  /** Gas under pressure: at is the crack, k how hard it blows (0 to 1), size how big the crack is (1: the tank's). */
  blow(key, dt, at, dir, k, size = 1) {
    const R = this.rng, q = Math.sqrt(size);
    this.every(key, k * 74, dt, () => this.add(at.clone().add(this.any(0.010 * q)).addScaledVector(dir, R.range(0, 0.10) * q), dir.clone().add(this.any(0.085)).multiplyScalar(R.range(4.2, 6.0) * q), 0.022 * q, R.range(0.26, 0.46) * q, R.range(0.7, 1.35), 0.40, 2.5 / q, { curl: 0.9 }));
    this.every(`${key}core`, k * 34, dt, () => this.add(at.clone().add(this.any(0.004 * q)), dir.clone().add(this.any(0.03)).multiplyScalar(R.range(6.5, 8.5) * q), 0.012 * q, 0.075 * q, 0.16, 0.85, 1.0, { curl: 0 })); // the hard white core at the mouth
    this.every(`${key}ice`, k * 46, dt, () => this.add(at.clone(), dir.clone().add(this.any(0.20)).multiplyScalar(R.range(2.2, 6.5) * q), 0.0016, 0.0009, R.range(0.6, 1.6), 0.9, 1.5, { curl: 0.5, ice: true }));
  }
  /** Gas that only seeps: slow threads. */
  seep(key, dt, at, dir, k, size = 1) { const R = this.rng; this.every(key, k * 13, dt, () => this.add(at.clone().add(this.any(0.008)), dir.clone().add(this.any(0.4)).multiplyScalar(R.range(0.10, 0.26)), 0.010 * size, R.range(0.07, 0.15) * size, R.range(1.4, 2.8), 0.30, 0.8, { curl: 0.16 })); }
  /** crack, dir: where the jet leaves and which way; fire, warn, fog: 0 to 1; ring: where the fog rises from; him, his: where Dev is and how he moves. */
  update(dt, { crack, dir, fire = 0, warn = 0, fog = 0, idle = 0, ring, him, his } = {}) {
    const R = this.rng;
    if (crack) {
      this.blow('jet', dt, crack, dir, fire); this.seep('idle', dt, crack, dir, Math.max(idle, warn) * (1 - fire));
      this.every('warn', warn * 16, dt, () => this.add(crack.clone(), dir.clone().add(this.any(0.3)).multiplyScalar(R.range(0.6, 1.5)), 0.014, 0.16, R.range(0.5, 1.0), 0.40, 1.6, { curl: 0.5 }));
      this.every('fog', fog * 9, dt, () => { const a = R.range(0, 6.283), r = R.range(0.1, 0.75), side = R.next() < 0.6 ? 1 : -1; this.add(ring.clone().add(V(side * 0.1, Math.cos(a) * r, Math.sin(a) * r)), V(side * R.range(0.08, 0.34), R.range(-0.05, 0.05), R.range(-0.05, 0.05)), 0.28, R.range(0.7, 1.05), R.range(9, 14), 0.24, 0.05, { curl: 0.05 }); });
    }
    this.move(dt, him, his);
  }
  move(dt, him, his) {
    dt = Math.min(dt, 0.05); this.time += dt; let n = 0; const { W, D } = this, [lo, hi] = this.walls; this.puffs = this.puffs.filter((q) => (q.t += dt) < q.life && !(q.sink && q.p.distanceToSquared(q.sink) < 0.0012));
    for (const q of this.puffs) {
      const u = q.t / q.life, p = q.p, v = q.v, size = q.from + (q.to - q.from) * (1 - (1 - u) ** 2); v.multiplyScalar(Math.exp(-dt * q.drag));
      if (q.curl) v.addScaledVector(swirl(p, this.time, W), q.curl * dt * Math.min(1, u * 3) * 1.6);
      if (q.sink) { D.copy(q.sink).sub(p); const l = D.length(); v.addScaledVector(D, dt * q.draw / (l * Math.max(0.05, l * l))); v.clampLength(0, 5); }
      if (him && !q.ice) { D.copy(p).sub(him); const l = D.length(); if (l < 0.62 && l > 1e-3) { const k = 1 - l / 0.62; v.addScaledVector(D, dt * 2.6 * k / l).addScaledVector(his, Math.min(1, dt * 5 * k)); } } // he parts it, and drags some along
      p.addScaledVector(v, dt);
      for (const [k, i] of [['x', 0], ['y', 1], ['z', 2]]) if (p[k] < lo[i] || p[k] > hi[i]) { p[k] = p[k] < lo[i] ? lo[i] : hi[i]; const hard = Math.abs(v[k]); v[k] = 0; if (hard > 0.3) v.add(this.any(hard * 0.35)).setComponent(i, 0); } // it cannot go through a wall, so it spreads along it
      const speed = v.length(), long = q.ice ? Math.min(5, speed * 1.6) : q.sink ? Math.min(3.2, speed * 9) : Math.min(2.6, speed * 0.55 * (1 - u)); D.copy(v).multiplyScalar(speed > 1e-3 ? long / speed : 0); this.place.setXYZW(n, p.x, p.y, p.z, size); this.pull.setXYZ(n, D.x, D.y, D.z);
      this.look.setXYZW(n, q.alpha * Math.min(1, q.ice ? 1 : u * 9) * (q.ice ? (1 - u) * (0.35 + 0.65 * Math.sin(q.t * 31 + q.seed * 40) ** 2) : (1 - u) ** 0.9), q.seed, q.t, q.ice ? 1 : u * 0.5); n++;
    }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; this.place.needsUpdate = this.look.needsUpdate = this.pull.needsUpdate = true;
  }
}
