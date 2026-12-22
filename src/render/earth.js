// Procedural Earth: surface (albedo + shader detail, relief, ocean glint, night
// lights, cloud shadows, aerial perspective), cloud shell, and atmosphere shell
// with the limb and night-side airglow. All shading happens in the Earth's
// object frame (ECEF, km) with the camera and Sun transformed in per frame.

import * as THREE from 'three';
import { EarthTiles, TILES_GLSL } from './earthTiles.js';
import { createCloudNoise } from './cloudNoise.js';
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
    uClouds: { value: textures.earthClouds }, uCloudVol: { value: createCloudNoise(gl) },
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
    uniform vec4 uFlash[4]; uniform highp sampler3D uCloudVol;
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
    // ---- clouds. The satellite map gives the weather, 20 km to the pixel. Everything smaller is grown here in three
    // sizes: groups (hundreds of km), single clouds (kilometres) and their billows (hundreds of metres).
    const mat3 TURN_A = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
    const mat3 TURN_B = mat3(0.8, 0.0, 0.6, 0.36, 0.8, -0.48, -0.48, 0.6, 0.64);
    float remap01(float v, float lo, float hi) { return clamp((v - lo) / max(hi - lo, 1e-3), 0.0, 1.0); }
    // detail smaller than a pixel fades to its average, so nothing shimmers towards the horizon
    vec4 vol(vec3 km, float size, float fp) { return mix(vec4(0.5, 0.42, 0.5, 0.5), texture(uCloudVol, km / size), 1.0 - smoothstep(0.02, 0.09, fp / size)); }
    // x: thickness 0 to 1, y: height of the top in km
    vec2 cloudField(vec3 n, float fp) {
      vec3 f = spinZ(n, uCloudRot * 0.5);
      float cov = cloudCover(f, max(0.0, log2(fp / 9.8)));
      if (cov < 0.015) return vec2(0.0);
      vec3 km = f * R_PLANET;
      vec4 group = vol(TURN_A * km, 1100.0, fp), pack = vol(TURN_B * km + group.rgb * 40.0, 260.0, fp);
      float thick = smoothstep(0.5, 0.95, cov);
      // the map's soft blots are broken into groups with clear lanes between them
      float c = clamp(cov * 1.05 + ((group.a - 0.5) * 0.9 + (pack.r - 0.5) * 1.1) * (1.0 - 0.75 * thick) - 0.06, 0.0, 1.0);
      if (c < 0.03) return vec2(0.0);
      vec4 one = vol(TURN_A * km + (pack.gba - 0.5) * 9.0, 58.0, fp), bit = vol(TURN_B * km + 70.0, 27.0, fp);
      // sheets over cool sea pack into cells: solid middles with cracks, or, where they drizzle, rings round clear middles
      float sheet = smoothstep(0.42, 0.6, group.g) * smoothstep(0.12, 0.3, cov) * (1.0 - thick);
      float ringed = smoothstep(0.5, 0.62, group.b);
      float cell = mix(smoothstep(0.1, 0.75, pack.b), 1.0 - smoothstep(0.25, 0.7, pack.b), ringed);
      float shape = mix(one.r * 0.56 + one.g * 0.16 + bit.r * 0.38, cell * 0.72 + one.r * 0.32, sheet);
      float d = remap01(shape, 0.84 - c * 0.86, 1.3 - c * 0.42);
      if (d <= 0.0) return vec2(0.0);
      vec4 small = vol(TURN_B * km + (one.gba - 0.5) * 3.0, 11.0, fp);
      d = remap01(d, (1.0 - small.g) * 0.7 * (1.0 - d), 1.0); // small billows eat into the edges, never the middle
      float top = 1.0 + 2.2 * d + (small.g - 0.4) * 0.8 * smoothstep(0.0, 0.3, d) + (bit.g - 0.4) * 2.2 * d + thick * d * (3.0 + 7.0 * one.a);
      return vec2(d, top);
    }
    float cloudDensity(vec3 n, float fp) { return cloudField(n, fp).x; }
    float cloudOpacity(float d) { return 1.0 - exp(-d * 9.0 * smoothstep(0.0, 0.25, d) - d * 1.5); }
    // ice cloud high above, combed into streaks by the wind
    float cirrus(vec3 n, float fp) {
      vec3 f = spinZ(n, uCloudRot * 0.62), km = f * R_PLANET;
      vec4 where = vol(TURN_B * km + 300.0, 2300.0, fp);
      float on = smoothstep(0.5, 0.75, where.a) * smoothstep(0.03, 0.4, cloudCover(f, 2.0) + 0.1);
      if (on <= 0.0) return 0.0;
      vec3 k = TURN_A * (km + (vol(TURN_A * km, 1500.0, fp).aaa - 0.5) * vec3(70.0, 110.0, -90.0));
      float s = vol(k * vec3(0.22, 1.0, 1.0), 420.0, fp).a * 0.62 + vol(k * vec3(0.06, 1.0, 1.0), 90.0, fp * 0.6).a * 0.26 + vol(k * vec3(0.05, 1.0, 1.0), 23.0, fp * 0.6).a * 0.12;
      return on * smoothstep(0.46, 0.85, s) * 0.55;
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
      float slopes(float c, float a) { float c2 = max(c * c, 1e-4), a2 = a * a; return exp((c2 - 1.0) / (a2 * c2)) / (PI_A * a2 * c2 * c2); } // Gaussian wave slopes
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
        // plus the grey of foam and mirrored sky that takes the edge off the blue
        vec3 oceanAlb = alb * vec3(0.9, 0.9, 0.7) + mix(vec3(0.026, 0.044, 0.040), vec3(0.018, 0.060, 0.060), shallow);
        vec3 landAlb = alb * (1.0 + 0.30 * d1 + 0.22 * d2);
        landAlb = mix(landAlb, landAlb * vec3(1.08, 0.98, 0.88), clamp(d2 * 2.0, 0.0, 1.0) * 0.35 * (1.0 - ice));
        // the map shows dense forest almost black; lift it to the deep green seen from orbit
        float lum = dot(alb, vec3(0.3, 0.6, 0.1));
        float forest = smoothstep(1.15, 1.6, alb.g / max(alb.r, 1e-3)) * smoothstep(0.06, 0.02, lum);
        landAlb = mix(landAlb, vec3(0.055, 0.066, 0.018) * (1.0 + 0.9 * d2 + 0.5 * d1), forest * 0.6);
        // deserts: long dune ridges a few km apart, lined up with a slowly turning wind
        float sand = smoothstep(1.25, 1.7, alb.r / max(alb.b, 1e-3)) * smoothstep(0.10, 0.22, lum) * land;
        float turnW = vnoise(P / (64.0 * 260.0)) * 2.4;
        vec3 dk = vec3(dot(P, vec3(0.77, 0.64, 0.0)), dot(P, vec3(-0.64, 0.77, 0.0)), P.z) + turnW * 40.0;
        vec3 dq = dk * vec3(1.0 / 2.6, 1.0 / 15.0, 1.0 / 15.0) / 64.0 + vec3(d1 * 0.006);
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

        float slope = vnoise(dq + vec3(0.25 / 64.0, 0.0, 0.0)) - ridge; vec3 acrossDir = normalize(vec3(0.77, 0.64, 0.0) - N * dot(N, vec3(0.77, 0.64, 0.0)));
        Nr = normalize(Nr - acrossDir * slope * dunes * 0.55);

        vec3 Tsun = sunTransmittance(P * (1.0 + 0.3 / R_PLANET), L);
        float NoL = dot(Nr, L);
        // cloud shadows: where the sun ray crosses the low clouds, and again higher up where only towers reach
        float mu = max(dot(N, L), 0.08);
        float s1 = 0.0; vec2 hi = vec2(0.0);
        if (dot(N, L) > -0.05) { // nothing to shade at night
          s1 = cloudOpacity(cloudField(normalize(N + L * (1.7 / R_PLANET) / mu), fp).x);
          if (s1 < 0.9) hi = cloudField(normalize(N + L * (6.0 / R_PLANET) / mu), fp);
        }
        float cs = max(s1, cloudOpacity(hi.x) * smoothstep(4.0, 6.5, hi.y));
        float shadow = 1.0 - 0.85 * cs;
        vec3 E = uSunE * Tsun * shadow;

        vec3 col;
        // diffuse land/ice with a soft wrap so relief reads at low sun
        float diff = max(NoL, 0.0);
        vec3 skyAmb = uSunE * vec3(0.012, 0.022, 0.045) * smoothstep(-0.2, 0.25, dot(N, L));
        col = alb * (E * diff / PI_A + skyAmb);
        // ocean: GGX glint with wind-roughened normals + Fresnel sky reflection
        if (water > 0.01) {
          // wave slopes grow with the wind: variance 0.003 + 0.00512 x wind in m/s (Cox and Munk 1954). Wind differs from
          // place to place, which paints the glint with brighter slicks and darker rough patches.
          vec3 wq = P / (64.0 * 45.0);
          float wind = clamp(5.5 + 6.0 * fbmAA(wq, 4, fp / 45.0) + 2.5 * fbmAA(P / (64.0 * 5.0), 3, fp / 5.0), 1.0, 13.0);
          float a = sqrt(0.003 + 0.00512 * wind);
          vec3 Nw = N;
          vec3 H = normalize(L + V);
          float NoH = max(dot(Nw, H), 0.0), NoV = max(dot(Nw, V), 1e-3), NoLw = max(dot(Nw, L), 0.0);
          float F = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
          float Vis = 0.5 / max(NoLw * sqrt(NoV * NoV * (1.0 - a * a) + a * a) + NoV * sqrt(NoLw * NoLw * (1.0 - a * a) + a * a), 1e-4);
          col += water * E * slopes(NoH, a) * F * Vis * NoLw;
          float Fv = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
          col += water * Fv * uSunE * vec3(0.02, 0.04, 0.08) * smoothstep(-0.1, 0.3, dot(N, L));
        }
        // moonlight: soft on land, a broad glitter path on the sea
        col += alb * MOON_TINT * moonlight(Nr) * shadow / PI_A;
        { vec3 Hm = normalize(uMoonObj + V); col += water * MOON_TINT * moonlight(N) * D_GGX(max(dot(N, Hm), 0.0), 0.16) * 0.02; }
        // night lights, dimmed and blurred by cloud cover
        float night = smoothstep(0.08, -0.12, dot(N, L));
        float lights = pow(aux.b, 1.8);
        float cl = night * lights * land > 0.001 ? cloudOpacity(cloudDensity(N, fp)) : 0.0;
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
        // Step down through the layer, closer together near the bottom, until the ray drops below a cloud top.
        // Each frame starts at a different depth and temporal anti-aliasing blends them into a smooth surface.
        float mv = max(dot(V, N), 0.03), steps = float(uCloudSteps), h = 1.6;
        vec3 high = normalize(P - V * (3.0 / mv));
        float ice = cirrus(high, fp);
        vec2 c = vec2(0.0);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);
        for (int i = 0; i < 12; i++) {
          if (i >= uCloudSteps) break;
          float x = uCloudSteps <= 1 ? 1.0 : (float(i) + jitter) / steps;
          h = 1.0 + 11.5 * (1.0 - x) * (1.0 - x);
          vec3 p = vObj - V * min((13.0 - h) / mv, 260.0);
          c = cloudField(normalize(p), fp);
          P = p;
          if (c.x > 0.0 && h <= c.y) break;
        }
        float a = cloudOpacity(c.x);
        if (a + ice < 0.004) discard;
        N = normalize(P);
        float NoL = dot(N, L);
        // sunlight: follow the ray from the cloud top towards the sun and add up the cloud standing in its way
        vec3 along = normalize(L - N * NoL + vec3(1e-5));
        float rise = max(NoL, 0.02) / sqrt(max(1.0 - NoL * NoL, 1e-3)), block = 0.0, reach = 1.2;
        for (int i = 0; i < 4; i++) {
          if (NoL < -0.05 || a < 0.02) break;
          vec2 q = cloudField(normalize(P + along * reach), fp);
          block += max(q.y - (c.y + 0.25 + reach * rise), 0.0) * q.x * (i == 3 ? 1.6 : 1.0);
          reach *= 2.0;
        }
        // Light scatters many times inside a cloud, so shade never goes black: weaker, softer copies of the same falloff
        float lit = 0.62 * exp(-block * 2.4) + 0.25 * exp(-block * 0.7) + 0.13 * exp(-block * 0.15);
        // slope towards or away from the sun, from the same field
        float base = max(1.1, fp * 2.0);
        vec2 near = cloudField(normalize(P + along * base), max(fp, 0.25));
        float lean = clamp((c.y - near.y) / base, -1.0, 1.0);
        float face = clamp(NoL + lean * sqrt(max(1.0 - NoL * NoL, 0.0)) * 0.45, 0.0, 1.0);
        vec3 Tsun = sunTransmittance(P, L);
        float body = mix(0.30, 0.80, smoothstep(0.0, 0.8, c.x)); // thin cloud lets light through, thick cloud sends it back
        float selfShadow = lit;
        vec3 col = uSunE * Tsun * body * face * lit / PI_A;
        col += uSunE * vec3(0.022, 0.030, 0.043) * smoothstep(-0.1, 0.45, NoL) * (0.5 + 0.5 * c.x); // skylight fills the shadows blue
        float alb = 0.8, dens = c.x;
        col += MOON_TINT * alb * moonlight(N) * selfShadow / PI_A;
        // lightning inside storm clouds on the night side
        for (int i = 0; i < 4; i++) {
          if (uFlash[i].w <= 0.0) continue;
          float dd = distance(N, uFlash[i].xyz) * R_PLANET;
          col += vec3(0.75, 0.82, 1.0) * uFlash[i].w * exp(-dd * dd / 900.0) * dens;
        }
        // the ice layer lies over it all, brightest with the sun behind it
        vec3 iceCol = uSunE * sunTransmittance(high * (R_PLANET + 10.0), L) * (0.75 * clamp(NoL + 0.1, 0.0, 1.0) / PI_A + 0.12 * pow(max(dot(-V, L), 0.0), 6.0)) + MOON_TINT * 0.7 * moonlight(N) / PI_A;
        float total = ice + a * (1.0 - ice);
        col = (iceCol * ice + col * a * (1.0 - ice)) / total;
        vec3 rd = normalize(P - uCamObj);
        float t = length(P - uCamObj);
        float tEnter = max(raySphere(uCamObj, rd, R_ATMO).x, 0.0);
        vec3 tr;
        vec3 ins = atmosphere(uCamObj, rd, tEnter, t, L, uSunE, max(uSteps / 2, 4), tr);
        col = col * tr + ins;
        gl_FragColor = vec4(col, total);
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
