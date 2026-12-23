// Finds when the station next passes over well-known places in daylight or at night, and writes
// tools/earth-shots.json for tools/shot.mjs. Run again whenever the orbit's starting point changes.
import fs from 'node:fs';
import { chromium } from '../dev/browser.mjs';
const DOWN = { p: [-7.2, -20, -4.5], look: [-7.2, -100, -10], fov: 50 }, AHEAD = { p: [-7.2, -20, -4.5], look: [100, -62, -4.5], fov: 55 };
const NORTH = { p: [-7.2, -20, -4.5], look: [60, -52, -104], fov: 60 }, SOUTH = { p: [-7.2, -20, -4.5], look: [60, -52, 95], fov: 60 };
const PLACES = [ // name, lat, lon, view, wanted sun height in degrees [min, max]
  ['himalaya', 29, 86, DOWN, [15, 45]], ['himalaya_ahead', 27, 80, AHEAD, [15, 60]], ['sahara', 25, 10, DOWN, [30, 90]], ['nile', 27, 31.5, AHEAD, [25, 90]], ['bahamas', 24.3, -77, DOWN, [30, 90]],
  ['amazon', -3, -60, DOWN, [25, 90]], ['andes', -22, -67, DOWN, [12, 45]], ['italy', 42, 11, AHEAD, [20, 90]], ['terminator', 20, 0, AHEAD, [2, 8]], ['europe_night', 48, 4, AHEAD, [-60, -14]], ['nile_night', 26, 31, AHEAD, [-70, -14]], ['moonlit', 0, 0, AHEAD, [-80, -25], 'moon'], ['aurora_canada', 51, -95, NORTH, [-70, -22]], ['aurora_south', -51, 125, SOUTH, [-70, -22]],
];
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
await p.goto('http://localhost:5173/?capture&nohud&q=low');
await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
const found = await p.evaluate((places) => {
  const c = window.__iss.clock, R = Math.PI / 180, best = places.map(() => null);
  window.__iss.manual = true;
  for (let t = 0; t < 30 * 86400; t += 40) {
    c.setTime(t); const o = c.update(0), sun = Math.asin(o.sunDir.y) / R; // +y points away from the Earth
    places.forEach(([, la, lo, , [lo0, hi0], moon], i) => {
      if (sun < lo0 || sun > hi0) return;
      if (moon) { // any place, when a nearly full Moon stands high
        const d = 2 - o.moonDir.y + o.moonDir.dot(o.sunDir);
        if (!best[i] || d < best[i].d) best[i] = { d, t, sun };
        return;
      }
      const d = Math.acos(Math.min(1, Math.sin(la * R) * Math.sin(o.subLat * R) + Math.cos(la * R) * Math.cos(o.subLat * R) * Math.cos((lo - o.subLon) * R))) / R;
      if (!best[i] || d < best[i].d) best[i] = { d, t, sun };
    });
  }
  return best;
}, PLACES);
await b.close();
const out = PLACES.map(([name, , , v], i) => ({ name, ...v, t: found[i]?.t ?? 0 }));
PLACES.forEach(([name], i) => console.log(name.padEnd(16), found[i] ? `${found[i].d.toFixed(1)} deg away, sun ${found[i].sun.toFixed(0)} deg, t ${found[i].t}` : 'not found'));
fs.writeFileSync('tools/earth-shots.json', '[\n' + out.map((s) => ' ' + JSON.stringify(s)).join(',\n') + '\n]\n');
