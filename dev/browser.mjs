// The browser every script here uses. A page that captures the cursor makes Windows keep the real mouse inside that
// page's window, even when the window is hidden and even while someone else is using the computer. So in here the
// capture is only pretended: the game sees it, Windows never does. Always launch from this file.
import { chromium as real } from 'playwright-core';
const watched = [];
const pretend = () => {
  let on = null; const set = (e) => { on = e; document.dispatchEvent(new Event('pointerlockchange')); };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => on });
  Element.prototype.requestPointerLock = async function () { set(this); }; Document.prototype.exitPointerLock = () => { if (on) set(null); };
};
/** HITCH=1: with any script, print what the page was doing in every frame longer than 40 ms. */
const slow = () => { window.__slow = []; let l = performance.now(); const t = () => { const n = performance.now(); if (n - l > 40) __slow.push([performance.timeOrigin + l, performance.timeOrigin + n, (window.seen?.slice(-3).join('+') ?? '') + ' ' + window.__iss?.ready ? [__iss.story?.ch?.mission, __iss.story?.chapters?.find((h) => h.on && h.ch)?.ch.mission].join('/') : 'loading']); l = n; requestAnimationFrame(t); }; requestAnimationFrame(t); };
const report = async (p, cdp, zero) => {
  const long = await p.evaluate(() => window.__slow), { profile: P } = await cdp.send('Profiler.stop'), by = new Map(P.nodes.map((n) => [n.id, n])); for (const n of P.nodes) for (const c of n.children ?? []) by.get(c).up = n;
  const name = (n) => `${n.callFrame.functionName || '?'}@${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`; let t = P.startTime; const at = P.samples.map((id, i) => [zero + (t += P.timeDeltas[i], (t - P.startTime) / 1000), P.timeDeltas[i] / 1000, by.get(id)]);
  for (const [a, b, m] of long) { if (m.endsWith('loading')) continue; const sum = new Map(); let busy = 0; for (const [w, d, n] of at) { if (w < a - 2 || w > b + 2) continue; const own = name(n); if (own.startsWith('(idle)')) continue; busy += d; const seen = new Set(); for (let q = n; q; q = q.up) { const k = name(q); if (!k.startsWith('(root)') && !seen.has(k)) { seen.add(k); sum.set(k, (sum.get(k) ?? 0) + d); } } }
    console.log(`SLOW ${(b - a).toFixed(0)} ms, ${m}, busy ${busy.toFixed(0)}: ${[...sum].sort((x, y) => y[1] - x[1]).filter(([, v]) => v > (b - a) * 0.12).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' < ')}`); }
};
const wrap = (c) => { const page = c.newPage.bind(c); c.newPage = async (...a) => { const p = await page(...a); await p.addInitScript(pretend); if (process.env.HITCH && !p.watched) { p.watched = true; await p.addInitScript(slow); const cdp = await p.context().newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); const zero = Date.now(); watched.push(() => report(p, cdp, zero)); } return p; }; return c; };
export const chromium = { ...{ executablePath: () => real.executablePath() }, async launch(o) { const b = wrap(await real.launch(o)), context = b.newContext.bind(b); b.newContext = async (...a) => wrap(await context(...a)); const close = b.close.bind(b); b.close = async () => { for (const r of watched.splice(0)) await r().catch((e) => console.log('no report:', e.message)); await close(); }; return b; } };
