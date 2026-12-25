// The rendering pipeline:
//   GTAO (station only, read by the materials for ambient light)
//   -> space scene (km) -> depth clear -> station scene (m)     [HDR, MSAA]
//   -> adaptive exposure, then at screen resolution: temporal anti-aliasing and upscaling -> bloom -> filmic grade -> screen
// with an adaptive render scale and GPU timer queries for profiling.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { lighting } from './materials.js';
import { GLASS_LAYER } from './layers.js';
import { TemporalPass } from './taa.js';
import { RayTracer } from './raytrace.js';
import { SANE_GLSL } from './sane.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export { GLASS_LAYER };

class OcclusionPass extends GTAOPass {
  render(...args) {
    this.camera.layers.disable(GLASS_LAYER);
    super.render(...args);
    this.camera.layers.enable(GLASS_LAYER);
  }
}

class DualScenePass extends Pass {
  constructor(spaceScene, spaceCam, scene, camera) {
    super();
    Object.assign(this, { spaceScene, spaceCam, scene, camera });
    this.needsSwap = false;
  }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, true);
    renderer.render(this.spaceScene, this.spaceCam);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = ac;
  }
}

/** Log-average luminance -> temporally adapted exposure -> multiply. Entirely on the GPU. */
class ExposurePass extends Pass {
  constructor() {
    super();
    this.lum = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    this.adapt = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false }));
    this.ping = 0;
    this.params = { key: 0.2, minExposure: 0.02, maxExposure: 14, speedUp: 1.6, speedDown: 0.9, manual: 0 };
    this.lumQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; varying vec2 vUv; ${SANE_GLSL}
        void main() {
          vec3 c = sane(texture2D(tDiffuse, vUv).rgb);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          // centre-weighted metering
          float w = (0.35 + exp(-dot(vUv - 0.5, vUv - 0.5) * 6.0)) * (0.03 + smoothstep(0.0005, 0.02, l));
          gl_FragColor = vec4(log(max(l, 1e-4)) * w, w, 0.0, 1.0);
        }`,
    }));
    this.adaptQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tLum: { value: null }, tPrev: { value: null }, uDt: { value: 0 }, uKey: { value: 0.16 }, uMin: { value: 0.02 }, uMax: { value: 14 }, uUp: { value: 1.6 }, uDown: { value: 0.9 }, uReset: { value: 1 } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tLum, tPrev; uniform float uDt, uKey, uMin, uMax, uUp, uDown, uReset;
        void main() {
          vec2 a = textureLod(tLum, vec2(0.5), 8.0).rg;
          float avg = exp(a.x / max(a.y, 1e-4));
          float target = clamp(uKey / max(avg, 1e-5), uMin, uMax);
          float prev = texture2D(tPrev, vec2(0.5)).r;
          if (uReset > 0.5 || prev <= 0.0) prev = target;
          // adapt in log space; eyes open slower in the dark than they close in bright light
          float k = 1.0 - exp(-uDt * (target < prev ? uUp : uDown));
          float e = exp(mix(log(prev), log(target), k));
          gl_FragColor = vec4(e, avg, target, 1.0);
        }`,
    }));
    this.applyQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tExp: { value: null }, uManual: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse, tExp; uniform float uManual; varying vec2 vUv; ${SANE_GLSL}
        void main() {
          float e = uManual > 0.0 ? uManual : texture2D(tExp, vec2(0.5)).r;
          gl_FragColor = vec4(min(sane(texture2D(tDiffuse, vUv).rgb) * e, vec3(2000.0)), 1.0);
        }`,
    }));
    this.dt = 1 / 60;
    this.reset = true;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.lumQuad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.lum); this.lumQuad.render(renderer);
    const prev = this.adapt[this.ping], next = this.adapt[1 - this.ping];
    const u = this.adaptQuad.material.uniforms;
    u.tLum.value = this.lum.texture; u.tPrev.value = prev.texture; u.uDt.value = this.dt;
    u.uKey.value = this.params.key; u.uMin.value = this.params.minExposure; u.uMax.value = this.params.maxExposure;
    u.uUp.value = this.params.speedUp; u.uDown.value = this.params.speedDown; u.uReset.value = this.reset ? 1 : 0;
    renderer.setRenderTarget(next); this.adaptQuad.render(renderer);
    this.ping = 1 - this.ping; this.reset = false;
    this.applyQuad.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.applyQuad.material.uniforms.tExp.value = next.texture;
    this.applyQuad.material.uniforms.uManual.value = this.params.manual;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.applyQuad.render(renderer);
  }
  readExposure(renderer) { // debug/profiling only (synchronous readback)
    const buf = new Float32Array(4);
    renderer.readRenderTargetPixels(this.adapt[this.ping], 0, 0, 1, 1, buf);
    return { exposure: buf[0], avgLum: buf[1], target: buf[2] };
  }
}

const FSQ_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * Lens glow without a brightness threshold: every pixel gives a small share of its light to a
 * wide blur (progressive down/upsampling), so energy is kept and only truly bright things show it.
 */
class BloomPass extends Pass {
  constructor(strength = 0.065, levels = 6) {
    super();
    this.strength = strength;
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.mips = Array.from({ length: levels }, () => new THREE.WebGLRenderTarget(1, 1, o));
    const quad = (uniforms, fragmentShader, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: FSQ_VERT, fragmentShader, depthTest: false, depthWrite: false, ...extra }));
    // 13-tap downsample; on the first level each group is weighted by 1/(1+luma) so single hot pixels can't flicker
    this.down = quad({ t: { value: null }, px: { value: new THREE.Vector2() }, uKaris: { value: 0 } }, /* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float uKaris; varying vec2 vUv;
      vec3 s(float x, float y) { return texture2D(t, vUv + px * vec2(x, y)).rgb; }
      vec4 g(vec3 c, float w) { w *= mix(1.0, 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))), uKaris); return vec4(c * w, w); }
      void main() {
        vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), h = s(-2., -2.), i = s(0., -2.), j = s(2., -2.);
        vec4 r = g((s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.)) * 0.25, 0.5)
          + g((a + b + d + e) * 0.25, 0.125) + g((b + c + e + f) * 0.25, 0.125)
          + g((d + e + h + i) * 0.25, 0.125) + g((e + f + i + j) * 0.25, 0.125);
        gl_FragColor = vec4(r.rgb / r.a, 1.0);
      }`);
    this.up = quad({ t: { value: null }, px: { value: new THREE.Vector2() }, uW: { value: 0.5 } }, /* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float uW; varying vec2 vUv;
      vec3 s(float x, float y) { return texture2D(t, vUv + px * vec2(x, y)).rgb; }
      void main() {
        vec3 c = s(0., 0.) * 4.0 + (s(-1., 0.) + s(1., 0.) + s(0., 1.) + s(0., -1.)) * 2.0 + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
        gl_FragColor = vec4(c / 16.0, uW);
      }`, { transparent: true, blending: THREE.NormalBlending });
    this.mix = quad({ t: { value: null }, b: { value: null }, uS: { value: strength } }, /* glsl */ `
      uniform sampler2D t, b; uniform float uS; varying vec2 vUv;
      void main() { gl_FragColor = vec4(mix(texture2D(t, vUv).rgb, texture2D(b, vUv).rgb, uS), 1.0); }`);
  }
  setSize(w, h) {
    for (const m of this.mips) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); m.setSize(w, h); }
  }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear; renderer.autoClear = false;
    const d = this.down.material.uniforms, u = this.up.material.uniforms, m = this.mix.material.uniforms;
    let src = readBuffer;
    this.mips.forEach((dst, i) => {
      d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.uKaris.value = i ? 0 : 1;
      renderer.setRenderTarget(dst); this.down.render(renderer);
      src = dst;
    });
    for (let i = this.mips.length - 1; i > 0; i--) {
      const from = this.mips[i];
      u.t.value = from.texture; u.px.value.set(1 / from.width, 1 / from.height);
      renderer.setRenderTarget(this.mips[i - 1]); this.up.render(renderer);
    }
    m.t.value = readBuffer.texture; m.b.value = this.mips[0].texture; m.uS.value = this.strength;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.mix.render(renderer);
    renderer.autoClear = ac;
  }
}

