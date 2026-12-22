// Orbital clock: advances simulation time (with optional time warp) and
// derives everything the renderer needs in the station body frame.

import * as THREE from 'three';
import * as O from '../sim/orbit.js';

export const SUN_E = 40;           // direct solar irradiance in renderer units
export const EARTH_ALBEDO = 0.3;

export class OrbitClock {
  constructor({ epochMs = Date.UTC(2026, 11, 13, 6, 0, 0), elements = null } = {}) {
    this.epochMs = epochMs;
    this.el = elements || O.chooseOpeningElements(epochMs);
    this.t = 0;
    this.timeScale = 1;
    this.sunHeight = null; // degrees above the station's horizon, behind it; set by the story to bring evening on without hurrying the ground
    this.out = {
      eciToBody: new THREE.Quaternion(), earthQuat: new THREE.Quaternion(), earthCenter: new THREE.Vector3(),
      sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), sunColor: new THREE.Color(), sunVisible: 1,
      moonDistKm: 384400, subLat: 0, subLon: 0, speed: 7.66, altitudeKm: 418, period: 5568, beta: 0,
      earthshine: new THREE.Vector3(), cloudRot: 0, gmst: 0, nextEventS: 0, nextEvent: 'sunset',
    };
    this.update(0);
  }
  setTime(t) { this.t = t; this.update(0); }
  update(dt) {
    this.t += dt * this.timeScale;
    const s = O.stationState(this.t, this.el);
    const m = O.bodyBasis(s);
    const o = this.out;
    // ECI -> body rotation as a quaternion: body basis columns expressed in ECI; inverse = transpose
    const M = new THREE.Matrix4().set(
      m[0][0], m[1][0], m[2][0], 0,
      m[0][1], m[1][1], m[2][1], 0,
      m[0][2], m[1][2], m[2][2], 0,
      0, 0, 0, 1);
    o.eciToBody.setFromRotationMatrix(M);
    const th = O.gmst(s.jd);
    o.gmst = th;
    const qEarth = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), th); // ECEF -> ECI
    o.earthQuat.copy(o.eciToBody).multiply(qEarth);
    o.earthCenter.set(0, -Math.hypot(...s.r), 0);
    let sun = O.sunDirectionECI(s.jd);
    if (this.sunHeight !== null) { const e = this.sunHeight * O.DEG, b = [-Math.cos(e) * 0.94, Math.sin(e), Math.cos(e) * 0.34], l = Math.hypot(...b); sun = [0, 1, 2].map((i) => (m[i][0] * b[0] + m[i][1] * b[1] + m[i][2] * b[2]) / l); }
    o.sunDir.set(...O.eciToBody(m, sun)).normalize();
    const L = O.sunlightAtStation(s, sun);
    o.sunVisible = L.visible;
    o.sunColor.setRGB(L.color[0], L.color[1], L.color[2]);
    const moon = O.moonPositionECI(s.jd);
    const rel = [moon[0] - s.r[0], moon[1] - s.r[1], moon[2] - s.r[2]];
    o.moonDistKm = Math.hypot(...rel);
    o.moonDir.set(...O.eciToBody(m, rel)).normalize();
    const sp = O.subPoint(s);
    o.subLat = sp.lat; o.subLon = sp.lon;
    o.speed = s.speed; o.altitudeKm = s.altitudeKm; o.period = s.period;
    const h = O.norm(O.cross(s.r, s.v));
    o.beta = Math.asin(O.dot(sun, h)) / O.DEG;
    // average radiance of the Earth disc seen from the station (lit fraction ~ sun elevation)
    const litFrac = THREE.MathUtils.clamp(0.5 + 0.55 * o.sunDir.y, 0, 1);
    const Le = EARTH_ALBEDO * SUN_E / Math.PI * litFrac * 0.75;
    o.earthshine.set(Le * 0.82, Le * 0.9, Le * 1.0);
    o.cloudRot = this.t * 2e-6;
    o.jd = s.jd; o.state = s;
    return o;
  }
  /** Seconds until the next orbital sunrise/sunset (coarse search, for displays). */
  nextTransition() {
    const now = this.out.sunVisible > 0.5;
    for (let dtS = 10; dtS < 6000; dtS += 10) {
      const s = O.stationState(this.t + dtS, this.el);
      const v = O.sunlightAtStation(s, O.sunDirectionECI(s.jd)).visible > 0.5;
      if (v !== now) return { seconds: dtS, event: now ? 'sunset' : 'sunrise' };
    }
    return { seconds: Infinity, event: 'none (full-sun orbit)' };
  }
}
