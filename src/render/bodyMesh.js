// Loads the sculpted crew member (public/models/body.bin) as skinned meshes sharing one skeleton.
import * as THREE from 'three';
import { getBin } from '../engine/getBin.js';
import { BONES, BONE_INDEX, joint } from '../scene/skeleton.js';

export async function loadBodyData(url = 'models/body.bin') {
  const buf = await getBin(url), n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  return Object.fromEntries(head.parts.map((p) => {
    const g = new THREE.BufferGeometry(), v = p.vertices;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, base + p.position, v * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(buf, base + p.normal, v * 4), 4, true));
    const rest = new Float32Array(buf, base + p.position, v * 3); // rest position: anchors cloth weave and skin grain
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(v * 2), 2));
    g.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
    g.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(buf, base + p.color, v * 4), 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, base + p.skinIndex, v * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, base + p.skinWeight, v * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, base + p.index, p.indices), 1));
    g.computeBoundingSphere();
    return [p.name, g];
  }));
}

/** A posable figure. materials: { skin, shirt, trousers, socks, head } */
export function createFigure(parts, materials) {
  const bones = BONES.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; }), root = new THREE.Group();
  BONES.forEach((b, i) => {
    const q = b.parent ? BONES[BONE_INDEX[b.parent]].p : [0, 0, 0];
    bones[i].position.set(b.p[0] - q[0], b.p[1] - q[1], b.p[2] - q[2]);
    (b.parent ? bones[BONE_INDEX[b.parent]] : root).add(bones[i]);
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), meshes = {};
  for (const [name, geometry] of Object.entries(parts)) {
    if (!materials[name]) continue;
    const m = new THREE.SkinnedMesh(geometry, materials[name]);
    m.name = 'body:' + name; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.8, 0), 2); // only used to sort; measuring it from every bent vertex stops the picture for a second
    m.bind(skeleton, new THREE.Matrix4()); root.add(m); meshes[name] = m;
  }
  return { root, skeleton, meshes, bone: Object.fromEntries(bones.map((b) => [b.name, b])) };
}

