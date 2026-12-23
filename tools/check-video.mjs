// Decodes the trailer in the browser and writes a contact sheet of stills:
// node tools/check-video.mjs [video] [out.png]
import { chromium } from '../dev/browser.mjs';
import fs from 'node:fs';
import http from 'node:http';
const [, , video = 'captures/iss-trailer.mp4', out = 'captures/trailer-sheet.png'] = process.argv;
const browser = await chromium.launch({ channel: process.env.ISS_BROWSER || 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
// tiny server with range support so the decoder can seek anywhere in a large file
const size = fs.statSync(video).size;
const server = http.createServer((req, res) => {
  if (!req.url.startsWith('/v')) return res.writeHead(200, { 'content-type': 'text/html' }).end('<body style="margin:0;background:#000"><canvas id=c width=1280 height=1800></canvas></body>');
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const start = m ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
  res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...(m ? { 'content-range': 'bytes ' + start + '-' + end + '/' + size } : {}) });
  fs.createReadStream(video, { start, end }).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
await page.goto('http://127.0.0.1:' + server.address().port + '/');
const meta = await page.evaluate(async () => {
  const g = document.getElementById('c').getContext('2d');
  const times = [0.6, 3.6, 4.3, 7.6, 8.3, 11.6, 12.3, 15.6, 16.3, 19.7];
  let v;
  for (let i = 0; i < times.length; i++) {
    v = document.createElement('video'); v.muted = true; v.src = '/v.mp4?' + i; // fresh decoder per still
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('decode failed')); });
    await new Promise((r) => { v.onseeked = r; v.currentTime = times[i]; });
    await new Promise((r) => setTimeout(r, 400));
    g.drawImage(v, (i % 2) * 640, Math.floor(i / 2) * 360, 640, 360);
    v.removeAttribute('src'); v.load = v.load; 
  }
  return { ok: true };
});
await page.screenshot({ path: out });
await browser.close();
server.close();
console.log(JSON.stringify(meta));
