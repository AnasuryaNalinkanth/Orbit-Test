#!/usr/bin/env node
// Reproducible texture pipeline. Every texture in public/textures is generated
// here from a single seed: procedural Earth (albedo, aux, clouds), Moon, and all
// station materials (albedo / normal / ORM / emissive). Re-running with the same
// seed produces byte-identical PNGs; tools write a manifest with SHA-256 hashes.
//
//   node tools/gen-textures.mjs            # everything, full resolution
//   node tools/gen-textures.mjs --fast     # half resolution for iteration
//   node tools/gen-textures.mjs --only earth,station,moon

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writePNG } from './png.mjs';
import { paintRacks, makeBrush } from './rack-paint.mjs';
import { Noise3, clamp, smoothstep } from '../src/core/noise.js';
import { RNG } from '../src/core/rng.js';
import { LAND, WATER, MOUNTAINS, DESERTS, FORESTS, CITIES, POPULATED } from '../src/scene/earthData.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'textures');
const args = process.argv.slice(2);
const FAST = args.includes('--fast');
const onlyArg = args.find((a) => a.startsWith('--only'));
const ONLY = onlyArg ? (onlyArg.includes('=') ? onlyArg.split('=')[1] : args[args.indexOf(onlyArg) + 1]).split(',') : null;
const SEED = 1998;
fs.mkdirSync(OUT, { recursive: true });

const manifest = { seed: SEED, fast: FAST, generated: [], tool: 'tools/gen-textures.mjs' };
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