// Skin, laid on by rest position so it never swims as the hand moves. vTint.a marks the nails.
const SKIN_GLSL = /* glsl */ `
  vec3 sHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float sNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sHash(i).x, sHash(i + vec3(1,0,0)).x, f.x), mix(sHash(i + vec3(0,1,0)).x, sHash(i + vec3(1,1,0)).x, f.x), f.y),
               mix(mix(sHash(i + vec3(0,0,1)).x, sHash(i + vec3(1,0,1)).x, f.x), mix(sHash(i + vec3(0,1,1)).x, sHash(i + vec3(1,1,1)).x, f.x), f.y), f.z); }
  // the fine net of lines on skin: 0 in a line, 1 on the little plates between
  float sPlates(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), q = o + sHash(i + o) - f; float d = dot(q, q); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    return smoothstep(0.0, 0.35, sqrt(b) - sqrt(a)); }
  float gNail, gPlates, gBlood; uniform float uWet, uDried, uSore; float gWet;
`;
/** Woven or knitted cloth: thread relief that fades with distance, uneven dye, fuzz lit from the side. */
/** How many times the cold jet has caught him: frost on the shirt. */
export const CHILL = { value: 0 };
function clothShader(s, kind) {
  if (kind === 'knit') s.uniforms.uChill = CHILL;
  s.fragmentShader = s.fragmentShader.replace('void main() {', SKIN_GLSL.split('float gNail')[0] + `
  uniform float uChill;
  float weave(vec2 p) { ${{ twill: 'float d = p.x + p.y * 0.8; return (0.5 + 0.5 * sin(d * 5236.0)) * (0.75 + 0.25 * sin(p.y * 9000.0));', knit: 'vec2 q = p * vec2(780.0, 620.0); float v = abs(fract(q.x) - 0.5); return 0.5 + 0.5 * cos(6.2832 * (q.y + v * 0.9)) * smoothstep(0.5, 0.36, v);' }[kind]} }
  void main() {`)
    .replace('#include <roughnessmap_fragment>', `{ float n = sNoise(vRest * 26.0) * 0.6 + sNoise(vRest * 190.0) * 0.4; diffuseColor.rgb *= 0.90 + 0.20 * n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.10 * n);${kind === 'knit' ? ` // white and stiff where the cold jet caught it
    if (uChill > 0.5) { float b = 1.0, w = 0.030 * sNoise(vRest * 90.0) + 0.012 * sNoise(vRest * 320.0); b = min(b, length((vRest - vec3(0.300, -0.345, 0.075)) * vec3(1.0, 1.0, 0.8)) + w); if (uChill > 1.5) b = min(b, length(vRest - vec3(-0.318, -0.372, 0.055)) + w); if (uChill > 2.5) b = min(b, length(vRest - vec3(0.13, -0.56, 0.0)) + w);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.81, 0.86), (1.0 - smoothstep(0.034, 0.078, b)) * (0.55 + 0.45 * n)); }` : ''} }
  #include <roughnessmap_fragment>`)
    .replace('#include <lights_physical_fragment>', `{
    vec3 rx = dFdx(vRest), ry = dFdy(vRest), a = abs(cross(rx, ry)); vec2 q = a.x > a.y && a.x > a.z ? vRest.zy : a.y > a.z ? vRest.xz : vRest.xy;
    float fade = 1.0 - smoothstep(0.00028, 0.0009, length(fwidth(vRest))), h = weave(q) * 0.00011 * fade; diffuseColor.rgb *= 1.0 - 0.22 * fade * (1.0 - weave(q));
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  }
  #include <lights_physical_fragment>`);
}
const fmt = (p) => `vec3(${p.map((v) => v.toFixed(5)).join(', ')})`, WL = joint('handL'), TR = joint('thumb1R');
/** Blood on his left hand, 0 to 1. */
export const WET = { value: 0 };
/** 0: fresh. 1: dried, brown and dull. */
export const DRIED = { value: 0 };
/** 1: hands that have been in stiff gloves for an hour: red, rubbed fingertips and one bruised nail. */
export const SORE = { value: 0 };
/** Makes a compiled body material into skin. */
function skinShader(s) {
  const swap = (a, b) => { if (!s.fragmentShader.includes(a)) throw new Error('skin shader: missing ' + a.slice(0, 50)); s.fragmentShader = s.fragmentShader.replace(a, b); };
  swap('void main() {', SKIN_GLSL + '\nvoid main() {');
  swap('#include <roughnessmap_fragment>', `{
    gNail = smoothstep(0.35, 0.65, vTint.a);
    { vec3 paint = 4.0 * vTint.rgb * vTint.rgb; float l = dot(paint, vec3(0.3, 0.6, 0.1)); // the sculpted tints were painted for a flat look: keep half their colour
      diffuseColor.rgb *= mix(paint, vec3(l), 0.5) / max(paint, 1e-3);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.42, 0.37) * clamp(l, 0.75, 1.25), gNail * 0.8); }
    float px = length(fwidth(vRest)); // metres of skin per pixel
    float fine = (1.0 - smoothstep(0.0003, 0.0011, px)) * (1.0 - gNail);
    gPlates = mix(1.0, sPlates(vRest * 900.0), fine);
    // blood sits unevenly under the skin: redder and yellower patches from a finger's width down to millimetres
    gBlood = sNoise(vRest * 70.0) * 0.5 + sNoise(vRest * 210.0) * 0.3 + sNoise(vRest * 620.0) * 0.2 - 0.5;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0 + gBlood * 0.16, 1.0 - gBlood * 0.30, 1.0 - gBlood * 0.34), 1.0 - gNail * 0.7);
    diffuseColor.rgb *= mix(vec3(0.86, 0.78, 0.76), vec3(1.0), gPlates);
    { float s = dot(vRest - ${fmt(WL)}, vec3(0.70711, 0.70711, 0.0)); // a paler band where the watch used to be, left wrist only
      float band = smoothstep(0.022, 0.026, s) * (1.0 - smoothstep(0.046, 0.050, s)) * step(vRest.x, 0.0); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 1.15, 1.19), band);
      vec3 q = vRest - ${fmt(TR)}; float scar = (1.0 - smoothstep(0.0005, 0.0011, abs(q.y + q.x * 0.6 - 0.003 + 0.0006 * sin(q.z * 900.0)))) * (1.0 - smoothstep(0.007, 0.009, length(q.xz))) * step(0.0, vRest.x); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.47, 0.42), scar * 0.7); } // an old scar on the right thumb
    // blood on the left fingertips and palm, thin at the edges, pooled in the creases
    float wet = uWet * step(vRest.x, 0.0) * smoothstep(0.03, 0.085, length(vRest - ${fmt(WL)})) * smoothstep(0.34, 0.52, sNoise(vRest * 42.0) * 0.55 + sNoise(vRest * 130.0) * 0.3 + (1.0 - gPlates) * 0.25 + 0.2); gWet = wet;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.24, 0.008, 0.006), vec3(0.060, 0.013, 0.008), uDried) * (0.7 + 0.6 * sNoise(vRest * 200.0)), wet * mix(0.93, 0.8, uDried));
    if (uSore > 0.0) { vec3 q = vec3(-abs(vRest.x), vRest.yz) - ${fmt(WL)}; float tip = smoothstep(0.128, 0.176, length(q) + 0.012 * (sNoise(vRest * 90.0) - 0.5)); diffuseColor.rgb *= mix(vec3(1.0), vec3(1.10, 0.62, 0.58), uSore * tip * (1.0 - 0.55 * gNail) * (0.65 + 0.7 * sNoise(vRest * 260.0)));
      float hurt = gNail * (1.0 - smoothstep(0.015, 0.018, length(vRest - ${fmt(joint('middle2R'))} - vec3(0.012, -0.012, 0.0)))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.032, 0.060) * (0.7 + 0.6 * sNoise(vRest * 400.0)), uSore * hurt * 0.85); }
    float mole = smoothstep(0.80, 0.86, sNoise(vRest * 330.0 + 9.0)) * smoothstep(0.55, 0.7, sNoise(vRest * 45.0 + 3.0));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.66, 0.58), mole * 0.6 * (1.0 - gNail));
  }
  #include <roughnessmap_fragment>
  roughnessFactor = mix(0.52 + (sNoise(vRest * 160.0) - 0.5) * 0.18 + (1.0 - gPlates) * 0.2, 0.27, gNail); roughnessFactor = mix(roughnessFactor, mix(0.16, 0.62, uDried), gWet);`);
  // relief from the same plates, by how height changes from pixel to pixel
  swap('#include <lights_physical_fragment>', `{
    float h = gPlates * 0.00005 + sNoise(vRest * 420.0) * 0.00007 * (1.0 - gNail);
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g);
  }
  #include <lights_physical_fragment>`);
  // red light travels furthest under skin, so shading softens in red first: blend towards light from all round
  swap('irradiance += probeIrradiance( vWorldP, wn, ev ) * uLightScale * LAMP_POWER + ev * uEarthshine;',
    'vec3 facing = probeIrradiance( vWorldP, wn, ev ); float ev0; vec3 round = 0.5 * ( probeIrradiance( vWorldP, wn, ev0 ) + probeIrradiance( vWorldP, -wn, ev0 ) ); irradiance += mix( facing, round, vec3( 0.42, 0.16, 0.08 ) ) * uLightScale * LAMP_POWER + ev * uEarthshine;');
  swap('reflectedLight.indirectDiffuse *= sao;', 'reflectedLight.indirectDiffuse *= pow( vec3( sao ), vec3( 0.55, 0.9, 1.0 ) ); // and creases glow red instead of going grey');
}

