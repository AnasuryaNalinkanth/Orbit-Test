// Loads the sculpted crew member (public/models/body.bin) as skinned meshes sharing one skeleton.
import * as THREE from 'three';
import { BONES, BONE_INDEX } from '../scene/skeleton.js';

export async function loadBodyData(url = 'models/body.bin') {
  const buf = await (await fetch(url)).arrayBuffer(), n = new DataView(buf).getUint32(0, true);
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
  float gNail, gPlates, gBlood;
`;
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
    float mole = smoothstep(0.80, 0.86, sNoise(vRest * 330.0 + 9.0)) * smoothstep(0.55, 0.7, sNoise(vRest * 45.0 + 3.0));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.66, 0.58), mole * 0.6 * (1.0 - gNail));
  }
  #include <roughnessmap_fragment>
  roughnessFactor = mix(0.52 + (sNoise(vRest * 160.0) - 0.5) * 0.18 + (1.0 - gPlates) * 0.2, 0.27, gNail);`);
  // relief from the same plates, by how height changes from pixel to pixel
  swap('#include <lights_physical_fragment>', `{
    float h = gPlates * 0.00005 + sNoise(vRest * 420.0) * 0.00007 * (1.0 - gNail);
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g);
  }
  #include <lights_physical_fragment>`);
  // red light travels furthest under skin, so shading softens in red first: blend towards light from all round
  swap('irradiance += probeIrradiance( vWorldP, wn, ev ) * uLightScale + ev * uEarthshine;',
    'vec3 facing = probeIrradiance( vWorldP, wn, ev ); float ev0; vec3 round = 0.5 * ( probeIrradiance( vWorldP, wn, ev0 ) + probeIrradiance( vWorldP, -wn, ev0 ) ); irradiance += mix( facing, round, vec3( 0.42, 0.16, 0.08 ) ) * uLightScale + ev * uEarthshine;');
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
    if (material.userData.kind === 'skin') skinShader(s);
    if (material.userData.kind === 'metalMask') s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifdef EXTERIOR\nuniform float uSuitFill;\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef EXTERIOR\ntotalEmissiveRadiance += diffuseColor.rgb * uSuitFill;\n#endif').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nfloat gRub = 1.0 - smoothstep(0.1, 0.3, abs(vTint.a - 0.5)); metalnessFactor = smoothstep(0.78, 0.95, vTint.a); roughnessFactor = mix(mix(roughnessFactor, 0.44, gRub), 0.32, metalnessFactor);'); // 0.5 marks rubber, 1 bare metal
  };
  material.customProgramCacheKey = () => key + ':tinted:' + (material.userData.kind ?? '');
  return material;
}
