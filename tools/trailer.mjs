// npm run trailer [-- width height fps]  (needs `npm run dev` running)
import { chromium } from '../dev/browser.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const [w = 3840, h = 2160, fps = 60] = process.argv.slice(2).map(Number);
const out = fileURLToPath(new URL('../captures/iss-trailer.mp4', import.meta.url));
fs.mkdirSync(fileURLToPath(new URL('../captures/', import.meta.url)), { recursive: true });
const browser = await chromium.launch({ channel: process.env.ISS_BROWSER || 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, acceptDownloads: true });
page.on('console', (m) => { if (m.text().startsWith('trailer')) console.log(m.text()); });
page.on('pageerror', (e) => console.error(e.message));
await page.goto(`${process.env.ISS_URL || 'http://localhost:5173/'}?capture&nohud&q=ultra`);
await page.waitForFunction(() => window.__iss?.ready || window.__iss?.error, null, { timeout: 180000 });
const download = page.waitForEvent('download', { timeout: 0 });
const info = await page.evaluate(async (fps) => {
  const { renderTrailer } = await import('/src/tools/trailer.js');
  return renderTrailer({ fps, onProgress: (f, n) => console.log(`trailer ${f}/${n}`) });
}, fps);
await (await download).saveAs(out);
await browser.close();
console.log(JSON.stringify(info), '->', out);
