// Finds what each outside handrail foot is fixed to: the hull straight under it, or else a post to the nearest structure.
// Run after moving rails or changing the hull, with the dev server on 5173: node tools/make-rail-mounts.mjs [show]  -> src/scene/railMounts.js
import fs from 'node:fs'; import { chromium } from '../dev/browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on('pageerror', (e) => console.log('ERROR', e.message));
await p.route('**/render/exterior.js*', async (route) => { const r = await route.fetch(), t = await r.text(), u = t.replace('root.add(ri, feet, stems, pads);', 'root.add(ri, feet, stems, pads); ri.visible = feet.visible = stems.visible = pads.visible = false;'); if (u === t) throw new Error('the rails could not be hidden'); await route.fulfill({ response: r, body: u }); });
await p.goto('http://localhost:5173/?capture&nohud'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.evaluate(() => __iss.solid.ready);
const { out, log } = await p.evaluate(() => {
  const S = __iss.solid, C = __iss.R.camera.position, v = (a) => C.clone().set(...a), r3 = (a) => [...a].map((q) => +q.toFixed(4)), out = [], log = [];
  __iss.station.evaRailsRaw.forEach((r, i) => { const A = v(r.a), B = v(r.b), n = v(r.n).normalize(), len = A.distanceTo(B);
    out.push([0.03 / len, 1 - 0.03 / len].map((t, k) => { const q = A.clone().lerp(B, t), face = n.z > 0.9 && q.z > 7 && S.raycast(q.clone().addScaledVector(n, 0.6).toArray(), n.clone().negate().toArray(), 0.8); if (face) return +(face.t - 0.6).toFixed(4); /* the crew lock's domed end: up onto its outside */ const h = S.raycast(q.clone().addScaledVector(n, 0.05).toArray(), n.clone().negate().toArray(), 1), g = h ? h.t - 0.05 : 9; if (g < 0.09) return +g.toFixed(4); const s = S.nearestSurface(q.toArray(), 1.7); log.push(`rail ${i}.${k} at ${r3(q.toArray())}: straight down ${g.toFixed(3)}, nearest ${s.dist.toFixed(3)} at ${s.p && r3(s.p)}`); return s.p ? r3(s.p) : 0; })); });
  return { out, log };
});
await b.close(); if (process.argv[2]) console.log(log.join('\n'));
fs.writeFileSync('src/scene/railMounts.js', `// Made by tools/make-rail-mounts.mjs. For both feet of each outside handrail: how far to lower it onto the hull, or the point that a post reaches to.\nexport const MOUNTS = ${JSON.stringify(out)};\n`);
const flat = out.flat(); console.log(out.length, 'rails:', flat.filter((q) => typeof q === 'number').length, 'feet straight onto the hull (', Math.min(...flat.filter((q) => typeof q === 'number')), 'to', Math.max(...flat.filter((q) => typeof q === 'number')), 'm ),', flat.filter(Array.isArray).length, 'on posts');
