// Asynchronous texture loading (ImageBitmap decode off the main thread where
// supported) with progress reporting and graceful fallbacks.

import * as THREE from 'three';

const BASE = './textures/';
const STATION_SETS = ['rackwall', 'deck', 'standoff', 'bulkhead', 'cupolaframe', 'mli', 'hull', 'fabric', 'metal', 'solar', 'detail', 'rail'];

export async function loadTextures(renderer, onProgress = () => {}) {
  const jobs = [];
  const out = {};
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const add = (key, file, { srgb = false, repeat = true, aniso = 8, mips = true } = {}) => {
    jobs.push(async () => {
      try {
        const res = await fetch(BASE + file);
        if (!res.ok) throw new Error(res.status);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const t = new THREE.Texture(bmp);
        t.flipY = false; // already flipped by createImageBitmap
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        t.anisotropy = Math.min(aniso, maxAniso);
        t.generateMipmaps = mips;
        t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        t.needsUpdate = true;
        out[key] = t;
      } catch (e) {
        console.warn('texture missing, using fallback:', file, e.message);
        out[key] = fallbackTexture(key);
      }
    });
  };
  for (const s of STATION_SETS) {
    add(`${s}Albedo`, `${s}_albedo.png`, { srgb: true });
    add(`${s}Normal`, `${s}_normal.png`);
    add(`${s}Orm`, `${s}_orm.png`);
  }
  add('rackwallEmissive', 'rackwall_emissive.png');
  add('smudge', 'smudge.png');
  add('earthAlbedo', 'earth_albedo.png', { srgb: true, aniso: 16 });
  add('earthAux', 'earth_aux.png', { aniso: 16 });
  add('earthClouds', 'earth_clouds.png', { aniso: 16 });
  add('moon', '../sky/moon.jpg', { srgb: true }); add('moonHeight', '../sky/moon_height.jpg');
  jobs.push(async () => { const r = await fetch('./sky/stars.bin'); if (!r.ok) throw new Error('stars.bin: ' + r.status); out.stars = new Float32Array(await r.arrayBuffer()); });
  let done = 0;
  // limited concurrency keeps memory spikes down while decoding the 4K maps
  const queue = jobs.slice();
  const worker = async () => { while (queue.length) { await queue.shift()(); onProgress(++done / jobs.length); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

function fallbackTexture(key) {
  const k = key.toLowerCase();
  const c = k.includes('normal') ? [128, 128, 255, 255] : k.includes('orm') ? [255, 150, 0, 255] : k.includes('cloud') ? [0, 0, 0, 255] : k.includes('aux') ? [0, 255, 0, 0] : k.includes('earth') ? [10, 30, 70, 255] : [200, 200, 200, 255];
  const t = new THREE.DataTexture(new Uint8Array(c), 1, 1);
  t.needsUpdate = true;
  return t;
}
