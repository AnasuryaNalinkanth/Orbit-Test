// Procedural Earth: surface (albedo + shader detail, relief, ocean glint, night
// lights, cloud shadows, aerial perspective), cloud shell, and atmosphere shell
// with the limb and night-side airglow. All shading happens in the Earth's
// object frame (ECEF, km) with the camera and Sun transformed in per frame.

import * as THREE from 'three';
import { EarthTiles, TILES_GLSL } from './earthTiles.js';
import { NOISE_GLSL, ATMOSPHERE_GLSL, EQUIRECT_GLSL } from './glsl.js';

export const EARTH_R = 6371.0;
export const CLOUD_R = 6384.0; // top of the cloud layer
export const ATMO_R = 6451.0;

export function createEarth({ textures, noise, quality, gl }) {
  const tiles = quality.earthTiles && gl ? new EarthTiles(gl, quality.earthTiles) : null;
  const none = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); none.needsUpdate = true;
  const shared = {
    uNoise: { value: noise },
    uAlbedo: { value: textures.earthAlbedo },
    uAux: { value: textures.earthAux },
    uClouds: { value: textures.earthClouds },
    uCamObj: { value: new THREE.Vector3() },
    uSunObj: { value: new THREE.Vector3(1, 0, 0) },
    uSunE: { value: new THREE.Vector3(20, 20, 20) },
    uMoonObj: { value: new THREE.Vector3(1, 0, 0) }, uMoonE: { value: 0 },
    uTilesOn: { value: tiles ? 1 : 0 }, uTileIndex: { value: tiles?.index ?? null }, uTileColour: { value: tiles?.colour ?? none }, uTileData: { value: tiles?.data ?? none },
    uTime: { value: 0 },
    uCloudRot: { value: 0 }, uCloudSteps: { value: quality.cloudSteps ?? 1 }, uFrame: { value: 0 },
    uCityLight: { value: 0.11 },
    uFlash: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uSteps: { value: quality.atmoSteps ?? 10 },
  };

  const common = /* glsl */ `
    ${NOISE_GLSL}
    ${ATMOSPHERE_GLSL}
    ${EQUIRECT_GLSL}
    uniform sampler2D uAlbedo, uAux, uClouds;
    uniform vec3 uCamObj, uSunObj, uSunE, uMoonObj; uniform float uMoonE;
    const vec3 MOON_TINT = vec3(0.80, 0.90, 1.10); // night eyes read moonlight as blue
    float moonlight(vec3 n) { return uMoonE * max(dot(n, uMoonObj), 0.0) * smoothstep(0.02, -0.2, dot(n, uSunObj)); }
    uniform float uTime, uCloudRot, uCityLight;
    uniform int uSteps, uCloudSteps; uniform float uFrame;
    // km per pixel; the geometric mean of a stretched pixel's sides keeps detail towards the horizon
    float footprintOf(vec3 p) { return sqrt(length(dFdx(p)) * length(dFdy(p))); }
    uniform vec4 uFlash[4];
    vec3 spinZ(vec3 n, float w) { float c = cos(w), s = sin(w); return vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z); }
    // domain warp at texel scale hides the bilinear staircase of magnified masks
    vec3 texelWarp(vec3 n, float amp) {
      vec3 q = n * 5.0; // ~2 texels per noise cell (64-cell volume)
      return normalize(n + vec3(vnoise(q), vnoise(q + 17.1), vnoise(q + 33.7)) * amp * 0.5
                         + vec3(vnoise(q * 3.1 + 5.0), vnoise(q * 3.1 + 9.0), vnoise(q * 3.1 + 2.0)) * amp * 0.22);
    }
    // The whole deck drifts together. Winds that differ with latitude (easterlies in the tropics, westerlies
    // further out) shear it only for a while: two copies half a cycle apart take turns, so nothing smears.
    float coverAt(vec3 n, float lod) { return textureLod(uClouds, dirToEquirect(n), lod).r; }
    float cloudCover(vec3 f, float lod) {
      float lat = asin(clamp(f.z, -1.0, 1.0));
      float wind = (cos(lat * 3.0) * -0.6 + smoothstep(0.35, 0.9, abs(lat))) * 0.12;
      float cycle = uCloudRot / 0.12, a = fract(cycle), b = fract(cycle + 0.5);
      vec3 w = texelWarp(f, 0.0035);
      return mix(coverAt(spinZ(w, wind * (b - 0.5)), lod), coverAt(spinZ(w, wind * (a - 0.5)), lod), 1.0 - abs(2.0 * a - 1.0));
    }
    // noise cells are 1/64 of the volume, so P / (64 * size) gives features of that size in km
    float cloudDensity(vec3 n, float footprint) {
      vec3 f = spinZ(n, uCloudRot * 0.5);
      float cov = cloudCover(f, max(0.0, log2(footprint / 9.8)));
      if (cov < 0.02) return 0.0; // clear sky stays clear
      vec3 q = f * R_PLANET / (64.0 * 34.0) + vec3(uTime * 2e-6);
      float d = fbmAA(q, 4, footprint / 34.0);
      // turned and bent by the larger noise so the grid behind it never lines up into cobbles
      const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
      vec3 bend = vec3(vnoise(q * 3.1 + 0.37), vnoise(q * 3.1 + 0.71), d) * 0.045;
      float k = fbmAA(TURN * q * 7.0 + bend, 5, footprint / 4.9);
      float ragged = smoothstep(0.02, 0.3, cov) * (1.0 - 0.7 * smoothstep(0.55, 1.0, cov));
      return smoothstep(0.10, 0.85, cov + (d * 0.75 + k * 0.38) * ragged - 0.04);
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
      ${TILES_GLSL}
      varying vec3 vObj;
      float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI_A * d * d); }
      void main() {
        vec3 P = vObj; vec3 N = normalize(P);
        vec3 V = normalize(uCamObj - P);
        vec3 L = uSunObj;
        float fp = footprintOf(P); // km per pixel
        // tangent frame for relief
        vec3 east = normalize(cross(vec3(0.0, 0.0, 1.0), N) + vec3(1e-5, 0.0, 0.0));
        vec3 north = cross(N, east);
        // detail finer than the 1.85 km maps
        vec3 q = P / (64.0 * 3.0); // cells of 3 km and 0.6 km
        float d1 = fbmAA(q, 4, fp / 3.0);
        float d2 = fbmAA(q * 5.3 + 3.1, 3, fp / 0.57);
        vec3 alb; vec4 aux;
        // nudge the lookup by less than a pixel so magnified coastlines wander instead of stair-stepping
        earthMaps(normalize(N + (east * d1 + north * d2) * 1.1 / R_PLANET), alb, aux);
        float elev = aux.r, whiteness = min(alb.r, min(alb.g, alb.b));
        float ice = smoothstep(0.35, 0.6, whiteness);
        float cw = clamp(fp / 5.0, 0.12, 0.5);
        float water = smoothstep(0.5 - cw, 0.5 + cw, aux.g + d2 * 0.25 * (1.0 - abs(aux.g * 2.0 - 1.0))) * (1.0 - ice);
        float land = 1.0 - water;
        // sea: the map's own colour, which holds reefs and shelves, over light scattered back by clear water
        float shallow = smoothstep(0.96, 1.0, aux.a);
        vec3 oceanAlb = alb * 1.25 + mix(vec3(0.004, 0.014, 0.034), vec3(0.006, 0.045, 0.055), shallow);
        vec3 landAlb = alb * (1.0 + 0.30 * d1 + 0.22 * d2);
        landAlb = mix(landAlb, landAlb * vec3(1.08, 0.98, 0.88), clamp(d2 * 2.0, 0.0, 1.0) * 0.35 * (1.0 - ice));
        // the map shows dense forest almost black; lift it to the deep green seen from orbit
        float lum = dot(alb, vec3(0.3, 0.6, 0.1));
        float forest = smoothstep(1.15, 1.6, alb.g / max(alb.r, 1e-3)) * smoothstep(0.06, 0.02, lum);
        landAlb = mix(landAlb, vec3(0.055, 0.066, 0.018) * (1.0 + 0.9 * d2 + 0.5 * d1), forest * 0.6);
        // deserts: long dune ridges a few km apart, lined up with a slowly turning wind
        float sand = smoothstep(1.25, 1.7, alb.r / max(alb.b, 1e-3)) * smoothstep(0.10, 0.22, lum) * land;
        float turnW = vnoise(P / (64.0 * 260.0)) * 2.4;
        float across = dot(P, east * cos(turnW) + north * sin(turnW)), alongW = dot(P, north * cos(turnW) - east * sin(turnW));
        vec3 dq = vec3(across / (64.0 * 2.6), alongW / (64.0 * 15.0), 0.37) + vec3(d1 * 0.006);
        float dunes = sand * smoothstep(0.1, 0.45, vnoise(P / (64.0 * 70.0)) + 0.35) * (1.0 - smoothstep(0.6, 1.6, fp));
        float ridge = vnoise(dq);
        landAlb *= 1.0 + dunes * ridge * 0.22;
        alb = mix(landAlb, oceanAlb, water);
        // relief from the height map: 6.4 km per unit, slopes exaggerated so ranges read from orbit
        float stepKm = max(2.0, fp);
        vec3 skip; vec4 hE, hN;
        earthMaps(normalize(N + east * stepKm / R_PLANET), skip, hE);
        earthMaps(normalize(N + north * stepKm / R_PLANET), skip, hN);
        float rough = clamp(length(vec2(hE.r - elev, hN.r - elev)) * 40.0, 0.0, 1.0); // rugged where the map is rugged
        vec3 Nr = normalize(N - (east * (hE.r - elev) + north * (hN.r - elev)) * land * 6.4 / stepKm * 2.2);
        float e1 = fbmAA(q + east * 0.005, 4, fp / 3.0), n1 = fbmAA(q + north * 0.005, 4, fp / 3.0);
        Nr = normalize(Nr - (east * (e1 - d1) + north * (n1 - d1)) * land * (0.25 + 1.6 * rough));

        float slope = vnoise(dq + vec3(0.25 / 64.0, 0.0, 0.0)) - ridge;
        Nr = normalize(Nr - (east * cos(turnW) + north * sin(turnW)) * slope * dunes * 0.55);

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
        // moonlight: soft on land, a broad glitter path on the sea
        col += alb * MOON_TINT * moonlight(Nr) * shadow / PI_A;
        { vec3 Hm = normalize(uMoonObj + V); col += water * MOON_TINT * moonlight(N) * D_GGX(max(dot(N, Hm), 0.0), 0.16) * 0.02; }
        // night lights, dimmed and blurred by cloud cover
        float night = smoothstep(0.08, -0.12, dot(N, L));
        float lights = pow(aux.b, 1.8);
        float cl = cloudDensity(N, fp);
        float cluster = 0.55 + 0.9 * clamp(fbmAA(P / 64.0, 3, fp) + 0.5, 0.0, 1.0);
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
        float fp = footprintOf(P);
        vec3 V = normalize(uCamObj - P);
        // Step down through the layer until the ray drops below a cloud top. Tops rise with density, 5 to 13 km.
        // Each frame starts at a different depth and temporal anti-aliasing blends them into a smooth surface.
        float dens = 0.0, steps = float(uCloudSteps);
        if (uCloudSteps <= 1) dens = cloudDensity(N, fp);
        else {
          float stepKm = min(8.0 / max(dot(V, N), 0.02), 90.0) / steps;
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);
          for (int i = 0; i < 12; i++) {
            if (i >= uCloudSteps) break;
            vec3 p = vObj - V * stepKm * (float(i) + jitter);
            float r = length(p), h = r - R_PLANET;
            if (h < 5.0) break;
            float d = cloudDensity(p / r, fp);
            if (d > dens) { dens = d; P = p; }
            if (d > 0.004 && h < 5.0 + 8.0 * d * d) break; // small puffs stay low, only thick cloud towers
          }
        }
        if (dens < 0.004) discard;
        N = normalize(P);
        float NoL = dot(N, L);
        // slopes facing the sun are bright, slopes behind a higher top fall into shadow, more so at low sun
        vec3 along = normalize(L - N * NoL + vec3(1e-5));
        float near = cloudDensity(normalize(P + along * 3.0), fp), far = cloudDensity(normalize(P + along * 9.0), fp);
        float low = 1.0 - smoothstep(0.1, 0.8, NoL);
        float selfShadow = clamp(0.86 + (dens - near) * 0.7 - max(far - dens, 0.0) * mix(0.35, 1.1, low), 0.25, 1.15);
        vec3 Tsun = sunTransmittance(P, L);
        float wrap = clamp((NoL + 0.15) / 1.15, 0.0, 1.0);
        float silver = pow(max(dot(-V, L), 0.0), 8.0) * 0.6; // forward scattering at thin edges
        float alb = mix(0.70, 0.92, dens);
        vec3 col = uSunE * Tsun * (alb * wrap / PI_A * selfShadow + silver * (1.0 - dens) * 0.2);
        col += uSunE * vec3(0.014, 0.022, 0.038) * smoothstep(-0.2, 0.3, NoL) * dens; // skylight fills the shadows blue
        col += MOON_TINT * alb * moonlight(N) * selfShadow / PI_A;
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
        if (g.x > 0.0 && g.y > 0.0) discard; // rays that hit the ground carry their own aerial perspective (a miss gives y < 0)
        vec2 a = raySphere(uCamObj, rd, R_ATMO);
        float t0 = max(a.x, 0.0), t1 = a.y;
        if (t1 <= t0) discard;
        vec3 tr;
        vec3 col = atmosphere(uCamObj, rd, t0, t1, uSunObj, uSunE, uSteps + 6, tr);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------- aurora and airglow (night side, 90 to 260 km)
  const NIGHT_R = EARTH_R + 260;
  const nightMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAurora: { value: 1 }, uNightSteps: { value: quality.auroraSteps ?? 16 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: surfaceMat.vertexShader,
    fragmentShader: /* glsl */ `
      ${common}
      uniform float uAurora; uniform int uNightSteps;
      varying vec3 vObj;
      const float R_TOP = R_PLANET + 260.0;
      const vec3 MAG = vec3(0.0480, -0.1543, 0.9869); // geomagnetic pole, 80.7 N 72.7 W
      // length of the ray inside a sphere, stopping at the ground
      float inside(vec3 rd, float r, float ground) { vec2 h = raySphere(uCamObj, rd, r); return max(min(h.y, ground) - max(h.x, 0.0), 0.0); }
      void main() {
        vec3 rd = normalize(vObj - uCamObj);
        vec2 g = raySphere(uCamObj, rd, R_PLANET);
        float ground = g.x > 0.0 && g.y > 0.0 ? g.x : 1e9;
        vec2 top = raySphere(uCamObj, rd, R_TOP);
        float t0 = max(top.x, 0.0), t1 = min(top.y, ground);
        if (t1 <= t0) discard;
        vec3 col = vec3(0.0);
        // airglow: a thin shell, brightest edge-on just above the horizon
        float shell = inside(rd, R_PLANET + 100.0, ground) - inside(rd, R_PLANET + 90.0, ground);
        vec3 mid = normalize(uCamObj + rd * (t0 + t1) * 0.5);
        col += vec3(0.20, 0.80, 0.30) * 3.0e-5 * shell * smoothstep(-0.05, -0.3, dot(mid, uSunObj));
        // aurora: curtains hanging along an oval round the magnetic pole, wider on the midnight side
        float stepKm = (t1 - t0) / float(uNightSteps);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);
        for (int i = 0; i < 32; i++) {
          if (i >= uNightSteps) break;
          vec3 p = uCamObj + rd * (t0 + (float(i) + jitter) * stepKm);
          float r = length(p), h = r - R_PLANET; vec3 n = p / r;
          float dark = smoothstep(-0.02, -0.22, dot(n, uSunObj));
          float m = dot(n, MAG);
          float away = degrees(acos(min(abs(m), 1.0))); // degrees from the nearer magnetic pole
          if (h < 92.0 || dark <= 0.0 || away > 34.0 || away < 12.0) continue;
          vec3 flat3 = n * 18.0;
          float bend = vnoise(flat3 / 64.0 * 1.7 + uTime * 2e-5) * 3.2 + vnoise(flat3 / 64.0 * 9.0 + uTime * 9e-5) * 0.7;
          float c = away - 23.0 - bend; // two sheets a few degrees apart
          float sheet = exp(-c * c * 9.0) + 0.55 * exp(-(c - 2.1) * (c - 2.1) * 14.0) + 0.05 * exp(-c * c * 0.12);
          float rays = 0.3 + 0.8 * clamp(vnoise(n * 6.0 + uTime * 2.2e-4) + 0.35, 0.0, 1.0) + 0.7 * clamp(vnoise(n * 23.0 - uTime * 4e-4), 0.0, 1.0);
          float patchy = smoothstep(-0.7, 0.2, vnoise(n * 0.16 + uTime * 3e-5));
          float rise = smoothstep(92.0, 108.0, h);
          float green = rise * exp(-max(h - 108.0, 0.0) / 28.0), red = smoothstep(130.0, 200.0, h) * exp(-max(h - 200.0, 0.0) / 45.0);
          float hem = smoothstep(92.0, 97.0, h) * smoothstep(106.0, 98.0, h);
          col += (vec3(0.16, 1.0, 0.38) * green + vec3(0.75, 0.10, 0.16) * red * 0.16 + vec3(0.65, 0.18, 0.6) * hem * 0.3)
            * sheet * rays * patchy * dark * min(stepKm, 80.0) * 9.0e-4 * uAurora;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const seg = quality.earthSegments ?? 384;
  const surface = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, seg, seg / 2), surfaceMat);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(CLOUD_R, seg, seg / 2), cloudMat);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(ATMO_R, 192, 96), atmoMat);
  const night = new THREE.Mesh(new THREE.SphereGeometry(NIGHT_R, 192, 96), nightMat);
  surface.renderOrder = 0; clouds.renderOrder = 1; atmo.renderOrder = 2; night.renderOrder = 3;
  for (const m of [surface, clouds, atmo, night]) m.frustumCulled = false;
  const group = new THREE.Group();
  group.add(surface, clouds, atmo, night);
  group.name = 'Earth';

  const inv = new THREE.Matrix4();
  const flashes = [];
  return {
    group, uniforms: shared, tiles,
    /**
     * @param earthPos  Earth centre in the space scene (km)
     * @param earthQuat ECEF -> scene rotation
     * @param sunDir    unit vector in the scene frame
     */
    update(earthPos, earthQuat, sunDir, sunE, time, cloudRot, dt, moonDir) {
      if (moonDir) { // brightness follows the phase; brighter than life so that a dark-adapted view shows it
        shared.uMoonObj.value.copy(moonDir).applyQuaternion(earthQuat.clone().invert()).normalize();
        shared.uMoonE.value = 0.035 * Math.pow((1 - moonDir.dot(sunDir)) / 2, 2);
      }
      group.position.copy(earthPos);
      group.quaternion.copy(earthQuat);
      group.updateMatrixWorld(true);
      inv.copy(group.matrixWorld).invert();
      shared.uCamObj.value.set(0, 0, 0).applyMatrix4(inv);
      shared.uSunObj.value.copy(sunDir).applyQuaternion(earthQuat.clone().invert()).normalize();
      tiles?.update(shared.uCamObj.value, dt);
      shared.uSunE.value.copy(sunE);
      shared.uTime.value = time;
      shared.uCloudRot.value = cloudRot;
      shared.uFrame.value = (shared.uFrame.value + 1) % 64;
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
