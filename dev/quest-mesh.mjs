// What is drawn near a point on the airlock's side wall: node dev/quest-mesh.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERROR', e.message)); await p.goto('http://localhost:5173/'); await p.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 90000 });
console.log(await p.evaluate(() => { const a = __iss, out = []; const box = new (a.R.camera.position.constructor.prototype.constructor)(); void box;
  a.R.scene.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh) return; const g = o.geometry; g.computeBoundingBox(); const B = g.boundingBox.clone().applyMatrix4(o.matrixWorld); const m = o.name; if (/quest|crewlock|hull/i.test(m + (o.parent?.name ?? ''))) out.push(`${o.parent?.name}/${m} inst ${o.isInstancedMesh ? o.count : 0} mat ${o.material.name || o.material.type} ${B.min.toArray().map((v) => v.toFixed(2))} .. ${B.max.toArray().map((v) => v.toFixed(2))}`); }); return out.join('\n'); }));
const V = [[-7.2, 0.3, 4.2, -6.2, 0.35, 4.35], [-7.2, 0, 2.2, -6.5, 0, 3.6], [-7.0, 0.1, 5.2, -7.2, 0, 7.3]]; let i = 0;
for (const v of V) { await p.evaluate((v) => { const a = __iss; a.setPose?.(v.slice(0, 3), v.slice(3), 78); a.player.spawn(v.slice(0, 3), v.slice(3)); }, v); await p.waitForTimeout(1200); await p.screenshot({ path: `captures/quest${i++}.png` }); }
await b.close();
