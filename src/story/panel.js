// What the chapter 1 screens show. Alarms blink slower than three times a second, and are named as well as coloured.
const F = (px, w = 500) => `${w} ${px}px "Segoe UI", system-ui, sans-serif`;
const ROWS = [['power', 'POWER', 'Main supply low'], ['air', 'AIR', 'Ammonia alarm'], ['orbit', 'ORBIT', 'Too low']];
export const RATE = { power: 0.42, air: 0.9, orbit: 2 }; // blinks per second, the same as the sounds
export const blink = (id, t) => (t * RATE[id]) % 1 < 0.5;

/** The call's two buttons: id, centre in pixels, words, colour. */
export const BUTTONS = [['join', 332, 'Join', '#14492f'], ['snooze', 692, 'Snooze', '#172c35']];
export function drawPanel(c, { muted, calling, call, time, aim, left = null }) { // aim: the button he is looking at; left: seconds to the next pass, once that is all that matters
  const W = 1024, H = 665; if (left !== null) { const s = Math.ceil(left); c.fillStyle = '#0a0d12'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = '#8a96a3'; c.font = F(52, 600); c.fillText('NEXT PASS', W / 2, 190); c.fillStyle = '#ff9d3c'; c.font = F(230, 700); c.fillText(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, W / 2, 370); c.textAlign = 'left'; return; } c.fillStyle = '#0a0d12'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
  c.fillStyle = '#161d27'; c.fillRect(0, 0, W, 78); c.fillStyle = '#c9d3de'; c.font = F(34, 600); c.fillText('HARMONY', 34, 40); c.font = F(28); c.fillStyle = '#7f8d9c'; c.textAlign = 'right'; c.fillText(muted.size < 3 ? `${3 - muted.size} alarm${muted.size === 2 ? '' : 's'}` : 'All alarms silenced', W - 34, 41); c.textAlign = 'left';
  if (calling && call !== 'snoozed') { // his sister's call takes over the screen, and stays if he joins
    c.fillStyle = '#11202b'; c.fillRect(0, 78, W, H - 78); const joined = call === 'joined', p = joined ? 0 : 0.5 + 0.5 * Math.sin(time * 2.6);
    c.strokeStyle = `rgba(122, 205, 180, ${0.15 + 0.35 * p})`; c.lineWidth = 6; c.beginPath(); c.arc(W / 2, 238, 104 + 14 * p, 0, 7); c.stroke();
    c.fillStyle = '#2f7f6d'; c.beginPath(); c.arc(W / 2, 238, 92, 0, 7); c.fill(); c.fillStyle = '#eafff8'; c.font = F(96, 600); c.textAlign = 'center'; c.fillText('N', W / 2, 243);
    c.font = F(46, 600); c.fillText(joined ? 'YOU’RE THE ONLY ONE HERE' : 'WAITING FOR NADIA TO JOIN', W / 2, 424); c.font = F(30); c.fillStyle = '#9fc7bd'; c.fillText(joined ? 'Waiting for Nadia to join' : 'Family call', W / 2, 478);
    if (!joined) for (const [id, x, text, fill] of BUTTONS) {
      c.fillStyle = fill; c.beginPath(); c.roundRect(x - 150, 530, 300, 82, 41); c.fill(); if (aim === id) { c.strokeStyle = '#eafff8'; c.lineWidth = 5; c.stroke(); }
      c.fillStyle = '#eafff8'; c.font = F(36, 600); c.fillText(text, x, 572);
    }
    c.textAlign = 'left'; return;
  }
  ROWS.forEach(([id, name, why], i) => {
    const y = 108 + i * 180, off = muted.has(id), on = !off && blink(id, time);
    c.fillStyle = off ? '#12171e' : on ? '#7c1710' : '#2a100e'; c.fillRect(34, y, W - 68, 156); c.fillStyle = off ? '#3b4653' : '#ff5a3c'; c.fillRect(34, y, 12, 156);
    c.fillStyle = off ? '#8a96a3' : '#ffffff'; c.font = F(56, 700); c.fillText(name, 84, y + 56); c.font = F(34); c.fillStyle = off ? '#697583' : '#ffc9bd'; c.fillText(why, 84, y + 113);
    c.textAlign = 'right'; c.font = F(34, 600); c.fillStyle = off ? '#697583' : '#ffc9bd'; c.fillText(off ? 'SILENCED' : 'ALARM', W - 74, y + 80); c.textAlign = 'left';
  });
}
/** kPa: the pressure in the Lab; ordinary air is about 101. */
export function drawGauge(c, kPa = 101) {
  if (kPa < 90) { c.fillStyle = '#120807'; c.fillRect(0, 0, 512, 291); c.textBaseline = 'middle'; c.fillStyle = '#b08a7c'; c.font = F(34, 600); c.fillText('AIR IN THE LAB', 28, 44); c.fillStyle = '#ff6a3c'; c.font = F(84, 700); c.fillText(kPa < 1 ? 'NONE' : `${Math.round(kPa)} kPa`, 28, 132); c.fillStyle = '#b08a7c'; c.font = F(32); c.fillText(kPa < 1 ? 'Do not open' : 'Too thin to breathe', 28, 212); c.fillText('Normal is 101 kPa', 28, 254); return; }
  c.fillStyle = '#081009'; c.fillRect(0, 0, 512, 291); c.textBaseline = 'middle'; c.fillStyle = '#86a68c'; c.font = F(34, 600); c.fillText('AIR IN THE LAB', 28, 44);
  c.fillStyle = '#5fe08a'; c.font = F(84, 700); c.fillText('CLEAN', 28, 132); c.fillStyle = '#86a68c'; c.font = F(32); c.fillText('Ammonia 0 ppm', 28, 212); c.fillText('Pressure normal', 28, 254);
}
