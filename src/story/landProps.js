// What passes the pod's windows on the way down: burning air, cloud, and then real ground: forest, a river, a bay and its shore.
// The land is built once, out of sight, while he straps in.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';

const clamp = THREE.MathUtils.clamp, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HANG = 1.25; // under its parachutes the pod hangs from one shoulder, so he sits almost upright and the horizon lies nearly level in the window
export const LIE = new THREE.Matrix4().makeBasis(new THREE.Vector3(Math.sin(HANG), Math.cos(HANG), 0), new THREE.Vector3(-Math.cos(HANG), Math.sin(HANG), 0), new THREE.Vector3(0, 0, 1)); // the land's own axes (y up) in the pod's
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }, fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1 + 5, y * 2.1) * 0.26 + noise(x * 4.3, y * 4.3 + 9) * 0.14 + noise(x * 8.7 + 2, y * 8.7) * 0.10;
/** The river's middle at a given z, from the far hills into the bay. */
const river = (z) => 60 + 85 * Math.sin(z * 0.0062 + 0.6) + 30 * Math.sin(z * 0.017);
/** Height in metres; below 0 is water. He comes down at 0, 0 on the open ground above the shore. */
export function ground(x, z) {
  const d = Math.hypot(x, z), wob = 60 * (fbm(x * 0.008 + 3, z * 0.008) - 0.5), bay = Math.hypot((x - 40) / 1.55, z + 330) - 205 + wob, w = Math.abs(x - river(z)), far = z < -400 ? smooth(-400, -520, z) : 0;
  let h = 2.2 + 78 * smooth(0, 1, fbm(x * 0.0022 + 7, z * 0.0022 + 2)) * smooth(130, 900, d) + 5 * fbm(x * 0.012, z * 0.012) * smooth(20, 160, d) + 0.35 * fbm(x * 0.12, z * 0.12);
  h = Math.min(h, Math.max(-5, bay * 0.085 + 0.4 * (fbm(x * 0.05, z * 0.05) - 0.5))); if (far > 0) h = h * (1 - far) + far * Math.min(h, (w - 17 - 7 * noise(z * 0.02, 3)) * 0.16); return h;
}
const LIGHT = /* glsl */ `
  const float DAY = 0.17; // against the dim cabin, so that eyes set for the cabin can still see out
  uniform float uTime; uniform vec3 uHaze; const vec3 SKY = vec3(0.62, 0.68, 0.75), DIM = vec3(0.10, 0.115, 0.10);
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float f2(vec2 p) { return n2(p) * 0.5 + n2(p * 2.07 + 3.1) * 0.27 + n2(p * 4.3 + 1.7) * 0.15 + n2(p * 9.1) * 0.08; }
  vec3 sky(vec3 d) { float y = max(d.y, 0.0); return mix(uHaze, vec3(0.44, 0.48, 0.54), smoothstep(0.0, 0.5, y)) * (0.86 + 0.28 * f2(d.xz / (y + 0.18) * 1.3 + uTime * 0.004)); }
  vec3 air(vec3 c, float dist, float up) { float k = 1.0 - exp(-dist * 0.00052 * (1.0 + 0.6 * exp(-max(up, 0.0) * 0.03))); return mix(c, uHaze, k); }`;

