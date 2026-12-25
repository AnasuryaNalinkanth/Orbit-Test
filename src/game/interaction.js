// Looking at things and using them: a context prompt under the crosshair,
// inspection cards, grabbing/throwing loose objects, Earth feature
// identification through the windows, the robotic arm, and the EVA procedure.

import * as THREE from 'three';
import { inSight } from './aim.js';
import { FEATURES } from '../scene/earthData.js';

const REACH = 1.6;

export class Interaction {
  constructor({ camera, player, station, floating, hud, clock, sys, audio, onEva }) {
    Object.assign(this, { camera, player, station, floating, clock, sys, audio, onEva });
    this.items = station.interactables.map((i) => ({ ...i, v: new THREE.Vector3(...i.p) }));
    this.prompt = el('div', 'prompt', hud);
    this.card = el('div', 'card', hud);
    this.toast = el('div', 'toast', hud);
    this.ring = el('div', 'hold', hud); this.ring.append(document.createElement('i')); this.latch = this.was = this.working = false;
    this.focus = null;
    this.mode = null; // null | 'arm' | 'camera'
    this.armPose = [-0.9, 0.6, 2.1, 0.9, 0.0];
    this.lastHand = new THREE.Vector3();
    this.discovered = new Set();
    addEventListener('keydown', (e) => { if (this.player.enabled || (this.mode === 'arm' && document.pointerLockElement)) this.key(e); });
    addEventListener('mousedown', (e) => { if (e.button === 0 && this.player.enabled) this.click(); }); // not while paused
    addEventListener('mouseup', (e) => { if (e.button === 0) this.unclick(); });
  }

