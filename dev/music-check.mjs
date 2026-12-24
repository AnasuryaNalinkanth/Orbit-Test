// How loud the tension music is against the station itself, level by level, on the real sound engine (muted): node dev/music-check.mjs
import { chromium } from './browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto((process.argv[2] ?? 'http://localhost:5173/') + '?quality=low'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 });
console.log(await p.evaluate(async () => {
  const a = __iss.audio, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)); __iss.manual = true; const t0 = performance.now(); a.start(); await a.ctx.resume(); await a.ready; await wait(300); out.push(`sounds ready after ${(performance.now() - t0).toFixed(0)} ms`);
  const tap = (n) => { const an = a.ctx.createAnalyser(); an.fftSize = 16384; n.connect(an); return an; }, all = tap(a.output), mus = tap(a.bus.music[0]), x = new Float32Array(16384);
  const level = async (ms) => { let e = [0, 0], n = 0, pk = 0; for (const end = performance.now() + ms; performance.now() < end;) { await wait(120); [all, mus].forEach((an, k) => { an.getFloatTimeDomainData(x); for (const v of x) { e[k] += v * v; if (!k) pk = Math.max(pk, Math.abs(v)); } }); n += x.length; } return `all ${(10 * Math.log10(e[0] / n + 1e-12)).toFixed(1)} dB, music ${(10 * Math.log10(e[1] / n + 1e-12)).toFixed(1)} dB, peak ${pk.toFixed(2)}`; };
  const step = async (base, shock) => { for (let i = 0; i < 1200; i++) a.score.update(1 / 20, { base, shock }); a.scored = 1; a.danger(1 / 30, base, shock); await wait(1500); };
  for (const [name, base, shock] of [['free play', 0, 0], ['quiet mission', 0.18, 0], ['uneasy', 0.35, 0], ['dangerous', 0.5, 0], ['very dangerous', 0.7, 0], ['a blast in the worst place', 0.75, 0.8]]) { await step(base, shock); out.push(`${name.padEnd(28)} ${await level(4500)}`); }
  for (const m of ['2.2', '2.3', '6.1', '7.2', '9.1', '10.1']) { const s = __iss.story; s.stop?.(); s.start(m); __iss.manual = false; await wait(9000); out.push(`${m} quiet ${s.quiet} tension ${s.tension}, layers ${a.score.gains.map((g) => g.toFixed(2))}`); }
  return out.join('\n');
})); await b.close();
