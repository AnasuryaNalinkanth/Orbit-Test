// Station materials: MeshStandardMaterial extended through onBeforeCompile with
//  - baked lightmap (uv1) whose alpha carries "Earth visibility through windows",
//    scaled at runtime by the current Earth radiance (dynamic earthshine),
//  - an L1 irradiance-probe volume for objects without lightmaps,
//  - micro-normal detail and fingerprint/smudge roughness variation,
//  - subtle per-object colour variation for instanced props.

import * as THREE from 'three';

export const MAX_ZONES = 10;
const vecs = () => Array.from({ length: MAX_ZONES }, () => new THREE.Vector3());

export const lighting = {
  uShadowSpin: { value: 0 }, // turns the soft-shadow sampling pattern each frame so TAA blends it away
  uSuitFill: { value: 0 },   // sunlight the white suit throws back onto itself
  uEnvArray: { value: null }, uZoneN: { value: 0 }, uZoneMin: { value: vecs() }, uZoneMax: { value: vecs() }, uZonePos: { value: vecs() },
  uEarthshine: { value: new THREE.Vector3(0, 0, 0) },
  uBurn: { value: 0 }, // how hot the front of the station is, 0 to 1 (chapters 10 and 11)
  uProbe0: { value: null }, uProbe1: { value: null }, uProbe2: { value: null }, uProbe3: { value: null },
  uProbeMin: { value: new THREE.Vector3() }, uProbeSize: { value: new THREE.Vector3(1, 1, 1) },
  uProbeOn: { value: 0 },
  uAmbientFallback: { value: new THREE.Vector3(0.35, 0.35, 0.33) },
  uLightScale: { value: 1.0 },
  uAO: { value: null }, uAoOn: { value: 0 }, uRt: { value: null }, uRtOn: { value: 0 }, uRtRes: { value: new THREE.Vector2(1, 1) }, // screen-space occlusion, rendered before the scene
  uDepth: { value: null }, uDepthOn: { value: 0 }, // how far away the solid things are, drawn before the scene (vapour)
  uDetail: { value: null }, uSmudge: { value: null },
  uPowerOn: { value: 0 }, uPower: { value: Array.from({ length: MAX_ZONES }, () => new THREE.Vector3(1, 1, 1)) }, uPool: { value: Array.from({ length: MAX_ZONES }, () => new THREE.Vector4()) }, // lamps failing or turning red, room by room
};
/** The colour each room's lamps have left, 1 when all is well. Costs nothing while uPowerOn is 0. Needs the zone uniforms. */
export const POWER_GLSL = /* glsl */ `
  uniform float uPowerOn; uniform vec3 uPower[${MAX_ZONES}]; uniform vec4 uPool[${MAX_ZONES}]; // xyz: the lamps still working in a room, w: 1 / reach squared, 0 when all of them do
  vec3 lampPower(vec3 p) {
    if (uPowerOn < 0.5) return vec3(1.0);
    float best = 1e9; vec3 c = vec3(1.0);
    for (int i = 0; i < uZoneN; i++) { vec3 o = max(max(uZoneMin[i] - p, p - uZoneMax[i]), vec3(0.0)); float e = dot(o, o); if (e < best) { best = e; vec3 q = p - uPool[i].xyz; c = uPower[i] * max(0.10, exp(-dot(q, q) * uPool[i].w)); } }
    return c;
  }`;
