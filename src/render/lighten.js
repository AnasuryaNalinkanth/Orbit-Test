// Gives back what the page no longer needs. Shapes and pictures are copied to the graphics card the first time they
// are drawn; after that the page's own copy is only a second one. Call lighten() once everything that reads shapes or
// pictures (the ray tree, the solid parts, the story's own cutting) has run.
import * as THREE from 'three';
const gone = () => { throw new Error('this shape was given back to save memory: see render/lighten.js'); };

function drop(a) { // its count stays, which is all that drawing needs
  a.array = new a.array.constructor(0); a.getX = a.getY = a.getZ = a.getW = gone; Object.defineProperty(a, 'needsUpdate', { set: gone });
}
THREE.BufferAttribute.prototype.onUploadCallback = function () { this.onCard = true; if (this.spare) drop(this); };

/** Every fixed shape and picture below the scene, except below the objects in `keep`, on bodies, where userData.live is set, and small ones. Returns how much that is in bytes; what has not been drawn yet goes when it is. */
export function lighten(gl, scene, textures, keep = []) {
  const free = new Set(), held = new Set(); let bytes = 0;
  scene.traverse((o) => {
    const g = o.geometry; if (!g) return; let own = !o.isMesh || o.isSkinnedMesh || g.userData.live; for (let p = o; p && !own; p = p.parent) own = keep.includes(p);
    if (!own) { let size = 0; for (const a of [...Object.values(g.attributes), g.index]) size += a?.array?.byteLength ?? 0; own = size < 2e5; } // small ones are not worth it
    if (!own && !g.boundingSphere) g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) if (a) (own || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage ? held : free).add(a);
  });
  for (const a of free) if (!held.has(a)) { bytes += a.array.byteLength; if (a.onCard) drop(a); else a.spare = true; }
  let left = textures.filter((t) => t?.image instanceof ImageBitmap); const step = () => { left = left.filter((t) => { if (!gl.properties.get(t).__webglTexture) return true; bytes += t.image.width * t.image.height * 4; t.image.close(); return false; }); if (left.length) setTimeout(step, 2000); }; step();
  return bytes;
}
