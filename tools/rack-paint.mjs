// Paints the station's rack walls: eight different bays, 1.05 m x 2.1 m each, in millimetres,
// with smooth-edged shapes and a small built-in stroke font for real lettering.
import { clamp, smoothstep } from '../src/core/noise.js';

export const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const INK = lin(0.09, 0.09, 0.11), WHITE = lin(0.93, 0.93, 0.90), STEEL = lin(0.66, 0.67, 0.69), DARK = lin(0.07, 0.07, 0.08);

// strokes on a 4 x 6 grid, y down: "x,y x,y ..." with | between strokes
const GLYPHS = Object.fromEntries(Object.entries({
  A: '06 20 46|14 34', B: '00 06 36 45 44 33 03|00 30 41 42 33', C: '41 30 10 01 05 16 36 45', D: '00 06 26 45 41 20 00', E: '40 00 06 46|03 33',
  F: '40 00 06|03 33', G: '41 30 10 01 05 16 36 45 43 23', H: '00 06|40 46|03 43', I: '10 30|20 26|16 36', J: '40 45 36 16 05', K: '00 06|40 03 46',
  L: '00 06 46', M: '06 00 23 40 46', N: '06 00 46 40', O: '10 30 41 45 36 16 05 01 10', P: '06 00 30 41 42 33 03', Q: '10 30 41 45 36 16 05 01 10|24 46',
  R: '06 00 30 41 42 33 03|23 46', S: '41 30 10 01 02 13 33 44 45 36 16 05', T: '00 40|20 26', U: '00 05 16 36 45 40', V: '00 26 40', W: '00 16 23 36 40',
  X: '00 46|40 06', Y: '00 23 40|23 26', Z: '00 40 06 46', 0: '10 30 41 45 36 16 05 01 10|14 32', 1: '11 20 26|16 36', 2: '01 10 30 41 42 06 46',
  3: '00 40 22 33 44 45 36 16 05', 4: '36 30 04 44', 5: '40 00 03 33 44 45 36 06', 6: '30 10 01 05 16 36 45 44 33 03', 7: '00 40 16',
  8: '10 30 41 42 33 13 02 01 10|13 04 05 16 36 45 44 33', 9: '16 36 45 41 30 10 01 02 13 43', '-': '13 33', '/': '06 40', '.': '26 26', '+': '23 23|13 33|22 24',
}).map(([c, s]) => [c, s.split('|').map((t) => t.split(' ').map((q) => [+q[0], +q[1]]))]));