function save(name, w, h, ch, data) {
  const file = path.join(OUT, name);
  writePNG(file, w, h, ch, data);
  const buf = fs.readFileSync(file);
  manifest.generated.push({ name, width: w, height: h, channels: ch, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
  log('wrote', name, `${w}x${h}x${ch}`, `${(buf.length / 1e6).toFixed(2)} MB`);
}
const to8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

// ============================================================================
// EARTH
// ============================================================================
function earth() {
  const W = FAST ? 2048 : 4096, H = W / 2;
  const n1 = new Noise3(SEED + 1), n2 = new Noise3(SEED + 2), n3 = new Noise3(SEED + 3), n4 = new Noise3(SEED + 4);
  const DEG = Math.PI / 180;

  // ---- 1. rasterise coarse land polygons (scanline, even-odd, antimeridian wrap)
  const mask = new Uint8Array(W * H);
  const fillPolys = (polys, value) => {
    for (const poly of polys) {
      const pts = poly.map(([lon, lat]) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H]);
      let ymin = Infinity, ymax = -Infinity;
      for (const p of pts) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
      for (let y = Math.max(0, Math.floor(ymin)); y <= Math.min(H - 1, Math.ceil(ymax)); y++) {
        const yc = y + 0.5, xs = [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const a = pts[i], b = pts[j];
          if ((a[1] > yc) !== (b[1] > yc)) xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) mask[y * W + (((x % W) + W) % W)] = value;
        }
      }
    }
  };
  fillPolys(Object.values(LAND), 255);
  fillPolys(Object.values(WATER), 0);
  log('earth: land mask rasterised');

  // ---- 2. multi-scale blurred masks
  const down = (src, sw, sh, f) => {
    const dw = sw / f, dh = sh / f, out = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += src[(y * f + j) * sw + x * f + i];
      out[y * dw + x] = s / (f * f * 255);
    }
    return out;
  };
  const boxBlur = (f, w, h, r, passes = 3) => {
    let a = f, b = new Float32Array(w * h);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < h; y++) { // horizontal, wrapping
        let s = 0; for (let i = -r; i <= r; i++) s += a[y * w + ((i + w) % w)];
        for (let x = 0; x < w; x++) { b[y * w + x] = s / (2 * r + 1); s += a[y * w + ((x + r + 1) % w)] - a[y * w + ((x - r + w) % w)]; }
      }
      for (let x = 0; x < w; x++) { // vertical, clamped
        let s = 0; for (let i = -r; i <= r; i++) s += b[clamp(i, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[clamp(y + r + 1, 0, h - 1) * w + x] - b[clamp(y - r, 0, h - 1) * w + x]; }
      }
      if (a === f) { a = new Float32Array(a); }
    }
    return a;
  };
  const W2 = W / 2, H2 = H / 2, W8 = W / 8, H8 = H / 8;
  const fine = boxBlur(down(mask, W, H, 2), W2, H2, 2, 2);         // ~25 km transition
  const broad = boxBlur(down(mask, W, H, 8), W8, H8, 4, 3);        // ~400 km: continentality / shelf
  const bilerp = (f, w, h, u, v) => { // u,v in [0,1)
    const x = u * w - 0.5, y = clamp(v * h - 0.5, 0, h - 1.001);
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w, y1 = Math.min(h - 1, y0 + 1);
    return (f[y0 * w + xa] * (1 - fx) + f[y0 * w + xb] * fx) * (1 - fy) + (f[y1 * w + xa] * (1 - fx) + f[y1 * w + xb] * fx) * fy;
  };

  // ---- 3. mountain field (low res stamp, then sampled)
  const MW = W / 4, MH = H / 4, mount = new Float32Array(MW * MH);
  for (const m of MOUNTAINS) {
    for (let i = 0; i + 1 < m.pts.length; i++) {
      const [a0, b0] = m.pts[i], [a1, b1] = m.pts[i + 1];
      const segLen = Math.hypot(a1 - a0, b1 - b0), steps = Math.ceil(segLen / 0.25) + 1;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, lon = a0 + (a1 - a0) * t, lat = b0 + (b1 - b0) * t;
        const cx = ((lon + 180) / 360) * MW, cy = ((90 - lat) / 180) * MH;
        const rpx = (m.w / 360) * MW * 2.2 / Math.max(0.2, Math.cos(lat * DEG));
        const rpy = (m.w / 180) * MH * 2.2;
        for (let y = Math.floor(cy - rpy); y <= Math.ceil(cy + rpy); y++) {
          if (y < 0 || y >= MH) continue;
          for (let x = Math.floor(cx - rpx); x <= Math.ceil(cx + rpx); x++) {
            const dx = (x + 0.5 - cx) / (rpx / 2.2), dy = (y + 0.5 - cy) / (rpy / 2.2);
            const v = m.h * Math.exp(-(dx * dx + dy * dy));
            const k = y * MW + (((x % MW) + MW) % MW);
            if (v > mount[k]) mount[k] = v;
          }
        }
      }
    }
  }
  const blob = (list, lon, lat) => {
    let s = 0;
    for (const [bl, bt, rl, rt, st] of list) {
      let dl = lon - bl; dl = ((dl + 540) % 360) - 180;
      s = Math.max(s, st * Math.exp(-((dl / rl) ** 2 + ((lat - bt) / rt) ** 2)));
    }
    return s;
  };
  log('earth: mountains stamped');

  // ---- 4. per-pixel synthesis
  const albedo = new Uint8Array(W * H * 3), aux = new Uint8Array(W * H * 4);
  const landF = new Float32Array(W * H), aridF = new Float32Array(W2 * H2);
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const C = {
    deep: [0.028, 0.072, 0.165], mid: [0.035, 0.10, 0.21], shelf: [0.06, 0.25, 0.31], reef: [0.16, 0.50, 0.52],
    sand: [0.76, 0.66, 0.50], ochre: [0.70, 0.54, 0.36], redSand: [0.64, 0.40, 0.24], savanna: [0.50, 0.45, 0.28],
    grass: [0.36, 0.40, 0.21], temperate: [0.17, 0.24, 0.11], rainforest: [0.08, 0.17, 0.06], boreal: [0.11, 0.16, 0.10],
    tundra: [0.42, 0.40, 0.33], rock: [0.42, 0.38, 0.33], darkRock: [0.26, 0.24, 0.22], snow: [0.93, 0.95, 0.97], seaIce: [0.80, 0.85, 0.89],
  };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H, lat = 90 - v * 180, cl = Math.cos(lat * DEG), sl = Math.sin(lat * DEG);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, lon = u * 360 - 180;
      const px = cl * Math.cos(lon * DEG), py = cl * Math.sin(lon * DEG), pz = sl;
      // domain warp for fractal coastlines (~0.6° amplitude)
      const wx = n1.fbm(px * 6, py * 6, pz * 6, 3), wy = n1.fbm(px * 6 + 9.1, py * 6 + 3.3, pz * 6 + 1.7, 3);
      const uw = u + (wx * 0.55) / 360 / Math.max(0.25, cl), vw = v + (wy * 0.55) / 180;
      const coastNoise = n2.fbm(px * 40, py * 40, pz * 40, 5) * 0.32 + n2.fbm(px * 160, py * 160, pz * 160, 3) * 0.12;
      const lf = bilerp(fine, W2, H2, uw, vw) + coastNoise;
      const isLand = lf > 0.5;
      const cont = bilerp(broad, W8, H8, u, v);
      const k = y * W + x;
      landF[k] = lf;
      const mtn = bilerp(mount, MW, MH, u, v);
      const ridge = n3.ridged(px * 28, py * 28, pz * 28, 5);
      let elev = isLand ? clamp(0.04 + 0.08 * cont + mtn * (0.45 + 0.75 * ridge) + 0.05 * n3.fbm(px * 12, py * 12, pz * 12, 4)) : 0;
      // aridity / forest / temperature
      const aridN = n4.fbm(px * 5, py * 5, pz * 5, 5) * 0.42 + n4.fbm(px * 22, py * 22, pz * 22, 3) * 0.14;
      const aridB = blob(DESERTS, lon, lat);
      const arid = clamp(aridB * (1.25 + aridN * 1.6) + aridN * 0.25 - 0.12);
      const forest = clamp(blob(FORESTS, lon, lat) + 0.15 * n4.fbm(px * 11 + 4, py * 11, pz * 11, 3));
      if ((y & 1) === 0 && (x & 1) === 0) aridF[(y >> 1) * W2 + (x >> 1)] = arid;
      const absLat = Math.abs(lat);
      const varN = n4.fbm(px * 60, py * 60, pz * 60, 4);
      let col;
      let ice = 0;
      if (isLand) {
        // base biome by latitude
        // smooth latitude zonation with noisy boundaries (no seams)
        const jl = absLat + 7 * n4.fbm(px * 5 + 2, py * 5, pz * 5, 3);
        col = mix3(C.savanna, C.rainforest, clamp(0.25 + forest));
        col = mix3(col, C.grass, smoothstep(14, 30, jl) * (1 - forest));
        col = mix3(col, mix3(C.temperate, C.grass, clamp(0.4 + varN * 2)), smoothstep(34, 46, jl));
        col = mix3(col, C.boreal, smoothstep(50, 58, jl));
        col = mix3(col, C.tundra, smoothstep(63, 71, jl));
        col = mix3(col, C.rainforest, clamp((forest - 0.3) * 1.6) * (1 - smoothstep(20, 30, absLat)));
        // deserts: sand ↔ ochre ↔ red with dune-scale variation
        if (arid > 0.15) {
          const dune = n4.fbm(px * 20, py * 20, pz * 20, 4);
          let sandTone = mix3(C.sand, C.ochre, clamp(0.45 + varN * 1.8 + dune));
          if (lon > 110) sandTone = mix3(sandTone, C.redSand, clamp(0.55 + dune));
          // dark rocky plateaus and volcanic fields within deserts
          sandTone = mix3(sandTone, C.darkRock, smoothstep(0.35, 0.6, n3.fbm(px * 14 + 5, py * 14, pz * 14, 4)) * 0.45);
          col = mix3(col, sandTone, smoothstep(0.1, 0.45, arid));
        }
        // mountains: rock, then snow above a latitude-dependent line
        col = mix3(col, ridge > 0.5 ? C.darkRock : C.rock, smoothstep(0.25, 0.6, elev) * 0.8);
        const snowLine = 0.74 - 0.42 * smoothstep(30, 70, absLat);
        let snow = smoothstep(snowLine, snowLine + 0.1, elev + 0.12 * ridge - 0.08) * 0.9;
        // December: seasonal snow across high northern latitudes
        if (lat > 0) snow = Math.max(snow, smoothstep(50 + 6 * varN, 58, lat) * (0.75 + 0.25 * ridge) * (cont > 0.4 ? 1 : 0.8));
        // permanent ice sheets
        if (lat < -62) snow = 1;
        if (lon > -73 && lon < -11 && lat > 60 && cont > 0.72) snow = Math.max(snow, smoothstep(0.72, 0.85, cont + 0.1 * coastNoise));
        ice = snow;
        col = mix3(col, C.snow, snow);
        // fine variation (fields, soils)
        const fv = 1 + 0.14 * varN + 0.06 * n4.noise(px * 400, py * 400, pz * 400);
        col = col.map((c) => c * fv);
      } else {
        const shelf = smoothstep(0.12, 0.45, lf + cont * 0.15);
        col = mix3(mix3(C.deep, C.mid, clamp(0.5 + varN)), C.shelf, shelf * 0.85);
        // shallow carbonate banks (Bahamas, Great Barrier Reef, Red Sea margins)
        const reef = blob([[-77.5, 24, 2, 1.5, 1], [147, -17, 4, 6, 0.8], [38, 21, 3, 8, 0.4], [-80.5, 24.6, 1.5, 0.6, 0.8], [50.5, 26, 2, 1.5, 0.6]], lon, lat);
        col = mix3(col, C.reef, clamp(reef * shelf * 1.2));
        // sea ice: Arctic in December, thin Antarctic ring
        let si = 0;
        if (lat > 68) si = smoothstep(68 + 6 * varN, 76, lat);
        if (lon < -75 && lon > -95 && lat > 54 && lat < 66) si = Math.max(si, 0.7 + 0.3 * varN); // Hudson Bay freeze-up
        if (lat < -64) si = smoothstep(-64, -69 + 3 * varN, lat) * 0.85;
        si = clamp(si + 0.25 * n2.fbm(px * 90, py * 90, pz * 90, 3) * (si > 0 ? 1 : 0));
        col = mix3(col, C.seaIce, si);
        ice = si;
      }
      const o = k * 3;
      albedo[o] = to8(Math.pow(clamp(col[0]), 1)); albedo[o + 1] = to8(clamp(col[1])); albedo[o + 2] = to8(clamp(col[2]));
      const a4 = k * 4;
      aux[a4] = to8(elev); aux[a4 + 1] = isLand ? 0 : 255; aux[a4 + 2] = 0; aux[a4 + 3] = to8(ice);
    }
    if (y % 256 === 0) log(`earth: row ${y}/${H}`);
  }

  // ---- 5. city lights
  const lights = new Float32Array(W * H);
  const rng = new RNG(SEED + 77);
  const stamp = (lon, lat, intensity, sigmaPx) => {
    const cx = ((lon + 180) / 360) * W, cy = ((90 - lat) / 180) * H;
    const sx = sigmaPx / Math.max(0.2, Math.cos(lat * DEG));
    const r = Math.ceil(sigmaPx * 2.5), rx = Math.ceil(sx * 2.5);
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      if (y < 0 || y >= H) continue;
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / sx, dy = (y + 0.5 - cy) / sigmaPx;
        const kk = y * W + (((x % W) + W) % W);
        lights[kk] += intensity * Math.exp(-0.5 * (dx * dx + dy * dy));
      }
    }
  };
  const pxPerDeg = W / 360;
  const onLand = (lon, lat) => { const x = Math.floor(((lon + 180) / 360) * W), y = Math.floor(((90 - lat) / 180) * H); if (y < 0 || y >= H) return false; return landF[y * W + ((x % W) + W) % W] > 0.5; };
  const aridAt = (lon, lat) => bilerp(aridF, W2, H2, (lon + 180) / 360, (90 - lat) / 180);
  for (const [, lon, lat, wgt] of CITIES) {
    const n = Math.round(120 + wgt * 160), spread = 0.07 + 0.06 * Math.sqrt(wgt);
    stamp(lon, lat, 0.6 + wgt * 0.05, 1.2 * pxPerDeg * 0.04 * Math.sqrt(wgt) + 1.0);
    for (let i = 0; i < n; i++) {
      const r = spread * Math.pow(rng.next(), 1.6) * 3, a = rng.next() * Math.PI * 2;
      const lo = lon + (Math.cos(a) * r) / Math.max(0.2, Math.cos(lat * DEG)), la = lat + Math.sin(a) * r;
      if (!onLand(lo, la)) continue;
      stamp(lo, la, 0.18 * rng.range(0.4, 1.2), rng.range(0.6, 1.4));
    }
  }
  // roads / corridors between neighbouring cities
  for (let i = 0; i < CITIES.length; i++) {
    const [, la0, lt0, w0] = CITIES[i];
    const near = CITIES.map((c, j) => [j, Math.hypot((c[1] - la0) * Math.cos(lt0 * DEG), c[2] - lt0)]).filter(([j, d]) => j !== i && d < 9).sort((a, b) => a[1] - b[1]).slice(0, 2);
    for (const [j, d] of near) {
      const [, la1, lt1] = CITIES[j];
      const steps = Math.ceil(d * 18);
      const bend = rng.range(-0.6, 0.6);
      for (let s = 1; s < steps; s++) {
        const t = s / steps, off = Math.sin(t * Math.PI) * bend;
        const lo = la0 + (la1 - la0) * t - (lt1 - lt0) * off * 0.1, lt = lt0 + (lt1 - lt0) * t + (la1 - la0) * off * 0.1;
        if (!onLand(lo, lt) || !rng.chance(0.5)) continue;
        stamp(lo, lt, 0.05 * Math.min(1, (w0 + 2) / 8), 0.7);
      }
    }
  }
  // rural towns in populated regions
  for (const [lon0, lat0, rl, rt, dens] of POPULATED) {
    const n = Math.round(rl * rt * dens * 90);
    for (let i = 0; i < n; i++) {
      const lo = lon0 + rng.gauss(0, rl * 0.6), la = lat0 + rng.gauss(0, rt * 0.6);
      if (!onLand(lo, la) || aridAt(lo, la) > 0.65) continue;
      stamp(lo, la, rng.range(0.05, 0.22) * dens, rng.range(0.6, 1.3));
    }
  }
  // the Nile valley: a thin bright thread through the dark Sahara
  for (let la = 24; la < 30.5; la += 0.02) { const lo = 32.9 - (la - 24) * 0.28 + Math.sin(la * 3) * 0.25; stamp(lo, la, 0.12, 0.8); }
  // sparse settlements everywhere habitable
  for (let i = 0; i < 70000; i++) {
    const lo = rng.range(-180, 180), la = Math.asin(rng.range(-0.85, 0.95)) / DEG;
    if (!onLand(lo, la) || aridAt(lo, la) > 0.5 || Math.abs(la) > 62) continue;
    stamp(lo, la, rng.range(0.01, 0.06), 0.7);
  }
  for (let k = 0; k < W * H; k++) aux[k * 4 + 2] = to8(1 - Math.exp(-lights[k] * 1.6));
  log('earth: city lights');

  save('earth_albedo.png', W, H, 3, albedo);
  save('earth_aux.png', W, H, 4, aux);

  // ---- 6. clouds
  const clouds = new Uint8Array(W * H);
  const cn = new Noise3(SEED + 11), cw = new Noise3(SEED + 12);
  const vortices = [];
  const vr = new RNG(SEED + 13);
  for (let i = 0; i < 18; i++) { // mid-latitude cyclones
    const hemi = i % 2 ? -1 : 1, lat = hemi * vr.range(38, 62), lon = vr.range(-180, 180);
    vortices.push({ lat, lon, r: vr.range(10, 18), s: hemi * vr.range(1.6, 2.8) });
  }
  for (let i = 0; i < 3; i++) { // tropical cyclones (southern-hemisphere season in December)
    vortices.push({ lat: -vr.range(12, 20), lon: [60, 125, 165][i], r: vr.range(4, 6), s: -vr.range(4, 6), tropical: true });
  }
  const vVec = vortices.map((q) => ({ ...q, c: [Math.cos(q.lat * DEG) * Math.cos(q.lon * DEG), Math.cos(q.lat * DEG) * Math.sin(q.lon * DEG), Math.sin(q.lat * DEG)], cosR: Math.cos(q.r * DEG) }));
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H, lat = 90 - v * 180, cl = Math.cos(lat * DEG), sl = Math.sin(lat * DEG), al = Math.abs(lat);
    const covBase = - 0.22 * Math.exp(-(((al - 24) / 9) ** 2)) + 0.16 * Math.exp(-(((al - 55) / 10) ** 2)) - 0.10 * Math.exp(-(((al - 80) / 8) ** 2));
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, lon = u * 360 - 180;
      const cov = 0.36 + covBase + 0.22 * (0.55 + 0.9 * cw.fbm(Math.cos(lon * DEG) * 3, Math.sin(lon * DEG) * 3, 0.5, 3)) * Math.exp(-(((lat - 6 - 5 * Math.sin(lon * DEG * 2)) / 7) ** 2));
      let p = [cl * Math.cos(lon * DEG), cl * Math.sin(lon * DEG), sl];
      // cyclone swirl: rotate around each vortex axis by an angle falling off with distance
      let vortexBoost = 0;
      for (const q of vVec) {
        const d = p[0] * q.c[0] + p[1] * q.c[1] + p[2] * q.c[2];
        if (d < q.cosR) continue;
        const t = (d - q.cosR) / (1 - q.cosR); // 0 at edge → 1 at centre
        const ang = q.s * t * t * (0.7 + 0.6 * cw.noise(p[0] * 9, p[1] * 9, p[2] * 9));
        p = rotAxis(p, q.c, ang);
        vortexBoost = Math.max(vortexBoost, q.tropical ? t * t * 0.45 - (t > 0.992 ? 0.9 : 0) : t * 0.12);
      }
      // jet-stream stretching: squash noise along latitude circles in mid-latitudes
      const stretch = 1 + 1.6 * Math.exp(-(((al - 48) / 14) ** 2));
      const q0 = p[0] * 2.4, q1 = p[1] * 2.4, q2 = p[2] * 2.4 * stretch;
      const wx = cw.fbm(q0 * 1.3, q1 * 1.3, q2 * 1.3, 4), wy = cw.fbm(q0 * 1.3 + 7, q1 * 1.3 + 2, q2 * 1.3 + 5, 4);
      let n = cn.fbm(q0 + wx * 1.3, q1 + wy * 1.3, q2 + wx * 0.9, 8, 2.0, 0.55) * 0.62 + 0.5;
      // cellular cumulus fields at small scale over oceans
      const cell = 1 - Math.abs(cn.fbm(p[0] * 45, p[1] * 45, p[2] * 45, 2));
      const k = y * W + x;
      const land = landF[k] > 0.5;
      let c = cov + vortexBoost;
      if (land) c -= 0.55 * bilerp(aridF, W2, H2, u, v) + 0.04;
      // marine stratocumulus decks off west coasts (Peru, Namibia, California, Canaries)
      c += 0.35 * blob([[-82, -15, 9, 9, 1], [8, -18, 7, 8, 1], [-125, 27, 8, 6, 0.8], [-20, 25, 6, 5, 0.5]], lon, lat) * (land ? 0 : 1);
      n = n * 0.94 + (cell - 0.5) * 0.05 * (land ? 0.5 : 1.0);
      const thr = 1 - clamp(c, 0.02, 0.98);
      let d = smoothstep(thr - 0.05, thr + 0.2, n);
      // scattered fair-weather cumulus / open cells over subtropical oceans
      const cu = smoothstep(0.62, 0.8, cell + 0.18 * cn.fbm(p[0] * 120, p[1] * 120, p[2] * 120, 3)) * (land ? 0.08 : 0.18) * (1 - smoothstep(55, 70, al));
      d = Math.max(d, cu * smoothstep(0.25, 0.5, n));
      // internal optical-thickness texture (streaks, billows) so decks are not flat white
      const tex = cn.fbm(p[0] * 70, p[1] * 70, p[2] * 70 * stretch, 4) * 0.5 + cn.fbm(p[0] * 220, p[1] * 220, p[2] * 220, 2) * 0.25;
      d = clamp(d * (0.86 + tex * 0.6));
      d = Math.pow(d, 1.15);
      clouds[k] = to8(d);
    }
    if (y % 256 === 0) log(`clouds: row ${y}/${H}`);
  }
  save('earth_clouds.png', W, H, 1, clouds);
}

