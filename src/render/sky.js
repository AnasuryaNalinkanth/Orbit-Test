// The sky in the inertial frame: the 9,096 stars of the Yale Bright Star Catalogue, a procedural
// background of fainter ones concentrated toward the galactic plane,
// the Milky Way with dust lanes, nebulae and galaxies, the Sun disc, the Moon
// (phase-correct), meteors on the night side and rare orbital-debris glints.
// The `inertial` group is rotated each frame by the ECI -> station-body rotation.

import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { DEEP_SKY } from '../scene/earthData.js';
import { setting } from '../sim/refraction.js';
import { SUN_ANGULAR_RADIUS, MOON_RADIUS_KM } from '../sim/orbit.js';
import { NOISE_GLSL } from './glsl.js';

const DEG = Math.PI / 180;
// J2000 equatorial -> galactic rotation (rows)
const EQ2GAL = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.4448296300, 0.7469822445],
  [-0.8676661490, -0.1980763734, 0.4559837762],
];
const galToEq = (g) => [0, 1, 2].map((k) => EQ2GAL[0][k] * g[0] + EQ2GAL[1][k] * g[1] + EQ2GAL[2][k] * g[2]);
const raDec = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];

/** B−V colour index -> linear RGB (via an approximate effective temperature). */
export function bvToRGB(bv) {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  // Planckian locus fit (Kang et al.-style piecewise approximation), normalised
  const t = T / 100;
  let r, g, b;
  r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305.04;
  const c = [r, g, b].map((v) => Math.pow(Math.min(255, Math.max(0, v)) / 255, 2.2));
  const m = Math.max(...c);
  return c.map((v) => v / m);
}