  show(title, body, ms = 0) {
    this.card.innerHTML = `<h3>${title}</h3><p>${body}</p>`;
    this.card.classList.add('on');
    clearTimeout(this._ct);
    if (ms) this._ct = setTimeout(() => this.card.classList.remove('on'), ms);
  }
  /**
   * A task done by holding E, called every frame while it is there: progress runs only while the cursor is on the thing.
   * spots: where the thing is; p: how far it has got. Returns { held: E is down for it, on: and he is looking at it }.
   */
  task(spots, size, p, once = false) {
    const down = this.player.enabled && this.player.keys.has('KeyE'), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion), seen = spots.some((v) => inSight(this.camera.position, dir, v, this.latch ? size * 3 : size)); // once begun, only looking well away stops it
    if (once) { if (down && !this.was && (seen || this.latch)) this.latch = !this.latch; } else this.latch = down && (this.latch || seen);
    this.was = down; this.working = true; const show = p < 1 && (this.latch || seen && p > 0); this.ring.classList.toggle('on', show); this.ring.classList.toggle('away', !seen); this.ring.style.setProperty('--p', p);
    return { held: this.latch, on: this.latch && seen };
  }
  hide() { this.card.classList.remove('on'); }
  notify(text, ms = 3500) {
    this.toast.textContent = text; this.toast.classList.add('on');
    clearTimeout(this._tt); this._tt = setTimeout(() => this.toast.classList.remove('on'), ms);
  }

  update(dt, earthCtx) {
    if (!this.working) { this.latch = this.was = false; this.ring.classList.remove('on'); } this.working = false;
    const cam = this.camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const o = cam.position;
    this.dir = dir;
    // held object follows the hand with a little lag (mass feels real)
    const f = this.floating;
    if (f.held >= 0) {
      const hand = o.clone().addScaledVector(dir, 0.45).addScaledVector(new THREE.Vector3(0.12, -0.12, 0).applyQuaternion(cam.quaternion), 1);
      const v = hand.clone().sub(this.lastHand).divideScalar(Math.max(dt, 1e-3));
      this.lastHand.copy(hand);
      if (this.body) this.body.work = this.reachOut; if (!this.body?.root.visible) { if (this.reachOut) hand.lerp(this.reachOut.p, this.reachOut.k); f.holdAt(hand, cam.quaternion, v); } // otherwise the body carries it
      const use = this.focus = this.useHeld?.(o, dir) ?? null; if (use) { this.prompt.textContent = `${use.label} — E to ${use.verb}`; return; }
      const other = f.items[f.held].story ? null : this.#aimed(o, dir); if (other) { this.focus = other; this.prompt.textContent = `${other.label} — E to ${other.verb ?? verb(other.kind)}`; return; } // hands full of something ordinary: E still works, and he lets go of it
      this.prompt.textContent = (this.heldFor += dt) > 4 ? '' : `Holding ${f.items[f.held].name} — click to let go, hold and release Space to throw`;
      return;
    }
    if (this.mode === 'arm') { this.updateArm(dt); return; }
    if (this.isBusy?.()) { this.prompt.textContent = ''; this.focus = null; this.focusFloat = -1; return; }
    // focus: nearest interactable roughly under the crosshair
    const best = this.#aimed(o, dir);
    const fi = f.pick(o, dir, REACH);
    this.focusFloat = fi;
    this.focus = best;
    if (fi >= 0 && (!best || o.distanceTo(new THREE.Vector3(...f.state.subarray(fi * 16, fi * 16 + 3))) < o.distanceTo(best.v))) {
      const it = f.items[fi];
      this.prompt.textContent = it.liquid ? 'Water droplet — click to catch it' : `${it.name} — click to grab`;
      if (best) this.prompt.textContent += `   ·   ${best.label} — E to ${best.verb ?? verb(best.kind)}`; // something drifting past does not take E away from what is behind it
    } else if (best) {
      this.prompt.textContent = `${best.label} — E to ${best.verb ?? verb(best.kind)}`;
    } else this.prompt.textContent = !this.story && this.seesEarth() ? 'Earth — G to name this place' : '';
    // Earth feature identification: look out of a window with the camera (or just look) and hold E
    this.earthCtx = earthCtx;
  }

  /** The usable thing nearest the middle of the view, or null. */
  #aimed(o, dir) {
    let best = null, bs = 0;
    for (const it of this.items) {
      if (it.on && !it.on()) continue; const to = it.v.clone().sub(o), dist = to.length(); if (dist > (it.reach ?? REACH + 0.6)) continue;
      const s = to.normalize().dot(dir), score = s - dist * 0.05; if (s > 0.9 && score > bs) { bs = score; best = it; }
    }
    return best;
  }

  click() {
    const f = this.floating;
    if (f.held >= 0) { f.release(this.player.vel.clone(), null, this.camera.position); this.audio?.play('release'); return; }
    if (this.focusFloat >= 0) {
      const it = f.items[this.focusFloat];
      f.grab(this.focusFloat); this.heldFor = 0;
      this.lastHand.copy(this.camera.position);
      this.audio?.pick(it.name);
      if (it.liquid) this.notify('A trembling sphere of water: surface tension holds it together.');
    }
  }
  unclick() {}

  /** Throw the held object along the view (called by the push-off key when holding). */
  throwHeld(strength) {
    const f = this.floating;
    if (f.held < 0) return false;
    const v = this.dir.clone().multiplyScalar(0.6 + strength * 2.2).add(this.player.vel);
    const m = f.items[f.held].mass;
    // conservation of momentum: the player recoils (body mass ~ 80 kg)
    this.player.vel.addScaledVector(this.dir, -(0.6 + strength * 2.2) * m / 80);
    f.release(v, new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4), this.camera.position);
    this.audio?.play('toss', null, 0.5 + strength);
    return true;
  }

  key(e) {
    if (e.repeat) return; // one press, one action
    if (e.code === 'Escape') { this.hide(); this.mode = null; this.player.lookEnabled = true; return; }
    if (e.code === 'KeyG') { if (this.mode !== 'arm') this.onEarth?.(); return; }
    if (e.code !== 'KeyE') return;
    if (this.mode === 'arm') { this.mode = null; this.player.keys.clear(); this.player.enabled = true; this.hide(); this.notify('You let go of the robotic arm.'); return; }
    if (this.isBusy?.()) return; // holding E works on a spacewalk task
    const it = this.focus;
    if (!it) return;
    const f = this.floating; if (this.story && f.held >= 0 && !f.items[f.held].story) { f.release(this.player.vel.clone(), null, this.camera.position); this.audio?.play('release'); }
    if (it.act) { it.act(); return; }
    this.audio?.play('button'); this.onUse?.(it.v);
    const s = this.sys, o = this.clock.out;
    switch (it.kind) {
      case 'terminal': this.show(it.label, `${it.text || ''}<br><br>Cabin ${s.pressure.toFixed(1)} kPa · O₂ ${s.ppO2.toFixed(1)} kPa · CO₂ ${s.ppCO2.toFixed(2)} kPa · ${s.cabinTemp.toFixed(1)} °C<br>Power ${s.powerKw.toFixed(0)} kW · battery ${s.soc.toFixed(0)} %<br>Altitude ${o.altitudeKm.toFixed(1)} km · ${(o.speed * 1000).toFixed(0)} m/s · β ${o.beta.toFixed(1)}°`, 9000); break;
      case 'camera': this.mode = null; this.identifyEarth(true); break;
      case 'robotics': this.mode = 'arm'; this.player.keys.clear(); this.player.enabled = false; this.show('Robotic arm', 'W/S shoulder pitch · A/D shoulder yaw · R/F elbow · Z/X wrist · E to let go. Watch the arm through the Cupola windows.'); break;
      case 'airlock': this.onAirlock?.(); break;
      case 'comms': this.audio?.chatter(); this.show(it.label, `${it.text || ''}<br><br>${o.subLat.toFixed(1)}°, ${o.subLon.toFixed(1)}° — ${this.sys && this.clock ? 'listening on the downlink frequency…' : ''}`, 8000); break;
      default: this.show(it.label, it.text || '', 8000);
    }
  }

  /** Is the view going out through a window (or from outside) onto the Earth? */
  seesEarth() {
    const c = this.earthCtx, d = this.dir; if (!c || !d) return false; const b = d.dot(c.earthCenter); if (b < 0 || b * b < c.earthCenter.lengthSq() - 6371 * 6371) return false;
    return this.player.eva || throughWindow(this.station.windows, this.camera.position, d);
  }

  /** Which named feature is under the view direction? Ray → Earth sphere → lat/lon → nearest feature. */
  identifyEarth(withCamera = false) {
    const c = this.earthCtx; if (!c) return;
    const dir = withCamera ? c.earthCenter.clone().normalize() : this.dir.clone(); // the camera points straight down
    // ray from the station (origin) in km space: Earth centre at c.earthCenter
    const C = c.earthCenter, R = 6371;
    const b = dir.dot(C), cc = C.lengthSq() - R * R, disc = b * b - cc;
    if (disc < 0 || b < 0) return;
    const t = b - Math.sqrt(disc);
    const hit = dir.multiplyScalar(t).sub(C); // vector from Earth centre, body frame
    const qInv = c.earthQuat.clone().invert();
    const e = hit.applyQuaternion(qInv).normalize(); // ECEF unit vector
    const lat = Math.asin(e.z) * 57.2958, lon = Math.atan2(e.y, e.x) * 57.2958;
    let best = null, bd = Infinity;
    for (const [name, flon, flat, rad, kind] of FEATURES) {
      const d = greatCircleKm(lat, lon, flat, flon);
      const score = d / Math.max(rad, 50);
      if (d < Math.max(rad * 1.6, 350) && score < bd) { bd = score; best = { name, d, kind }; }
    }
    const coord = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
    const night = c.sunDirEcef ? c.sunDirEcef.dot(e) < 0 : false;
    if (best) {
      const first = !this.discovered.has(best.name);
      this.discovered.add(best.name);
      this.show(best.name, `${capital(best.kind)} · ${coord} · ${Math.round(t)} km away${night ? ' · night side' : ''}${first ? `<br><br>Logged (${this.discovered.size} of ${FEATURES.length} features observed).` : ''}`, 7000);
      this.audio?.play(first ? 'chime' : 'click');
    } else this.show('Open ocean / unnamed terrain', `${coord} · ${Math.round(t)} km away`, 5000);
  }

  updateArm(dt) {
    const k = this.player.keys, p = this.armPose, sp = 0.25 * dt;
    if (k.has('KeyW')) p[0] -= sp; if (k.has('KeyS')) p[0] += sp;
    if (k.has('KeyA')) p[1] += sp; if (k.has('KeyD')) p[1] -= sp;
    if (k.has('KeyR')) p[2] += sp; if (k.has('KeyF')) p[2] -= sp;
    if (k.has('KeyZ')) p[3] += sp; if (k.has('KeyX')) p[3] -= sp;
    p[2] = THREE.MathUtils.clamp(p[2], -2.8, 2.8);
    this.prompt.textContent = `ARM  SP ${(p[0] * 57.3).toFixed(0)}°  SY ${(p[1] * 57.3).toFixed(0)}°  EP ${(p[2] * 57.3).toFixed(0)}°  WP ${(p[3] * 57.3).toFixed(0)}°`;
    if (this.armPose.some((v, i) => v !== this._lastArm?.[i])) { this.audio?.play('servo'); this._lastArm = p.slice(); }
  }
}

/** Does a ray from o along d leave through one of the panes, before anything else could be in the way (3 m)? */
export function throughWindow(windows, o, d) {
  for (const w of windows) {
    const V3 = (a) => new THREE.Vector3(...a), n = V3(w.n), a = V3(w.origin), k = d.dot(n); if (Math.abs(k) < 1e-4) continue; const t = a.clone().sub(o).dot(n) / k; if (t < 0 || t > 3) continue;
    const q = o.clone().addScaledVector(d, t).sub(a), x = q.dot(V3(w.ex)), y = q.dot(V3(w.ey)); let inside = false;
    for (let i = 0, j = w.poly.length - 1; i < w.poly.length; j = i++) { const [xi, yi] = w.poly[i], [xj, yj] = w.poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; }
    if (inside) return true;
  }
  return false;
}
function el(tag, cls, parent) { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; }
function verb(kind) { return { terminal: 'read', camera: 'identify', robotics: 'take control', airlock: 'operate', comms: 'listen', cq: 'look inside', experiment: 'inspect', exercise: 'inspect', galley: 'look', window: 'look', sign: 'read' }[kind] || 'inspect'; }
function capital(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }
export function greatCircleKm(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}