function rotAxis(p, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = p[0] * k[0] + p[1] * k[1] + p[2] * k[2];
  const cx = k[1] * p[2] - k[2] * p[1], cy = k[2] * p[0] - k[0] * p[2], cz = k[0] * p[1] - k[1] * p[0];
  return [p[0] * c + cx * s + k[0] * d * (1 - c), p[1] * c + cy * s + k[1] * d * (1 - c), p[2] * c + cz * s + k[2] * d * (1 - c)];
}

// ============================================================================
// MOON
// ============================================================================
function moon() {
  const W = FAST ? 1024 : 2048, H = W / 2, DEG = Math.PI / 180;
  const n = new Noise3(SEED + 21), rng = new RNG(SEED + 22);
  const height = new Float32Array(W * H), alb = new Float32Array(W * H);
  // craters with a power-law size distribution
  const craters = [];
  for (let i = 0; i < 2600; i++) {
    const r = 0.4 * Math.pow(rng.next(), -0.55); // degrees
    craters.push({ lat: Math.asin(rng.range(-1, 1)) / DEG, lon: rng.range(-180, 180), r: Math.min(r, 14), young: rng.chance(0.03) });
  }
  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180, cl = Math.cos(lat * DEG), sl = Math.sin(lat * DEG);
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * 360 - 180, p = [cl * Math.cos(lon * DEG), cl * Math.sin(lon * DEG), sl];
      const k = y * W + x;
      // maria: dark basaltic plains, concentrated on the near side (lon ~ 0)
      const near = Math.max(0, Math.cos(lon * DEG)) * Math.max(0, Math.cos(lat * DEG * 1.2));
      const m = smoothstep(0.05, 0.25, n.fbm(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 5) + near * 0.35 - 0.2);
      alb[k] = 0.20 - 0.09 * m + 0.03 * n.fbm(p[0] * 30, p[1] * 30, p[2] * 30, 4);
      height[k] = 0.3 * n.fbm(p[0] * 6, p[1] * 6, p[2] * 6, 6) - 0.15 * m;
    }
  }
  for (const c of craters) {
    const cy = ((90 - c.lat) / 180) * H, rpy = (c.r / 180) * H * 1.6;
    for (let y = Math.max(0, Math.floor(cy - rpy)); y <= Math.min(H - 1, Math.ceil(cy + rpy)); y++) {
      const lat = 90 - ((y + 0.5) / H) * 180, cosl = Math.max(0.05, Math.cos(lat * DEG));
      const cx = ((c.lon + 180) / 360) * W, rpx = (c.r / 360) * W * 1.6 / cosl;
      for (let x = Math.floor(cx - rpx); x <= Math.ceil(cx + rpx); x++) {
        const lon = ((x + 0.5) / W) * 360 - 180;
        const dLon = (((lon - c.lon + 540) % 360) - 180) * cosl, dLat = lat - c.lat;
        const d = Math.hypot(dLon, dLat) / c.r;
        if (d > 1.6) continue;
        const k = y * W + (((x % W) + W) % W);
        const bowl = d < 1 ? -(1 - d * d) * 0.6 : 0, rim = 0.35 * Math.exp(-(((d - 1) / 0.18) ** 2)), ejecta = d > 1 ? 0.08 * Math.exp(-(d - 1) * 4) : 0;
        height[k] += (bowl + rim + ejecta) * Math.min(1, c.r / 3) * 0.6;
        if (c.young) alb[k] += 0.12 * Math.exp(-d * 1.5);
        else alb[k] += rim * 0.05;
      }
    }
  }
  const out = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) { const a = to8(clamp(alb[k] * 2.2)); out[k * 4] = a; out[k * 4 + 1] = a; out[k * 4 + 2] = to8(clamp(alb[k] * 2.1)); out[k * 4 + 3] = to8(clamp(height[k] * 0.5 + 0.5)); }
  save('moon.png', W, H, 4, out);
}

