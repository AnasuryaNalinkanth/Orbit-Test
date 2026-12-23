// Cold white vapour: soft puffs that face the eye. A jet from the cracked tank, the puffs that warn of it, and the fog of chapter 6.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';

const N = 220, V = (...a) => new THREE.Vector3(...a);
export class Vapour {
  constructor(noise) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.look = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('aPlace', this.place); g.setAttribute('aLook', this.look); g.instanceCount = 0;
    this.lit = { value: V(0.02, 0.022, 0.025) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uNoise: { value: noise }, uLit: this.lit }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aPlace; attribute vec3 aLook; varying vec2 vQ; varying vec3 vLook; void main() { vec4 p = viewMatrix * vec4(aPlace.xyz, 1.0); float c = cos(aLook.y * 6.3), s = sin(aLook.y * 6.3); vQ = position.xy; p.xy += mat2(c, s, -s, c) * position.xy * aPlace.w; vLook = aLook; vLook.x *= smoothstep(0.10, 0.55, -p.z); gl_Position = projectionMatrix * p; }',
      fragmentShader: `precision highp sampler3D; uniform sampler3D uNoise; uniform vec3 uLit; varying vec2 vQ; varying vec3 vLook;
        void main() { float r = length(vQ); if (r > 1.0) discard; float n = texture(uNoise, vec3(vQ * 0.32 + vLook.y * 7.0, vLook.z * 0.10 + vLook.y)).r, m = texture(uNoise, vec3(vQ * 0.85 + vLook.y * 3.0, vLook.z * 0.2)).r;
          float a = vLook.x * (1.0 - smoothstep(0.15, 1.0, r)) * smoothstep(0.30, 0.72, n * 0.75 + m * 0.45); gl_FragColor = vec4(uLit * (0.72 + 0.5 * m) * a, a); }` }));
    this.mesh.frustumCulled = false; this.mesh.name = 'vapour'; this.rng = new RNG(77); this.puffs = []; this.due = [0, 0, 0];
  }
  clear() { this.puffs.length = 0; this.mesh.geometry.instanceCount = 0; }
  add(p, v, from, to, life, alpha, drag) { if (this.puffs.length < N) this.puffs.push({ p, v, from, to, life, alpha, drag, t: 0, seed: this.rng.next() }); }
  /** crack, dir: where the jet leaves and which way; fire, warn, fog: 0 to 1; ring: where the fog rises from. */
  update(dt, { crack, dir, fire = 0, warn = 0, fog = 0, ring }) {
    const R = this.rng, any = (s) => V(R.range(-s, s), R.range(-s, s), R.range(-s, s)), due = (i, rate, make) => { this.due[i] = rate ? this.due[i] + dt * rate : 0; while (this.due[i] >= 1) { this.due[i]--; make(); } };
    due(0, fire * 80, () => this.add(crack.clone().add(any(0.012)).addScaledVector(dir, R.range(0, 0.08)), dir.clone().add(any(0.10)).multiplyScalar(R.range(4.0, 5.4)), 0.035, 0.40, R.range(0.6, 0.95), 0.55, 2.3));
    due(1, warn * 16, () => this.add(crack.clone(), dir.clone().add(any(0.35)).multiplyScalar(R.range(0.3, 0.7)), 0.018, 0.15, R.range(0.5, 0.9), 0.35, 1.2));
    due(2, fog * 8, () => { const a = R.range(0, 6.283), r = R.range(0.1, 0.75), side = R.next() < 0.6 ? 1 : -1; this.add(ring.clone().add(V(side * 0.1, Math.cos(a) * r, Math.sin(a) * r)), V(side * R.range(0.08, 0.34), R.range(-0.05, 0.05), R.range(-0.05, 0.05)), 0.28, R.range(0.7, 1.05), R.range(9, 14), 0.26, 0.05); });
    let n = 0; this.puffs = this.puffs.filter((q) => (q.t += dt) < q.life);
    for (const q of this.puffs) { q.p.addScaledVector(q.v, dt); q.v.multiplyScalar(Math.exp(-dt * q.drag)); const u = q.t / q.life, size = q.from + (q.to - q.from) * Math.sqrt(u), y = Math.max(-0.95, Math.min(0.95, q.p.y)); q.p.y = y; this.place.setXYZW(n, q.p.x, y, q.p.z, size); this.look.setXYZ(n, q.alpha * Math.min(1, u * 8) * (1 - u) ** 1.3, q.seed, q.t); n++; }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; this.place.needsUpdate = this.look.needsUpdate = true;
  }
}
