// How loud each sound is on the real engine (muted), against the station's own hum: node dev/sfx-check.mjs [url]
import { chromium } from './browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); await p.goto((process.argv[2] ?? 'http://localhost:5173/') + '?quality=low'); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 });
console.log(await p.evaluate(async () => {
  const A = __iss, a = A.audio, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], t0 = performance.now(); a.start(); await a.ctx.resume(); await a.ready; for (let i = 0; i < 300 && !a.live; i++) await wait(100); out.push(`ready after ${(performance.now() - t0).toFixed(0)} ms at ${a.ctx.sampleRate} Hz`); await wait(1500);
  const an = a.ctx.createAnalyser(); an.fftSize = 8192; a.output.connect(an); const x = new Float32Array(8192), db = (v) => (20 * Math.log10(v + 1e-9)).toFixed(1);
  const hear = async (ms) => { let pk = 0, top = 0, e = 0, n = 0; for (const end = performance.now() + ms; performance.now() < end;) { await wait(60); an.getFloatTimeDomainData(x); let s = 0; for (const v of x) { pk = Math.max(pk, Math.abs(v)); s += v * v; } e += s; n += x.length; top = Math.max(top, Math.sqrt(s / x.length)); } return `loudest ${db(top)} dB, average ${db(Math.sqrt(e / n))} dB, peak ${pk.toFixed(2)}`; };
  out.push(`station alone       ${await hear(2500)}`); a.space.gain.value = 0; await wait(600); const eye = A.R.camera.position;
  for (const k of ['skin', 'cloth', 'shove', 'pick', 'button', 'toggle', 'key', 'turnkey', 'buckle', 'webbing', 'rubber', 'wheel', 'grind', 'pry', 'thud', 'relay', 'lamp', 'toss', 'blip', 'done', 'latch', 'bump', 'hatch', 'grab', 'push']) { a.play(k, null); out.push(`${k.padEnd(10)} ${await hear(900)}`); await wait(500); }
  for (const [k, g] of [['gas-thin', 0.40], ['gas-spit', 0.70], ['gas-whistle', 0.32], ['gas-frost', 0.60]]) for (const d of [0.4, 2]) { const l = a.loopAt(k, [eye.x + d, eye.y, eye.z], 1, 'effects', 0.5); l.level(g); await wait(500); out.push(`${k} at ${d} m  ${await hear(1200)}`); l.stop(); await wait(500); }
  return out.join('\n');
})); await b.close();