// ============================================================================
// STATION MATERIALS — a tiny software painter with PBR channels
// ============================================================================
class Paint {
  constructor(w, h, base) {
    this.w = w; this.h = h;
    this.alb = new Float32Array(w * h * 3); this.hgt = new Float32Array(w * h);
    this.rough = new Float32Array(w * h).fill(base.rough ?? 0.6);
    this.metal = new Float32Array(w * h).fill(base.metal ?? 0);
    this.emis = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) this.alb.set(base.albedo, i * 3);
  }
  idx(x, y) { return (((y % this.h) + this.h) % this.h) * this.w + (((x % this.w) + this.w) % this.w); }
  rect(x, y, w, h, o) {
    for (let j = Math.floor(y); j < Math.ceil(y + h); j++) for (let i = Math.floor(x); i < Math.ceil(x + w); i++) this.px(i, j, o, i - x, j - y, w, h);
  }
  px(i, j, o) {
    const k = this.idx(i, j);
    if (o.albedo) this.alb.set(o.albedo, k * 3);
    if (o.tint) { for (let c = 0; c < 3; c++) this.alb[k * 3 + c] *= o.tint[c]; }
    if (o.height !== undefined) this.hgt[k] = o.addHeight ? this.hgt[k] + o.height : o.height;
    if (o.dh !== undefined) this.hgt[k] += o.dh;
    if (o.rough !== undefined) this.rough[k] = o.rough;
    if (o.metal !== undefined) this.metal[k] = o.metal;
    if (o.emis !== undefined) this.emis[k] = o.emis;
  }
  frame(x, y, w, h, t, o) { this.rect(x, y, w, t, o); this.rect(x, y + h - t, w, t, o); this.rect(x, y, t, h, o); this.rect(x + w - t, y, t, h, o); }
  disc(cx, cy, r, o, dome = 0) {
    for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++) for (let i = Math.floor(cx - r); i <= Math.ceil(cx + r); i++) {
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy) / r;
      if (d > 1) continue;
      const oo = { ...o };
      if (dome) oo.dh = dome * Math.sqrt(1 - d * d);
      this.px(i, j, oo);
    }
  }
  screw(cx, cy, r) {
    this.disc(cx, cy, r, { albedo: [0.62, 0.63, 0.64], metal: 1, rough: 0.35 }, 1.2);
    this.rect(cx - r * 0.7, cy - 0.6, r * 1.4, 1.2, { dh: -1.4, albedo: [0.25, 0.25, 0.26] });
  }
  noiseTint(noise, freq, amp, oct = 4) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const k = y * this.w + x, f = 1 + amp * noise.tile2(x / this.w, y / this.h, freq, oct);
      for (let c = 0; c < 3; c++) this.alb[k * 3 + c] *= f;
    }
  }
  roughNoise(noise, freq, amp) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const k = y * this.w + x; this.rough[k] = clamp(this.rough[k] + amp * noise.tile2(x / this.w, y / this.h, freq, 3), 0.04, 1);
    }
  }
  heightNoise(noise, freq, amp, oct = 4) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.hgt[y * this.w + x] += amp * noise.tile2(x / this.w, y / this.h, freq, oct);
  }
  save(name, normalStrength = 1, { emissive = false } = {}) {
    const { w, h } = this;
    const a = new Uint8Array(w * h * 3), nm = new Uint8Array(w * h * 3), orm = new Uint8Array(w * h * 3);
    // cavity AO from a blurred height difference
    const blur = new Float32Array(w * h);
    const R = 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let j = -R; j <= R; j += 2) for (let i = -R; i <= R; i += 2) s += this.hgt[this.idx(x + i, y + j)];
      blur[y * w + x] = s / 25;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const dx = (this.hgt[this.idx(x + 1, y)] - this.hgt[this.idx(x - 1, y)]) * normalStrength;
      const dy = (this.hgt[this.idx(x, y + 1)] - this.hgt[this.idx(x, y - 1)]) * normalStrength;
      const l = Math.hypot(dx, dy, 2);
      nm[k * 3] = to8(-dx / l * 0.5 + 0.5); nm[k * 3 + 1] = to8(dy / l * 0.5 + 0.5); nm[k * 3 + 2] = to8(2 / l * 0.5 + 0.5);
      const ao = clamp(1 - Math.max(0, blur[k] - this.hgt[k]) * 0.25, 0.35, 1);
      orm[k * 3] = to8(ao); orm[k * 3 + 1] = to8(this.rough[k]); orm[k * 3 + 2] = to8(this.metal[k]);
      for (let c = 0; c < 3; c++) a[k * 3 + c] = to8(Math.pow(clamp(this.alb[k * 3 + c]), 1 / 2.2)); // store sRGB
    }
    save(`${name}_albedo.png`, w, h, 3, a);
    save(`${name}_normal.png`, w, h, 3, nm);
    save(`${name}_orm.png`, w, h, 3, orm);
    if (emissive) { const e = new Uint8Array(w * h); for (let k = 0; k < w * h; k++) e[k] = to8(this.emis[k]); save(`${name}_emissive.png`, w, h, 1, e); }
  }
}
const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];

