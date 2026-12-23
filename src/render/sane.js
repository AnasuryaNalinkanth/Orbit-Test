// Graphics chips differ in what they make of a division by nothing or a number too large to store: one gives black, another
// "not a number". One such pixel, blurred into a room's reflections, fills the whole room (seen on a Mac: every wall grey, the
// lamps dull). So bad pixels are taken out where they arise and again before anything is blurred.
import * as THREE from 'three';

/** GLSL: turns a broken colour black. The test looks at the bits, because fast-maths compilers may drop isnan(). */
export const SANE_GLSL = /* glsl */ `
  bool broken(vec3 c) { return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
  vec3 sane(vec3 c) { return broken(c) ? vec3(0.0) : min(c, vec3(60000.0)); }`;

const chunk = THREE.ShaderChunk.opaque_fragment;
if (!chunk.includes('SANE')) THREE.ShaderChunk.opaque_fragment = chunk + /* glsl */ `
  { // SANE
    highp vec3 c = gl_FragColor.rgb; gl_FragColor.rgb = any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))) ? vec3(0.0) : min(c, vec3(60000.0)); }`;