export const ZONES_GLSL = `uniform int uZoneN; uniform vec3 uZoneMin[${MAX_ZONES}], uZoneMax[${MAX_ZONES}];`;
/** A plain glowing material (lamp panels) that follows its room's power. */
export function patchLamps(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uZoneN: lighting.uZoneN, uZoneMin: lighting.uZoneMin, uZoneMax: lighting.uZoneMax, uPowerOn: lighting.uPowerOn, uPower: lighting.uPower, uPool: lighting.uPool });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + ZONES_GLSL + POWER_GLSL).replace('#include <color_vertex>', '#include <color_vertex>\nif (uPowerOn > 0.5) { vec3 lp = lampPower((modelMatrix * vec4(position, 1.0)).xyz); vColor.rgb *= lp * vec3(0.42, 0.42 * smoothstep(0.0, 0.4, lp.g / max(lp.r, 1e-5)) + 0.02, 0.42 * smoothstep(0.0, 0.4, lp.b / max(lp.r, 1e-5)) + 0.01); } // a dim lamp keeps its colour instead of burning out');
  };
  return mat;
}

// three's PMREM lookup, retargeted at one layer of the per-module texture array
const LAYERED_PMREM = (() => {
  const src = THREE.ShaderChunk.cube_uv_reflection_fragment;
  const at = (t) => { const i = src.lastIndexOf(t); if (i < 0) throw new Error('three.js PMREM shader changed: no ' + t); return i; };
  const cut = (from, to) => src.slice(at(from), at(to)); // the built three.js has no comments to cut on
  const code = cut('vec3 bilinearCubeUV', '#define cubeUV_r0') + cut('vec4 textureCubeUV', '#endif');
  const out = code.replaceAll('bilinearCubeUV', 'layerBilinear').replaceAll('textureCubeUV', 'layerCubeUV')
    .replaceAll('sampler2D envMap', 'float layer')
    .replace('texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) )', 'textureGrad( uEnvArray, vec3( uv, layer ), vec2( 0.0 ), vec2( 0.0 ) )')
    .replace('texture2D( envMap, uv )', 'texture( uEnvArray, vec3( uv, layer ) )').replaceAll('( envMap,', '( layer,');
  if (/envMap/.test(out)) throw new Error('three.js PMREM shader changed: update LAYERED_PMREM');
  return out;
})();

// The sun is light 0 with the wide shadow map; light 1 has no colour and only supplies a sharp
// shadow map around the player, which takes over inside its box.
const SUN_LIGHTS = (() => {
  const call = 'getShadow( directionalShadowMap[ i ],';
  const src = THREE.ShaderChunk.lights_fragment_begin, line = src.split('\n').find((l) => l.includes(call));
  if (!line) throw new Error('three.js light loop changed: update SUN_LIGHTS');
  const near = line.slice(line.indexOf('getShadow('), line.lastIndexOf(' : 1.0')).replaceAll('directionalLightShadow.', 'directionalLightShadows[ 1 ].').replaceAll('[ i ]', '[ 1 ]');
  return src.replace(line, `#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1
      if ( directLight.visible && receiveShadow ) {
        vec2 nearP = abs( vDirectionalShadowCoord[ 1 ].xy - 0.5 );
        float nearW = 1.0 - smoothstep( 0.42, 0.49, max( nearP.x, nearP.y ) );
        float sh = nearW > 0.0 ? ${near} : 1.0;
        if ( nearW < 1.0 ) sh = mix( ${line.slice(line.indexOf('getShadow('), line.lastIndexOf(' : 1.0'))}, sh, nearW );
        directLight.color *= sh;
      }
    #elif UNROLLED_LOOP_INDEX == 0
      ${line}
    #endif`);
})();

const SHADOW_PARS = (() => {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment, a = 'interleavedGradientNoise( gl_FragCoord.xy ) * PI2';
  if (!src.includes(a)) throw new Error('three.js shadow filter changed: update SHADOW_PARS');
  return 'uniform float uShadowSpin;\n' + src.replaceAll(a, `( interleavedGradientNoise( gl_FragCoord.xy ) + uShadowSpin ) * PI2`);
})();

/**
 * @param mat    a MeshStandardMaterial / MeshPhysicalMaterial
 * @param opts   { probes, detailScale, detailStrength, smudge, lightmapped }
 */