function textLines(p, rng, x, y, w, h, color) {
  // pseudo-text: rows of short dark strokes, reads as printed labels at a distance
  const rows = Math.max(1, Math.floor(h / 7));
  for (let r = 0; r < rows; r++) {
    let cx = x + 2;
    const yy = y + 2 + r * 7;
    while (cx < x + w - 4) {
      const wl = rng.int(2, 9);
      if (cx + wl > x + w - 2) break;
      p.rect(cx, yy, wl, 3, { albedo: color, dh: 0.05 });
      cx += wl + rng.int(2, 4);
    }
  }
}

function rackWall() {
  const H = FAST ? 1024 : 2048, W = H * 4; // 8 bays of 1.05 m x 2.1 m
  const nz = new Noise3(SEED + 32);
  const p = new Paint(W, H, { albedo: lin(0.83, 0.83, 0.80), rough: 0.55 });
  paintRacks(p, new RNG(SEED + 31), nz);
  fs.writeFileSync(path.join(ROOT, 'src/scene/rackParts.json'), '[\n' + p.parts.map((q) => JSON.stringify(q)).join(',\n') + '\n]\n');
  p.noiseTint(nz, 8, 0.05, 3); p.roughNoise(nz, 40, 0.07);
  p.save('rackwall', 0.9, { emissive: true });
}

