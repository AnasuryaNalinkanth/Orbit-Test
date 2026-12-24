// Preload for any play script: writes down every task done, the goal before it and three seconds after (TASK; SAME marks a goal that did
// not react), and presses of E that did nothing although the screen offered something (DEAF). It also logs hands bent past what a person can do while they are in view.
// NODE_OPTIONS="--import ./dev/wrist-watch.mjs" node dev/lab-play.mjs captures/x
import fs from 'node:fs'; let pw; try { pw = await import('playwright-core'); } catch { /* a helper process */ }
if (pw && /-play\.mjs|joins/.test(process.argv[1] ?? '')) {
  const launch = pw.chromium.launch.bind(pw.chromium), tool = fs.readFileSync('dev/wrist.js', 'utf8');
  pw.chromium.launch = async (...a) => { const b = await launch(...a), page = b.newPage.bind(b), close = b.close.bind(b), pages = [];
    b.newPage = async (...x) => { const p = await page(...x); pages.push(p); await p.addInitScript(tool); await p.addInitScript(watchTasks); await p.addInitScript(() => { window.WR = {}; window.BPM = [999, 0]; setInterval(() => { try { const i = window.__iss, s = i?.story, B = s?.body; if (!i?.ready || !B) return; if (i.vitals) { BPM[0] = Math.min(BPM[0], i.vitals.bpm); BPM[1] = Math.max(BPM[1], i.vitals.bpm); }
      for (const side of 'LR') { const h = B.hands[side]; if (h.mode === 'idle' || h.t < 0.95) continue; const v = h.p.clone().project(i.R.camera), c = i.R.camera.position.distanceTo(h.p); if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 1.05 || c > 1) continue; const w = wrist(side); const ch = s.chapters.find((q) => q.on && q.ch)?.ch ?? s.ch, k = `${ch?.mission} ${side} ${h.mode}`, r = (WR[k] ??= { n: 0, bad: 0, worst: null, over: 0 }); r.n++; const over = Math.max(w.bend - 80, -70 - w.bend, w.side - 22, -38 - w.side, w.turn - 95, -90 - w.turn); if (over > 0) { r.bad++; if (over > r.over) { r.over = over; r.worst = { ...w, t: +(ch?.t ?? 0).toFixed(1) }; } } } } catch { /* between scenes */ } }, 100); }); return p; };
    b.close = async () => { for (const p of pages) try { const [w, bpm] = await p.evaluate(() => [WR, BPM]); for (const [k, r] of Object.entries(w)) if (r.bad > 2) console.log('WRIST', k, `${(r.bad / 10).toFixed(1)} s of ${(r.n / 10).toFixed(1)} s, worst`, JSON.stringify(r.worst)); console.log('BPM', bpm.map(Math.round).join(' to ')); for (const l of await p.evaluate(() => window.TASKS ?? [])) console.log(l); } catch (e) { console.log('WRIST lost', e.message.slice(0, 80)); } return close(); }; return b; };
}

function watchTasks() {
  window.TASKS = []; const goal = () => { const s = __iss.story; return s.ch?.goalText || '(none)'; }, now = () => { const s = __iss.story; return (s.chapters.find((h) => h.on && h.ch)?.ch ?? s.ch)?.mission; };
  const wait = setInterval(() => { const i = window.__iss, s = i?.story; if (!i?.ready || !s?.chapters) return; clearInterval(wait);
    for (const h of [s, ...s.chapters]) { if (typeof h.use !== 'function') continue; const real = h.use; h.use = function (...a) { const was = goal(), m = now(), r = real.apply(this, a); setTimeout(() => { const is = goal(); TASKS.push(`TASK ${m} ${a[0]}: "${was}" -> "${is}"${is === was && is !== '(none)' ? ' SAME' : ''}`); }, 3000); return r; }; }
    addEventListener('keydown', (e) => { if (e.code !== 'KeyE' || e.repeat || !s.active) return; const I = i.interaction, said = I.prompt.textContent; if (/E to/.test(said) && !I.focus) TASKS.push(`DEAF ${now()} "${said}"`); }, true);
  }, 200);
}
