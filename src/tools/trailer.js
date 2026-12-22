// Renders the 20 s trailer frame by frame from the running game (fixed timestep,
// so every frame is exact regardless of speed) and encodes it with WebCodecs.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource } from 'mediabunny';
import * as THREE from 'three';

const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// each shot: 4 s. p/l = camera position and look target (start -> end)
const SHOTS = [
  { name: 'corridor', t: 60, p: [[3.5, 0.12, 0.05], [0.7, 0.05, 0]], l: [[-4, 0, 0], [-4, -0.05, 0]], fov: 68 },
  { name: 'instruments', t: 90, p: [[2.3, 0.3, 0.25], [1.1, 0.15, 0.15]], l: [[0.2, 0.0, -0.9], [-0.6, -0.1, -0.9]], fov: 62 },
  { name: 'window', t: 120, p: [[-7.2, -0.35, -3.75], [-7.2, -1.85, -4.38]], l: [[-7.2, -3.2, -4.9], [-7.2, -5, -4.75]], fov: 80 },
  { name: 'earth', t: 0, sunward: true, p: [[-7.2, -17, -4.5], [-7.2, -20, -4.5]], fov: 62, speed: 3 },
  { name: 'orbit', t: 200, p: [[24, 9, 34], [78, 34, 92]], l: [[0, 0, 0], [0, -4, 0]], fov: 46, speed: 3 },
];

export async function renderTrailer({ fps = 60, seconds = 4, bitrate = 45e6, onProgress = () => {} } = {}) {
  const a = window.__iss;
  a.manual = true;
  const canvas = a.R.gl.domElement;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  const tick = () => new Promise((r) => setTimeout(r, 0)); // let the physics worker answer
  let frame = 0;
  const n = Math.round(seconds * fps);
  for (const s of SHOTS) {
    a.clock.timeScale = 1;
    a.setTime(s.t);
    if (s.sunward) {
      // golden hour: a couple of minutes before orbital sunset
      const next = a.clock.nextTransition();
      const sunset = next.event === 'sunset' ? next.seconds : next.seconds + 3300;
      a.setTime(s.t + sunset - 110);
    }
    let look = s.l;
    if (s.sunward) {
      // aim at the sunlit limb: the sun's horizontal direction, just below the horizon
      a.renderFrames(1, 1 / fps);
      const sun = a.clock.out.sunDir;
      const h = new THREE.Vector3(sun.x, 0, sun.z).normalize();
      look = [0, 1].map((k) => [s.p[k][0] + h.x * 100, s.p[k][1] - (k ? 34 : 40), s.p[k][2] + h.z * 100]);
    }
    a.setPose(s.p[0], look[0], s.fov);
    a.resetExposure();
    for (let i = 0; i < 40; i++) { a.renderFrames(1, 1 / fps); await tick(); }
    a.clock.timeScale = s.speed || 1;
    for (let i = 0; i < n; i++) {
      const t = 0.15 * (i / n) + 0.85 * ease(i / n); // gentle, never fully stops
      a.setPose(mix(s.p[0], s.p[1], t), mix(look[0], look[1], t));
      a.renderFrames(1, 1 / fps);
      await source.add(frame / fps, 1 / fps);
      frame++;
      await tick();
      if (frame % 60 === 0) onProgress(frame, n * SHOTS.length);
    }
  }
  await output.finalize();
  const url = URL.createObjectURL(new Blob([output.target.buffer], { type: 'video/mp4' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'iss-trailer.mp4';
  document.body.appendChild(link); link.click();
  return { frames: frame, bytes: output.target.buffer.byteLength };
}
