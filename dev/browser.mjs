// The browser every script here uses. A page that captures the cursor makes Windows keep the real mouse inside that
// page's window, even when the window is hidden and even while someone else is using the computer. So in here the
// capture is only pretended: the game sees it, Windows never does. Always launch from this file.
import { chromium as real } from 'playwright-core';
const pretend = () => {
  let on = null; const set = (e) => { on = e; document.dispatchEvent(new Event('pointerlockchange')); };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => on });
  Element.prototype.requestPointerLock = async function () { set(this); }; Document.prototype.exitPointerLock = () => { if (on) set(null); };
};
const wrap = (c) => { const page = c.newPage.bind(c); c.newPage = async (...a) => { const p = await page(...a); await p.addInitScript(pretend); return p; }; return c; };
export const chromium = { ...{ executablePath: () => real.executablePath() }, async launch(o) { const b = wrap(await real.launch(o)), context = b.newContext.bind(b); b.newContext = async (...a) => wrap(await context(...a)); return b; } };