export function createSky({ noise, quality, stars: catalogue }) {
  const SKY_R = 800000; // km, inside the far plane
  const inertial = new THREE.Group();
  inertial.name = 'Inertial sky';
  const rng = new RNG(5150);

  // ---------------- stars
  const count = quality.starCount ?? 60000;
  const pos = [], col = [], mag = [];
  for (let i = 0; i < catalogue.length; i += 4) { pos.push(...raDec(catalogue[i], catalogue[i + 1])); col.push(...bvToRGB(catalogue[i + 3])); mag.push(catalogue[i + 2]); }
  const a = Math.pow(10, 0.6 * 6.5), // the catalogue is complete down to here
     b = Math.pow(10, 0.6 * 8.5);
  for (let i = 0; i < count; i++) {
    const m = Math.log10(a + rng.next() * (b - a)) / 0.6; // N(<m) ∝ 10^(0.6 m)
    // faint stars crowd toward the galactic plane
    let g;
    for (;;) {
      const z = rng.range(-1, 1), phi = rng.range(0, Math.PI * 2), r = Math.sqrt(1 - z * z);
      g = [r * Math.cos(phi), r * Math.sin(phi), z];
      const bl = Math.abs(Math.asin(z));
      const w = (1 + 3.5 * Math.exp(-bl / (12 * DEG)) * smooth((m - 4) / 4)) / 4.5;
      if (rng.next() < w) break;
    }
    pos.push(...galToEq(g));
    const bv = clamp(rng.gauss(0.65, 0.45), -0.3, 2.0);
    col.push(...bvToRGB(bv));
    mag.push(m);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v) => v * SKY_R * 0.98), 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sg.setAttribute('mag', new THREE.Float32BufferAttribute(mag, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 30.0 }, uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float mag; attribute vec3 color;
      uniform float uScale, uPixelRatio;
      varying vec3 vCol; varying float vSize;
      void main() {
        float flux = pow(10.0, -0.4 * mag);
        // energy-conserving PSF: brighter stars spread over more pixels
        float size = clamp(1.6 + 2.4 * log(1.0 + flux * 12.0), 1.6, 9.0) * uPixelRatio;
        vSize = size;
        vCol = color * flux * uScale * 2.6 / (size * size * 0.25 / (uPixelRatio * uPixelRatio));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vSize;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r2 = dot(d, d) * 4.0;
        float psf = exp(-r2 * 4.0);
        gl_FragColor = vec4(vCol * psf, 1.0);
      }
    `,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false; stars.renderOrder = -10;
  inertial.add(stars);

  // ---------------- Milky Way, nebulae, galaxies (procedural background)
  const dso = DEEP_SKY.map(([, ra, dec, size, kind]) => ({ d: raDec(ra, dec), size, kind }));
  const dsoUniform = dso.map((o) => new THREE.Vector4(o.d[0], o.d[1], o.d[2], Math.cos(o.size * DEG * 0.8)));
  const dsoKind = dso.map((o) => ({ irregular: 0, spiral: 1, emission: 2, globular: 3, dark: 4 }[o.kind]));
  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: noise },
      uEq2Gal: { value: new THREE.Matrix3().set(...EQ2GAL.flat()) },
      uIntensity: { value: 15 },
      uDso: { value: dsoUniform }, uDsoKind: { value: dsoKind },
    },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform mat3 uEq2Gal; uniform float uIntensity;
      uniform vec4 uDso[${dso.length}]; uniform int uDsoKind[${dso.length}];
      varying vec3 vDir;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 g = uEq2Gal * d;
        float b = asin(clamp(g.z, -1.0, 1.0));
        float l = atan(g.y, g.x);
        float fp = length(fwidth(d)) * 40.0;
        // stellar disc + bulge
        float disc = exp(-abs(b) / 0.11) * (0.35 + 0.55 * pow(0.5 + 0.5 * cos(l), 1.5));
        float bulge = exp(-sqrt(l * l / 0.10 + b * b / 0.016)) * 1.3;
        float clump = 0.25 + 1.5 * pow(clamp(fbmAA(d * 0.24, 7, 0.0) + 0.5, 0.0, 1.0), 1.6);
        float lanes = smoothstep(-0.12, 0.25, fbmAA(d * 0.33 + 0.7, 7, 0.0)) * exp(-pow(b / 0.075, 2.0));
        float mw = (disc + bulge) * clump * (1.0 - 0.85 * lanes);
        vec3 col = mw * mix(vec3(0.78, 0.82, 1.0), vec3(1.0, 0.86, 0.68), clamp(bulge * 1.5 + 0.2, 0.0, 1.0));
        // nebulae, galaxies, clusters
        for (int i = 0; i < ${dso.length}; i++) {
          float c = dot(d, uDso[i].xyz);
          if (c < uDso[i].w) continue;
          float r = acos(clamp(c, -1.0, 1.0)) / acos(uDso[i].w);
          float n = fbmAA(d * 1.1 + float(i) * 0.37, 5, 0.0) * 0.5 + 0.5;
          int k = uDsoKind[i];
          if (k == 0) col += vec3(0.85, 0.85, 0.95) * exp(-r * r * 5.0) * (0.4 + n) * 1.3;
          else if (k == 1) { vec3 ax = normalize(cross(uDso[i].xyz, vec3(0.3, 0.2, 0.93))); float e = dot(d - uDso[i].xyz * c, ax) / (1.0 - uDso[i].w); col += vec3(1.0, 0.92, 0.8) * exp(-(r * r * 3.0 + e * e * 30.0)) * 0.9; }
          else if (k == 2) col += vec3(1.0, 0.34, 0.42) * exp(-r * r * 3.5) * pow(n, 2.0) * 1.2 + vec3(0.4, 0.7, 0.9) * exp(-r * r * 12.0) * n * 0.4;
          else if (k == 3) col += vec3(1.0, 0.95, 0.8) * exp(-r * r * 10.0) * 0.8;
          else col *= mix(0.25, 1.0, smoothstep(0.3, 1.0, r));
        }
        // faint distant galaxies: tiny smudges in hashed cells
        vec3 cell = floor(d * 220.0);
        float h = hash(cell);
        if (h > 0.985) { vec3 c = (cell + 0.5) / 220.0; float dd = length(d - normalize(c)) * 220.0; col += vec3(0.9, 0.85, 0.8) * exp(-dd * dd * 30.0) * (h - 0.985) * 40.0; }
        gl_FragColor = vec4(col * 0.0016 * uIntensity + vec3(0.00019, 0.0002, 0.00022), 1.0); // unresolved starlight; it also keeps the film curve from cutting the Milky Way off at a hard edge;
      }
    `,
  });
  const bg = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 96, 48), bgMat);
  bg.frustumCulled = false; bg.renderOrder = -11;
  inertial.add(bg);

  // ---------------- Sun disc (body frame, positioned per frame)
  const sunMat = new THREE.ShaderMaterial({
    uniforms: { uRadiance: { value: 3000 }, uColor: { value: new THREE.Color(1, 1, 1) }, uSquash: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uRadiance, uSquash; uniform vec3 uColor; varying vec2 vUv;
      const float GLARE = 48.0; // the quad is this many times wider than the disc, to hold the glare
      void main() {
        vec2 q = vUv * GLARE; float r = length(q);
        // disc with limb darkening, plus a faint inner corona that the bloom spreads further
        float rd = length(vec2(q.x, q.y / uSquash)), mu = sqrt(max(1.0 - rd * rd * 1.5625, 0.0)); // flattened by the air when it sets
        float disc = rd < 0.8 ? (1.0 - 0.6 * (1.0 - mu)) : 0.0;
        // light scattered in the eye or lens: a steep glow, plus six soft spikes
        float ang = atan(q.y, q.x), edge = smoothstep(1.0, 0.55, length(vUv));
        float spike = pow(abs(cos(ang * 3.0 + 0.4)), 90.0) * exp(-r * 0.10) * 0.9;
        float corona = (0.012 / (1.0 + pow(r, 2.4)) + spike * 0.0022 / (1.0 + r * 0.35)) * edge;
        vec3 limb = mix(vec3(1.0, 0.75, 0.55), vec3(1.0), mu);
        gl_FragColor = vec4(uColor * limb * (disc * uRadiance + corona * uRadiance), 1.0);
      }
    `,
  });
  const sunSize = 2 * Math.tan(0.2666 * DEG) * SKY_R * 0.9 / 0.8;
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(sunSize * 48, sunSize * 48), sunMat);
  sun.frustumCulled = false; sun.renderOrder = -9;

  // ---------------- Moon
  const moonMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: null }, uHeight: { value: null }, uRot: { value: new THREE.Matrix3() }, uSunDir: { value: new THREE.Vector3() }, uE: { value: 20 }, uEarthshine: { value: 0.0 } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW; varying vec2 vUv; void main() { vN = normal; vW = (modelMatrix * vec4(position,1.0)).xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex, uHeight; uniform mat3 uRot; uniform vec3 uSunDir; uniform float uE, uEarthshine;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uTex, vUv);
        // slopes from the height map (19.9 km from black to white), so craters show along the day/night line
        vec3 n = normalize(vN), east = normalize(vec3(n.z, 0.0, -n.x) + 1e-5), north = cross(n, east);
        const vec2 T = vec2(1.0 / 1024.0, 1.0 / 512.0); float c = max(length(n.xz), 0.05);
        float dx = texture2D(uHeight, vUv + vec2(T.x, 0.0)).r - texture2D(uHeight, vUv - vec2(T.x, 0.0)).r, dy = texture2D(uHeight, vUv + vec2(0.0, T.y)).r - texture2D(uHeight, vUv - vec2(0.0, T.y)).r;
        vec3 N = uRot * normalize(n - (east * dx / c + north * dy) * (19.9 / 21.3) * 1.8); // the map smooths real slopes, hence 1.8
        vec3 V = normalize(-vW);
        float ci = max(dot(N, uSunDir), 0.0) * smoothstep(-0.02, 0.02, dot(uRot * n, uSunDir)), ce = max(dot(uRot * n, V), 1e-3);
        float ls = ci / (ci + ce); // Lommel–Seeliger: the Moon's flat-looking full phase
        vec3 alb = t.rgb * 0.55;
        vec3 col = alb * uE * ls * 0.6 + alb * uEarthshine * ce;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), moonMat);
  moon.frustumCulled = false; moon.renderOrder = -8; moon.matrixAutoUpdate = false;
  const POLE = raDec(270, 66.56), up = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), rot = new THREE.Matrix4(), squash = new THREE.Matrix4(), size = new THREE.Matrix4(), side = new THREE.Vector3();
  /** Lift a direction and give its squash as it sets through the air. */
  const sink = (dir, s, r, out) => { const e = Math.asin(clamp(dir.y, -1, 1)), k = setting(e, s, r); out.copy(dir); if (k.lift > 0) out.applyAxisAngle(side.crossVectors(dir, up).normalize(), k.lift); return k.squash; };

  // ---------------- meteors (short streaks seen against the night side)
  const meteorMat = new THREE.ShaderMaterial({
    uniforms: { uFade: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute float along; varying float vA; void main() { vA = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float uFade; varying float vA; void main() { gl_FragColor = vec4(vec3(0.9, 1.0, 0.85) * pow(vA, 3.0) * uFade * 3.0, 1.0); }`,
  });
  const meteorGeo = new THREE.BufferGeometry();
  meteorGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  meteorGeo.setAttribute('along', new THREE.Float32BufferAttribute([0, 1], 1));
  const meteor = new THREE.Line(meteorGeo, meteorMat);
  meteor.frustumCulled = false; meteor.visible = false; meteor.renderOrder = 3;
  let meteorState = null;

  // ---------------- orbital debris glints
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3), 3));
  const debrisMat = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, color: new THREE.Color(4, 4, 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const debris = new THREE.Points(debrisGeo, debrisMat);
  debris.frustumCulled = false; debris.visible = false;
  let debrisState = null;

  const group = new THREE.Group();
  group.add(inertial, sun, moon, meteor, debris);

  return {
    group, inertial, sun, moon,
    starMaterial: starMat, background: bgMat,
    setTextures(t) { moonMat.uniforms.uTex.value = t.moon; moonMat.uniforms.uHeight.value = t.moonHeight; },
    /**
     * eciToBody: quaternion; sunDir, moonDir: unit vectors in body frame;
     * moonDistKm; sunColor (THREE.Color); earthCenter (Vector3, km); dt; nightSide bool
     */
    update({ eciToBody, sunDir, sunVisible, sunColor, moonDir, moonDistKm, earthCenter, dt, sunE, earthshine }) {
      inertial.quaternion.copy(eciToBody);
      const r = earthCenter.length();
      sunMat.uniforms.uSquash.value = sink(sunDir, SUN_ANGULAR_RADIUS, r, sun.position); sun.position.multiplyScalar(SKY_R * 0.9);
      sun.lookAt(0, 0, 0);
      sunMat.uniforms.uColor.value.copy(sunColor);
      // in sunlight no camera, and hardly an eye, sees stars next to a bright station and Earth
      const night = 1 - 0.965 * sunVisible; starMat.uniforms.uScale.value = 30 * night; bgMat.uniforms.uIntensity.value = 15 * night * night;
      const D = 120000; // place the Moon closer but scale it to the true angular size
      const flat = sink(moonDir, MOON_RADIUS_KM / moonDistKm, r, moon.position); moon.position.multiplyScalar(D);
      // the near side faces the Earth's centre and north is the pole of its orbit: longitude 0 is +X, the pole +Y
      X.copy(earthCenter).addScaledVector(moonDir, -moonDistKm).normalize(); Y.set(...POLE).applyQuaternion(eciToBody).projectOnPlane(X).normalize(); Z.crossVectors(X, Y);
      rot.makeBasis(X, Y, Z); moonMat.uniforms.uRot.value.setFromMatrix4(rot);
      moon.matrix.makeTranslation(moon.position).multiply(squash.makeScale(1, flat, 1)).multiply(rot).multiply(size.makeScale(...Array(3).fill(MOON_RADIUS_KM * D / moonDistKm))); moon.matrixWorldNeedsUpdate = true;
      moonMat.uniforms.uSunDir.value.copy(sunDir);
      moonMat.uniforms.uE.value = sunE;
      moonMat.uniforms.uEarthshine.value = earthshine;
      // meteors: on average one every ~40 s when the ground below is dark
      if (!meteorState && !sunVisible && Math.random() < dt / 40) {
        const below = earthCenter.clone().normalize();
        const t1 = new THREE.Vector3().randomDirection().projectOnPlane(below).normalize();
        const off = new THREE.Vector3().randomDirection().projectOnPlane(below).multiplyScalar(300 + Math.random() * 600);
        const start = earthCenter.clone().add(below.clone().multiplyScalar(-(6371 + 95))).add(off);
        meteorState = { start, dir: t1, len: 30 + Math.random() * 60, life: 0, dur: 0.5 + Math.random() * 0.6 };
      }
      if (meteorState) {
        const m = meteorState; m.life += dt;
        const k = m.life / m.dur;
        const head = m.start.clone().addScaledVector(m.dir, m.len * k), tail = head.clone().addScaledVector(m.dir, -m.len * 0.35);
        const p = meteorGeo.attributes.position; p.setXYZ(0, tail.x, tail.y, tail.z); p.setXYZ(1, head.x, head.y, head.z); p.needsUpdate = true;
        meteorMat.uniforms.uFade.value = Math.sin(Math.min(1, k) * Math.PI);
        meteor.visible = true;
        if (k >= 1) { meteorState = null; meteor.visible = false; }
      }
      // debris: a tiny object crossing the field of view every few minutes
      if (!debrisState && Math.random() < dt / 150) {
        const p0 = new THREE.Vector3().randomDirection().multiplyScalar(20 + Math.random() * 40);
        debrisState = { p: p0, v: new THREE.Vector3().randomDirection().multiplyScalar(0.6 + Math.random() * 1.4), life: 0 };
      }
      if (debrisState) {
        const d = debrisState; d.life += dt; d.p.addScaledVector(d.v, dt);
        debrisGeo.attributes.position.setXYZ(0, d.p.x, d.p.y, d.p.z); debrisGeo.attributes.position.needsUpdate = true;
        debris.visible = sunVisible > 0.5; // only glints when sunlit
        debrisMat.opacity = 0.5 + 0.5 * Math.sin(d.life * 9.0); // tumbling
        if (d.life > 40) { debrisState = null; debris.visible = false; }
      }
    },
  };
}

function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function smooth(x) { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }
