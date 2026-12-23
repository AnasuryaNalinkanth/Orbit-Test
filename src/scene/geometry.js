// Turns the station definition's planar surfaces into triangle meshes with
// two UV sets: uv (world-scaled material tiling) and uv1 (lightmap atlas).
// Pure JS (uses three's ShapeUtils for triangulation only), so the exact same
// triangles feed the WebGL renderer and the C++ path tracer.

import { ShapeUtils, Vector2 } from 'three';
import { surfacePoint } from './stationDef.js';
import { CHART_SIZES } from './chartSizes.js';

export const LIGHTMAP_DENSITY = 40; // texels per metre
export const ATLAS_PAD = 2;

/** Material tiling (metres per texture repeat) and texture-space offsets. */
export const MATERIAL_TILING = {
  rackwall: { su: 8.4, sv: 2.1, ov: 0.5 },
  deck: { su: 2.1, sv: 2.1, ov: 0.5 },
  overhead: { su: 8.4, sv: 2.1, ov: 0.5 },
  standoff: { su: 2.1, sv: 2.1, ov: 0 },
  bulkhead: { su: 2.1, sv: 2.1, ov: 0.5 },
  tunnel: { su: 2.1, sv: 2.1, ov: 0.5 },
  cupolaFrame: { su: 1.0, sv: 1.0, ov: 0 },
  cq: { su: 2.1, sv: 2.1, ov: 0 },
  vehiclehatch: { su: 2.1, sv: 2.1, ov: 0.5 },
};

/** Albedo used by the baker for each material (linear RGB, measured average of the generated textures). */
export const BAKE_ALBEDO = {
  rackwall: [0.55, 0.55, 0.53], deck: [0.45, 0.46, 0.45], overhead: [0.58, 0.58, 0.56], standoff: [0.33, 0.35, 0.37],
  bulkhead: [0.66, 0.66, 0.64], tunnel: [0.6, 0.6, 0.58], cupolaFrame: [0.10, 0.10, 0.11], cq: [0.62, 0.58, 0.5],
  vehiclehatch: [0.6, 0.6, 0.6], occluder: [0.4, 0.4, 0.4],
};

/** Shelf-pack chart rectangles into an atlas of fixed width. */
export function packAtlas(charts, width = 1024) {
  const order = charts.map((c, i) => i).sort((a, b) => charts[b].h - charts[a].h || charts[b].w - charts[a].w);
  let x = 0, y = 0, shelfH = 0;
  for (const i of order) {
    const c = charts[i];
    if (c.w > width) throw new Error(`chart ${c.id} wider than atlas (${c.w}px)`);
    if (x + c.w > width) { x = 0; y += shelfH; shelfH = 0; }
    c.x = x; c.y = y; x += c.w; shelfH = Math.max(shelfH, c.h);
  }
  const used = y + shelfH;
  let height = 1; while (height < used) height *= 2;
  return { width, height, used };
}

/**
 * Build triangle data for every surface.
 * Returns { atlas, meshes: [{surface, positions, normals, uvs, uv1s, indices}] }
 */
