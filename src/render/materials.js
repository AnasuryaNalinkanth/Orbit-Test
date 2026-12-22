// Station materials: MeshStandardMaterial extended through onBeforeCompile with
//  - baked lightmap (uv1) whose alpha carries "Earth visibility through windows",
//    scaled at runtime by the current Earth radiance (dynamic earthshine),
//  - an L1 irradiance-probe volume for objects without lightmaps,
//  - micro-normal detail and fingerprint/smudge roughness variation,
//  - subtle per-object colour variation for instanced props.

import * as THREE from 'three';

export const lighting = {
  uEarthshine: { value: new THREE.Vector3(0, 0, 0) },
  uProbe0: { value: null }, uProbe1: { value: null }, uProbe2: { value: null }, uProbe3: { value: null },
  uProbeMin: { value: new THREE.Vector3() }, uProbeSize: { value: new THREE.Vector3(1, 1, 1) },
  uProbeOn: { value: 0 },
  uAmbientFallback: { value: new THREE.Vector3(0.35, 0.35, 0.33) },
  uLightScale: { value: 1.0 },
  uDetail: { value: null }, uSmudge: { value: null },
};

/**
 * @param mat    a MeshStandardMaterial / MeshPhysicalMaterial
 * @param opts   { probes, detailScale, detailStrength, smudge, lightmapped }
 */
export function patchMaterial(mat, opts = {}) {
  const { probes = !mat.lightMap, exterior = false, detailScale = 6, detailStrength = 0.35, smudge = 0.5 } = opts;
  mat.onBeforeCompile = (shader) => {
    if (exterior) shader.defines = { ...shader.defines, EXTERIOR: '' };
    Object.assign(shader.uniforms, lighting, {
      uDetailScale: { value: detailScale }, uDetailStrength: { value: detailStrength }, uSmudgeAmt: { value: smudge },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nvarying vec2 vDetailUv;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wpP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpP = instanceMatrix * wpP;
        #endif
        wpP = modelMatrix * wpP;
        vWorldP = wpP.xyz;
        vDetailUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldP; varying vec2 vDetailUv;
        uniform vec3 uEarthshine, uProbeMin, uProbeSize, uAmbientFallback;
        uniform float uProbeOn, uLightScale, uDetailScale, uDetailStrength, uSmudgeAmt;
        uniform highp sampler3D uProbe0, uProbe1, uProbe2, uProbe3;
        uniform sampler2D uDetail, uSmudge;
        vec3 probeIrradiance(vec3 p, vec3 n, out float earthVis) {
          if (uProbeOn < 0.5) { earthVis = 0.0; return uAmbientFallback * (0.75 + 0.25 * n.y); }
          vec3 uvw = (p - uProbeMin) / uProbeSize;
          vec4 a = texture(uProbe0, uvw), b = texture(uProbe1, uvw), c = texture(uProbe2, uvw), d = texture(uProbe3, uvw);
          earthVis = max(a.w + b.w * n.x + c.w * n.y + d.w * n.z, 0.0);
          return max(a.rgb + b.rgb * n.x + c.rgb * n.y + d.rgb * n.z, vec3(0.0));
        }`)
      // micro-detail normal blended into the tangent-space normal map
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          vec3 detN = texture2D( uDetail, vDetailUv * uDetailScale ).xyz * 2.0 - 1.0;
          mapN.xy = mapN.xy * normalScale + detN.xy * uDetailStrength;
          normal = normalize( tbn * mapN );
        #else
          #include <normal_fragment_maps>
        #endif`)
      // fingerprints and smudges: glossier, slightly darker patches
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float smudge = texture2D(uSmudge, vDetailUv * uDetailScale * 0.37).r * uSmudgeAmt;
        roughnessFactor = clamp(mix(roughnessFactor, roughnessFactor * 0.45 + 0.08, smudge), 0.04, 1.0);`)
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps
        .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '/* diffuse IBL disabled: indirect diffuse comes from the bake */')
        .replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * uLightScale + lightMapTexel.a * uEarthshine;')
        .replace('#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )', `#ifdef EXTERIOR
          { vec3 wn = inverseTransformDirection( normal, viewMatrix ); irradiance += uEarthshine * 1.5708 * (1.0 - wn.y); }
        #elif !defined( USE_LIGHTMAP )
          { float ev; vec3 wn = inverseTransformDirection( normal, viewMatrix );
            irradiance += probeIrradiance( vWorldP, wn, ev ) * uLightScale + ev * uEarthshine; }
        #endif
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )`));
  };
  mat.customProgramCacheKey = () => `station:${!!mat.lightMap}:${probes}:${exterior}`;
  return mat;
}

export function createStationMaterials(tex, lightmap) {
  lighting.uDetail.value = tex.detailNormal;
  lighting.uSmudge.value = tex.smudge;
  const std = (set, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({
      map: tex[`${set}Albedo`], normalMap: tex[`${set}Normal`], roughnessMap: tex[`${set}Orm`], metalnessMap: tex[`${set}Orm`], aoMap: tex[`${set}Orm`],
      roughness: 1, metalness: 1, aoMapIntensity: 0.8, ...extra,
    });
    return m;
  };
  const lm = (m) => { if (lightmap) { m.lightMap = lightmap; m.lightMapIntensity = 1; } return m; };
  const M = {
    rackwall: lm(std('rackwall', { emissiveMap: tex.rackwallEmissive, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 3.0 })),
    overhead: lm(std('rackwall')),
    deck: lm(std('deck')),
    standoff: lm(std('standoff')),
    bulkhead: lm(std('bulkhead')),
    tunnel: lm(std('bulkhead')),
    cq: lm(std('fabric', { color: new THREE.Color(0.95, 0.92, 0.85) })),
    vehiclehatch: lm(std('metal', { color: new THREE.Color(0.85, 0.86, 0.88) })),
    cupolaFrame: lm(std('cupolaframe', { envMapIntensity: 0.6 })),
  };
  for (const [k, m] of Object.entries(M)) patchMaterial(m, { detailScale: k === 'cupolaFrame' ? 3 : 6, smudge: k === 'cupolaFrame' ? 0.8 : 0.4 });
  // materials for dressing/props (probe-lit)
  const P = {
    white: std('bulkhead'),
    rack: std('rackwall'),
    fabric: std('fabric'),
    metal: std('metal'),
    darkMetal: std('metal', { color: new THREE.Color(0.18, 0.18, 0.2) }),
    blueRail: std('metal', { color: new THREE.Color(0.08, 0.22, 0.6), roughness: 0.6 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.45, metalness: 0.0 }),
    cable: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0 }),
    mli: std('mli'),
    hull: std('mli', { color: new THREE.Color(0.95, 0.95, 0.95) }),
    solar: std('solar', { envMapIntensity: 1.5 }),
    glassDark: new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.08, metalness: 0.0 }),
  };
  P.hullDS = P.hull.clone(); P.hullDS.side = THREE.DoubleSide;
  const outside = new Set([P.hull, P.hullDS, P.mli, P.solar]);
  for (const m of Object.values(P)) patchMaterial(m, { probes: true, exterior: outside.has(m) });
  return { surfaces: M, props: P };
}
