// Shows the way to the Cupola: a marker on the next doorway, from any room.
import * as THREE from 'three';

const V = (...a) => new THREE.Vector3(...a);
/** From each room, where to head next. */
export function route(station) {
  const door = (id) => { const c = station.connections.find((q) => q.id === id); return V(...c.min.map((v, k) => (v + c.max[k]) / 2)); }, cup = station.zones.find((z) => z.id === 'cupola');
  return { harmony: door('destiny-harmony'), destiny: door('destiny-unity'), unity: door('unity-tranquility'), crewlock: door('quest-crewlock'), quest: door('unity-quest'), tranquility: door('cupola-tunnel'), cupola: V(...cup.center) };
}

export class Guide {
  constructor(hud, station, camera) {
    this.camera = camera; this.next = route(station); this.goal = this.next.cupola; this.on = false; this.room = 'harmony';
    this.el = document.createElement('div'); this.el.className = 'guide'; this.el.innerHTML = '<i></i><span></span>'; hud.append(this.el);
  }
  set(on) { this.on = on; if (!on) this.el.classList.remove('on'); }
  /** Returns true on the frame he arrives. */
  update(room, hidden) {
    if (room) this.room = room; if (!this.on) return false;
    if (this.room === 'cupola') { this.set(false); return true; }
    this.el.classList.toggle('on', !hidden); if (hidden) return false;
    const cam = this.camera, to = this.next[this.room] ?? this.goal, p = to.clone().applyMatrix4(cam.matrixWorldInverse), ahead = p.z < -0.05;
    const f = 1 / Math.tan(cam.fov * Math.PI / 360); let x = p.x * f / cam.aspect / Math.max(Math.abs(p.z), 0.05), y = p.y * f / Math.max(Math.abs(p.z), 0.05);
    const m = Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.78), out = !ahead || m > 1; if (out) { const k = 1 / Math.max(m, 1e-3); x *= k; y *= k; }
    this.el.style.transform = `translate(${(x * 50 + 50).toFixed(2)}vw, ${(50 - y * 50).toFixed(2)}vh)`;
    this.el.firstChild.style.transform = out ? `rotate(${(Math.atan2(x * cam.aspect, y) * 57.2958).toFixed(0)}deg)` : 'rotate(180deg)';
    const l = this.room === 'tranquility' ? 'Cupola: down here' : 'Cupola'; if (l !== this.label) this.el.lastChild.textContent = this.label = l;
    return false;
  }
}