/** Smooth-edged shapes, lettering and station hardware, in millimetres; S is pixels per millimetre. */
export function makeBrush(p, rng, S) {
  p.parts ??= []; // what was painted where, so the game can put solid parts on top
  const part = (type, x, y, o = {}) => p.parts.push({ type, x: +x.toFixed(1), y: +y.toFixed(1), ...o });
  /** Blend a shape given its signed distance in mm (negative inside); o.bump gives raised height by depth inside. */
  const shape = (x0, y0, x1, y1, sd, o) => {
    for (let j = Math.floor(y0 * S) - 1; j <= Math.ceil(y1 * S) + 1; j++) for (let i = Math.floor(x0 * S) - 1; i <= Math.ceil(x1 * S) + 1; i++) {
      const d = sd((i + 0.5) / S, (j + 0.5) / S), a = clamp(0.5 - d * S) * (o.alpha ?? 1);
      if (a <= 0) continue;
      const k = p.idx(i, j);
      if (o.albedo) for (let c = 0; c < 3; c++) p.alb[k * 3 + c] += (o.albedo[c] - p.alb[k * 3 + c]) * a;
      if (o.rough !== undefined) p.rough[k] += (o.rough - p.rough[k]) * a;
      if (o.metal !== undefined) p.metal[k] += (o.metal - p.metal[k]) * a;
      if (o.emis) p.emis[k] = Math.max(p.emis[k], o.emis * a);
      if (o.bump) p.hgt[k] += o.bump(Math.max(0, -d)) * a;
    }
  };
  const box = (x, y, w, h, r, o) => { // rounded rectangle
    const cx = x + w / 2, cy = y + h / 2, hw = w / 2 - r, hh = h / 2 - r;
    shape(x, y, x + w, y + h, (u, v) => { const a = Math.abs(u - cx) - hw, b = Math.abs(v - cy) - hh; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; }, o);
  };
  const disc = (x, y, r, o) => shape(x - r, y - r, x + r, y + r, (u, v) => Math.hypot(u - x, v - y) - r, o);
  const line = (ax, ay, bx, by, t, o) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    shape(Math.min(ax, bx) - t, Math.min(ay, by) - t, Math.max(ax, bx) + t, Math.max(ay, by) + t, (u, v) => { const q = clamp(((u - ax) * dx + (v - ay) * dy) / l); return Math.hypot(u - ax - dx * q, v - ay - dy * q) - t / 2; }, o);
  };
  const widthOf = (s, h) => (s.length * 5.6 - 1.6) * h / 6;
  const text = (s, x, y, h, color = INK, alpha = 1) => {
    const g = h / 6;
    for (const c of s) { for (const st of GLYPHS[c] ?? []) for (let i = 1; i < st.length; i++) line(x + st[i - 1][0] * g, y + st[i - 1][1] * g, x + st[i][0] * g, y + st[i][1] * g, h * 0.15, { albedo: color, alpha }); x += 5.6 * g; }
  };
  const raise = (h, edge) => (d) => h * smoothstep(0, edge, d); // bevelled edge
  const screw = (x, y, r = 4.2) => {
    disc(x, y, r + 1.6, { albedo: lin(0.4, 0.4, 0.4), alpha: 0.35 }); // grime ring
    disc(x, y, r, { albedo: STEEL, metal: 1, rough: 0.3, bump: raise(1.6, r * 0.6) });
    const a = rng.range(0, 3.14); // hex socket
    shape(x - r, y - r, x + r, y + r, (u, v) => { let m = -9; for (let i = 0; i < 3; i++) m = Math.max(m, Math.abs((u - x) * Math.cos(a + i * 1.047) + (v - y) * Math.sin(a + i * 1.047))); return m - r * 0.45; }, { albedo: DARK, metal: 0.4, bump: () => -1.4 });
  };
  const label = (x, y, lines, h, { bg = WHITE, ink = INK, faded = rng.chance(0.25) } = {}) => {
    const w = Math.max(...lines.map((l) => widthOf(l, h))) + h * 1.6, H = lines.length * h * 1.55 + h * 0.75;
    box(x, y, w, H, 1.5, { albedo: bg, rough: 0.42, metal: 0, bump: raise(0.25, 1.2) });
    lines.forEach((l, i) => text(l, x + h * 0.8, y + h * 0.65 + i * h * 1.55, h, ink, faded ? 0.55 : 0.95));
    return [w, H];
  };
  const velcro = (x, y, w, h) => {
    const tone = rng.chance(0.75) ? lin(0.86, 0.85, 0.80) : lin(0.74, 0.70, 0.60);
    box(x, y, w, h, 2.5, { albedo: tone, rough: 0.97, metal: 0, bump: raise(0.9, 1.5) });
    for (let i = 0; i < w * h * 0.09; i++) { const u = x + rng.range(2, w - 2), v = y + rng.range(2, h - 2); disc(u, v, 0.9, { albedo: tone.map((c) => c * rng.range(0.72, 1.1)), bump: () => rng.range(-0.25, 0.35) }); }
  };
  const handle = (x, y, len) => { // recessed pull with a polished bar
    part('handle', x, y, { len });
    box(x - 13, y - len / 2 - 8, 26, len + 16, 8, { albedo: lin(0.3, 0.3, 0.31), rough: 0.6, metal: 0.2, bump: (d) => -2.4 * smoothstep(0, 4, d) });
    box(x - 5.5, y - len / 2, 11, len, 5, { albedo: lin(0.74, 0.75, 0.76), rough: 0.22, metal: 1, bump: raise(3.4, 5) });
  };
  const connector = (x, y, r, name) => {
    disc(x, y, r * 1.34, { albedo: lin(0.5, 0.5, 0.52), rough: 0.45, metal: 1, bump: raise(0.9, 2) });
    for (let i = 0; i < 4; i++) disc(x + Math.cos(i * 1.571 + 0.785) * r * 1.16, y + Math.sin(i * 1.571 + 0.785) * r * 1.16, 1.9, { albedo: DARK, bump: () => -0.7 });
    disc(x, y, r, { albedo: lin(0.62, 0.62, 0.6), rough: 0.3, metal: 1, bump: raise(2.4, 2.5) });
    disc(x, y, r * 0.78, { albedo: lin(0.1, 0.1, 0.11), rough: 0.6, metal: 0, bump: () => -2.2 });
    const cap = rng.chance(0.3);
    part(cap ? 'cap' : 'socket', x, y, { r });
    if (cap) disc(x, y, r * 0.95, { albedo: lin(0.16, 0.16, 0.17), rough: 0.55, metal: 0.1, bump: raise(2.6, 3) }); // dust cap
    else for (let q = 0; q < 3; q++) for (let i = 0; i < (q ? q * 6 : 1); i++) { const a = i / (q ? q * 6 : 1) * 6.283; disc(x + Math.cos(a) * r * 0.27 * q, y + Math.sin(a) * r * 0.27 * q, 1.25, { albedo: lin(0.85, 0.68, 0.35), metal: 1, rough: 0.3 }); }
    text(name, x - widthOf(name, 7) / 2, y + r * 1.34 + 4, 7, WHITE);
  };
  const toggle = (x, y, name) => {
    disc(x, y, 7.5, { albedo: lin(0.55, 0.55, 0.57), metal: 1, rough: 0.35, bump: raise(1.4, 2) });
    const up = rng.chance(0.6) ? -1 : 1; part('toggle', x, y, { up }); line(x, y, x, y + up * 9, 5, { albedo: lin(0.8, 0.8, 0.8), metal: 1, rough: 0.2, bump: raise(2.6, 2.4) });
    box(x - 13, y - 17, 3, 34, 1, { albedo: STEEL, metal: 1, rough: 0.35, bump: raise(2, 1.4) }); box(x + 10, y - 17, 3, 34, 1, { albedo: STEEL, metal: 1, rough: 0.35, bump: raise(2, 1.4) });
    text('ON', x - 4.5, y - 27, 5.5, WHITE); text(name, x - widthOf(name, 5.5) / 2, y + 21, 5.5, WHITE);
  };
  const led = (x, y, c) => { disc(x, y, 4.6, { albedo: STEEL, metal: 1, rough: 0.3, bump: raise(0.8, 1.5) }); disc(x, y, 2.8, { albedo: c, emis: rng.chance(0.75) ? 1 : 0, rough: 0.2, metal: 0 }); };

  return { part, shape, box, disc, line, text, widthOf, raise, screw, label, velcro, handle, connector, toggle, led };
}