function deck() {
  const N = FAST ? 1024 : 2048, S = N / 2100; // 2.1 m tile
  const rng = new RNG(SEED + 41), nz = new Noise3(SEED + 42);
  const p = new Paint(N, N, { albedo: lin(0.68, 0.69, 0.68), rough: 0.6 });
  const B = makeBrush(p, rng, S), seam = { albedo: lin(0.16, 0.16, 0.16), rough: 0.9, bump: () => -2.5 };
  for (const o of [0, 1050]) { B.box(o - 2, 0, 4, 2100, 0, seam); B.box(0, o - 2, 2100, 4, 0, seam); }
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = i * 1050, y = j * 1050;
    for (const u of [40, 360, 690, 1010]) for (const v of [40, 1010]) B.screw(x + u, y + v, 5);
    for (const v of [360, 690]) for (const u of [40, 1010]) B.screw(x + u, y + v, 5);
    B.label(x + rng.range(90, 500), y + rng.pick([80, 900]), [`DECK ${i * 2 + j + 1}${rng.pick(['P', 'S'])}`, `P/N ${rng.int(1000, 9999)}`], 12);
  }
  // seat-track rails (foot restraint attach points) along the module axis
  for (const v of [588, 1512]) {
    B.box(-10, v - 28, 2120, 56, 0, { albedo: lin(0.62, 0.63, 0.65), metal: 1, rough: 0.34, bump: () => 2.5 });
    B.box(-10, v - 7, 2120, 14, 0, { albedo: lin(0.07, 0.07, 0.08), metal: 0.2, bump: () => -3 });
    for (let u = 12.5; u < 2100; u += 25) B.disc(u, v, 10, { albedo: lin(0.07, 0.07, 0.08), metal: 0.2, bump: () => -3 });
  }
  for (let i = 0; i < 12; i++) B.velcro(rng.range(60, 1980), rng.pick([rng.range(100, 500), rng.range(660, 1400), rng.range(1600, 2000)]), rng.range(40, 90), rng.range(30, 70));
  for (let i = 0; i < 260; i++) { // scuffs from tethers and shoes, mostly along the direction of travel
    const x = rng.range(0, 2100), y = rng.range(0, 2100), t = rng.range(-0.35, 0.35), l = rng.range(10, 90);
    B.line(x, y, x + Math.cos(t) * l, y + Math.sin(t) * l, rng.range(0.7, 2), { albedo: rng.chance(0.6) ? lin(0.42, 0.42, 0.42) : lin(0.8, 0.8, 0.8), alpha: rng.range(0.12, 0.4), rough: 0.45 });
  }
  p.noiseTint(nz, 5, 0.07); p.roughNoise(nz, 12, 0.12);
  p.save('deck', 0.8);
}

function standoff() {
  const N = FAST ? 1024 : 2048, S = N / 2100;
  const rng = new RNG(SEED + 51), nz = new Noise3(SEED + 52);
  const p = new Paint(N, N, { albedo: lin(0.58, 0.60, 0.62), rough: 0.45, metal: 0.3 });
  const B = makeBrush(p, rng, S), cols = [lin(0.86, 0.86, 0.84), lin(0.16, 0.24, 0.5), lin(0.09, 0.09, 0.1), lin(0.2, 0.42, 0.27), lin(0.72, 0.7, 0.62)];
  for (let y = 0; y < 2100; y += 300) { // a tray of cables, then a panel, repeating
    B.box(-10, y + 6, 2120, 118, 0, { albedo: lin(0.13, 0.13, 0.14), rough: 0.8, metal: 0, bump: () => -4 });
    let v = y + 12;
    while (v < y + 112) {
      const r = rng.range(5, 13), c = rng.pick(cols); if (v + r * 2 > y + 122) break;
      B.box(-10, v, 2120, r * 2, 0, { albedo: c, rough: 0.55, metal: 0, bump: (d) => 6 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / r)) ** 2)) });
      for (let u = rng.range(80, 500); u < 2050; u += rng.range(500, 900)) B.box(u, v + 1, 34, r * 2 - 2, 1, { albedo: lin(0.93, 0.93, 0.9), rough: 0.5 }); // wire markers
      v += r * 2 + rng.range(0.5, 3);
    }
    for (let u = 150; u < 2100; u += 525) { B.box(u - 16, y - 2, 32, 134, 3, { albedo: lin(0.72, 0.73, 0.75), metal: 1, rough: 0.32, bump: B.raise(7, 3) }); B.screw(u, y + 5, 4); B.screw(u, y + 125, 4); }
    for (let u = 0; u < 2100; u += 700) {
      B.box(u + 3, y + 136, 694, 158, 6, { bump: B.raise(3, 2.5) });
      for (const q of [18, 350, 682]) for (const w of [150, 280]) B.screw(u + q, y + w, 4);
      if (rng.chance(0.6)) B.label(u + rng.range(60, 360), y + 172, [rng.pick(['UTILITY RUN', 'POWER FEED', 'DATA BUS', 'AIR DUCT', 'COOLANT LOOP']), `W${rng.int(100, 999)}-${rng.int(10, 99)}`], 12);
      if (rng.chance(0.4)) B.velcro(u + rng.range(400, 600), y + 190, rng.range(35, 70), 40);
    }
  }
  p.noiseTint(nz, 8, 0.05); p.roughNoise(nz, 20, 0.08);
  p.save('standoff', 0.7);
}

function bulkhead() {
  const N = FAST ? 1024 : 2048, S = N / 2100;
  const rng = new RNG(SEED + 61), nz = new Noise3(SEED + 62);
  const p = new Paint(N, N, { albedo: lin(0.85, 0.85, 0.83), rough: 0.5 });
  const B = makeBrush(p, rng, S);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { // removable close-out panels, some split in two
    const split = rng.chance(0.4) ? 2 : 1;
    for (let k = 0; k < split; k++) {
      const w = 700 / split, x = i * 700 + k * w, y = j * 700;
      B.box(x, y, w, 700, 0, { albedo: lin(0.2, 0.2, 0.2), rough: 0.9, bump: () => -2 });
      B.box(x + 2, y + 2, w - 4, 696, 7, { albedo: lin(0.85, 0.85, 0.83).map((c) => c * rng.range(0.94, 1.03)), rough: 0.5, bump: B.raise(3, 2.5) });
      for (const v of [20, 350, 680]) for (const u of [20, w - 20]) B.screw(x + u, y + v, 4.5);
      if (rng.chance(0.55)) B.label(x + 50, y + rng.range(50, 560), [rng.pick(['CLOSEOUT', 'ACCESS PANEL', 'HANDLE WITH CARE', 'INSPECT SEAL']), `P/N ${rng.int(1000, 9999)}-${rng.int(10, 99)}`], 12);
      if (rng.chance(0.4)) B.velcro(x + rng.range(60, w - 130), y + rng.range(200, 500), rng.range(30, 70), rng.range(30, 60));
    }
  }
  for (let i = 0; i < 60; i++) { const x = rng.range(0, 2100), y = rng.range(0, 2100), t = rng.range(0, 6.3), l = rng.range(8, 60); B.line(x, y, x + Math.cos(t) * l, y + Math.sin(t) * l, 0.9, { albedo: lin(0.55, 0.55, 0.55), alpha: 0.25 }); }
  p.noiseTint(nz, 6, 0.04); p.roughNoise(nz, 14, 0.08);
  p.save('bulkhead', 0.8);
}

