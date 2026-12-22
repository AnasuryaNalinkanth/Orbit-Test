// Shared GLSL chunks. Units for planetary shaders are kilometres.

import * as THREE from 'three';
import { RNG } from '../core/rng.js';

/** 64³ tileable value-noise volume used for cheap fBm in shaders. */
export function createNoiseVolume(size = 64, seed = 4242) {
  const rng = new RNG(seed);
  const lattice = new Float32Array(size * size * size);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();
  // smooth the lattice once so trilinear sampling reads like gradient noise
  const data = new Uint8Array(size * size * size);
  const at = (x, y, z) => lattice[((z + size) % size) * size * size + ((y + size) % size) * size + ((x + size) % size)];
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += at(x + i, y + j, z + k) * (i === 0 ? 2 : 1) * (j === 0 ? 2 : 1) * (k === 0 ? 2 : 1);
    data[z * size * size + y * size + x] = Math.round((s / 64) * 255);
  }
  // re-stretch contrast
  let mn = 255, mx = 0; for (const v of data) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  for (let i = 0; i < data.length; i++) data[i] = Math.round(((data[i] - mn) / (mx - mn)) * 255);
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

export const NOISE_GLSL = /* glsl */ `
uniform highp sampler3D uNoise;
float vnoise(vec3 p) { return textureLod(uNoise, p, 0.0).r * 2.0 - 1.0; }
float fbm3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * vnoise(p); n += a; p = p * 2.03 + vec3(0.131, 0.217, 0.173); a *= 0.5; }
  return s / n;
}
// fBm whose octaves fade out below the pixel footprint (no shimmer at grazing angles)
float fbmAA(vec3 p, int oct, float footprint) {
  float a = 0.5, s = 0.0, n = 0.0, f = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    float w = 1.0 - smoothstep(0.25, 0.75, footprint * f);
    s += a * vnoise(p) * w; n += a;
    p = p * 2.03 + vec3(0.131, 0.217, 0.173); a *= 0.5; f *= 2.03;
  }
  return s / n;
}
`;

/**
 * Single-scattering atmosphere (Rayleigh + Mie) with an analytic Chapman
 * approximation for the optical depth toward the Sun.
 */
export const ATMOSPHERE_GLSL = /* glsl */ `
const float R_PLANET = 6371.0;
const float R_ATMO = 6451.0;
const float H_R = 8.0;
const float H_M = 1.2;
const vec3 BETA_R = vec3(5.8e-3, 13.5e-3, 33.1e-3);
const vec3 BETA_M = vec3(0.055, 0.060, 0.065); // sea air: 1.2 km deep, it dims a vertical ray by about 7%
const vec3 BETA_O = vec3(0.65e-3, 1.881e-3, 0.085e-3); // ozone absorption (km^-1 at peak density)
const float PI_A = 3.14159265;

vec2 raySphere(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
// Optical depth (in units of scale height × sea-level density) along a ray to space.
float chapman(float X, float h, float mu) {
  float c = sqrt(X + h);
  if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-h);
  float x0 = sqrt(max(1.0 - mu * mu, 0.0)) * (X + h);
  float c0 = sqrt(x0);
  return 2.0 * c0 * exp(min(X - x0, 60.0)) - c / (1.0 - c * mu) * exp(-h);
}
vec3 sunTransmittance(vec3 p, vec3 sunDir) {
  float r = length(p);
  float mu = dot(p / r, sunDir);
  float h = r - R_PLANET;
  // fully below the planet's horizon -> occluded (smoothed over the solar disk)
  float horizonMu = -sqrt(max(1.0 - (R_PLANET / r) * (R_PLANET / r), 0.0));
  float vis = smoothstep(horizonMu - 0.004, horizonMu + 0.002, mu);
  if (vis <= 0.0) return vec3(0.0);
  float dR = H_R * chapman(R_PLANET / H_R, h / H_R, mu);
  float dM = H_M * chapman(R_PLANET / H_M, h / H_M, mu);
  return exp(-(BETA_R * dR + BETA_M * 1.1 * dM + BETA_O * dR * 0.25)) * vis;
}
float phaseR(float c) { return 3.0 / (16.0 * PI_A) * (1.0 + c * c); }
float phaseM(float c) { const float g = 0.76; float g2 = g * g; return 3.0 / (8.0 * PI_A) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

// Integrates in-scattering along [t0,t1] of ray (ro, rd). Returns inscatter; writes transmittance.
vec3 atmosphere(vec3 ro, vec3 rd, float t0, float t1, vec3 sunDir, vec3 sunE, int steps, out vec3 trans) {
  float dt = (t1 - t0) / float(steps);
  vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  float odR = 0.0, odM = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * dt);
    float h = length(p) - R_PLANET;
    float dR = exp(-h / H_R) * dt, dM = exp(-h / H_M) * dt;
    odR += dR; odM += dM;
    vec3 T = exp(-(BETA_R * odR + BETA_M * 1.1 * odM + BETA_O * odR * 0.25)) * sunTransmittance(p, sunDir);
    sumR += T * dR; sumM += T * dM;
  }
  trans = exp(-(BETA_R * odR + BETA_M * 1.1 * odM + BETA_O * odR * 0.25));
  float c = dot(rd, sunDir);
  // light scattered more than once, from the air itself and back off the ground: grows with how much air there is
  vec3 again = 1.0 + 0.55 * (1.0 - exp(-2.0 * BETA_R * odR));
  return sunE * (sumR * BETA_R * phaseR(c) * again + sumM * BETA_M * (phaseM(c) + 0.03));
}
`;

/** Equirectangular lookup without the longitude seam (picks derivatives from a continuous parameterisation). */
export const EQUIRECT_GLSL = /* glsl */ `
vec2 dirToEquirect(vec3 p) { // p in ECEF: x->lon0, y->lon90E, z->north
  float lon = atan(p.y, p.x);
  float lat = asin(clamp(p.z, -1.0, 1.0));
  return vec2(lon / (2.0 * 3.14159265) + 0.5, 0.5 + lat / 3.14159265); // flipY textures: v=1 is the top (north) row
}
vec4 sampleEquirect(sampler2D t, vec3 p) {
  vec2 uv = dirToEquirect(p);
  vec2 uvAlt = vec2(fract(uv.x + 0.5), uv.y);
  vec2 dx = dFdx(uv), dy = dFdy(uv), dxa = dFdx(uvAlt), dya = dFdy(uvAlt);
  if (abs(dx.x) + abs(dy.x) > abs(dxa.x) + abs(dya.x)) { dx = dxa; dy = dya; }
  return textureGrad(t, uv, dx, dy);
}
`;