/** One conifer: a trunk and drooping boughs in whorls, longer towards the foot. Tint: r = shade from trunk to tip, g = up the tree. */
function conifer(rng, whorls, around, bark = true) {
  const pos = [], nor = [], tint = [], idx = [], push = (p, n, t) => { pos.push(...p); nor.push(...n); tint.push(...t); return pos.length / 3 - 1; };
  if (bark) for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, b = (i + 1) / 7 * Math.PI * 2, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)], n = [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)], q = [push([A[0] * 0.022, -0.02, A[1] * 0.022], n, [0, 0, 1]), push([B[0] * 0.022, -0.02, B[1] * 0.022], n, [0, 0, 1]), push([0, 0.96, 0], n, [0, 1, 1])]; idx.push(q[0], q[2], q[1]); }
  for (let w = 0; w < whorls; w++) { const u = w / whorls, y = 0.10 + 0.88 * u ** 0.92, len = (0.205 * (1 - u) ** 0.82 + 0.012) * rng.range(0.82, 1.12), n = Math.max(4, Math.round(around * (1 - 0.45 * u)));
    for (let i = 0; i < n; i++) { const a = (i + rng.range(-0.3, 0.3)) / n * Math.PI * 2 + w * 1.9, L = len * rng.range(0.72, 1.15), c = Math.cos(a), s = Math.sin(a), droop = L * (0.42 - 0.35 * u), wide = L * 0.34, up = [c * 0.45, 0.85, s * 0.45], y0 = y + rng.range(-0.008, 0.008);
      const o = push([0, y0 + 0.012, 0], up, [0, y, 0]), m1 = push([c * L * 0.55 - s * wide, y0 - droop * 0.50, s * L * 0.55 + c * wide], [up[0] - s * 0.5, up[1], up[2] + c * 0.5], [0.6, y, 0]), m2 = push([c * L * 0.55 + s * wide, y0 - droop * 0.50, s * L * 0.55 - c * wide], [up[0] + s * 0.5, up[1], up[2] - c * 0.5], [0.6, y, 0]), ridge = push([c * L * 0.6, y0 - droop * 0.28, s * L * 0.6], up, [0.7, y, 0]), tip = push([c * L, y0 - droop, s * L], up, [1, y, 0]); idx.push(o, m1, ridge, o, ridge, m2, m1, tip, ridge, ridge, tip, m2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3)); g.setIndex(idx); return g;
}