/** Anodised handrail: v runs along the bar. The grip area is rubbed towards bare metal, the ends keep their colour. */
function rail() {
  const W = 256, H = 1024, nz = new Noise3(SEED + 131), rng = new RNG(SEED + 132);
  const blue = lin(0.12, 0.30, 0.58), bare = lin(0.72, 0.73, 0.75);
  const p = new Paint(W, H, { albedo: blue, rough: 0.42, metal: 0.55 });
  const wear = (x, y) => { const t = y / H, grip = smoothstep(0.12, 0.3, t) * (1 - smoothstep(0.7, 0.88, t)); return clamp(grip * (0.5 + 0.9 * nz.tile2(x / W, t, 5, 4))); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const w = wear(x, y); p.px(x, y, { albedo: blue.map((c, i) => c + (bare[i] - c) * w * 0.7), rough: 0.42 - 0.2 * w, metal: 0.55 + 0.45 * w }); }
  const B = makeBrush(p, rng, 1);
  for (let i = 0; i < 70; i++) { const x = rng.range(0, W), y = rng.range(60, H - 60), l = rng.range(4, 34), t = rng.range(-0.5, 0.5); B.line(x, y, x + Math.cos(t) * l, y + Math.sin(t) * l, 1, { albedo: bare, metal: 1, rough: 0.3, alpha: rng.range(0.2, 0.7) }); }
  p.save('rail', 0.5);
}

function cupolaFrame() {
  const N = FAST ? 512 : 1024, s = N / 1024; // 1 m tile
  const rng = new RNG(SEED + 71), nz = new Noise3(SEED + 72);
  const p = new Paint(N, N, { albedo: lin(0.25, 0.255, 0.27), rough: 0.42, metal: 0.35 });
  // machined bolt rows (the cupola interior is dense with silver fasteners)
  for (let y = 40; y < N; y += 120 * s) for (let x = 30; x < N; x += 72 * s) { p.disc(x, y, 9 * s, { albedo: lin(0.55, 0.56, 0.58), metal: 1, rough: 0.28 }, 2.4); p.disc(x, y, 4 * s, { albedo: lin(0.1, 0.1, 0.1) }, -1); }
  for (let i = 0; i < 26; i++) { const x = rng.range(0, N), y = rng.range(0, N), v = rng.range(16, 34) * s; p.rect(x, y, v, v * rng.range(0.6, 1.5), { albedo: lin(0.9, 0.9, 0.88), rough: 0.95, metal: 0, dh: 0.8 }); }
  for (let i = 0; i < 5; i++) { const x = rng.range(0, N), y = rng.range(0, N); p.rect(x, y, 40 * s, 10 * s, { albedo: lin(0.85, 0.45, 0.08), metal: 0, rough: 0.6, dh: 0.4 }); } // orange tape tabs
  for (let i = 0; i < 6; i++) { const x = rng.range(0, N), y = rng.range(0, N); p.rect(x, y, 70 * s, 18 * s, { albedo: lin(0.9, 0.9, 0.9), metal: 0 }); textLines(p, rng, x, y, 70 * s, 18 * s, lin(0.05, 0.05, 0.05)); }
  p.roughNoise(nz, 10, 0.1);
  p.noiseTint(nz, 9, 0.12);
  p.save('cupolaframe', 1.0);
}

function mli() {
  const N = FAST ? 512 : 1024, s = N / 1024; // 2 m tile
  const rng = new RNG(SEED + 81), nz = new Noise3(SEED + 82);
  const p = new Paint(N, N, { albedo: lin(0.82, 0.80, 0.75), rough: 0.85 });
  p.heightNoise(nz, 5, 5, 3);  // big soft billows
  // foil creases: sharp ridges where two folds meet
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, a = 1 - Math.abs(nz.tile2(u, v, 9, 3)) * 2.2, b = 1 - Math.abs(nz.tile2(u + 0.37, v + 0.61, 21, 2)) * 2.2;
    p.hgt[y * N + x] += 5 * Math.max(0, a) ** 3 + 2 * Math.max(0, b) ** 3;
  }
  for (let y = 0; y < N; y += 128 * s) for (let x = 0; x < N; x += 128 * s) p.disc(x + 64 * s, y + 64 * s, 4 * s, { tint: [0.85, 0.84, 0.82] }, -3); // quilting tacks
  for (const off of [0, N / 2]) { p.rect(off, 0, 6 * s, N, { tint: [0.9, 0.88, 0.85], dh: 2 }); p.rect(0, off, N, 6 * s, { tint: [0.9, 0.88, 0.85], dh: 2 }); }
  for (let i = 0; i < 8; i++) { const x = rng.range(0, N), y = rng.range(0, N); p.rect(x, y, rng.range(40, 140) * s, rng.range(30, 90) * s, { tint: [0.92, 0.9, 0.86], dh: 0.5 }); }
  p.noiseTint(nz, 4, 0.08);
  p.save('mli', 1.2);
}

function fabric() {
  const N = FAST ? 256 : 512;
  const nz = new Noise3(SEED + 91);
  const p = new Paint(N, N, { albedo: lin(0.80, 0.77, 0.67), rough: 0.92 });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p.px(x, y, { dh: 0.6 * Math.sin(x * 1.3) * Math.sin(y * 1.3) });
  p.heightNoise(nz, 8, 3, 4);
  p.noiseTint(nz, 10, 0.06);
  p.save('fabric', 1.0);
}

function metal() {
  const N = FAST ? 256 : 512;
  const nz = new Noise3(SEED + 101), rng = new RNG(SEED + 102);
  const p = new Paint(N, N, { albedo: lin(0.74, 0.75, 0.77), rough: 0.32, metal: 1 });
  for (let y = 0; y < N; y++) { const v = rng.range(-0.04, 0.04); for (let x = 0; x < N; x++) p.px(x, y, { tint: [1 + v, 1 + v, 1 + v], dh: v * 8 }); }
  p.roughNoise(nz, 16, 0.08);
  p.save('metal', 0.4);
}

function solar() {
  const N = FAST ? 256 : 512, cells = 8, cs = N / cells;
  const nz = new Noise3(SEED + 111);
  const p = new Paint(N, N, { albedo: lin(0.62, 0.42, 0.18), rough: 0.5, metal: 0.6 }); // gold kapton between cells
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    p.rect(i * cs + 2, j * cs + 2, cs - 4, cs - 4, { albedo: lin(0.05, 0.06, 0.12), rough: 0.18, metal: 0.3, height: 1 });
    for (let k = 1; k < 4; k++) p.rect(i * cs + 2, j * cs + (k * cs) / 4, cs - 4, 1, { albedo: lin(0.6, 0.6, 0.62), metal: 1, rough: 0.3 });
  }
  p.noiseTint(nz, 6, 0.1);
  p.save('solar', 0.5);
}

