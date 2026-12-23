// GPU time and whole-browser memory per quality level at 1080p, chapter 4: node dev/tiers.mjs url
import { chromium } from './browser.mjs'; import { execSync } from 'node:child_process'; const U = process.argv[2];
for (const q of ['high', 'medium', 'low']) {
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--tiers-check'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => console.log('ERROR', e.message));
  await p.addInitScript(() => localStorage.setItem('story', '4.1')); await p.goto(`${U}?q=${q}&adaptive=0`); await p.waitForFunction(() => window.__iss?.ready, null, { timeout: 90000 }); await p.click('button:visible >> nth=0'); await p.waitForTimeout(9000); await p.keyboard.press('F3'); await p.waitForTimeout(3000);
  const text = await p.evaluate(() => document.body.innerText.match(/\d+ fps.*/)?.[0]); const mem = execSync(`powershell -NoProfile -Command "$r=(Get-CimInstance Win32_Process -Filter \\"Name='msedge.exe'\\" | ? { $_.CommandLine -match '--tiers-check' -or $_.CommandLine -match 'playwright' } | % ProcessId); (Get-Process -Id $r | Measure-Object PrivateMemorySize64 -Sum).Sum/1GB"`).toString().trim();
  await p.screenshot({ path: `captures/tier-${q}.png` }); console.log(q, '|', text, '| browser memory GB', mem); await b.close(); }
