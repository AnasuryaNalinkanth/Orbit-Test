// Loads the sharp Earth tiles near the station into a small pool of texture layers.
// Tiles are 22.5 degrees square, 1350 pixels plus a 5-pixel border, about 1.85 km per pixel.
import * as THREE from 'three';

export const NX = 16, NY = 8, TILE = 1350, SIZE = 1360, STRIP = 136;

// decoding happens off the main thread; the data tile's four stacked grey planes become RGBA
const WORKER = `
// the smaller versions of a tile, averaged in linear light where it is colour
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), BACK = Uint8Array.from({ length: 4097 }, (_, i) => { const c = i / 4096; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });
const mips = (top, srgb) => { const out = [top]; let s = Math.sqrt(top.length / 4), from = top;
  while (s > 1) { const n = s >> 1, to = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = (2 * y * s + 2 * x) * 4, b = a + s * 4, o = (y * n + x) * 4; for (let k = 0; k < 4; k++) to[o + k] = srgb && k < 3 ? BACK[((LIN[from[a + k]] + LIN[from[a + 4 + k]] + LIN[from[b + k]] + LIN[from[b + 4 + k]]) * 1024) | 0] : (from[a + k] + from[a + 4 + k] + from[b + k] + from[b + 4 + k] + 2) >> 2; } out.push(to); from = to; s = n; }
  return out; };
onmessage = async ({ data: { id, base, size } }) => {
  try {
    const get = async (k) => { const r = await fetch(base + k + '_' + id + '.webp'); if (!r.ok) throw new Error(r.status); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }); };
    const [c, d] = await Promise.all([get('c'), get('d')]);
    const x = new OffscreenCanvas(size, size * 4).getContext('2d', { willReadFrequently: true });
    const read = (bm, h) => { x.drawImage(bm, 0, 0); bm.close(); return x.getImageData(0, 0, size, h).data; };
    const col = new Uint8Array(read(c, size).buffer), g = read(d, size * 4), n = size * size, dat = new Uint8Array(n * 4);
    for (let q = 0; q < 4; q++) for (let i = 0, o = q * n * 4; i < n; i++) dat[i * 4 + q] = g[o + i * 4];
    const a = mips(new Uint8Array(col), true), b = mips(dat, false); postMessage({ id, maps: [a, b] }, [...a, ...b].map((m) => m.buffer));
  } catch (e) { postMessage({ id, error: String(e) }); }
};`;

