// The rendering pipeline:
//   space scene (km) -> depth clear -> station scene (m)        [HDR, MSAA]
//   -> GTAO (station only) -> adaptive exposure -> bloom -> filmic grade -> screen
// with an adaptive render scale and GPU timer queries for profiling.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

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
    this.params = { key: 0.16, minExposure: 0.02, maxExposure: 14, speedUp: 1.6, speedDown: 0.9, manual: 0 };
    this.lumQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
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
        uniform sampler2D tDiffuse, tExp; uniform float uManual; varying vec2 vUv;
        void main() {
          float e = uManual > 0.0 ? uManual : texture2D(tExp, vec2(0.5)).r;
          gl_FragColor = vec4(min(texture2D(tDiffuse, vUv).rgb * e, vec3(48.0)), 1.0);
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

/** Filmic tonemap (ACES fit), restrained grade, vignette, grain, sRGB encode, dither. */
class GradePass extends Pass {
  constructor() {
    super();
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.22 }, uGrain: { value: 0.012 }, uSat: { value: 0.96 }, uContrast: { value: 1.04 }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uSat, uContrast; uniform vec2 uRes; varying vec2 vUv;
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
          c = aces(c * 1.1);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat);
          c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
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
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    this.spaceScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.03, 3000);
    this.spaceCam = new THREE.PerspectiveCamera(72, 1, 8, 1.2e6);
    this.renderScale = quality.renderScale ?? 1;
    this.maxPixelRatio = quality.maxPixelRatio ?? 2;

    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa ?? 4 });
    this.composer = new EffectComposer(r, rt);
    this.dual = new DualScenePass(this.spaceScene, this.spaceCam, this.scene, this.camera);
    this.composer.addPass(this.dual);
    if (quality.ao) {
      this.gtao = new GTAOPass(this.scene, this.camera, 4, 4);
      this.gtao.blendIntensity = 0.75;
      this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: quality.ao === 'high' ? 16 : 8 });
      this.composer.addPass(this.gtao);
    }
    this.exposure = new ExposurePass();
    this.composer.addPass(this.exposure);
    if (quality.bloom !== false) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.12, 0.3, 5.0);
      this.composer.addPass(this.bloom);
    }
    this.grade = new GradePass();
    this.composer.addPass(this.grade);
    this.timer = new GpuTimer(r);
    this.resize();
  }
  setRenderScale(s) { this.renderScale = s; this.resize(); }
  resize(w = innerWidth, h = innerHeight) {
    this.width = w; this.height = h;
    const pr = Math.min(devicePixelRatio || 1, this.maxPixelRatio) * this.renderScale;
    this.pixelRatio = pr;
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, !this.quality.capture);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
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
    this.composer.render(dt);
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
