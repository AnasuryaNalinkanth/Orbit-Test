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

/** Vertex tint is stored as sqrt(colour / 4) so it can brighten as well as darken. */
export function tinted(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = (s, r) => {
    prev?.call(material, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTint; attribute vec3 aRest; varying vec4 vTint; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint; vRest = aRest;')
      .replace('vLocalP = transformed;', 'vLocalP = aRest;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint; varying vec3 vRest;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 4.0 * vTint.rgb * vTint.rgb;');
    if (material.userData.kind === 'metalMask') s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifdef EXTERIOR\nuniform float uSuitFill;\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef EXTERIOR\ntotalEmissiveRadiance += diffuseColor.rgb * uSuitFill;\n#endif').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vTint.a; roughnessFactor = mix(roughnessFactor, 0.32, vTint.a);'); // bare metal rings on cloth
  };
  material.customProgramCacheKey = () => key + ':tinted:' + (material.userData.kind ?? '');
  return material;
}