export class EarthTiles {
  constructor(gl, layers, base = new URL('./earth/', document.baseURI).href) {
    this.gl = gl; this.base = base; this.layers = layers;
    const pool = (srgb) => {
      const t = new THREE.DataArrayTexture(null, SIZE, SIZE, layers);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
      t.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
      t.needsUpdate = true; t.source.dataReady = false; // allocate now, fill layer by layer
      gl.initTexture(t); t.generateMipmaps = false; return t; // room for every size is there now; each tile brings its own
    };
    this.colour = pool(true); this.data = pool(false);
    this.index = new THREE.DataTexture(new Uint8Array(NX * NY * 4), NX, NY); // r = layer + 1, g = fade-in
    this.index.needsUpdate = true;
    this.slots = Array.from({ length: layers }, () => ({ id: null, fade: 0, seen: -1 }));
    this.pending = new Set(); this.failed = new Set(); this.ready = []; this.frame = 0;
    this.worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
    this.worker.onmessage = ({ data }) => { if (data.error) { this.pending.delete(data.id); this.failed.add(data.id); setTimeout(() => this.failed.delete(data.id), 15000); console.warn('Earth tile', data.id, data.error); } else this.ready.push(data); };
  }
  /** Tiles in view from a point (km, Earth frame), nearest first. */
  wanted(cam) {
    const r = cam.length(), horizon = Math.acos(Math.min(1, 6371 / r)) + 0.03, up = cam.clone().divideScalar(r), v = new THREE.Vector3(), out = [];
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      let best = 9;
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { // a 5 x 5 grid of points over the tile
        const lon = ((x + i / 4) / NX * 2 - 1) * Math.PI, lat = (0.5 - (y + j / 4) / NY) * Math.PI, c = Math.cos(lat);
        best = Math.min(best, v.set(c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)).angleTo(up));
      }
      if (best < horizon) out.push([best, `${x}_${y}`]);
    }
    return out.sort((a, b) => a[0] - b[0]).slice(0, this.layers).map((q) => q[1]);
  }
  update(cam, dt) {
    if (this.frame++ % 20 === 0) {
      for (const id of this.wanted(cam)) {
        const s = this.slots.find((q) => q.id === id);
        if (s) s.seen = this.frame;
        else if (this.pending.size < 4 && !this.pending.has(id) && !this.failed.has(id)) { this.pending.add(id); this.worker.postMessage({ id, base: this.base, size: SIZE }); }
      }
    }
    // a tile goes to the graphics card in thin strips, a few in each frame, and is shown once it is all there
    if (!this.job && this.ready.length) {
      const tile = this.ready.shift(), slot = this.slots.reduce((a, b) => (b.seen < a.seen ? b : a)), layer = this.slots.indexOf(slot), strips = [];
      if (slot.id) this.mark(slot.id, 0, 0); Object.assign(slot, { id: null, seen: this.frame });
      tile.maps.forEach((sizes, t) => sizes.forEach((px, level) => { const s = SIZE >> level; for (let y = 0; y < s; y += STRIP) strips.push([t, level, s, y, Math.min(STRIP, s - y), px]); }));
      this.job = { id: tile.id, slot, layer, strips };
    }
    if (this.job) {
      const { id, slot, layer, strips } = this.job; let left = dt > 0 ? 2.5 * STRIP * SIZE : Infinity; // points per frame; all at once while time stands still
      while (strips.length && left > 0) { const [t, level, s, y, h, px] = strips.shift(); this.send(t ? this.data : this.colour, layer, level, s, y, h, px); left -= s * h; }
      if (!strips.length) { this.pending.delete(id); Object.assign(slot, { id, fade: 0, seen: this.frame }); this.job = null; }
    }
    this.slots.forEach((s, i) => { if (s.id && s.fade < 1) { s.fade = Math.min(1, s.fade + Math.max(dt, 1 / 120) * 1.5); this.mark(s.id, i + 1, s.fade); } });
  }
  send(texture, layer, level, size, y, rows, px) {
    const c = this.gl.getContext(), S = this.gl.state, set = (k, v) => (S.pixelStorei ? S.pixelStorei(k, v) : c.pixelStorei(k, v)); S.bindTexture(c.TEXTURE_2D_ARRAY, this.gl.properties.get(texture).__webglTexture);
    set(c.UNPACK_FLIP_Y_WEBGL, false); set(c.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); set(c.UNPACK_ALIGNMENT, 4);
    c.texSubImage3D(c.TEXTURE_2D_ARRAY, level, 0, y, layer, size, rows, 1, c.RGBA, c.UNSIGNED_BYTE, px, y * size * 4);
  }
  mark(id, layer, fade) { const [x, y] = id.split('_').map(Number), k = (y * NX + x) * 4, d = this.index.image.data; d[k] = layer; d[k + 1] = Math.round(fade * 255); this.index.needsUpdate = true; }
  /** True once every tile in view is loaded and fully shown. */
  settled(cam) { return this.wanted(cam).every((id) => this.failed.has(id) || this.slots.some((s) => s.id === id && s.fade >= 1)); }
}

/** GLSL: earthMaps(direction, colour, data) reads the sharp tile where one is loaded, else the whole-globe map. */
export const TILES_GLSL = /* glsl */ `
  uniform sampler2D uTileIndex; uniform mediump sampler2DArray uTileColour, uTileData; uniform float uTilesOn;
  void earthMaps(vec3 p, out vec3 colour, out vec4 data) {
    vec2 uv = dirToEquirect(p), dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= round(dx.x); dy.x -= round(dy.x); // the date line
    colour = textureGrad(uAlbedo, uv, dx, dy).rgb; data = textureGrad(uAux, uv, dx, dy);
    if (uTilesOn < 0.5) return;
    vec2 g = vec2(uv.x, 1.0 - uv.y) * vec2(${NX}.0, ${NY}.0), cell = min(floor(g), vec2(${NX - 1}.0, ${NY - 1}.0));
    vec4 slot = texelFetch(uTileIndex, ivec2(cell), 0);
    if (slot.r <= 0.0) return;
    vec3 at = vec3(((g - cell) * ${TILE}.0 + 5.0) / ${SIZE}.0, floor(slot.r * 255.0 + 0.5) - 1.0);
    vec2 s = vec2(${NX}.0, -${NY}.0) * ${(TILE / SIZE).toFixed(6)};
    colour = mix(colour, textureGrad(uTileColour, at, dx * s, dy * s).rgb, slot.g);
    data = mix(data, textureGrad(uTileData, at, dx * s, dy * s), slot.g);
  }
`;
