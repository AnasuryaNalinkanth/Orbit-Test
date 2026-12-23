// The control unit on the suit's chest, as the wearer sees it: metal tray, guarded switches, pressure gauge and
// a live display. Laid out after photographs of the real one; drawn here from scratch. Model space, metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { joint } from '../scene/skeleton.js';

const TOP = -0.3585;
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); };
const box = (w, h, d, r = 0.0012) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), n);
/** A knob with finger grooves round its edge. */
function knurled(r, h, teeth) {
  const s = new THREE.Shape(), n = teeth * 6; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, q = r * (1 - 0.06 * (0.5 - 0.5 * Math.cos(a * teeth))); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  return new THREE.ExtrudeGeometry(s, { depth: h - 0.0016, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0008, bevelSegments: 2 }).rotateX(-Math.PI / 2);
}
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { t, g, c }; };
const label = (g, text, x, y, size, color = '#1b1c1e') => { g.fillStyle = color; g.font = `600 ${size}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y); };

const TRAY = { x: 0.070, z: -0.1215, w: 0.112, d: 0.094 }, GAUGE = { x: -0.1065, y: -0.3805, z: -0.115 };

export function createChestUnit(bone, inside, outside) {
  const pairs = [], both = (o, a, b) => { pairs.push([o, a, b]); return o; }, out = outside ?? inside, materials = inside;
  const group = new THREE.Group(), J = joint('chest'); group.position.set(-J[0], -J[1], -J[2]); bone.add(group);
  const metal = [], dark = [], red = [];
  // tray with a raised lip
  metal.push(place(box(TRAY.w, 0.004, TRAY.d, 0.0015), TRAY.x, TOP - 0.006, TRAY.z));
  for (const s of [1, -1]) { metal.push(place(box(TRAY.w + 0.004, 0.011, 0.0026), TRAY.x, TOP - 0.0025, TRAY.z + s * TRAY.d / 2)); metal.push(place(box(0.0026, 0.011, TRAY.d), TRAY.x + s * TRAY.w / 2, TOP - 0.0025, TRAY.z)); }
  // guarded switches along the far edge
  const Y = TOP - 0.004, sw = [0.030, 0.056, 0.082, 0.108];
  sw.forEach((x, i) => {
    const z = -0.145; metal.push(place(lathe([[0, 0.004], [0.0052, 0.004], [0.0062, 0.0030], [0.0062, 0], [0.0072, 0]], 6), x, Y, z));
    metal.push(place(lathe([[0, 0.0175], [0.0016, 0.0172], [0.0024, 0.0158], [0.0017, 0.0035], [0.0030, 0.0030], [0.0030, 0]], 20), x, Y + 0.0025, z, i === 2 ? 0.42 : -0.42));
    for (const s of [1, -1]) metal.push(place(box(0.0014, 0.016, 0.020, 0.0006), x + s * 0.0095, Y + 0.008, z));
  });
  // mode knob, brightness knob
  dark.push(place(knurled(0.0125, 0.014, 14), 0.106, Y, -0.098)); metal.push(place(box(0.0016, 0.0012, 0.0105, 0.0004), 0.106, Y + 0.0146, -0.1025));
  dark.push(place(box(0.060, 0.012, 0.027, 0.003), 0.052, Y + 0.004, -0.098, -0.16)); // display housing
  // screws
  for (const x of [0.0185, 0.1215]) for (const z of [-0.0795, -0.1635]) { metal.push(place(lathe([[0, 0.0013], [0.0016, 0.0012], [0.0025, 0.0004], [0.0026, 0]], 18), x, Y, z)); dark.push(place(box(0.0036, 0.0003, 0.0006, 0.0001), x, Y + 0.00125, z, 0, x * 60)); }
  // purge valve on the raised block, with its red pull tab
  metal.push(place(lathe([[0, 0.021], [0.0085, 0.021], [0.0100, 0.0195], [0.0100, 0.013], [0.0080, 0.012], [0.0080, 0.008], [0.0125, 0.007], [0.0125, 0]], 36), -0.040, -0.337, -0.128));
  red.push(place(box(0.007, 0.0022, 0.021, 0.0009), -0.040, -0.337 + 0.0225, -0.120));
  // pressure gauge: deep bezel, white dial
  metal.push(place(lathe([[0.0205, 0.0015], [0.0205, 0.0075], [0.0225, 0.0090], [0.0245, 0.0080], [0.0250, 0.0], [0.0250, -0.012]], 48), GAUGE.x, GAUGE.y, GAUGE.z));
  const add = (list, m, name) => { const g = mergeGeometries(list.map((q) => { for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; })); const o = new THREE.Mesh(g, m); o.name = 'chest:' + name; o.castShadow = o.receiveShadow = true; group.add(o); return both(o, m, out[name]); };
  const parts = { metal: add(metal, materials.metal, 'metal'), dark: add(dark, materials.dark, 'dark'), red: add(red, materials.red, 'red') };

  // printed legends on the tray, and the dial
  const flat = (w, d, x, y, z, kind, map, name, rx = 0) => { const m = inside[kind](map); const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2 + rx), m); o.position.set(x, y, z); o.receiveShadow = true; o.name = 'chest:' + name; group.add(o); return both(o, m, out[kind](map)); };
  const S = 10, tray = canvas(1120, 940, (g, w, h) => {
    g.fillStyle = '#a9adb0'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},0.03)`; g.fillRect(0, Math.random() * h, w, 1 + Math.random() * 2); }
    const px = (x) => (x - TRAY.x + TRAY.w / 2) * 1000 * S, pz = (z) => (z - TRAY.z + TRAY.d / 2) * 1000 * S;
    ['PWR', 'FAN', 'WATER', 'COMM'].forEach((t, i) => { label(g, t, px(sw[i]), pz(-0.1635), 34); label(g, i === 1 ? 'ON' : i === 3 ? 'PRI' : i ? 'ON' : 'SCU', px(sw[i]), pz(-0.1585), 24); label(g, i === 0 ? 'BATT' : 'OFF', px(sw[i]), pz(-0.1315), 24); });
    g.strokeStyle = '#1b1c1e'; g.lineWidth = 3; g.strokeRect(px(0.019), pz(-0.1665), px(0.119) - px(0.019), pz(-0.1285) - pz(-0.1665));
    label(g, 'DISPLAY', px(0.052), pz(-0.1185), 28); label(g, 'MODE', px(0.106), pz(-0.1175), 28);
    for (let i = 0; i < 7; i++) { const a = -2.3 + i * 0.767, r = 0.0152; g.beginPath(); g.moveTo(px(0.106 + Math.sin(a) * 0.0138), pz(-0.098 - Math.cos(a) * 0.0138)); g.lineTo(px(0.106 + Math.sin(a) * r), pz(-0.098 - Math.cos(a) * r)); g.stroke(); }
  });
  flat(TRAY.w - 0.003, TRAY.d - 0.003, TRAY.x, TOP - 0.0039, TRAY.z, 'printed', tray.t, 'legends');
  const dial = canvas(512, 512, (g, w) => {
    g.fillStyle = '#e9e7de'; g.fillRect(0, 0, w, w); g.translate(w / 2, w / 2); g.lineWidth = 26; g.strokeStyle = '#2f7d46'; g.beginPath(); g.arc(0, 0, 178, -0.62, 0.12); g.stroke(); g.strokeStyle = '#b3261e'; g.beginPath(); g.arc(0, 0, 178, 2.35, 3.25); g.stroke();
    g.strokeStyle = '#17181a'; for (let i = 0; i <= 30; i++) { const a = 2.35 + (i / 30) * 4.71, big = i % 5 === 0; g.lineWidth = big ? 8 : 4; g.beginPath(); g.moveTo(Math.cos(a) * 205, Math.sin(a) * 205); g.lineTo(Math.cos(a) * (big ? 165 : 182), Math.sin(a) * (big ? 165 : 182)); g.stroke(); if (big) label(g, String(i / 5), Math.cos(a) * 132, Math.sin(a) * 132, 46); }
    label(g, 'SUIT', 0, 62, 34); label(g, 'PSI', 0, 98, 34);
  });
  flat(0.0415, 0.0415, GAUGE.x, GAUGE.y + 0.002, GAUGE.z, 'printed', dial.t, 'dial');
  const needle = new THREE.Group(); needle.position.set(GAUGE.x, GAUGE.y + 0.0035, GAUGE.z); group.add(needle);
  const hand = new THREE.Mesh(mergeGeometries([place(box(0.0145, 0.0006, 0.0011, 0.0002), 0.0052, 0, 0), place(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0016, 20), 0, 0, 0)].map((q) => q)), materials.dark); hand.name = 'chest:needle'; needle.add(both(hand, inside.dark, out.dark));

  // the display: amber characters behind glass, redrawn only when they change
  const screen = canvas(768, 256, () => {}); let shown = '';
  const lcd = flat(0.052, 0.0175, 0.052, Y + 0.0103, -0.0985, 'screen', screen.t, 'display'); lcd.rotation.x = -0.16; lcd.position.y = Y + 0.01035;
  function set({ oxygen = 1, psi = 4.3, power = 1, minutes = 390 } = {}) {
    needle.rotation.y = -(2.35 + (Math.min(6, Math.max(0, psi)) / 6) * 4.71);
    const a = `O2 ${String(Math.round(oxygen * 100)).padStart(3)}%  ${psi.toFixed(1)} PSI`, b = `PWR ${String(Math.round(power * 100)).padStart(3)}%  ${Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`; if (a + b === shown) return; shown = a + b;
    const { g, c, t } = screen; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#050403'; g.fillRect(0, 0, c.width, c.height); g.font = '700 74px Consolas, monospace'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#ffab3d'; g.fillText(a, 22, 74); g.fillText(b, 22, 184); g.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < c.height; y += 6) g.fillRect(0, y, c.width, 2); t.needsUpdate = true;
  }
  let isOut = false; const setOutside = (v) => { if (v !== isOut) { isOut = v; for (const [o, a, b] of pairs) o.material = v ? b : a; } };
  set();
  return { group, parts, set, outside: setOutside };
}
