// Procedural Earth: surface (albedo + shader detail, relief, ocean glint, night
// lights, cloud shadows, aerial perspective), cloud shell, and atmosphere shell
// with the limb and night-side airglow. All shading happens in the Earth's
// object frame (ECEF, km) with the camera and Sun transformed in per frame.

import * as THREE from 'three';
import { NOISE_GLSL, ATMOSPHERE_GLSL, EQUIRECT_GLSL } from './glsl.js';

export const EARTH_R = 6371.0;
export const CLOUD_R = 6377.0;
export const ATMO_R = 6451.0;

export function createEarth({ textures, noise, quality }) {
  const shared = {
    uNoise: { value: noise },
    uAlbedo: { value: textures.earthAlbedo },
    uAux: { value: textures.earthAux },
    uClouds: { value: textures.earthClouds },
    uCamObj: { value: new THREE.Vector3() },
    uSunObj: { value: new THREE.Vector3(1, 0, 0) },
    uSunE: { value: new THREE.Vector3(20, 20, 20) },
    uTime: { value: 0 },
    uCloudRot: { value: 0 },
    uCityLight: { value: 0.11 },
    uFlash: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uSteps: { value: quality.atmoSteps ?? 10 },
  };

  const common = /* glsl */ `
    ${NOISE_GLSL}
    ${ATMOSPHERE_GLSL}
    ${EQUIRECT_GLSL}
    uniform sampler2D uAlbedo, uAux, uClouds;
    uniform vec3 uCamObj, uSunObj, uSunE;
    uniform float uTime, uCloudRot, uCityLight;
    uniform int uSteps;
    uniform vec4 uFlash[4];
    // zonal cloud drift: trade-wind easterlies in the tropics, westerlies at mid-latitudes
    vec3 cloudFlow(vec3 n) {
      float lat = asin(clamp(n.z, -1.0, 1.0));
      float w = uCloudRot * (cos(lat * 3.0) * -0.6 + 1.0 * smoothstep(0.35, 0.9, abs(lat)));
      float c = cos(w), s = sin(w);
      return vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
    }
    // domain warp at texel scale hides the bilinear staircase of magnified masks
    vec3 texelWarp(vec3 n, float amp) {
      vec3 q = n * 5.0; // ~2 texels per noise cell (64-cell volume)
      return normalize(n + vec3(vnoise(q), vnoise(q + 17.1), vnoise(q + 33.7)) * amp * 0.5
                         + vec3(vnoise(q * 3.1 + 5.0), vnoise(q * 3.1 + 9.0), vnoise(q * 3.1 + 2.0)) * amp * 0.22);
    }
    float cloudDensity(vec3 n, float footprint) {
      vec3 f = cloudFlow(n);
      float cov = sampleEquirect(uClouds, texelWarp(f, 0.0035)).r;
      vec3 q = f * ${EARTH_R.toFixed(1)} / 90.0;
      float d = fbmAA(q + vec3(uTime * 0.0006), 6, footprint / 90.0 * 64.0);
      float edge = 1.0 - abs(cov * 2.0 - 1.0);           // erode only around the edges of cloud masses
      float dens = cov + d * (0.28 + 0.45 * edge) - 0.05;
      return clamp(smoothstep(0.08, 0.75, dens) * 1.08, 0.0, 1.0);
    }
  `;

  // ---------------------------------------------------------------- surface
  const surfaceMat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      void main() { vObj = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      ${common}
      varying vec3 vObj;
      float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI_A * d * d); }
      void main() {
        vec3 P = vObj; vec3 N = normalize(P);
        vec3 V = normalize(uCamObj - P);
        vec3 L = uSunObj;
        float fp = length(fwidth(P)); // km per pixel
        vec3 Nw0 = texelWarp(N, 0.0028);
        vec4 aux = sampleEquirect(uAux, Nw0);
        vec3 alb = sampleEquirect(uAlbedo, Nw0).rgb;
        float elev = aux.r, ice = aux.a;

        // tangent frame for relief
        vec3 east = normalize(cross(vec3(0.0, 0.0, 1.0), N) + vec3(1e-5, 0.0, 0.0));
        vec3 north = cross(N, east);
        // sub-texel terrain detail (km-scale): albedo variation + bump
        vec3 q = P / 160.0;
        float d1 = fbmAA(q, 7, fp / 160.0 * 64.0);
        float d2 = fbmAA(q * 7.3 + 3.1, 5, fp / 22.0 * 64.0);
        // coastline below texel scale: perturb the (smooth) mask with noise and re-threshold
        float cw = max(fp / 9.8, 0.04);
        float water = smoothstep(0.5 - cw, 0.5 + cw, aux.g + (d1 * 0.7 + d2 * 0.45) * 0.42 * (1.0 - abs(aux.g * 2.0 - 1.0)));
        float land = 1.0 - water;
        vec3 seaAlb = vec3(0.012, 0.035, 0.07);
        float tw = smoothstep(0.3, 0.7, aux.g);
        vec3 landAlb = mix(alb, vec3(0.13, 0.12, 0.09), tw);
        vec3 oceanAlb = mix(seaAlb, alb, tw);
        alb = mix(landAlb, oceanAlb, water);
        alb *= mix(1.0, 1.0 + 0.32 * d1 + 0.16 * d2, land * (1.0 - ice * 0.6));
        alb = mix(alb, alb * vec3(1.06, 0.98, 0.9), land * clamp(d2 * 2.0, 0.0, 1.0) * 0.4);
        // relief from the elevation map
        float texel = 2.0 * PI_A * R_PLANET / float(textureSize(uAux, 0).x);
        float he = sampleEquirect(uAux, normalize(N + east * texel / R_PLANET)).r;
        float hn = sampleEquirect(uAux, normalize(N + north * texel / R_PLANET)).r;
        float relief = 9.0 * land; // km of relief per unit elevation, exaggerated for orbital legibility
        vec3 Nr = normalize(N - (east * (he - elev) + north * (hn - elev)) * relief / texel * 2.5);
        // detail bump from noise
        float e1 = fbmAA(q + east * 0.02, 7, fp / 160.0 * 64.0), n1 = fbmAA(q + north * 0.02, 7, fp / 160.0 * 64.0);
        Nr = normalize(Nr - (east * (e1 - d1) + north * (n1 - d1)) * 1.6 * land * (0.4 + elev));

        vec3 Tsun = sunTransmittance(P * (1.0 + 0.3 / R_PLANET), L);
        float NoL = dot(Nr, L);
        // cloud shadows: density at the point where the sun ray crosses the cloud deck
        float mu = max(dot(N, L), 0.08);
        float cs = cloudDensity(normalize(N + L * (6.0 / R_PLANET) / mu), fp);
        float shadow = 1.0 - 0.8 * cs;
        vec3 E = uSunE * Tsun * shadow;

        vec3 col;
        // diffuse land/ice with a soft wrap so relief reads at low sun
        float diff = max(NoL, 0.0);
        vec3 skyAmb = uSunE * vec3(0.012, 0.022, 0.045) * smoothstep(-0.2, 0.25, dot(N, L));
        col = alb * (E * diff / PI_A + skyAmb);
        // ocean: GGX glint with wind-roughened normals + Fresnel sky reflection
        if (water > 0.01) {
          vec3 wq = P / 2.5 + vec3(uTime * 0.002, 0.0, uTime * 0.0013);
          vec3 Nw = normalize(N + (east * vnoise(wq) + north * vnoise(wq + 11.3)) * 0.06);
          vec3 H = normalize(L + V);
          float NoH = max(dot(Nw, H), 0.0), NoV = max(dot(Nw, V), 1e-3), NoLw = max(dot(Nw, L), 0.0);
          float a = 0.09; // GGX alpha: broad glint as seen from orbit
          float F = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
          float Vis = 0.5 / max(NoLw * sqrt(NoV * NoV * (1.0 - a * a) + a * a) + NoV * sqrt(NoLw * NoLw * (1.0 - a * a) + a * a), 1e-4);
          col += water * E * D_GGX(NoH, a) * F * Vis * NoLw;
          float Fv = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
          col += water * Fv * uSunE * vec3(0.02, 0.04, 0.08) * smoothstep(-0.1, 0.3, dot(N, L));
        }
        // night lights, dimmed and blurred by cloud cover
        float night = smoothstep(0.08, -0.12, dot(N, L));
        float lights = pow(aux.b, 1.3);
        float cl = cloudDensity(N, fp);
        float cluster = 0.55 + 0.9 * clamp(fbmAA(P / 4.0, 4, fp / 4.0 * 64.0) + 0.5, 0.0, 1.0);
        vec3 lightCol = mix(vec3(1.0, 0.58, 0.24), vec3(0.95, 0.88, 0.75), clamp(d2 + 0.5, 0.0, 1.0));
        col += lightCol * lights * cluster * uCityLight * night * (1.0 - 0.75 * cl) * land;

        // aerial perspective from the camera through the atmosphere
        vec3 rd = normalize(P - uCamObj);
        float tSurf = length(P - uCamObj);
        float tEnter = max(raySphere(uCamObj, rd, R_ATMO).x, 0.0);
        vec3 tr;
        vec3 ins = atmosphere(uCamObj, rd, tEnter, tSurf, L, uSunE, uSteps, tr);
        col = col * tr + ins;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------- clouds
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: surfaceMat.vertexShader,
    fragmentShader: /* glsl */ `
      ${common}
      varying vec3 vObj;
      void main() {
        vec3 P = vObj; vec3 N = normalize(P);
        vec3 L = uSunObj;
        float fp = length(fwidth(P));
        float dens = cloudDensity(N, fp);
        if (dens < 0.004) discard;
        // self-shadowing: density a few km toward the sun
        float mu = max(dot(N, L), 0.05);
        float toward = cloudDensity(normalize(N + L * (10.0 / R_PLANET) / mu), fp);
        float selfShadow = 1.0 - 0.45 * toward * (1.0 - dens * 0.4);
        vec3 Tsun = sunTransmittance(P, L);
        float NoL = dot(N, L);
        float wrap = clamp((NoL + 0.15) / 1.15, 0.0, 1.0);
        vec3 V = normalize(uCamObj - P);
        float silver = pow(max(dot(-V, L), 0.0), 8.0) * 0.6; // forward scattering at thin edges
        float alb = mix(0.78, 0.98, dens);
        vec3 col = uSunE * Tsun * (alb * wrap / PI_A * selfShadow + silver * (1.0 - dens) * 0.2);
        col += uSunE * vec3(0.010, 0.016, 0.03) * smoothstep(-0.2, 0.3, NoL) * dens; // skylight
        // lightning inside storm clouds on the night side
        for (int i = 0; i < 4; i++) {
          if (uFlash[i].w <= 0.0) continue;
          float dd = distance(N, uFlash[i].xyz) * R_PLANET;
          col += vec3(0.75, 0.82, 1.0) * uFlash[i].w * exp(-dd * dd / 900.0) * dens;
        }
        vec3 rd = normalize(P - uCamObj);
        float t = length(P - uCamObj);
        float tEnter = max(raySphere(uCamObj, rd, R_ATMO).x, 0.0);
        vec3 tr;
        vec3 ins = atmosphere(uCamObj, rd, tEnter, t, L, uSunE, max(uSteps / 2, 4), tr);
        col = col * tr + ins * 0.5;
        gl_FragColor = vec4(col, dens * 0.96);
      }
    `,
  });

  // ---------------------------------------------------------------- atmosphere limb
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: surfaceMat.vertexShader,
    fragmentShader: /* glsl */ `
      ${common}
      varying vec3 vObj;
      void main() {
        vec3 rd = normalize(vObj - uCamObj);
        vec2 g = raySphere(uCamObj, rd, R_PLANET);
        if (g.x > 0.0) discard; // ground pixels carry their own aerial perspective
        vec2 a = raySphere(uCamObj, rd, R_ATMO);
        float t0 = max(a.x, 0.0), t1 = a.y;
        if (t1 <= t0) discard;
        vec3 tr;
        vec3 col = atmosphere(uCamObj, rd, t0, t1, uSunObj, uSunE, uSteps + 6, tr);
        // green oxygen airglow (~95 km) seen edge-on along the night limb
        float tca = -dot(uCamObj, rd);
        vec3 tp = uCamObj + rd * tca;
        float ht = length(tp) - R_PLANET;
        float nightT = smoothstep(0.1, -0.25, dot(normalize(tp), uSunObj));
        col += vec3(0.18, 0.85, 0.32) * 0.0022 * exp(-pow((ht - 95.0) / 6.0, 2.0)) * nightT * length(uSunE);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const seg = quality.earthSegments ?? 384;
  const surface = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, seg, seg / 2), surfaceMat);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(CLOUD_R, seg, seg / 2), cloudMat);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(ATMO_R, 192, 96), atmoMat);
  surface.renderOrder = 0; clouds.renderOrder = 1; atmo.renderOrder = 2;
  for (const m of [surface, clouds, atmo]) m.frustumCulled = false;
  const group = new THREE.Group();
  group.add(surface, clouds, atmo);
  group.name = 'Earth';

  const inv = new THREE.Matrix4();
  const flashes = [];
  return {
    group, uniforms: shared,
    /**
     * @param earthPos  Earth centre in the space scene (km)
     * @param earthQuat ECEF -> scene rotation
     * @param sunDir    unit vector in the scene frame
     */
    update(earthPos, earthQuat, sunDir, sunE, time, cloudRot, dt) {
      group.position.copy(earthPos);
      group.quaternion.copy(earthQuat);
      group.updateMatrixWorld(true);
      inv.copy(group.matrixWorld).invert();
      shared.uCamObj.value.set(0, 0, 0).applyMatrix4(inv);
      shared.uSunObj.value.copy(sunDir).applyQuaternion(earthQuat.clone().invert()).normalize();
      shared.uSunE.value.copy(sunE);
      shared.uTime.value = time;
      shared.uCloudRot.value = cloudRot;
      // occasional lightning on the night side near the sub-station point
      for (const f of flashes) f.life -= dt;
      while (flashes.length && flashes[0].life <= 0) flashes.shift();
      if (Math.random() < dt * 0.6 && flashes.length < 4) {
        const below = shared.uCamObj.value.clone().normalize();
        if (below.dot(shared.uSunObj.value) < -0.1) {
          const t = new THREE.Vector3().randomDirection().multiplyScalar(0.12);
          flashes.push({ dir: below.add(t).normalize(), life: 0.12 + Math.random() * 0.25, peak: 0.6 + Math.random() * 1.2 });
        }
      }
      for (let i = 0; i < 4; i++) {
        const f = flashes[i];
        shared.uFlash.value[i].set(f ? f.dir.x : 0, f ? f.dir.y : 0, f ? f.dir.z : 0, f ? f.peak * (Math.random() < 0.5 ? 1 : 0.3) : 0);
      }
    },
  };
}