/** Light bounced off the white suit around it: without this, small parts in the chest's shade go black. */
export function filled(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = (s, r) => { prev?.call(material, s, r); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSuitFill;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSuitFill;'); };
  material.customProgramCacheKey = () => key + ':filled';
  return material;
}

/** Vertex tint is stored as sqrt(colour / 4) so it can brighten as well as darken. */
export function tinted(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = (s, r) => {
    prev?.call(material, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTint; attribute vec3 aRest; varying vec4 vTint; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint; vRest = aRest;')
      .replace('vLocalP = transformed;', 'vLocalP = aRest;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint; varying vec3 vRest;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 4.0 * vTint.rgb * vTint.rgb;');
    if (['skin', 'face'].includes(material.userData.kind)) { // someone else's skin has none of Dev's blood; on a face the fourth tint channel marks hair, not nails
      s.uniforms.uWet = material.userData.wet ?? WET; s.uniforms.uDried = DRIED; s.uniforms.uSore = material.userData.wet ? { value: 0 } : SORE; skinShader(s); if (material.userData.pale) s.fragmentShader = s.fragmentShader.replace('// a paler band where', 'gBlood *= 0.25; { float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, l * vec3(1.06, 0.99, 0.90), 0.55) * 1.12; } // no blood moving under it any more\n    // a paler band where').replace('vec3( 0.42, 0.16, 0.08 )', 'vec3( 0.30, 0.18, 0.12 )'); if (material.userData.kind === 'face') s.fragmentShader = s.fragmentShader.replace('gNail = smoothstep(0.35, 0.65, vTint.a);', 'gNail = 0.0;').replace('#include <lights_physical_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.5, vTint.a);\n#include <lights_physical_fragment>'); }
    if (['twill', 'knit'].includes(material.userData.kind)) { clothShader(s, material.userData.kind); if (material.userData.unburnt) s.uniforms.uChill = { value: 0 }; }
    if (material.userData.frost) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `{ // rime: thickest on the hands, then the brow, hair and shoulders
      float big = sNoise(vRest * 34.0), fine = sNoise(vRest * 210.0), tiny = sNoise(vRest * 900.0), hands = 1.0 - smoothstep(0.10, 0.34, distance(vec3(abs(vRest.x), vRest.yz), vec3(0.60, -0.70, 0.07))), top = smoothstep(-0.52, -0.06, vRest.y) * (1.0 - smoothstep(0.20, 0.34, abs(vRest.x)));
      float f = smoothstep(0.42, 0.78, 0.30 * big + 0.26 * fine + 0.14 * tiny + 0.62 * hands + 0.34 * top); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.78, 0.86) * (0.82 + 0.30 * tiny), 0.88 * f); roughnessFactor = mix(roughnessFactor, 0.62, f); }
    #include <lights_physical_fragment>`);
    if (material.userData.kind === 'metalMask') s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifdef EXTERIOR\nuniform float uSuitFill;\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef EXTERIOR\ntotalEmissiveRadiance += diffuseColor.rgb * uSuitFill;\n#endif').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nfloat gRub = 1.0 - smoothstep(0.1, 0.3, abs(vTint.a - 0.5)); metalnessFactor = smoothstep(0.78, 0.95, vTint.a); roughnessFactor = mix(mix(roughnessFactor, 0.44, gRub), 0.32, metalnessFactor);'); // 0.5 marks rubber, 1 bare metal
  };
  material.customProgramCacheKey = () => key + ':tinted:' + (material.userData.kind ?? '') + (material.userData.pale ? ':pale' : '') + (material.userData.frost ? ':frost' : '');
  return material;
}
