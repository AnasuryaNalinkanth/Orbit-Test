// The parachutes, seen from outside: the one time the camera leaves his eyes. Script: CUTSCENES.md, "The parachutes".
// The pod itself never moves. The world is turned and moved round it: up is where the parachutes pull, the camera follows one path.
import * as THREE from 'three';

const V = (...a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const NOSE = V(13.5, 0, 0), SUN = V(0.42, 0.72, -0.55).normalize(), R = 8.5, ROPE = 24, GORES = 48, RINGS = 28;
/** Seconds into the shot, where the camera is and what it looks at, in metres from the pod's nose: right, up, towards us. */
const PATH = [[0, V(4.5, -7.5, 12), V(2.6, 0.5, 0)], [1.5, V(6.5, -24, 22), V(4.5, 1, 0)], [4.4, V(10, -7, 41), V(9, 13, 0)], [6.4, V(10, -3, 43), V(9, 12.5, 0)], [9, V(10, 8, 43), V(9, 12, 0)]];
const along = (k, u) => { let i = 0; while (i < PATH.length - 2 && u > PATH[i + 1][0]) i++; const [a, b] = [PATH[i], PATH[i + 1]], w = b[0] - a[0], t = clamp((u - a[0]) / w, 0, 1), slope = (j) => { const p = PATH[Math.max(0, j - 1)], q = PATH[Math.min(PATH.length - 1, j + 1)]; return q[k].clone().sub(p[k]).multiplyScalar(w / (q[0] - p[0])); }, m0 = i ? slope(i) : b[k].clone().sub(a[k]), m1 = slope(i + 1); const t2 = t * t, t3 = t2 * t; return a[k].clone().multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(m0, t3 - 2 * t2 + t).addScaledVector(b[k], -2 * t3 + 3 * t2).addScaledVector(m1, t3 - t2); };

const SHAPE = /* glsl */ `
  uniform float uOpen, uTime, uSeed; const float R = ${R.toFixed(1)}, ROPE = ${ROPE.toFixed(1)}, GORES = ${GORES.toFixed(1)};
  // a ring-sail canopy: gathered into a narrow tube at first, then a wide, shallow bowl with bulging panels
  vec3 canopy(float a, float v) { float o = uOpen, th = v * 1.5708, wide = mix(0.13, 1.0, o), tall = mix(1.15, 0.60, o), r = R * wide * mix(1.0 - 0.75 * v * v, pow(cos(th), 0.80), smoothstep(0.0, 0.5, o)) * (1.0 + 0.10 * (1.0 - v) * (1.0 - o));
    float bulge = abs(sin(a * GORES * 0.5)), flap = (1.0 - o) * 0.20 + 0.015; r *= 1.0 - 0.035 * (1.0 - bulge) * (1.0 + 2.0 * (1.0 - o)); r += R * flap * wide * (sin(a * 5.0 + uTime * 17.0 + uSeed) * 0.5 + sin(a * 11.0 - uTime * 26.0 + v * 9.0 + uSeed) * 0.3) * (1.0 - v);
    return vec3(cos(a) * r, ROPE + R * tall * sin(th) - 0.25 * bulge * (1.0 - v) * o, sin(a) * r); }`;

export function buildChutes(noise) {
  const root = new THREE.Group(), world = new THREE.Group(), U = { uNoise: { value: noise }, uTime: { value: 0 }, uDeck: { value: -400 }, uEye: { value: V() }, uWorld: { value: new THREE.Matrix3() }, uFar: { value: 45 }, uSun: { value: SUN } }; root.name = 'chute-shot'; root.visible = false; root.add(world); world.position.copy(NOSE);
  const SKY = /* glsl */ `precision highp sampler3D; varying vec3 vW; uniform sampler3D uNoise; uniform float uTime, uDeck, uFar; uniform vec3 uEye, uSun; uniform mat3 uWorld; const float DAY = 0.30;
    float puff(vec3 p) { return texture(uNoise, p * 0.0042).r * 0.60 + texture(uNoise, p * 0.0135 + 0.3).r * 0.28 + texture(uNoise, p * 0.047).r * 0.12; }
    float heap(vec2 q, float t) { float a = texture(uNoise, vec3(q * 0.0013, 0.21)).r, b = texture(uNoise, vec3(q * 0.0047, 0.63)).r, c = texture(uNoise, vec3(q * 0.0160, 0.37)).r, e = texture(uNoise, vec3(q * 0.052, 0.11)).r, near = exp(-t * 0.0011); return smoothstep(0.30, 0.72, a * 0.44 + b * 0.32 + mix(0.5, c, near) * 0.17 + mix(0.5, e, near * near) * 0.07); }
    vec3 sky(vec3 d) { float y = max(d.y, 0.0), s = max(dot(d, uSun), 0.0); vec3 c = mix(vec3(0.50, 0.64, 0.82), vec3(0.040, 0.115, 0.32), pow(y, 0.42)); return c + vec3(1.0, 0.84, 0.62) * (0.16 * pow(s, 9.0) + 0.5 * pow(s, 90.0) + 2.0 * pow(s, 1400.0) + 40.0 * smoothstep(0.99990, 0.99996, s)); }`;
  const cover = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w * 0.99999; }', ball = new THREE.SphereGeometry(20, 32, 24);
  // the sky, and the sunlit tops of the clouds far below
  const sky = new THREE.Mesh(ball, new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: cover, fragmentShader: `${SKY}
    void main() { vec3 d = normalize(uWorld * (vW - cameraPosition)), c = sky(d); float high = uEye.y - uDeck; const float TALL = 85.0;
      if (d.y < 0.0 && high > 0.0) { float t = max(0.0, high / max(-d.y, 0.0008)), stop = (high + 2.0 * TALL + 8.0) / max(-d.y, 0.0008), far = min(stop, 14000.0), hit = -1.0, top = 0.0; vec3 p;
        for (int i = 0; i < 56; i++) { p = uEye + d * t; top = uDeck - 2.0 * TALL * (1.0 - heap(p.xz, t)); float over = p.y - top; if (over < 0.4 + t * 0.0012) { hit = t; break; } t += max(0.8, over * 0.62 / (0.9 - d.y)); if (t > far) break; }
        if (hit < 0.0) hit = far; p = uEye + d * hit; float n = heap(p.xz, hit), m = heap(p.xz + uSun.xz * 24.0, hit), l = heap(p.xz + uSun.xz * 90.0, hit), lit = clamp(0.66 + (n - m) * 2.4 + (n - l) * 0.75 + (n - 0.5) * 0.45, 0.10, 1.3); vec3 k = mix(vec3(0.40, 0.48, 0.62), vec3(1.0, 0.95, 0.87), lit);
        c = mix(k, sky(vec3(d.x, 0.0, d.z)) * 1.12, 1.0 - exp(-hit * 0.00042)); }
      gl_FragColor = vec4(c * DAY, 1.0); }` })); sky.frustumCulled = false; sky.renderOrder = -10;
  // the cloud between us and the pod, once they reach it
  const veil = new THREE.Mesh(ball, new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, vertexShader: cover, fragmentShader: `${SKY}
    void main() { vec3 d = normalize(uWorld * (vW - cameraPosition)); float thick = 0.0; for (int i = 0; i < 12; i++) { vec3 p = uEye + d * uFar * (float(i) + 0.5) / 12.0; float n = texture(uNoise, vec3(p.x, p.y - uDeck, p.z) * 0.021).r * 0.65 + texture(uNoise, vec3(p.x, p.y - uDeck, p.z) * 0.085).r * 0.35; thick += smoothstep(-3.0, 13.0, uDeck - p.y + (n - 0.5) * 34.0) * (0.35 + 1.3 * n); }
      float a = 1.0 - exp(-thick * 0.75), deep = smoothstep(0.0, 26.0, uDeck - uEye.y); gl_FragColor = vec4(mix(vec3(0.93, 0.92, 0.90), vec3(0.58, 0.60, 0.63), deep) * DAY, a); }` })); veil.frustumCulled = false; veil.renderOrder = 60; root.add(sky, veil);

  // ---- three parachutes: cloth lit from both sides, and their lines
  const cloth = new THREE.BufferGeometry(), at = [], idx = [], N = GORES * 4; for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= N; i++) at.push(i / N * Math.PI * 2, j / RINGS * 0.985, 0); for (let j = 0; j < RINGS; j++) for (let i = 0; i < N; i++) { const p = j * (N + 1) + i; idx.push(p, p + 1, p + N + 1, p + 1, p + N + 2, p + N + 1); } cloth.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); cloth.setIndex(idx);
  const cords = new THREE.BufferGeometry(), ends = [], ci = []; for (let i = 0; i < GORES; i += 1) { const a = i / GORES * Math.PI * 2; for (const [s, e] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) ends.push(a, s, e); const o = i * 4; ci.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } cords.setAttribute('position', new THREE.Float32BufferAttribute(ends, 3)); cords.setIndex(ci);
  const chutes = [0, 1, 2].map((n) => { const g = new THREE.Group(), u = { ...U, uOpen: { value: 0 }, uSeed: { value: n * 2.1 }, uSunHere: { value: V() } };
    const sail = new THREE.Mesh(cloth, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `${SHAPE} varying vec3 vP, vN, vW; varying vec2 vA; void main() { float a = position.x, v = position.y; vec3 p = canopy(a, v), da = canopy(a + 0.008, v) - p, dv = canopy(a, min(v + 0.01, 0.995)) - canopy(a, v - 0.01); vP = p; vN = normalize(mat3(modelMatrix) * cross(dv, da)); vA = vec2(a, v); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vP, vN, vW; varying vec2 vA; uniform vec3 uSunHere; uniform float uOpen; void main() { float ring = vA.y * 13.0, slot = abs(fract(ring) - 0.5); if (uOpen > 0.45 && slot > 0.462 && ring > 0.6 && ring < 12.4 && vA.y > 0.12) discard; // the gaps between the rings
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float d = dot(n, uSunHere), seen = dot(n, v), same = d * seen; float seam = smoothstep(0.0, 0.10, abs(fract(vA.x * ${(GORES / Math.PI / 2).toFixed(5)}) - 0.5)); seam = min(1.0, 0.62 + 0.38 * smoothstep(0.5, 0.44, abs(fract(vA.x * ${(GORES / Math.PI / 2).toFixed(5)}) - 0.5)));
        vec3 dye = floor(mod(ring, 13.0)) == 3.0 || floor(mod(ring, 13.0)) == 4.0 || floor(mod(ring, 13.0)) == 8.0 ? vec3(0.90, 0.24, 0.05) : vec3(0.93, 0.91, 0.86);
        float front = same > 0.0 ? abs(d) : 0.0, through = same < 0.0 ? abs(d) : 0.0; vec3 c = dye * (front * vec3(1.0, 0.95, 0.87) * 1.15 + 0.26 * vec3(0.62, 0.76, 1.0)) + dye * dye * through * vec3(1.25, 1.02, 0.76) * 1.05; gl_FragColor = vec4(c * seam * 0.30, 1.0); }` }));
    const lines = new THREE.Mesh(cords, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `${SHAPE} void main() { vec3 end = canopy(position.x, 0.0), p = mix(vec3(0.0, 2.6, 0.0), end, position.z); vec4 a = projectionMatrix * modelViewMatrix * vec4(p, 1.0), b = projectionMatrix * modelViewMatrix * vec4(p + normalize(end - vec3(0.0, 2.6, 0.0)) * 0.4, 1.0); vec2 s = b.xy / b.w - a.xy / a.w; s = normalize(vec2(-s.y, s.x) + 1e-6); a.xy += s * position.y * max(0.0009 * a.w, 0.012); gl_Position = a; }`, fragmentShader: 'void main() { gl_FragColor = vec4(vec3(0.012), 1.0); }' }));
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.7, 10).translate(0, 1.3, 0), new THREE.MeshBasicMaterial({ color: 0x0b0b0c })); for (const m of [sail, lines, strap]) { m.frustumCulled = false; g.add(m); } world.add(g); return { g, u }; });

  // ---- what the fire did to the pod, and the one lit window
  const prof = [[14.0, 0.985], [14.25, 1.135], [14.85, 1.435], [15.55, 1.735], [16.05, 1.92], [16.25, 1.97], [16.38, 1.972]], soot = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r + 0.004, x)), 128).rotateZ(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp sampler3D; varying vec3 vP; uniform sampler3D uNoise; void main() { float a = atan(vP.z, vP.y), n = texture(uNoise, vec3(vP.x * 0.07, a * 1.3, 0.2)).r * 0.55 + texture(uNoise, vec3(vP.x * 0.16, a * 4.2, 0.7)).r * 0.45, up = smoothstep(14.0, 16.4, vP.x); gl_FragColor = vec4(vec3(0.010, 0.008, 0.006), clamp(smoothstep(0.62 - 0.52 * up, 0.86 - 0.40 * up, n), 0.0, 0.92)); }` }));
  const under = []; for (let i = 0; i <= 24; i++) { const s = i / 24; under.push(new THREE.Vector2(1.945 * s, 16.98 - 0.42 * s * s)); }
  const shield = new THREE.Mesh(new THREE.LatheGeometry(under, 128).rotateZ(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { ...U, uLight: { value: V() } }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp sampler3D; varying vec3 vP; uniform sampler3D uNoise; uniform vec3 uLight; void main() { float r = length(vP.yz), a = atan(vP.z, vP.y), n = texture(uNoise, vec3(vP.yz * 0.16, 0.3)).r, f = texture(uNoise, vec3(a * 5.0, r * 0.25, 0.6)).r; vec2 g = abs(fract(vP.yz / 0.36) - 0.5); float seam = smoothstep(0.485, 0.47, max(g.x, g.y)); vec3 c = mix(vec3(0.030, 0.024, 0.020), vec3(0.155, 0.105, 0.070), smoothstep(0.35, 0.75, n * 0.6 + f * 0.4)) * mix(0.45, 1.0, seam); float d = max(dot(normalize(vec3(0.75, vP.yz * 0.42)), uLight), 0.0); gl_FragColor = vec4(c * (0.55 + 1.6 * d) * 0.42, 1.0); }` })); root.add(shield);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.13, 40).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.82, 0.36) })); lamp.position.set(14.95, 0, -1.505); root.add(soot, lamp);

  const BASE = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(-1, 0, 0), V(0, 0, -1))), turn = new THREE.Quaternion(), look = new THREE.Matrix4(), UP = V(0, 1, 0);
  return {
    root, sun: V(), side: V(),
    /** u: seconds into the shot; opened: how open each parachute is, 0 to 1. Places the camera. */
    set(u, time, opened, cam) {
      const swing = 0.30 * Math.exp(-u / 5) * Math.sin(u * 1.15 + 0.5) + 0.10; world.quaternion.copy(BASE).multiply(turn.setFromEuler(new THREE.Euler(0.05 * Math.sin(u * 0.8), 0, swing))); world.updateMatrixWorld(true);
      U.uTime.value = time; U.uDeck.value = u < 5.6 ? -330 + 300 * ease(u / 6.6) : -330 + 300 * ease(5.6 / 6.6) + (u - 5.6) * (12 + 7.5 * (u - 5.6)); U.uWorld.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(world.quaternion)).transpose();
      const p = along(1, u), a = along(2, u); U.uEye.value.copy(p); U.uFar.value = p.distanceTo(V(0, 4, 0)); cam.position.copy(world.localToWorld(p.clone())); look.lookAt(p, a, UP); cam.quaternion.copy(world.quaternion).multiply(turn.setFromRotationMatrix(look)); cam.updateMatrixWorld(true); sky.position.copy(cam.position); veil.position.copy(cam.position);
      this.sun.copy(SUN).applyQuaternion(world.quaternion); this.side.copy(cam.position); shield.material.uniforms.uLight.value.copy(this.sun);
      const lean = 0.42 - 0.26 * ease(u / 5); chutes.forEach(({ g, u: q }, n) => { const o = opened[n], s = n * 2.094 + 0.4, out = 0.05 + 0.25 * o; g.quaternion.setFromEuler(new THREE.Euler(Math.sin(s) * out + 0.015 * Math.sin(time * 1.3 + n), 0, -lean - Math.cos(s) * out + 0.015 * Math.sin(time * 1.1 + 2 * n))); q.uOpen.value = o; q.uSunHere.value.copy(this.sun); });
    },
  };
}