/** Filmic tonemap (ACES fit), restrained grade, vignette, grain, sRGB encode, dither. */
class GradePass extends Pass {
  constructor() {
    super();
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.3 }, uGrain: { value: 0.012 }, uSat: { value: 1.05 }, uContrast: { value: 1.22 }, uRes: { value: new THREE.Vector2(1, 1) }, uHelmet: { value: 0 }, uFog: { value: 0 }, uSway: { value: new THREE.Vector2() }, uLids: { value: 1 }, uSoft: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uSat, uContrast, uHelmet, uFog, uLids, uSoft; uniform vec2 uRes, uSway; varying vec2 vUv;
        vec3 aces(vec3 x) {
          const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
          const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
          x = inM * x;
          vec3 a = x * (x + 0.0245786) - 0.000090537;
          vec3 b = x * (0.983729 * x + 0.4329510) + 0.238081;
          return clamp(outM * (a / b), 0.0, 1.0);
        }
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float rim = 0.0;
          if (uSoft > 0.0) { // eyes that have not found their focus yet
            float a0 = h(vUv * uRes) * 6.2832; vec3 s = c; for (int i = 1; i < 22; i++) { float a = a0 + float(i) * 2.39996; s += min(texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * vec2(uRes.y / uRes.x, 1.0) * uSoft * sqrt(float(i) / 21.0)).rgb, vec3(12.0)); } c = s / 22.0;
          }
          if (uHelmet > 0.0) { // looking out through a curved helmet: faint reflections, breath, and the soft edge of the opening
            vec2 q = vUv - 0.5 + uSway; q.x *= uRes.x / uRes.y;
            vec2 e = abs(vec2(q.x / (0.53 * uRes.x / uRes.y), (q.y + 0.035) / (q.y < -0.035 ? 0.515 : 0.585)));
            float r = pow(pow(e.x, 3.4) + pow(e.y, 3.4), 1.0 / 3.4);
            float ghost = smoothstep(0.55, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));
            vec2 m = 0.5 - (vUv - 0.5) * 0.55 / max(r, 0.2);
            c += uHelmet * ghost * 0.035 * (texture2D(tDiffuse, m).rgb + texture2D(tDiffuse, m + vec2(0.004, 0.003)).rgb);
            float breath = uFog * (1.0 - smoothstep(0.05, 0.42, length((q + vec2(0.0, 0.47)) * vec2(0.62, 1.0))));
            c = mix(c, vec3(dot(c, vec3(0.333))) * 0.75 + 0.012, breath * 0.55);
            rim = uHelmet * smoothstep(0.955, 1.02, r);
            float lip = smoothstep(0.985, 1.0, r) * (1.0 - smoothstep(1.0, 1.03, r));
            c = mix(c, c * 0.02 + vec3(0.010, 0.011, 0.012) * (1.0 + 3.0 * lip * max(0.0, q.y + 0.4)), rim);
          }
          if (uLids < 1.0) { // eyelids: two soft curved edges, with a little red light coming through the skin
            vec2 q = vUv - 0.5; float open = uLids * 0.62, bow = 1.0 - 1.1 * q.x * q.x, up = open * bow * 0.98, lo = open * bow * 0.72, w = 0.02 + 0.09 * uLids;
            float shut = max(smoothstep(up - w, up + w * 0.4, q.y), smoothstep(lo - w, lo + w * 0.4, -q.y)); c = mix(c, vec3(0.0009, 0.00015, 0.0001) * (0.4 + uLids), uLids <= 0.0 ? 1.0 : shut);
          }
          c = aces(c * 1.1);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat);
          c = mix(c, c * c * (3.0 - 2.0 * c), (uContrast - 1.0) * 3.0); // S-curve: deeper shadows without crushing them to black
          // split tone: cool shadows, warm highlights (subtle)
          c *= mix(vec3(0.985, 1.0, 1.03), vec3(1.025, 1.005, 0.975), smoothstep(0.1, 0.7, l));
          vec2 d = vUv - 0.5; d.x *= uRes.x / uRes.y;
          c *= 1.0 - uVignette * smoothstep(0.35, 1.1, length(d));
          c = pow(max(c, 0.0), vec3(1.0 / 2.2));
          float g = h(vUv * uRes + fract(uTime) * 91.7) - 0.5;
          c += g * uGrain + (h(vUv * uRes.yx + 7.0) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
  }
  render(renderer, writeBuffer, readBuffer) {
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

export class Renderer {
  constructor(canvas, quality) {
    this.quality = quality;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!quality.capture });
    const r = this.gl;
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // GradePass encodes sRGB itself
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = quality.shadows !== false;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    this.spaceScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.03, 3000);
    this.spaceCam = new THREE.PerspectiveCamera(72, 1, 8, 1.2e6);
    this.camera.layers.enable(GLASS_LAYER);
    this.renderScale = quality.renderScale ?? 1;
    this.maxPixelRatio = quality.maxPixelRatio ?? 2;

    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa ?? 4 });
    this.composer = new EffectComposer(r, rt);
    this.dual = new DualScenePass(this.spaceScene, this.spaceCam, this.scene, this.camera);
    if (quality.ao) {
      this.gtao = new OcclusionPass(this.scene, this.camera, 4, 4);
      this.gtao.output = GTAOPass.OUTPUT.Off; this.gtao.needsSwap = false;
      lighting.uAO.value = this.gtao.pdRenderTarget.texture; lighting.uAoOn.value = 1; lighting.uDepth.value = this.gtao.depthTexture; lighting.uDepthOn.value = 1;
      this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: quality.ao === 'high' ? 16 : 8 });
      this.composer.addPass(this.gtao);
      if (quality.rayTracing) {
        this.rays = new RayTracer({ gtao: this.gtao, camera: this.camera, scale: quality.rayTracing }); const rays = this.rays;
        this.composer.addPass(Object.assign(new Pass(), { needsSwap: false, setSize: (w, h) => { rays.setSize(w, h); lighting.uRtRes.value.set(w, h); }, render: (gl) => rays.render(gl) }));
      }
    }
    this.composer.addPass(this.dual);
    this.exposure = new ExposurePass();
    this.composer.addPass(this.exposure);
    this.composer.renderToScreen = false; // everything after this runs at screen resolution
    if (quality.taa && this.gtao) this.taa = new TemporalPass(this.gtao.depthTexture);
    this.post = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    if (quality.bloom !== false) this.bloom = new BloomPass();
    this.grade = new GradePass();
    this.grade.renderToScreen = true;
    this.timer = new GpuTimer(r);
    this.resize();
  }
  setRenderScale(s) { this.renderScale = s; this.resize(); }
  resize(w = innerWidth, h = innerHeight) {
    this.width = w; this.height = h;
    const pr = Math.min(devicePixelRatio || 1, this.maxPixelRatio);
    this.pixelRatio = pr;
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, !this.quality.capture);
    // high resolutions are rebuilt from fewer drawn pixels, up to maxDrawn of them per frame
    const W = Math.floor(w * pr), H = Math.floor(h * pr);
    const scale = this.renderScale * (this.taa ? Math.min(1, Math.sqrt((this.quality.maxDrawn ?? Infinity) / (W * H))) : 1);
    this.drawScale = scale;
    this.composer.setPixelRatio(1);
    this.composer.setSize(Math.round(W * scale), Math.round(H * scale));
    const c = this.composer.renderTarget1;
    this.taa?.setSize(W, H, c.width, c.height);
    this.post.setSize(W, H); this.bloom?.setSize(W, H);
    this.camera.aspect = this.spaceCam.aspect = w / h;
    this.camera.updateProjectionMatrix(); this.spaceCam.updateProjectionMatrix();
    this.grade.quad.material.uniforms.uRes.value.set(w * pr, h * pr);
  }
  render(dt, time) {
    this.spaceCam.quaternion.copy(this.camera.quaternion);
    this.spaceCam.fov = this.camera.fov;
    this.spaceCam.updateProjectionMatrix();
    this.spaceCam.updateMatrixWorld();
    this.exposure.dt = Math.min(dt, 0.1);
    this.grade.quad.material.uniforms.uTime.value = time;
    this.gl.info.autoReset = false; this.gl.info.reset(); // count all passes
    this.timer.begin();
    this.taa?.begin(this.camera, this.spaceCam);
    this.composer.render(dt);
    let image = this.composer.readBuffer;
    if (this.taa) { image = this.taa.render(this.gl, image); this.taa.end(this.camera, this.spaceCam); }
    if (this.bloom) { this.bloom.render(this.gl, this.post, image); image = this.post; }
    this.grade.render(this.gl, null, image);
    this.timer.end();
  }
  get info() { return this.gl.info; }
}

/** Whole-frame GPU timing via EXT_disjoint_timer_query_webgl2 (non-blocking, results lag a few frames). */
export class GpuTimer {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = []; this.last = NaN; this.samples = [];
  }
  get supported() { return !!this.ext; }
  begin() {
    if (!this.ext) return;
    this.q = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q);
  }
  end() {
    if (!this.ext || !this.q) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.q); this.q = null;
    const gl = this.gl;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      if (!disjoint) { this.last = ns / 1e6; this.samples.push(this.last); if (this.samples.length > 600) this.samples.shift(); }
      gl.deleteQuery(q); this.pending.shift();
    }
  }
}