export function paintRacks(p, rng, noise) {
  const S = p.h / 2100, BAYS = Math.round(p.w / p.h * 2);
  const { part, box, disc, line, text, widthOf, raise, screw, label, velcro, handle, connector, toggle, led } = makeBrush(p, rng, S);
  const WORDS = ['PWR', 'DATA', 'VIDEO', 'COOL', 'FAN', 'HTR', 'AUX', 'N2', 'VAC', 'GND', 'BUS A', 'BUS B', 'TEMP'];
  const STOW = ['CREW PROVISIONS', 'FILTERS', 'TOOLS', 'SPARES', 'CLOTHING', 'FOOD - DAILY', 'WIPES', 'CABLES', 'BATTERIES', 'MEDICAL', 'OFFICE SUPPLIES', 'SAMPLE BAGS'];
  const CAUTION = [['CAUTION', 'HOT SURFACE'], ['CAUTION', 'ROTATING FAN'], ['DO NOT BLOCK', 'AIR RETURN']];
  const serial = () => `${rng.pick(['P/N', 'S/N'])} ${rng.int(1000, 9999)}-${rng.int(10, 99)}`;
  const PAINTS = [lin(0.85, 0.85, 0.82), lin(0.80, 0.82, 0.80), lin(0.84, 0.81, 0.77), lin(0.76, 0.78, 0.79)];
  const plans = [
    ['panel', 'electronics', 'vent', 'panel', 'electronics'], ['cloth', 'cloth', 'panel', 'cloth'], ['lockers', 'panel', 'lockers'], ['patch', 'vent', 'panel', 'patch'],
    ['electronics', 'panel', 'cloth', 'electronics'], ['cloth', 'lockers', 'cloth'], ['vent', 'electronics', 'patch', 'panel'], ['panel', 'cloth', 'lockers', 'electronics'],
  ];
  for (let b = 0; b < BAYS; b++) {
    const X = b * 1050, paint = PAINTS[b % 4];
    for (const px of [X, X + 1030]) {
      box(px, -5, 20, 2110, 0, { albedo: lin(0.68, 0.69, 0.70), rough: 0.38, metal: 0.9, bump: () => 1.6 });
      for (let y = 17.5; y < 2100; y += 35) box(px + 6.5, y - 4.5, 7, 9, 3.4, { albedo: DARK, metal: 0.2, bump: () => -1.8 }); // seat-track holes
    }
    const kinds = plans[b % plans.length], cuts = kinds.map((k) => ({ vent: 0.55, patch: 0.9, lockers: 1.5 }[k] ?? 1) * rng.range(0.8, 1.25)), sum = cuts.reduce((q, r) => q + r, 0);
    let y = 0;
    kinds.forEach((kind, n) => {
      const h = n === kinds.length - 1 ? 2100 - y : cuts[n] / sum * 2100, x = X + 22, w = 1006, top = y;
      box(x, top, w, h, 0, { albedo: lin(0.06, 0.06, 0.06), rough: 0.9, metal: 0, bump: () => -3 }); // dark gap around every drawer
      const face = (fx, fy, fw, fh, o) => part('face', fx + 6, fy + 6, { w: +(fw - 12).toFixed(1), h: +(fh - 12).toFixed(1), kind }) && box(fx + 2.5, fy + 2.5, fw - 5, fh - 5, 5, { metal: 0, bump: raise(4.2, 2.5), ...o });
      if (kind === 'cloth') {
        const tone = rng.pick([lin(0.80, 0.77, 0.68), lin(0.83, 0.81, 0.75), lin(0.70, 0.70, 0.67)]);
        face(x, top, w, h, { albedo: tone, rough: 0.93, bump: raise(4.5, 16) });
        for (let j = Math.floor((top + 6) * S); j < (top + h - 6) * S; j++) for (let i = Math.floor((x + 6) * S); i < (x + w - 6) * S; i++) { // weave and soft folds
          const k = p.idx(i, j), weave = ((i >> 1) + (j >> 1)) & 1, u = i / S, v = j / S;
          p.hgt[k] += weave * 0.3 + 5 * noise.noise(u * 0.006, v * 0.013, b * 9 + n) + 1.6 * noise.noise(u * 0.02, v * 0.03, b * 5 + n + 40);
          for (let c = 0; c < 3; c++) p.alb[k * 3 + c] *= weave ? 1.03 : 0.94;
        }
        for (const v of [top + 9, top + h - 9]) for (let u = x + 14; u < x + w - 14; u += 9) line(u, v, u + 5, v, 1.3, { albedo: tone.map((c) => c * 0.55), bump: () => -0.7 }); // stitching
        for (const u of [x + w * 0.27, x + w * 0.73]) { // straps with buckles
          box(u - 13, top + 3, 26, h - 6, 1, { albedo: lin(0.42, 0.42, 0.40), rough: 0.85, bump: raise(1.8, 2) });
          for (let v = top + 6; v < top + h - 6; v += 4) line(u - 11, v, u + 11, v, 1, { albedo: lin(0.36, 0.36, 0.35) });
          const v = top + h * 0.5; part('buckle', u, v); box(u - 19, v - 14, 38, 28, 4, { albedo: lin(0.12, 0.12, 0.13), rough: 0.4, bump: raise(3, 3) }); box(u - 12, v - 4, 24, 8, 2, { albedo: DARK, bump: () => -2 });
        }
        label(x + w * 0.5 - 95, top + h * 0.5 - 28, [rng.pick(STOW), serial()], 13);
      } else if (kind === 'lockers') {
        const cols = 2, rows = Math.max(2, Math.round(h / 260));
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const fx = x + c * w / cols, fy = top + r * h / rows, fw = w / cols, fh = h / rows;
          face(fx, fy, fw, fh, { albedo: paint.map((q) => q * rng.range(0.93, 1.03)), rough: 0.5 });
          box(fx + 16, fy + 16, fw - 32, fh - 32, 8, { bump: (d) => -1.5 * smoothstep(0, 3, d) });
          for (const u of [fx + 62, fx + fw - 62]) { part('latch', u, fy + fh - 40); disc(u, fy + fh - 40, 15, { albedo: STEEL, metal: 1, rough: 0.3, bump: raise(2.2, 3) }); box(u - 11, fy + fh - 43, 22, 6, 3, { albedo: lin(0.5, 0.5, 0.52), metal: 1, rough: 0.25, bump: raise(2.4, 2) }); }
          label(fx + 30, fy + 32, [`${'ABCD'[c]}${r + 1}`], 20); label(fx + 90, fy + 32, [rng.pick(STOW), serial()], 10);
          if (rng.chance(0.6)) velcro(fx + fw * rng.range(0.45, 0.7), fy + fh * rng.range(0.4, 0.6), rng.range(30, 60), rng.range(24, 40));
        }
      } else {
        const dark = kind === 'electronics' || kind === 'patch', tone = dark ? rng.pick([lin(0.40, 0.41, 0.43), lin(0.30, 0.31, 0.33), lin(0.47, 0.49, 0.52)]) : paint;
        face(x, top, w, h, { albedo: tone, rough: dark ? 0.42 : 0.52, metal: 0 });
        for (let u = x + 16; u < x + w; u += (w - 32) / 4) { screw(u, top + 16); screw(u, top + h - 16); }
        if (kind === 'panel') {
          handle(x + 60, top + h / 2, 120); handle(x + w - 60, top + h / 2, 120);
          box(x + 110, top + 36, w - 220, h - 72, 14, { bump: (d) => 1.6 * (smoothstep(0, 3, d) - smoothstep(6, 9, d)) }); // pressed stiffening rib
          label(x + 140, top + 56, [`RACK ${b + 1}${'ABCDE'[n]}`, serial()], 14);
          if (rng.chance(0.5)) label(x + w - 330, top + h - 105, rng.pick(CAUTION), 13, { bg: lin(0.93, 0.76, 0.12) });
          for (let i = rng.int(1, 3); i > 0; i--) velcro(x + rng.range(150, w - 230), top + h * rng.range(0.4, 0.62), rng.range(30, 80), rng.range(24, 50));
        } else if (kind === 'vent') {
          for (let v = top + 40; v < top + h - 34; v += 13) box(x + 50, v, w - 100, 6, 3, { albedo: DARK, rough: 0.8, bump: (d) => -3 * smoothstep(0, 2.5, d) });
          label(x + 50, top + 9, ['AIR RETURN - KEEP CLEAR'], 11);
        } else {
          const cols = 4, rows = Math.max(1, Math.floor((h - 70) / 130)); // instruments on a grid, so nothing overlaps
          for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const cx = x + (c + 0.5) * w / cols, cy = top + 78 + (r + 0.45) * (h - 96) / rows, t = kind === 'patch' ? rng.int(0, 1) : rng.int(0, 5);
            if (t <= 1) for (const q of [-62, 0, 62]) connector(cx + q, cy, t ? 17 : 22, `J${rng.int(1, 48)}`);
            else if (t === 2) for (let q = -1.5; q < 2; q++) toggle(cx + q * 48, cy, rng.pick(WORDS).split(' ')[0]);
            else if (t === 3) { box(cx - 85, cy - 36, 170, 72, 5, { albedo: lin(0.02, 0.03, 0.03), rough: 0.12, bump: (d) => -1.6 * smoothstep(0, 2, d) }); const say = `${rng.int(18, 26)}.${rng.int(0, 9)} C`; text(say, cx - widthOf(say, 26) / 2, cy - 13, 26, lin(0.35, 0.95, 0.6)); }
            else if (t === 4) for (let q = 0; q < 5; q++) { const lx = cx - 72 + q * 36; led(lx, cy - 8, rng.pick([lin(0.1, 0.9, 0.2), lin(0.1, 0.9, 0.2), lin(0.95, 0.6, 0.05), lin(0.2, 0.5, 1)])); text(rng.pick(['P1', 'P2', 'TX', 'RX', 'OK']), lx - 5, cy + 6, 6.5, WHITE); }
            else for (let v = -30; v <= 30; v += 10) box(cx - 80, cy + v - 2, 160, 4.5, 2.2, { albedo: DARK, bump: () => -2 });
          }
          label(x + 40, top + 28, [`${rng.pick(WORDS)} UNIT ${rng.int(1, 9)}`], 16); text(serial(), x + w - 230, top + 34, 9, WHITE);
        }
      }
      // wear where hands go: a duller, slightly darker band along drawer edges, plus a few scratches
      for (let i = rng.int(2, 6); i > 0; i--) { const u = x + rng.range(30, w - 90), v = top + rng.range(20, h - 20), a = rng.range(-0.5, 0.5), l = rng.range(12, 55); line(u, v, u + Math.cos(a) * l, v + Math.sin(a) * l, 0.8, { albedo: lin(0.6, 0.6, 0.6), alpha: 0.4, rough: 0.35 }); }
      y += h;
    });
  }
}
