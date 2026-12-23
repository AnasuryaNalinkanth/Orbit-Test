// Does a hidden test browser hold the real Windows mouse when its page captures the cursor? A blank page, about six seconds, let go at the end.
// node dev/mouse-hold.mjs        the way every script does it (dev/browser.mjs): Windows must never notice
// node dev/mouse-hold.mjs real   with a real capture: ask whoever is using the computer first
const { chromium } = await import(process.argv[2] === 'real' ? 'playwright-core' : './browser.mjs'); const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), say = (t) => console.log(new Date().toTimeString().slice(0, 8), t);
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.goto('about:blank'); await p.setContent('<canvas style="width:100vw;height:100vh"></canvas>'); await p.evaluate(() => { window.moved = 0; addEventListener('mousemove', (e) => { if (document.pointerLockElement) moved += e.movementX; }); document.querySelector('canvas').addEventListener('click', (e) => e.target.requestPointerLock()); }); say('open'); await p.waitForTimeout(1500);
  await p.mouse.click(400, 300); await p.waitForTimeout(300); say('captured ' + await p.evaluate(() => !!document.pointerLockElement)); await p.mouse.move(520, 300, { steps: 6 }); await p.waitForTimeout(2500); say('page saw it move ' + await p.evaluate(() => moved)); await p.evaluate(() => document.exitPointerLock()); say('let go'); await p.waitForTimeout(1000);
} finally { await b.close(); say('closed'); }
