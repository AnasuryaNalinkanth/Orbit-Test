// All in-world displays share one texture atlas and one material. Each slot is a small UI rendered from
// live simulation data; slots redraw in turn, because uploading the whole atlas at once costs a 35 ms frame.

import * as THREE from 'three';

const SLOT_W = 512, SLOT_H = 320, COLS = 4;
const SLOTS = ['lab0', 'lab1', 'robotics0', 'robotics1', 'glovebox', 'fluids', 'bike', 'comms', 'treadmill', 'eclss', 'airlock', 'cq0', 'cq1', 'cq2', 'cq3', 'map'];

export class Screens {
  /** @param gl the THREE.WebGLRenderer, for updating one slot of the atlas */
  constructor(gl) {
    this.gl = gl;
    const rows = Math.ceil(SLOTS.length / COLS);
    this.canvas = document.createElement('canvas');
    this.canvas.width = SLOT_W * COLS; this.canvas.height = SLOT_H * rows;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.flipY = true;
    this.tex.anisotropy = 4;
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, color: new THREE.Color(2.2, 2.2, 2.2), toneMapped: false });
    this.rows = rows;
    const slot = document.createElement('canvas'); slot.width = SLOT_W; slot.height = SLOT_H;
    this.slot = slot.getContext('2d', { willReadFrequently: true }); // kept in main memory, so the upload never waits for the GPU
    this.slotTex = new THREE.CanvasTexture(slot); this.slotTex.colorSpace = THREE.SRGBColorSpace; this.at = new THREE.Vector2();
    this.i = 0; this.first = true; this.t = 0; this.history = { alt: [], ppo2: [], temp: [] };
  }
  slotRect(name) {
    const i = Math.max(0, SLOTS.indexOf(name));
    const cx = i % COLS, cy = Math.floor(i / COLS);
    // UV origin bottom-left (flipY)
    return { x: cx / COLS, y: 1 - (cy + 1) / this.rows, w: 1 / COLS, h: 1 / this.rows };
  }
  update(dt, d) {
    const H = this.history, draw = (c, name) => { c.save(); c.beginPath(); c.rect(0, 0, SLOT_W, SLOT_H); c.clip(); (DRAW[name.replace(/\d$/, '')] || DRAW.lab)(c, d, name, H); c.restore(); };
    this.t += dt;
    if (this.first || this.t >= 0.5) {
      this.t = 0; H.alt.push(d.altitudeKm); H.ppo2.push(d.sys.ppO2); H.temp.push(d.sys.cabinTemp);
      for (const k in H) if (H[k].length > 120) H[k].shift();
    }
    if (this.first) { // everything once, behind the loading screen
      SLOTS.forEach((n, i) => { this.ctx.save(); this.ctx.translate((i % COLS) * SLOT_W, Math.floor(i / COLS) * SLOT_H); draw(this.ctx, n); this.ctx.restore(); });
      this.tex.needsUpdate = true; this.first = false; return;
    }
    const i = this.i; this.i = (i + 1) % SLOTS.length;
    draw(this.slot, SLOTS[i]);
    this.gl.copyTextureToTexture(this.slotTex, this.tex, null, this.at.set((i % COLS) * SLOT_W, (this.rows - 1 - Math.floor(i / COLS)) * SLOT_H)); // counted from the bottom (flipY)
  }
}

