// Listens to the running game: level and brightness of each room, silence in vacuum, and no clipping under load.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto('http://localhost:5173/?quality=low'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
await p.screenshot({ path: 'captures/gate.png' });
console.log(await p.evaluate(async () => {
  const a = __iss.audio, out = [], t0 = performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)); a.start(); await a.ctx.resume(); await a.ready; await wait(100); out.push(`sounds ready ${(performance.now() - t0).toFixed(0)} ms after the click, context ${a.ctx.state}, ${a.ctx.sampleRate} Hz`);
  const an = a.ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; a.output.connect(an); const x = new Float32Array(8192), f = new Float32Array(4096);
  const listen = async (ms, each) => { let pk = 0, e = 0, n = 0, cs = 0, cw = 0; for (const end = performance.now() + ms; performance.now() < end;) { each?.(); await wait(60); an.getFloatTimeDomainData(x); for (const v of x) { pk = Math.max(pk, Math.abs(v)); e += v * v; n++; } an.getFloatFrequencyData(f); f.forEach((d, i) => { const w = 10 ** (d / 10); if (Number.isFinite(w)) { cs += w * i; cw += w; } }); } return `peak ${pk.toFixed(3)} rms ${(20 * Math.log10(Math.sqrt(e / n) + 1e-9)).toFixed(1)} dB centre ${(cs / (cw || 1) * a.ctx.sampleRate / 8192).toFixed(0)} Hz`; };
  const cam = { position: { x: 0, y: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } }, real = a.update.bind(a); a.update = () => {}; a.setAmbientPressure(1); a.setAmbientPressure = () => {};
  const go = (o = {}) => real(0.016, cam, o);
  for (const z of a.station.zones) { ['x', 'y', 'z'].forEach((k, i) => { cam.position[k] = (z.min[i] + z.max[i]) / 2; }); go(); await wait(1800); out.push(`${z.id.padEnd(12)} ${await listen(1200)}`); }
  let i = 0; const names = ['bump', 'hatch', 'latch', 'grab', 'bolt', 'creak', 'drawer']; out.push(`everything at once  ${await listen(4000, () => { go(); a.play(names[i++ % 7]); a.play('depress'); a.impact([cam.position.x, 0, cam.position.z], 1, 'wrench'); })}`);
  await wait(7500); a.pressure = 0; for (let k = 0; k < 20; k++) { go({ suited: true }); await wait(100); } out.push(`vacuum, suit only   ${await listen(1500)}`); go({ suited: false }); await wait(2500); out.push(`vacuum, no suit     ${await listen(800)}`);
  return out.join('\n');
})); await b.close();
