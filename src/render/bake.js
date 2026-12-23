// Loads the offline bake (lightmap atlas + irradiance probe volume) produced by
// the C++ path tracer. Falls back to a flat placeholder so the game still runs
// before the first bake.

import * as THREE from 'three';
import { getBin } from '../engine/getBin.js';
import { lighting } from './materials.js';

export async function loadBake(atlas, hash) {
  try {
    const man = await (await fetch('./bake/manifest.json')).json();
    if (man.atlas.width !== atlas.width || man.atlas.height !== atlas.height || man.sceneHash !== hash) throw new Error('atlas mismatch, re-run npm run bake');
    const lmBuf = await getBin('./bake/' + man.lightmap.file);
    const lightmap = new THREE.DataTexture(new Uint16Array(lmBuf), man.atlas.width, man.atlas.height, THREE.RGBAFormat, THREE.HalfFloatType);
    lightmap.minFilter = lightmap.magFilter = THREE.LinearFilter;
    lightmap.flipY = false; lightmap.channel = 1; lightmap.needsUpdate = true;
    const p = man.probes;
    const vols = [];
    for (let i = 0; i < 4; i++) {
      const buf = await getBin(`./bake/${p.files[i]}`);
      const t = new THREE.Data3DTexture(new Uint16Array(buf), p.dims[0], p.dims[1], p.dims[2]);
      t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      vols.push(t);
    }
    lighting.uProbe0.value = vols[0]; lighting.uProbe1.value = vols[1]; lighting.uProbe2.value = vols[2]; lighting.uProbe3.value = vols[3];
    // probe texel centres: uvw = (p - min) / size, where min/size span the outer texel centres ± half a cell
    const cell = p.spacing;
    lighting.uProbeMin.value.set(p.min[0] - cell / 2, p.min[1] - cell / 2, p.min[2] - cell / 2);
    lighting.uProbeSize.value.set(p.dims[0] * cell, p.dims[1] * cell, p.dims[2] * cell);
    lighting.uProbeOn.value = 1;
    return { lightmap, manifest: man, baked: true };
  } catch (e) {
    console.warn('[bake] using placeholder lighting:', e.message);
    const data = new Uint16Array(4).fill(0);
    const one = THREE.DataUtils.toHalfFloat(0.9), zero = THREE.DataUtils.toHalfFloat(0);
    data.set([one, one, one, zero]);
    const lightmap = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    lightmap.channel = 1; lightmap.needsUpdate = true;
    lighting.uProbeOn.value = 0;
    return { lightmap, manifest: null, baked: false };
  }
}