const font = (px, w = 400) => `${w} ${px}px Consolas, "DejaVu Sans Mono", monospace`;
function frame(c, title, accent = '#6fb3ff') {
  c.fillStyle = '#0b1016'; c.fillRect(0, 0, SLOT_W, SLOT_H);
  c.fillStyle = '#1a2430'; c.fillRect(0, 0, SLOT_W, 34);
  c.fillStyle = accent; c.font = font(18, 700); c.fillText(title, 12, 23);
  c.fillStyle = '#8796a6'; c.font = font(14);
}
function row(c, y, label, value, color = '#d9e2ea') {
  c.fillStyle = '#7e8c99'; c.font = font(17); c.fillText(label, 14, y);
  c.fillStyle = color; c.font = font(17, 700); c.fillText(value, 250, y);
}
function spark(c, x, y, w, h, arr, color) {
  if (arr.length < 2) return;
  const mn = Math.min(...arr), mx = Math.max(...arr), r = mx - mn || 1;
  c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
  arr.forEach((v, i) => { const px = x + (i / (arr.length - 1)) * w, py = y + h - ((v - mn) / r) * h; i ? c.lineTo(px, py) : c.moveTo(px, py); });
  c.stroke();
}
const fmtT = (s) => { s = Math.max(0, Math.round(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

const DRAW = {
  lab(c, d, s, H) {
    frame(c, s === 'lab0' ? 'ORBIT / GNC' : 'STATION STATUS');
    if (s === 'lab0') {
      row(c, 64, 'ALTITUDE', `${d.altitudeKm.toFixed(1)} km`);
      row(c, 92, 'VELOCITY', `${(d.speed * 1000).toFixed(0)} m/s`);
      row(c, 120, 'SUB-POINT', `${Math.abs(d.subLat).toFixed(2)}°${d.subLat >= 0 ? 'N' : 'S'} ${Math.abs(d.subLon).toFixed(2)}°${d.subLon >= 0 ? 'E' : 'W'}`);
      row(c, 148, 'BETA ANGLE', `${d.beta.toFixed(1)}°`);
      row(c, 176, d.sunVisible > 0.5 ? 'SUNSET IN' : 'SUNRISE IN', fmtT(d.nextTransition), '#ffd27a');
      row(c, 204, 'ORBIT PERIOD', `${(d.period / 60).toFixed(1)} min`);
      row(c, 232, 'ATTITUDE', 'LVLH  +XVV');
      spark(c, 14, 252, 484, 54, H.alt, '#6fb3ff');
    } else {
      row(c, 64, 'CABIN PRESS', `${d.sys.pressure.toFixed(1)} kPa`);
      row(c, 92, 'ppO2', `${d.sys.ppO2.toFixed(1)} kPa`);
      row(c, 120, 'ppCO2', `${d.sys.ppCO2.toFixed(2)} kPa`, d.sys.ppCO2 > 0.53 ? '#ffb347' : '#d9e2ea');
      row(c, 148, 'CABIN TEMP', `${d.sys.cabinTemp.toFixed(1)} °C`);
      row(c, 176, 'HUMIDITY', `${d.sys.humidity.toFixed(0)} %`);
      row(c, 204, 'POWER GEN', `${d.sys.powerKw.toFixed(1)} kW`, d.sunVisible > 0.5 ? '#9fe6a0' : '#ffd27a');
      row(c, 232, 'BATTERY SOC', `${d.sys.soc.toFixed(1)} %`);
      spark(c, 14, 252, 484, 54, H.ppo2, '#9fe6a0');
    }
  },
  robotics(c, d, s) {
    frame(c, s === 'robotics0' ? 'ARM CAMERA — ELBOW' : 'ARM JOINTS', '#ffd27a');
    if (s === 'robotics0') {
      const g = c.createLinearGradient(0, 34, 0, SLOT_H); g.addColorStop(0, '#000'); g.addColorStop(0.6, '#0e2340'); g.addColorStop(1, '#2a5a86');
      c.fillStyle = g; c.fillRect(0, 34, SLOT_W, SLOT_H - 34);
      c.strokeStyle = '#7fd'; c.lineWidth = 1; c.beginPath(); c.moveTo(256, 120); c.lineTo(256, 240); c.moveTo(196, 180); c.lineTo(316, 180); c.stroke();
      c.fillStyle = '#7fd'; c.font = font(14); c.fillText(`TGT RNG ${(12 + Math.sin(d.time * 0.1) * 0.3).toFixed(2)} m`, 14, 300);
    } else {
      (d.arm?.joints || [0, 0, 0, 0, 0, 0, 0]).forEach((a, i) => row(c, 64 + i * 30, ['SR', 'SY', 'SP', 'EP', 'WP', 'WY', 'WR'][i], `${(a * 57.2958).toFixed(1)}°`));
    }
  },
  glovebox(c, d) { frame(c, 'MSG'); row(c, 70, 'WORK VOL', 'SEALED'); row(c, 100, 'dP', '-0.21 kPa'); row(c, 130, 'FAN', 'ON'); row(c, 160, 'SAMPLE', 'PROTEIN XTAL 07'); },
  fluids(c, d) { frame(c, 'FLUIDS INTEGRATED RACK'); row(c, 70, 'CELL TEMP', `${(22.4 + Math.sin(d.time * 0.02) * 0.05).toFixed(2)} °C`); row(c, 100, 'LASER', 'STANDBY'); row(c, 130, 'RUN', 'CAPILLARY FLOW 3'); row(c, 160, 'FRAMES', `${Math.floor(d.time * 30) % 100000}`); },
  bike(c, d) { frame(c, 'CYCLE ERGOMETER'); row(c, 70, 'LOAD', '150 W'); row(c, 100, 'CADENCE', '0 rpm'); },
  comms(c, d) {
    frame(c, 'S-BAND / Ku-BAND', '#9fe6a0');
    row(c, 70, 'S-BAND', d.comms.sband ? 'AOS' : 'LOS', d.comms.sband ? '#9fe6a0' : '#ff7a7a');
    row(c, 100, 'Ku-BAND', d.comms.ku ? 'AOS' : 'LOS', d.comms.ku ? '#9fe6a0' : '#ff7a7a');
    row(c, 130, 'RELAY SAT', d.comms.relay);
    row(c, 160, 'NEXT LOS', fmtT(d.comms.nextLos));
    row(c, 190, 'AUDIO', 'S/G 2 — SPACE-TO-GROUND');
  },
  treadmill(c) { frame(c, 'TREADMILL'); row(c, 70, 'SPEED', '0.0 km/h'); row(c, 100, 'HARNESS', '0 kg'); },
  eclss(c, d) {
    frame(c, 'ECLSS — AIR REVITALIZATION', '#9fe6a0');
    row(c, 64, 'O2 GEN', d.sys.o2gen ? 'PROCESS' : 'STANDBY');
    row(c, 94, 'CO2 REMOVAL', 'BED A ADSORB');
    row(c, 124, 'WATER REC', `${d.sys.waterPct.toFixed(1)} %`);
    row(c, 154, 'CABIN FAN', 'NOMINAL');
    spark(c, 14, 190, 484, 100, d._h?.ppo2 || [], '#9fe6a0');
  },
  airlock(c, d) { frame(c, 'CREWLOCK', '#ffb347'); row(c, 70, 'PRESS', `${d.sys.airlock.toFixed(1)} kPa`); const k = d.sys.lock, tone = (t) => t === 'LOCKED' ? '#9fe6a0' : '#ffb347'; if (k) { row(c, 100, 'INNER HATCH', k.inner, tone(k.inner)); row(c, 130, 'OUTER HATCH', k.outer, tone(k.outer)); } else row(c, 100, 'HATCH', d.sys.airlock < 1 ? 'UNLOCKED' : 'LOCKED'); },
  cq(c, d, s) {
    c.fillStyle = '#0d1420'; c.fillRect(0, 0, SLOT_W, SLOT_H);
    // a family photo-like gradient and a calendar: personal laptop wallpaper
    const g = c.createLinearGradient(0, 0, SLOT_W, SLOT_H);
    const tint = ['#2b4a6b', '#4b3a2b', '#2f4b32', '#3d3d4a'][+s.slice(-1) % 4];
    g.addColorStop(0, tint); g.addColorStop(1, '#0b0f14'); c.fillStyle = g; c.fillRect(0, 0, SLOT_W, SLOT_H);
    c.fillStyle = '#e8eef4'; c.font = font(44, 300);
    const date = new Date(d.epochMs + d.time * 1000);
    c.fillText(`${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} GMT`, 24, 70);
    c.font = font(18); c.fillStyle = '#b8c4d0';
    c.fillText(['Day 143 of 186 — sleep 21:30', 'Call home Sunday 14:00', 'EVA prep review 09:15', 'Plant check: pillows 2,5'][+s.slice(-1) % 4], 24, 104);
  },
};