export function buildSurfaceMeshes(station, { density = LIGHTMAP_DENSITY, atlasWidth = 1024, sizes = density === LIGHTMAP_DENSITY ? CHART_SIZES : {} } = {}) {
  // Computers differ in the last digit of a sine, which can round a size up by one texel and move every chart after it.
  const texels = (id, k, metres) => { const n = Math.ceil(metres * density) + 2 * ATLAS_PAD, kept = sizes[id]?.[k]; return Math.abs(kept - n) <= 1 ? kept : n; };
  const charts = [];
  const items = [];
  for (const s of station.surfaces) {
    const xs = s.outer.map((p) => p[0]), ys = s.outer.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const chart = s.bake ? { id: s.id, w: texels(s.id, 0, x1 - x0), h: texels(s.id, 1, y1 - y0), x0, y0 } : null;
    if (chart) charts.push(chart);
    items.push({ s, chart, x0, y0 });
  }
  const atlas = packAtlas(charts, atlasWidth);
  const meshes = [];
  for (const { s, chart } of items) {
    const contour = s.outer.map(([x, y]) => new Vector2(x, y));
    const holes = s.holes.map((h) => h.map(([x, y]) => new Vector2(x, y)));
    const faces = ShapeUtils.triangulateShape(contour, holes);
    const pts2 = [...s.outer, ...s.holes.flat()];
    const n = pts2.length;
    // wall labels read upright: turn the texture half way round where its up axis points at the deck
    const turn = (s.mat === 'rackwall' || s.mat === 'bulkhead') && s.ey[1] < 0 ? -1 : 1;
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2), uv1s = new Float32Array(n * 2);
    const tile = MATERIAL_TILING[s.mat] || { su: 2, sv: 2, ov: 0 };
    for (let i = 0; i < n; i++) {
      const P = surfacePoint(s, pts2[i]);
      positions.set(P, i * 3); normals.set(s.n, i * 3);
      uvs[i * 2] = turn * pts2[i][0] / tile.su; uvs[i * 2 + 1] = turn * pts2[i][1] / tile.sv + tile.ov;
      if (chart) {
        uv1s[i * 2] = (chart.x + ATLAS_PAD + (pts2[i][0] - chart.x0) * density) / atlas.width;
        uv1s[i * 2 + 1] = (chart.y + ATLAS_PAD + (pts2[i][1] - chart.y0) * density) / atlas.height;
      }
    }
    // triangulateShape winding follows the 2D contour; ensure triangles face +n (CCW seen from n side)
    const indices = new Uint32Array(faces.length * 3);
    faces.forEach((f, k) => {
      const a = pts2[f[0]], b = pts2[f[1]], c = pts2[f[2]];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cr >= 0) indices.set(f, k * 3); else indices.set([f[0], f[2], f[1]], k * 3);
    });
    meshes.push({ surface: s, chart, positions, normals, uvs, uv1s, indices });
  }
  return { atlas, charts, meshes, density };
}

/** Quads for the area lights (emitters for the bake, emissive panels for rendering). */
/** Lamps age: each has its own brightness, the older ones dimmer and yellower. Same every time for a given lamp. */
export function lampAge(id) {
  let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; const u = (h >>> 0) / 4294967296, worn = u < 0.12;
  const b = worn ? 0.5 + u * 1.2 : 0.80 + 0.30 * (u - 0.12) / 0.88, y = worn ? 0.10 : 0.06 * (1.1 - b) / 0.3; return [b, b * (1 - y * 0.6), b * (1 - y * 1.8)];
}

export function lightQuads(station) {
  return station.lights.map((L) => {
    const ey = [L.n[1] * L.ex[2] - L.n[2] * L.ex[1], L.n[2] * L.ex[0] - L.n[0] * L.ex[2], L.n[0] * L.ex[1] - L.n[1] * L.ex[0]];
    const hx = L.size[0] / 2, hy = L.size[1] / 2;
    const corner = (sx, sy) => [0, 1, 2].map((k) => L.p[k] + L.ex[k] * sx * hx + ey[k] * sy * hy);
    return { light: L, corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], emission: L.color.map((c, k) => c * L.radiance * lampAge(L.id)[k]) };
  });
}

const EDGE = 0.2371;
/** Fingerprint of everything the bake depends on, so a stale bake is rejected. */
export function sceneHash(station, built) {
  let h = 2166136261;
  // the odd offset keeps round numbers such as 0.0125 away from the edge where a last-digit difference would change the result
  const mix = (v) => { h = Math.imul(h ^ Math.round(v * 1000 + EDGE), 16777619) >>> 0; };
  for (const m of built.meshes) { m.positions.forEach(mix); m.uv1s.forEach(mix); }
  for (const q of lightQuads(station)) { q.corners.flat().forEach(mix); q.emission.forEach(mix); }
  return h;
}