export function buildLand(cloudNoise) {
  const root = new THREE.Group(), land = new THREE.Group(), U = { uTime: { value: 0 }, uHaze: { value: new THREE.Color(0.50, 0.545, 0.60) }, uNoise: { value: cloudNoise }, uHeat: { value: 0 }, uWhite: { value: 0 }, uCloud: { value: 0 }, uOpen: { value: 0 }, uFall: { value: 0 }, uTurn: { value: new THREE.Matrix3() }, uTilt: { value: new THREE.Vector2() } }; root.name = 'way-down'; root.visible = false; land.visible = false; root.add(land); let built = false;

  // ---- the air itself, on a sphere behind everything
  const air = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: /* glsl */ `precision highp sampler3D; varying vec3 vW; uniform sampler3D uNoise; uniform float uHeat, uWhite, uCloud, uOpen, uFall; uniform mat3 uTurn; uniform vec2 uTilt; ${LIGHT}
      void main() {
        vec3 d = normalize(vW - cameraPosition), c = vec3(0.0); float a = 0.0;
        if (uHeat > 0.002) { // the shield's own wake: threads of burning air torn off its rim and drawn past the glass towards the nose
          vec3 L = vec3(0.0); float dens = 0.0;
          for (int i = 0; i < 10; i++) { float t = 0.35 + 0.42 * float(i) * (1.0 + 0.07 * float(i)); vec3 p = cameraPosition + d * t; p.x += dot(p.yz, uTilt) * 0.35; float r = length(p.yz), th = atan(p.z, p.y), R = 1.42 + 0.33 * (p.x - 14.0);
            if (r < R) continue; float off = r - R, n = texture(uNoise, vec3(p.x * 0.05 + uTime * 1.55, th * 0.95, r * 0.34)).r, m = texture(uNoise, vec3(p.x * 0.11 + uTime * 3.1, th * 3.1, r * 0.9)).r, f = texture(uNoise, vec3(p.x * 0.20 + uTime * 5.3, th * 8.3, r * 2.0)).r;
            float s = smoothstep(0.42, 0.72, n * 0.45 + m * 0.36 + f * 0.24), hug = exp(-off * mix(1.5, 0.55, uWhite)); vec3 hot = mix(vec3(1.0, 0.16, 0.20), vec3(1.0, 0.36, 0.08), smoothstep(0.12, 0.6, uHeat)); hot = mix(hot, vec3(1.0, 0.80, 0.56), uWhite * (0.45 + 0.55 * s));
            L += hot * (0.10 + 2.4 * s * s + 0.9 * uWhite) * hug; dens += hug * (0.25 + s); }
          float k = uHeat * uHeat; c = L * mix(0.10, 1.25, k) * mix(1.0, 1.9, uWhite); a = clamp(uHeat * 1.5, 0.0, 1.0); }
        if (uCloud > 0.0 || uOpen > 0.0) { vec3 q = uTurn * d; vec3 g = q.y > -0.004 ? sky(q) : uHaze;
          float e = uCloud * 0.999; if (e > 0.0) { float fog = 0.0; for (int i = 0; i < 5; i++) { vec3 p = q * (2.0 + 5.0 * float(i)); p.y -= uFall; fog += texture(uNoise, p * vec3(0.022, 0.012, 0.022)).r; } fog /= 5.0; vec3 grey = vec3(0.47, 0.49, 0.52) * (0.55 + 0.95 * fog) * (0.90 + 0.16 * q.y); g = mix(g, grey, smoothstep(0.0, 0.55, e + (fog - 0.5) * 0.7 * (1.0 - e))); }
          float over = max(uCloud, uOpen); c = mix(c, g * DAY * (1.0 + 7.0 * uHeat), over); a = max(a, over); }
        gl_FragColor = vec4(c, a); }` })); air.frustumCulled = false; air.renderOrder = 5; root.add(air);

  const V3 = 'varying vec3 vP, vN; varying vec4 vT;', shade = (vertexShader, fragmentShader, o) => new THREE.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader: `${V3} ${LIGHT} uniform float uCloud; ${fragmentShader}`, ...o });
  // the land hides in the last of the cloud
  const END = 'float far = length(cameraPosition - vWorld); c = air(c, far, vP.y); c = mix(c, uHaze * 0.96, smoothstep(0.0, 0.8, uCloud)); gl_FragColor = vec4(c * DAY, 1.0);';

  function build() {
    if (built) return; built = true; const rng = new RNG(1212);
    // ---- the ground: fine near the pod, coarse far away
    { const N = 260, pos = [], idx = [], nor = [], tint = [], step = (i) => { const u = i / N * 2 - 1; return Math.sign(u) * (60 * Math.abs(u) + 1740 * Math.abs(u) ** 3.2); };
      const H = new Float32Array((N + 1) ** 2); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = ground(step(i), step(j));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = step(i), z = step(j), h = H[j * (N + 1) + i], a = Math.max(0, i - 1), b = Math.min(N, i + 1), c = Math.max(0, j - 1), d = Math.min(N, j + 1), hx = (H[j * (N + 1) + b] - H[j * (N + 1) + a]) / (step(b) - step(a)), hz = (H[d * (N + 1) + i] - H[c * (N + 1) + i]) / (step(d) - step(c)), l = Math.hypot(hx, 1, hz); pos.push(x, Math.max(h, 0), z); nor.push(-hx / l, 1 / l, -hz / l); tint.push(h, woods(x, z, h), 0, 0); }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = j * (N + 1) + i; idx.push(p, p + N + 1, p + 1, p + 1, p + N + 1, p + N + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(tint, 4)); g.setIndex(idx);
      const m = new THREE.Mesh(g, shade(`attribute vec4 aT; ${V3} varying vec3 vWorld; void main() { vP = position; vN = normal; vT = aT; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `varying vec3 vWorld; uniform mat3 uTurn;
        void main() { float h = vT.x, near = 1.0 - smoothstep(20.0, 160.0, length(cameraPosition - vWorld)); vec3 n = normalize(vN), v = normalize(uTurn * (cameraPosition - vWorld)); vec3 c; vec2 p = vP.xz; float big = f2(p * 0.018), mid = f2(p * 0.21), fine = f2(p * 2.3) * near + 0.5 * (1.0 - near);
          float edge = h + (mid - 0.5) * 0.5;
          if (edge < 0.0) { // water: the sky in it, broken by small waves, darker where the hills stand in it
            vec2 q = p * 0.35 + uTime * vec2(0.10, 0.16); float w1 = f2(q) - f2(q + vec2(0.09, 0.0)), w2 = f2(q * 1.7 + 9.0) - f2(q * 1.7 + vec2(9.0, 9.09)); n = normalize(vec3(w1 * 0.9, 1.0, w2 * 0.9)); float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0); vec3 r = reflect(-v, n); r.y = abs(r.y);
            c = mix(vec3(0.022, 0.040, 0.043), mix(vec3(0.10, 0.12, 0.115), sky(r), smoothstep(0.02, 0.16, r.y)), fr); c = mix(c, vec3(0.055, 0.075, 0.060), exp(h * 1.3) * 0.7); c += vec3(0.30, 0.32, 0.33) * smoothstep(0.50, 0.62, f2(p * 1.4 + uTime * 0.12)) * exp(h * 7.0) * 0.6;
          } else { vec3 grass = mix(vec3(0.060, 0.082, 0.026), vec3(0.150, 0.135, 0.052), smoothstep(0.35, 0.66, big * 0.6 + mid * 0.4)), stone = mix(vec3(0.13, 0.125, 0.115), vec3(0.27, 0.262, 0.245), fine), wood = vec3(0.022, 0.030, 0.014);
            c = mix(grass * (0.55 + 0.9 * fine), wood * (0.7 + 0.6 * mid), vT.y); float beach = 1.0 - smoothstep(0.35, 1.5, edge + (mid - 0.5)); c = mix(c, stone * (0.75 + 0.5 * mid), beach); c = mix(c, stone * 0.85, smoothstep(0.42, 0.70, 1.0 - n.y + (mid - 0.5) * 0.3)); c *= mix(0.42, 1.0, smoothstep(0.0, 0.35, edge)); // wet stones at the waterline
            c *= mix(DIM * 2.0, SKY, 0.5 + 0.5 * n.y) * 1.25; }
          ${END} }`)); m.frustumCulled = false; m.name = 'land-ground'; land.add(m); }

    // ---- trees: full ones close by, simple ones on the hills
    const TREE = (mat, kind) => shade(`attribute vec3 aTint; ${V3} varying vec3 vWorld; uniform float uTime; void main() { mat4 I = instanceMatrix; vec3 base = I[3].xyz; float tall = length(I[1].xyz), k = fract(base.x * 0.137 + base.z * 0.071); vec3 q = position; float bend = q.y * q.y * 0.020 * sin(uTime * 0.9 + base.x * 0.05 + k * 6.0); q.x += bend; q.y += aTint.r * 0.004 * sin(uTime * 2.3 + q.x * 40.0 + k * 9.0); vec4 l = I * vec4(q, 1.0); vP = vec3(base.x, l.y, base.z); vN = normalize(mat3(I) * normal); vT = vec4(aTint, k); vec4 w = modelMatrix * l; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      `varying vec3 vWorld; void main() { vec3 n = normalize(vN); float k = vT.w; vec3 leaf = mix(vec3(0.030, 0.056, 0.026), vec3(0.060, 0.078, 0.030), k); leaf = mix(leaf, vec3(0.105, 0.088, 0.030), step(0.93, k)); vec3 c = mix(leaf * (0.35 + 1.05 * vT.x) * (0.55 + 0.75 * vT.y), vec3(0.075, 0.060, 0.047), vT.z); c *= mix(DIM * 2.0, SKY, 0.5 + 0.5 * n.y) * 1.35; ${END} }`, { side: THREE.DoubleSide });
    const put = [[], [], [], []], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0); for (let t = 0; t < 62000; t++) { const a = rng.range(0, Math.PI * 2), r = 26 + 1500 * rng.next() ** 1.35, x = Math.cos(a) * r, z = Math.sin(a) * r, h = ground(x, z); if (h < 1.0 || rng.next() > woods(x, z, h)) continue; const tall = rng.range(9, 23) * (0.75 + 0.5 * noise(x * 0.02, z * 0.02)), wide = tall * rng.range(0.80, 1.15); Q.setFromAxisAngle(UP, rng.range(0, 6.28)); M.compose(new THREE.Vector3(x, h - 0.15, z), Q, new THREE.Vector3(wide, tall, wide)); put[r < 170 ? (t % 2) : 2 + (t % 2)].push(M.clone()); }
    [[20, 11], [24, 10], [7, 6], [8, 6]].forEach(([w, n], i) => { const list = put[i], mesh = new THREE.InstancedMesh(conifer(rng, w, n), TREE(), Math.max(1, list.length)); list.forEach((m, k) => mesh.setMatrixAt(k, m)); mesh.count = list.length; mesh.frustumCulled = false; mesh.name = `land-trees-${i}`; land.add(mesh); });

    // ---- grass and stones round the landing place
    { const pos = [], tint = [], nor = [], idx = []; for (let b = 0; b < 9; b++) { const a = b * 2.4, l = 0.6 + 0.4 * hash(b, 1), c = Math.cos(a), s = Math.sin(a), o = pos.length / 3, r = 0.06 * hash(b, 4); pos.push(c * r - s * 0.007, 0, s * r + c * 0.007, c * r + s * 0.007, 0, s * r - c * 0.007, c * (r + 0.10 * l), 0.62 * l, s * (r + 0.10 * l), c * (r + 0.32 * l), l * 0.92, s * (r + 0.32 * l)); for (const t of [0, 0, 0.6, 1]) { tint.push(t, b / 9, 0); nor.push(c * 0.4, 0.9, s * 0.4); } idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3)); g.setIndex(idx); const list = []; for (let t = 0; t < 26000; t++) { const a = rng.range(0, 6.283), r = 1.6 + 58 * rng.next() ** 0.75, x = Math.cos(a) * r, z = Math.sin(a) * r, h = ground(x, z); if (h < 0.9 || noise(x * 0.35, z * 0.35) < 0.30) continue; const l = rng.range(0.22, 0.62); Q.setFromAxisAngle(UP, a * 7); list.push(M.compose(new THREE.Vector3(x, h, z), Q, new THREE.Vector3(l * 1.2, l, l * 1.2)).clone()); }
      const mesh = new THREE.InstancedMesh(g, shade(`attribute vec3 aTint; ${V3} varying vec3 vWorld; uniform float uTime; void main() { vec3 base = instanceMatrix[3].xyz, q = position; float g = sin(uTime * 1.7 + base.x * 0.35 + base.z * 0.2) + 0.5 * sin(uTime * 3.9 + base.x * 1.3); q.xz += aTint.x * aTint.x * 0.10 * g; vec4 l = instanceMatrix * vec4(q, 1.0); vP = l.xyz; vN = normal; vT = vec4(aTint, fract(base.x * 1.37)); vec4 w = modelMatrix * l; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `varying vec3 vWorld; void main() { vec3 c = mix(vec3(0.070, 0.098, 0.030), vec3(0.230, 0.200, 0.085), clamp(vT.x * 0.7 + vT.w * 0.45, 0.0, 1.0)) * (0.35 + 0.95 * vT.x) * SKY * 1.2; ${END} }`, { side: THREE.DoubleSide }), list.length); list.forEach((m, k) => mesh.setMatrixAt(k, m)); mesh.frustumCulled = false; mesh.name = 'land-grass'; land.add(mesh);
      const sg = new THREE.IcosahedronGeometry(1, 3), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(sp, i), k = 0.72 + 0.5 * noise(v.x * 1.6 + 4 + v.z, v.y * 1.6 + v.z * 1.3 + 7); sp.setXYZ(i, v.x * k, v.y * k * 0.62, v.z * k * 0.85); } sg.computeVertexNormals(); const rocks = []; for (let t = 0; t < 5000; t++) { const x = rng.range(-120, 160), z = rng.range(-150, 30), h = ground(x, z), near = Math.hypot(x, z); if (near < 5 || h < -0.4 || h > 1.6 && rng.next() > 0.05) continue; const s = 0.10 + 0.9 * rng.next() ** 5; Q.setFromEuler(new THREE.Euler(rng.range(-0.3, 0.3), rng.range(0, 6), rng.range(-0.3, 0.3))); rocks.push(M.compose(new THREE.Vector3(x, h + s * 0.15, z), Q, new THREE.Vector3(s, s, s)).clone()); }
      const rm = new THREE.InstancedMesh(sg, shade(`${V3} varying vec3 vWorld; void main() { vec4 l = instanceMatrix * vec4(position, 1.0); vP = l.xyz; vN = normalize(mat3(instanceMatrix) * normal); vT = vec4(position, fract(instanceMatrix[3].x * 3.1)); vec4 w = modelMatrix * l; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `varying vec3 vWorld; void main() { float g = f2(vT.xy * 5.0 + vT.z * 4.0 + vT.w * 9.0); vec3 n = normalize(vN), c = mix(vec3(0.15, 0.145, 0.135), vec3(0.34, 0.33, 0.31), g); c = mix(c, vec3(0.10, 0.115, 0.045), smoothstep(0.55, 0.9, n.y) * smoothstep(0.45, 0.62, g) * 0.8); c *= mix(0.45, 1.0, smoothstep(0.1, 0.7, vP.y)) * mix(DIM * 2.0, SKY, 0.5 + 0.5 * n.y) * 1.2; ${END} }`), rocks.length); rocks.forEach((m, k) => rm.setMatrixAt(k, m)); rm.frustumCulled = false; rm.name = 'land-rocks'; land.add(rm); }
  }
  const R = new THREE.Matrix4(), Y = new THREE.Matrix4(), tilt = new THREE.Quaternion();
  return {
    root, land, air, build, uniforms: U,
    /** height: metres of the window above the ground; turn: which way the pod faces; lean: the swing under the parachutes, in radians, about its two level axes. */
    set({ time, heat, white, cloud, open, fall, height, turn, lean, tip }) {
      U.uTime.value = time; U.uHeat.value = heat; U.uWhite.value = white; U.uCloud.value = cloud; U.uOpen.value = open; U.uFall.value = fall; U.uTilt.value.set(...tip); land.visible = built && open > 0.01 && cloud < 0.995; root.visible = heat > 0.002 || cloud > 0 || open > 0;
      tilt.setFromEuler(new THREE.Euler(lean[0], 0, lean[1])); R.copy(LIE).multiply(new THREE.Matrix4().makeRotationFromQuaternion(tilt)).multiply(Y.makeRotationY(turn)); U.uTurn.value.setFromMatrix4(R).transpose(); land.matrixAutoUpdate = false; land.matrix.copy(R).setPosition(0, 0, 0); const at = new THREE.Vector3(0, -height - ground(0, 0), 0).applyMatrix4(land.matrix); land.matrix.setPosition(14.95 + at.x, at.y, at.z); land.matrixWorldNeedsUpdate = true; air.position.set(14.95, 0, 0);
    },
  };
}
/** How thickly trees stand here, 0 to 1. */
export function woods(x, z, h) { const d = Math.hypot(x, z); return smooth(0.42, 0.56, fbm(x * 0.006 + 1, z * 0.006 + 4) + 0.12 * smooth(150, 500, d)) * smooth(24, 70, d) * smooth(1.2, 3.0, h) * (x < 30 && x > -34 && z < 0 && z > -140 ? 0.06 : 1); }