function detailMaps() {
  const N = FAST ? 256 : 512;
  // micro-surface normal (tileable)
  const nz = new Noise3(SEED + 121);
  const p = new Paint(N, N, { albedo: [0.5, 0.5, 0.5] });
  p.heightNoise(nz, 24, 1.0, 5); p.heightNoise(nz, 96, 0.35, 3);
  p.save('detail', 2.5);
  // fingerprints, smudges, dust (gray mask driving roughness/specular in shaders)
  const rng = new RNG(SEED + 122);
  const m = new Float32Array(N * N);
  const put = (x, y, v) => { const k = (((y % N) + N) % N) * N + (((x % N) + N) % N); m[k] = Math.max(m[k], v); };
  for (let f = 0; f < 22; f++) {
    const cx = rng.range(0, N), cy = rng.range(0, N), rx = rng.range(10, 18) * N / 512, ry = rx * rng.range(1.2, 1.5), rot = rng.range(0, Math.PI), str = rng.range(0.3, 0.8);
    for (let y = -ry * 1.2; y < ry * 1.2; y++) for (let x = -ry * 1.2; x < ry * 1.2; x++) {
      const xr = x * Math.cos(rot) - y * Math.sin(rot), yr = x * Math.sin(rot) + y * Math.cos(rot);
      const d = Math.hypot(xr / rx, yr / ry);
      if (d > 1) continue;
      const ridges = 0.5 + 0.5 * Math.sin(d * 34 + nz.noise(x * 0.1, y * 0.1, f) * 3);
      put(Math.round(cx + x), Math.round(cy + y), ridges * (1 - d * d) * str);
    }
  }
  for (let s2 = 0; s2 < 10; s2++) { // wipe smears
    const cx = rng.range(0, N), cy = rng.range(0, N), len = rng.range(40, 140), a = rng.range(0, Math.PI), wdt = rng.range(6, 16);
    for (let t = 0; t < len; t++) for (let w = -wdt; w < wdt; w++) put(Math.round(cx + Math.cos(a) * t - Math.sin(a) * w), Math.round(cy + Math.sin(a) * t + Math.cos(a) * w), 0.25 * (1 - Math.abs(w) / wdt) * (0.6 + 0.4 * nz.noise(t * 0.05, w * 0.2, s2)));
  }
  for (let i = 0; i < 1600; i++) put(rng.int(0, N - 1), rng.int(0, N - 1), rng.range(0.2, 0.7)); // dust
  const out = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) out[k] = to8(m[k]);
  save('smudge.png', N, N, 1, out);
}

// ============================================================================
/** Outer debris shield: 1 m bead-blasted aluminium panels, seams, captive fasteners, stencils and handling marks. 2 m tile. */
function hull() {
  const N = FAST ? 1024 : 2048, s = N / 2048;
  const rng = new RNG(SEED + 91), nz = new Noise3(SEED + 92);
  const p = new Paint(N, N, { albedo: lin(0.80, 0.80, 0.78), rough: 0.55, metal: 0 });
  p.heightNoise(nz, 3, 1.4, 2); // sheets are never quite flat
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const x = i * N / 2, y = j * N / 2, W = N / 2, t = rng.range(0.93, 1.04);
    p.rect(x, y, W, W, { tint: [t, t * rng.range(0.985, 1.0), t * rng.range(0.96, 1.0)] });
    p.frame(x, y, W, W, 5 * s, { dh: -7, tint: [0.35, 0.35, 0.36], rough: 0.8 });
    p.frame(x + 5 * s, y + 5 * s, W - 10 * s, W - 10 * s, 34 * s, { dh: 1.2, tint: [0.97, 0.97, 0.97] });
    for (let k = 0; k < 8; k++) { const q = (k + 0.5) / 8 * W; for (const [a, b] of [[q, 24 * s], [q, W - 24 * s], [24 * s, q], [W - 24 * s, q]]) p.screw(x + a, y + b, 7 * s); }
    if (rng.chance(0.5)) { // access plate
      const w = rng.range(200, 360) * s, h = rng.range(160, 300) * s, ax = x + rng.range(90 * s, W - w - 90 * s), ay = y + rng.range(90 * s, W - h - 90 * s);
      p.rect(ax, ay, w, h, { dh: 2.5, tint: [1.05, 1.05, 1.05] }); p.frame(ax, ay, w, h, 3 * s, { dh: -4, tint: [0.45, 0.45, 0.46] });
      for (const [a, b] of [[18, 18], [18, -18], [-18, 18], [-18, -18]]) p.screw(ax + (a > 0 ? a * s : w + a * s), ay + (b > 0 ? b * s : h + b * s), 6 * s);
    }
    if (rng.chance(0.6)) for (let k = 0; k < 3; k++) p.rect(x + 90 * s, y + W - (110 + k * 16) * s, rng.range(60, 150) * s, 7 * s, { tint: [0.3, 0.3, 0.33] }); // stencil lines
  }
  for (let i = 0; i < 26; i++) { const r = rng.range(1, 3) * s, x = rng.range(0, N), y = rng.range(0, N); p.disc(x, y, r * 2, { tint: [0.8, 0.79, 0.77] }); p.disc(x, y, r, { dh: -3, tint: [0.4, 0.4, 0.4] }); } // micrometeoroid pits
  p.noiseTint(nz, 3, 0.10); p.noiseTint(nz, 24, 0.05); p.roughNoise(nz, 10, 0.12);
  p.save('hull', 1.0);
}
const jobs = { hull, mli, earth, moon, rackwall: rackWall, station: () => { rackWall(); deck(); standoff(); bulkhead(); cupolaFrame(); mli(); hull(); fabric(); metal(); solar(); detailMaps(); rail(); }, surfaces: () => { deck(); standoff(); bulkhead(); rail(); }, rail };
for (const [name, fn] of Object.entries(jobs)) {
  if (ONLY ? !ONLY.includes(name) : ['earth', 'rackwall', 'surfaces', 'rail', 'hull', 'mli'].includes(name)) continue; // the Earth now comes from make-earth.mjs; // parts of 'station', for quick partial runs
  log(`== ${name}`);
  fn();
}
// merge with an existing manifest so partial runs keep other entries
const manPath = path.join(OUT, 'manifest.json');
let old = { generated: [] };
try { old = JSON.parse(fs.readFileSync(manPath, 'utf8')); } catch {}
const names = new Set(manifest.generated.map((g) => g.name));
manifest.generated = [...old.generated.filter((g) => !names.has(g.name)), ...manifest.generated].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(manPath, JSON.stringify(manifest, null, 2));
log('done');
