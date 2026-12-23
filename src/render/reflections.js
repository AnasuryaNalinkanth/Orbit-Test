// Reflection captures. Every module gets its own roughness-filtered capture, held as a layer
// of one texture array; materials.js picks the layer from the fragment's position and corrects
// the lookup for the room's box shape. Everything outside reflects a capture of the real Earth
// and sky. Captures refresh one cube face at a time as the light changes along the orbit.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { lighting, MAX_ZONES } from './materials.js';
import { SANE_GLSL } from './sane.js';

export class ReflectionProbes {
  /** @param hideInCapture objects hidden while capturing (window glass, the sun disc) */
  constructor(gl, { scene, spaceScene, zones, size = 256, hideInCapture = [] }) {
    if (zones.length > MAX_ZONES) throw new Error(`more than ${MAX_ZONES} reflection zones`);
    Object.assign(this, { gl, scene, spaceScene, zones, hideInCapture });
    const opts = { type: THREE.HalfFloatType };
    this.cube = new THREE.WebGLCubeRenderTarget(size, opts);
    this.cupolaCube = new THREE.WebGLCubeRenderTarget(size * 2, { ...opts, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); // also feeds the window glass
    // rooms are drawn here first, then copied across without broken pixels
    const raw = { ...opts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.raw = new Map([[this.cube, new THREE.WebGLCubeRenderTarget(size, raw)], [this.cupolaCube, new THREE.WebGLCubeRenderTarget(size * 2, raw)]]);
    this.clean = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, f: { value: 0 }, n: { value: size } }, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform samplerCube t; uniform int f; uniform float n; ${SANE_GLSL}
        void main() { vec2 q = gl_FragCoord.xy / n * 2.0 - 1.0; vec3 d = f == 0 ? vec3(1.0, -q.y, -q.x) : f == 1 ? vec3(-1.0, -q.y, q.x) : f == 2 ? vec3(q.x, 1.0, q.y) : f == 3 ? vec3(q.x, -1.0, -q.y) : f == 4 ? vec3(q.x, -q.y, 1.0) : vec3(-q.x, -q.y, -1.0); gl_FragColor = vec4(sane(textureLod(t, d, 0.0).rgb), 1.0); }` }));
    this.near = new THREE.CubeCamera(0.05, 200, this.cube);
    this.far = new THREE.CubeCamera(8, 1.2e6, this.cube);
    for (const c of [this.near, this.far]) { c.coordinateSystem = gl.coordinateSystem; c.updateCoordinateSystem(); }
    this.pmrem = new THREE.PMREMGenerator(gl);
    this.exterior = this.pmrem.fromCubemap(this.cube.texture);
    this.filtered = this.pmrem.fromCubemap(this.cube.texture);
    const { width, height } = this.filtered;
    this.layers = new THREE.WebGLArrayRenderTarget(width, height, zones.length, { ...opts, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    lighting.uEnvArray.value = this.layers.texture;
    lighting.uZoneN.value = zones.length;
    zones.forEach((z, i) => {
      lighting.uZoneMin.value[i].set(...z.min); lighting.uZoneMax.value[i].set(...z.max);
      const c = z.center || z.min.map((v, k) => (v + z.max[k]) / 2);
      lighting.uZonePos.value[i].set(...c);
    });
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { t: { value: this.filtered.texture } }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; void main(){ gl_FragColor = vec4(min(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, vec3(60.0)), 1.0); }',
    }));
    this.seen = new Map(); // job -> light state when last captured
    this.job = null; this.tick = 0;
  }

  /** Capture one face. job is 'exterior' or a zone index. */
  _face(job, f) {
    const { gl } = this, target = job !== 'exterior' && this.zones[job].id === 'cupola' ? this.cupolaCube : this.cube;
    const rt = gl.getRenderTarget(), auto = gl.autoClear;
    const ao = lighting.uAoOn.value, power = lighting.uPowerOn.value; lighting.uAoOn.value = 0; lighting.uPowerOn.value = 0; // rooms are captured fully lit; the lookup dims them
    // the occlusion image belongs to the main view
    const shown = this.hideInCapture.filter((o) => o.visible);
    shown.forEach((o) => (o.visible = false));
    gl.autoClear = false;
    const raw = this.raw.get(target); gl.setRenderTarget(raw, f);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, false);
    gl.render(this.spaceScene, this.far.children[f]);
    if (job !== 'exterior') {
      this.near.position.copy(lighting.uZonePos.value[job]); this.near.updateMatrixWorld(true);
      gl.clearDepth();
      gl.render(this.scene, this.near.children[f]);
    }
    shown.forEach((o) => (o.visible = true));
    const u = this.clean.material.uniforms; u.t.value = raw.texture; u.f.value = f; u.n.value = target.width; gl.setRenderTarget(target, f); this.clean.render(gl);
    gl.autoClear = auto;
    lighting.uAoOn.value = ao; lighting.uPowerOn.value = power;
    gl.setRenderTarget(rt);
    return target;
  }
  _finish(job, target) {
    if (job === 'exterior') { this.pmrem.fromCubemap(target.texture, this.exterior); return; }
    this.pmrem.fromCubemap(target.texture, this.filtered);
    const rt = this.gl.getRenderTarget();
    this.gl.setRenderTarget(this.layers, job); this.copy.render(this.gl);
    this.gl.setRenderTarget(rt);
  }

  /** Capture everything now; the second pass lets metal reflect lit metal. */
  captureAll(light, passes = 1) {
    for (let p = 0; p < passes; p++) for (const job of ['exterior', ...this.zones.keys()]) {
      let t; for (let f = 0; f < 6; f++) t = this._face(job, f);
      this._finish(job, t);
      this.seen.set(job, light.clone());
    }
    this.job = null;
  }

  /** Call once per frame: at most one face every other frame, only where the light has changed. */
  update(light, zone, eva) {
    if (this.tick++ % 2) return;
    if (!this.job) {
      const wanted = eva ? ['exterior'] : [zone, this.zones.findIndex((z) => z.id === 'cupola'), 'exterior'];
      // oldest first, so at high time warp no capture is starved by the others
      const job = wanted.filter((j) => j !== undefined && j !== -1 && changed(this.seen.get(j), light))
        .sort((a, b) => (this.seen.get(a)?.tick ?? -1) - (this.seen.get(b)?.tick ?? -1))[0];
      if (job === undefined) return;
      const state = light.clone(); state.tick = this.tick;
      this.job = { job, f: 0 }; this.seen.set(job, state);
    }
    const j = this.job, target = this._face(j.job, j.f++);
    if (j.f === 6) { this._finish(j.job, target); this.job = null; }
  }
}

/** Everything the captures depend on: Earthlight, sunlight and the sun's direction. */
export class LightState {
  constructor() { this.earth = 0; this.sun = 0; this.dir = new THREE.Vector3(); }
  set(earthshine, sunVisible, sunDir) { this.earth = earthshine.y; this.sun = sunVisible; this.dir.copy(sunDir); return this; }
  clone() { return new LightState().set({ y: this.earth }, this.sun, this.dir); }
}
function changed(a, b) {
  return !a || Math.abs(a.earth - b.earth) > 0.06 * (a.earth + 0.05) || Math.abs(a.sun - b.sun) > 0.15 || a.dir.angleTo(b.dir) > 0.05;
}
