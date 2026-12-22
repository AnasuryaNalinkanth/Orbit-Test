// Temporal anti-aliasing. Each frame is drawn with a tiny sub-pixel offset and blended into the
// history of earlier frames. History is found by reprojection: station pixels through the depth
// buffer, Earth pixels by intersecting the globe and undoing its rotation, stars by undoing the
// sky's rotation. Whatever the reprojection misses (floating objects, the arm) is caught by
// clipping history to the colours around the pixel.

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

export class TemporalPass extends Pass {
  constructor(depthTexture) {
    super();
    this.frame = 0; this.reset = true;
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.history = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, o));
    this.vp = new THREE.Matrix4(); this.prevVP = new THREE.Matrix4();
    this.earthPrev = new THREE.Quaternion(); this.skyPrev = new THREE.Quaternion();
    this.jitter = new THREE.Vector2();
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: VERT,
      uniforms: {
        tCur: { value: null }, tHist: { value: null }, tDepth: { value: depthTexture }, uPx: { value: new THREE.Vector2() },
        uInvVP: { value: new THREE.Matrix4() }, uVP: { value: this.vp }, uPrevVP: { value: this.prevVP }, uEye: { value: new THREE.Vector3() },
        uEarthC: { value: new THREE.Vector3(0, -6791, 0) }, uEarthBack: { value: new THREE.Matrix3() }, uSkyBack: { value: new THREE.Matrix3() }, uReset: { value: 1 },
      },
      fragmentShader: /* glsl */ `
        uniform sampler2D tCur, tHist, tDepth; uniform vec2 uPx; uniform mat4 uInvVP, uVP, uPrevVP;
        uniform vec3 uEye, uEarthC; uniform mat3 uEarthBack, uSkyBack; uniform float uReset;
        varying vec2 vUv;
        // compress highlights so one bright sample can't dominate, and separate brightness from colour
        vec3 enc(vec3 c) { c /= 1.0 + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
        vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.0); return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
        vec2 toUv(vec4 c) { return c.xy / c.w * 0.5 + 0.5; }
        // Catmull-Rom in 5 taps keeps history sharp
        vec3 hist(vec2 uv) {
          vec2 s = uv / uPx, c = floor(s - 0.5) + 0.5, f = s - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w12 = w1 + w2, p0 = (c - 1.0) * uPx, p3 = (c + 2.0) * uPx, p12 = (c + w2 / w12) * uPx;
          vec4 r = vec4(enc(texture2D(tHist, vec2(p12.x, p0.y)).rgb), 1.0) * w12.x * w0.y + vec4(enc(texture2D(tHist, vec2(p0.x, p12.y)).rgb), 1.0) * w0.x * w12.y
            + vec4(enc(texture2D(tHist, p12).rgb), 1.0) * w12.x * w12.y + vec4(enc(texture2D(tHist, vec2(p3.x, p12.y)).rgb), 1.0) * w3.x * w12.y
            + vec4(enc(texture2D(tHist, vec2(p12.x, p3.y)).rgb), 1.0) * w12.x * w3.y;
          return r.rgb / r.a;
        }
        void main() {
          vec3 raw = texture2D(tCur, vUv).rgb;
          if (uReset > 0.5) { gl_FragColor = vec4(raw, 1.0); return; }
          vec3 cur = enc(raw), m1 = vec3(0.0), m2 = vec3(0.0), lo = cur, hi = cur;
          float z = 1.0; vec2 zo = vec2(0.0);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(x, y) * uPx; vec3 c = enc(texture2D(tCur, vUv + o).rgb);
            m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
            float d = texture2D(tDepth, vUv + o).r; if (d < z) { z = d; zo = o; } // nearest surface owns the edge
          }
          m1 /= 9.0; vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
          vec2 uv = vUv + zo;
          vec4 w = uInvVP * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); w /= w.w;
          vec2 vel;
          if (z < 1.0) vel = toUv(uVP * w) - toUv(uPrevVP * w);
          else {
            vec3 d = normalize(w.xyz - uEye), back;
            float b = dot(d, uEarthC), h = b * b - dot(uEarthC, uEarthC) + 6371.0 * 6371.0;
            back = h > 0.0 && b > 0.0 ? uEarthBack * (d * (b - sqrt(h)) - uEarthC) + uEarthC : uSkyBack * d;
            vel = toUv(uVP * vec4(d, 0.0)) - toUv(uPrevVP * vec4(normalize(back), 0.0));
          }
          vec2 hu = vUv - vel;
          if (hu.x < 0.0 || hu.y < 0.0 || hu.x > 1.0 || hu.y > 1.0) { gl_FragColor = vec4(raw, 1.0); return; }
          vec3 h = hist(hu);
          vec3 q = (h - m1) / (sd * 1.25 + 1e-4); float k = max(abs(q.x), max(abs(q.y), abs(q.z)));
          if (k > 1.0) h = m1 + (h - m1) / k;
          h = clamp(h, lo, hi); // the sharpening filter overshoots, which on a lamp decodes to a huge value
          gl_FragColor = vec4(dec(mix(h, cur, 0.09)), 1.0);
        }`,
    }));
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: VERT, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }' }));
  }
  setSize(w, h) { this.history.forEach((t) => t.setSize(w, h)); this.quad.material.uniforms.uPx.value.set(1 / w, 1 / h); this.reset = true; }

  /** Before drawing: remember the true projection, then nudge both cameras by the same sub-pixel offset. */
  begin(camera, spaceCam) {
    const u = this.quad.material.uniforms, px = u.uPx.value;
    camera.updateMatrixWorld();
    this.prevVP.copy(this.vp);
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const [jx, jy] = JITTER[this.frame++ % JITTER.length];
    for (const c of [camera, spaceCam]) {
      c.projectionMatrix.elements[8] += 2 * jx * px.x; c.projectionMatrix.elements[9] += 2 * jy * px.y;
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
    u.uInvVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
  }
  end(camera, spaceCam) { camera.updateProjectionMatrix(); spaceCam.updateProjectionMatrix(); }

  /** Orientation of the Earth and the sky in the station frame, once per frame. */
  setSpace(earthCenter, earthQuat, skyQuat) {
    const u = this.quad.material.uniforms, m = new THREE.Matrix4(), q = new THREE.Quaternion();
    u.uEarthC.value.copy(earthCenter);
    u.uEarthBack.value.setFromMatrix4(m.makeRotationFromQuaternion(this.earthPrev.multiply(q.copy(earthQuat).invert())));
    u.uSkyBack.value.setFromMatrix4(m.makeRotationFromQuaternion(this.skyPrev.multiply(q.copy(skyQuat).invert())));
    this.earthPrev.copy(earthQuat); this.skyPrev.copy(skyQuat);
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.quad.material.uniforms, [from, to] = this.history;
    u.tCur.value = readBuffer.texture; u.tHist.value = from.texture; u.uReset.value = this.reset ? 1 : 0;
    renderer.setRenderTarget(to); this.quad.render(renderer);
    this.copy.material.uniforms.t.value = to.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.copy.render(renderer);
    this.history.reverse(); this.reset = false;
  }
}
