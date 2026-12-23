// Real clicks and keys: does the cursor lock, does Esc pause, does the game continue?
import { chromium } from '../dev/browser.mjs';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto('http://localhost:5173/');
await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 60000 });
const state = (label) => p.evaluate((label) => ({ label, locked: !!document.pointerLockElement, gate: !document.getElementById('gate').classList.contains('off'), title: document.querySelector('#gate h1').textContent, playing: window.__iss.player.enabled, paused: !!window.__iss.paused, t: +window.__iss.clock.t.toFixed(1) }), label).then((s) => console.log(JSON.stringify(s)));
await state('loaded'); await p.screenshot({ path: 'captures/gate.png' });
await p.mouse.click(640, 360); await p.waitForTimeout(600); await state('clicked');
await p.evaluate(() => document.exitPointerLock()); await p.waitForTimeout(300); await state('released'); // headless has no Esc handling of its own
await p.waitForTimeout(1500); await state('still paused');
await p.mouse.click(640, 360); await p.waitForTimeout(800); await state('continued');
await b.close();