export function patchMaterial(mat, opts = {}) {
  const { probes = !mat.lightMap, exterior = false, detailScale = [6, 6], detailStrength = 0.12, smudge = 0.5 } = opts;
  mat.onBeforeCompile = (shader) => {
    if (exterior) shader.defines = { ...shader.defines, EXTERIOR: '' };
    Object.assign(shader.uniforms, lighting, {
      uDetailScale: { value: new THREE.Vector2(...detailScale) }, uDetailStrength: { value: detailStrength }, uSmudgeAmt: { value: smudge },
    });
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', SHADOW_PARS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nvarying vec2 vDetailUv;\nvarying vec3 vLocalP;\n#ifndef EXTERIOR\nvarying vec3 vPower;\n' + ZONES_GLSL + POWER_GLSL + '\n#endif')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wpP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpP = instanceMatrix * wpP;
        #endif
        wpP = modelMatrix * wpP;
        vWorldP = wpP.xyz;
        #ifndef EXTERIOR
          vPower = lampPower(vWorldP); // by corner, so the light fades from room to room through a hatchway
        #endif
        vDetailUv = uv;
        vLocalP = transformed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldP; varying vec2 vDetailUv; varying vec3 vLocalP;
        uniform vec3 uEarthshine, uProbeMin, uProbeSize, uAmbientFallback;
        uniform float uProbeOn, uLightScale, uDetailStrength, uSmudgeAmt; uniform vec2 uDetailScale;
        uniform highp sampler3D uProbe0, uProbe1, uProbe2, uProbe3;
        uniform sampler2D uDetail, uSmudge, uAO, uRt; uniform float uAoOn, uRtOn; uniform vec2 uRtRes;
        #ifdef EXTERIOR
          uniform float uBurn;
          #define LAMP_POWER 1.0
        #else
          #define LAMP_POWER vPower
        #endif
        #ifndef EXTERIOR
          uniform mediump sampler2DArray uEnvArray; varying vec3 vPower; uniform float uPowerOn; uniform vec3 uPower[${MAX_ZONES}];
          uniform int uZoneN; uniform vec3 uZoneMin[${MAX_ZONES}], uZoneMax[${MAX_ZONES}], uZonePos[${MAX_ZONES}];
        #endif
        vec3 probeIrradiance(vec3 p, vec3 n, out float earthVis) {
          if (uProbeOn < 0.5) { earthVis = 0.0; return uAmbientFallback * (0.75 + 0.25 * n.y); }
          vec3 uvw = (p - uProbeMin) / uProbeSize;
          vec4 a = texture(uProbe0, uvw), b = texture(uProbe1, uvw), c = texture(uProbe2, uvw), d = texture(uProbe3, uvw);
          earthVis = max(a.w + b.w * n.x + c.w * n.y + d.w * n.z, 0.0);
          return max(a.rgb + b.rgb * n.x + c.rgb * n.y + d.rgb * n.z, vec3(0.0));
        }`)
      .replace('#include <cube_uv_reflection_fragment>', `#include <cube_uv_reflection_fragment>
        #if !defined( EXTERIOR ) && defined( ENVMAP_TYPE_CUBE_UV )
          ${LAYERED_PMREM}
          // where the reflected ray meets the walls of room i, seen from that room's capture point
          vec3 roomLookup(int i, vec3 d, float rough) {
            vec3 p = clamp(vWorldP, uZoneMin[i] + 0.02, uZoneMax[i] - 0.02);
            vec3 inv = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-5);
            vec3 t = max((uZoneMin[i] - p) * inv, (uZoneMax[i] - p) * inv);
            return layerCubeUV(float(i), p + d * min(t.x, min(t.y, t.z)) - uZonePos[i], rough).rgb * (uPowerOn > 0.5 ? uPower[i] : vec3(1.0));
          }
          float gMetal = 0.0; // paint blurs what it mirrors much more than bare metal does
          vec3 roomCapture(vec3 d, float rough);
          // glossy surfaces take the live traced reflection; it fades to the captured one as they get duller
          vec3 roomReflection(vec3 d, float rough) {
            vec3 c = roomCapture(d, rough); float k = uRtOn * (1.0 - mix(smoothstep(0.1, 0.28, rough), smoothstep(0.24, 0.46, rough), gMetal)); if (k <= 0.0) return c;
            vec2 q = gl_FragCoord.xy / uRtRes; float l = rough * 7.0; vec2 w = 0.75 * exp2(l) / vec2(textureSize(uRt, 0)); // four samples between the texels of the blurred copy, or its blocks would show as blotches
            vec4 t = 0.25 * (textureLod(uRt, q + w * vec2(0.38, 0.92), l) + textureLod(uRt, q + w * vec2(-0.92, 0.38), l) + textureLod(uRt, q + w * vec2(-0.38, -0.92), l) + textureLod(uRt, q + w * vec2(0.92, -0.38), l));
            return mix(c, t.rgb / max(t.a, 0.05), k * smoothstep(0.05, 0.9, t.a));
          }
          vec3 roomCapture(vec3 d, float rough) {
            float d0 = 1e9, d1 = 1e9; int a = 0, b = 0;
            for (int i = 0; i < uZoneN; i++) {
              vec3 o = max(max(uZoneMin[i] - vWorldP, vWorldP - uZoneMax[i]), vec3(0.0));
              float e = dot(o, o);
              if (e < d0) { d1 = d0; b = a; d0 = e; a = i; } else if (e < d1) { d1 = e; b = i; }
            }
            vec3 c = roomLookup(a, d, rough);
            float w = 0.5 - 0.5 * clamp((sqrt(d1) - sqrt(d0)) / 0.35, 0.0, 1.0); // blend through hatchways
            return w > 0.01 ? mix(c, roomLookup(b, d, rough), w) : c;
          }
        #endif`)
      .replace('#include <envmap_physical_pars_fragment>', exterior ? '#include <envmap_physical_pars_fragment>'
        : THREE.ShaderChunk.envmap_physical_pars_fragment.replace('textureCubeUV( envMap, envMapRotation * reflectVec, roughness )', 'vec4( roomReflection( reflectVec, roughness ), 1.0 )'))
      // micro-detail normal blended into the tangent-space normal map
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          // two layers: soft unevenness, and a fine grain that mip-mapping removes with distance
          vec2 det = ( texture2D( uDetail, vDetailUv * uDetailScale ).xy + 1.6 * texture2D( uDetail, vDetailUv.yx * uDetailScale.yx * 5.3 ).xy ) * 2.0 - 2.6;
          mapN.xy = mapN.xy * normalScale + det * uDetailStrength;
          normal = normalize( tbn * mapN );
        #else
          #include <normal_fragment_maps>
          // moulded plastic: a fine pebble grain laid on from the side the surface faces, fading out with distance
          { vec3 fn = abs( normalize( cross( dFdx( vLocalP ), dFdy( vLocalP ) ) + 1e-9 ) );
            vec2 gu = fn.x > fn.y && fn.x > fn.z ? vLocalP.yz : fn.y > fn.z ? vLocalP.xz : vLocalP.xy;
            vec2 grain = texture2D( uDetail, gu * 14.0 ).xy * 2.0 - 1.0;
            vec3 gt = normalize( abs( normal.y ) < 0.9 ? cross( normal, vec3( 0.0, 1.0, 0.0 ) ) : cross( normal, vec3( 1.0, 0.0, 0.0 ) ) );
            normal = normalize( normal + ( gt * grain.x + cross( normal, gt ) * grain.y ) * uDetailStrength ); }
        #endif`)
      // fingerprints and smudges: glossier, slightly darker patches
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float smudge = texture2D(uSmudge, vDetailUv * uDetailScale * 0.37).r * uSmudgeAmt;
        roughnessFactor = clamp(mix(roughnessFactor, roughnessFactor * 0.45 + 0.08, smudge), 0.04, 1.0);`)
      // specular anti-aliasing: where the bumpy normal turns quickly between pixels, widen the highlight
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #if !defined( EXTERIOR ) && defined( ENVMAP_TYPE_CUBE_UV )
          gMetal = metalnessFactor;
        #endif
        { vec3 du = dFdx( normal ), dv = dFdy( normal );
          float k = min( 0.5 * ( dot( du, du ) + dot( dv, dv ) ), 0.18 );
          material.roughness = sqrt( sqrt( saturate( pow4( material.roughness ) + k ) ) ); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef EXTERIOR
        if (uBurn > 0.0) { // thin air rams into whatever faces forward (+x) and heats it, hardest on edges and at the very front
          vec3 bn = inverseTransformDirection(normal, viewMatrix); float lead = smoothstep(1.0, 15.0, vWorldP.x), ram = pow(max(bn.x * 0.92 + 0.10, 0.0), 1.6), b = uBurn * lead * ram * (0.80 + 0.20 * sin(uBurn * 40.0 + vWorldP.y * 5.0 + vWorldP.z * 4.0));
          totalEmissiveRadiance += mix(vec3(0.55, 0.035, 0.006), vec3(1.0, 0.24, 0.06), min(1.0, b * 1.6)) * b * 1.3; }
        #endif
        #ifdef USE_EMISSIVEMAP
          totalEmissiveRadiance *= diffuseColor.rgb / max( max( diffuseColor.r, diffuseColor.g ), max( diffuseColor.b, 0.01 ) ); // lamps glow in their own colour
        #endif`)
      .replace('#include <lights_fragment_begin>', SUN_LIGHTS)
      // occlusion dims ambient light only, never direct sun
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if ( uAoOn > 0.0 ) {
          float sao = mix( 1.0, texelFetch( uAO, ivec2( gl_FragCoord.xy ), 0 ).r, uAoOn );
          reflectedLight.indirectDiffuse *= sao;
          reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), sao, material.roughness );
        }`)
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps
        .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '/* diffuse IBL disabled: indirect diffuse comes from the bake */')
        .replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * uLightScale * LAMP_POWER + lightMapTexel.a * uEarthshine;')
        .replace('#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )', `#ifdef EXTERIOR
          { vec3 wn = inverseTransformDirection( normal, viewMatrix ); irradiance += uEarthshine * (2.77 * pow(max(0.5 * (1.0 - wn.y), 0.0), 1.62) + 0.12); } // Earth fills a 70 degree cone below; the constant is light bounced off the station
        #elif !defined( USE_LIGHTMAP )
          { float ev; vec3 wn = inverseTransformDirection( normal, viewMatrix );
            irradiance += probeIrradiance( vWorldP, wn, ev ) * uLightScale * LAMP_POWER + ev * uEarthshine; }
        #endif
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )`));
  };
  // roughness, metalness and occlusion share one texture: read it once, or materials run out of texture slots (16)
  const orm = !!mat.roughnessMap && mat.roughnessMap === mat.metalnessMap, compile = mat.onBeforeCompile;
  if (orm) mat.onBeforeCompile = (shader, r) => {
    compile.call(mat, shader, r); const share = (s) => s.replace('texture2D( metalnessMap, vMetalnessMapUv )', 'texelRoughness').replace('texture2D( aoMap, vAoMapUv )', mat.aoMap === mat.roughnessMap ? 'texelRoughness' : 'texture2D( aoMap, vAoMapUv )');
    shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', share(THREE.ShaderChunk.metalnessmap_fragment)).replace('#include <aomap_fragment>', share(THREE.ShaderChunk.aomap_fragment));
  };
  mat.customProgramCacheKey = () => `station:${!!mat.lightMap}:${probes}:${exterior}:${orm}`;
  return mat;
}

export function createStationMaterials(tex, lightmap) {
  lighting.uDetail.value = tex.detailNormal;
  lighting.uSmudge.value = tex.smudge;
  const std = (set, extra = {}) => {
    const m = new THREE[extra.sheen ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({
      map: tex[`${set}Albedo`], normalMap: tex[`${set}Normal`], roughnessMap: tex[`${set}Orm`], metalnessMap: tex[`${set}Orm`], aoMap: tex[`${set}Orm`],
      roughness: 1, metalness: 1, aoMapIntensity: 0.8, ...extra,
    });
    return m;
  };
  const lm = (m) => { if (lightmap) { m.lightMap = lightmap; m.lightMapIntensity = 1; } return m; };
  const M = {
    rackwall: lm(std('rackwall', { emissiveMap: tex.rackwallEmissive, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.5 })),
    overhead: lm(std('rackwall')),
    deck: lm(std('deck')),
    standoff: lm(std('standoff')),
    bulkhead: lm(std('bulkhead')),
    tunnel: lm(std('bulkhead')),
    cq: lm(std('fabric', { color: new THREE.Color(0.95, 0.92, 0.85) })),
    vehiclehatch: lm(std('metal', { color: new THREE.Color(0.85, 0.86, 0.88) })),
    cupolaFrame: lm(std('cupolaframe')),
  };
  const DETAIL = { rackwall: [28, 7], overhead: [28, 7], cupolaFrame: [3.3, 3.3] }; // one repeat every 30 cm
  for (const [k, m] of Object.entries(M)) patchMaterial(m, { detailScale: DETAIL[k] ?? [7, 7], smudge: k === 'cupolaFrame' ? 0.8 : 0.4 });
  // materials for dressing/props (probe-lit)
  const P = {
    white: std('bulkhead'),
    rim: std('bulkhead', { vertexColors: true }), // hatch rims: darker and barer towards the edge hands grab
    rack: std('rackwall'),
    fabric: std('fabric', { vertexColors: true, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.5, 0.48, 0.42) }),
    anodised: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 }), // dark machined metal
    cloth: std('fabric', { map: null, vertexColors: true, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.4, 0.4, 0.42) }), // white suit fabric, coloured per part
    metal: std('metal'),
    darkMetal: std('metal', { color: new THREE.Color(0.18, 0.18, 0.2) }),
    blueRail: std('rail'),
    plastic: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.0 }),
    cable: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.55 }),
    leaf: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.72, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.25, 0.35, 0.12) }),
    glassDark: new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.08, metalness: 0.0 }),
    visor: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.06, metalness: 1.0 }),
  };
  P.plastic.userData.base = new THREE.Color(0x1a1b1e); // colour of parts that don't name one
  // the same looks outdoors: lit by the sun and the Earth instead of the cabin
  const E = {
    white: std('bulkhead'), metal: std('metal'), darkMetal: std('metal', { color: new THREE.Color(0.18, 0.18, 0.2) }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.45 }),
    mli: std('mli'), hull: std('hull'), hullDS: std('hull', { side: THREE.DoubleSide }),
    solar: std('solar'), rail: new THREE.MeshStandardMaterial({ color: 0xc58a26, roughness: 0.42, metalness: 0.35 }), // gold anodised aluminium
    blanket: new THREE.MeshStandardMaterial({ color: 0xcfccc4, roughness: 0.62 }), // white glass-fibre cloth of the thermal blankets
    paint: std('hull', { normalScale: new THREE.Vector2(0.35, 0.35), color: 0xf4f4f2 }), glass: new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: 0.05 }),
  };
  E.mli.normalScale.setScalar(0.6);
  for (const m of Object.values(P)) patchMaterial(m, { probes: true });
  for (const m of Object.values(E)) patchMaterial(m, { probes: true, exterior: true });
  P.cable.userData.cable = true;
  return { surfaces: M, props: P, exterior: E };
}
