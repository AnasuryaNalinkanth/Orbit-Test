// Procedural spatial audio (Web Audio): every sound is synthesised, nothing is sampled.
//  - each module has its own ventilation source (noise + fan tone) and its own
//    small-room reverb, so modules sound different as you float between them;
//  - electrical hum at racks, occasional mechanical clunks and computer tones;
//  - impacts from floating objects, hand contacts and push-offs;
//  - radio chatter (formant-shaped noise, no recorded speech);
//  - EVA: the cabin goes silent, leaving suit fans, breathing and suit tones.

export class AudioEngine {
  constructor(station) {
    this.station = station;
    this.ctx = null;
    this.started = false;
    this.eva = false;
  }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.started = true;
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
    this.cabin = ctx.createGain(); this.cabin.connect(this.master);
    this.suit = ctx.createGain(); this.suit.gain.value = 0; this.suit.connect(this.master);
    this.noise = makeNoise(ctx, 4, 'brown');
    this.white = makeNoise(ctx, 2, 'white');
    // per-module ambience with its own reverb
    this.zones = [];
    for (const z of this.station.zones) {
      const c = [(z.min[0] + z.max[0]) / 2, (z.min[1] + z.max[1]) / 2, (z.min[2] + z.max[2]) / 2];
      const ac = z.acoustic || { size: 0.4, damp: 0.5, fan: 90 };
      const verb = ctx.createConvolver(); verb.buffer = makeIR(ctx, 0.25 + ac.size * 1.2, ac.damp);
      const wet = ctx.createGain(); wet.gain.value = 0.35; verb.connect(wet); wet.connect(this.cabin);
      const pan = panner(ctx, c, 1.2, 6);
      pan.connect(this.cabin); pan.connect(verb);
      // broadband airflow
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300 + ac.fan * 4;
      const g = ctx.createGain(); g.gain.value = 0.22;
      src.connect(lp).connect(g).connect(pan); src.start(ctx.currentTime + Math.random());
      // fan tone + harmonic, slightly detuned per module
      for (const [mult, gain] of [[1, 0.018], [2.01, 0.007], [3.02, 0.003]]) {
        const o = ctx.createOscillator(); o.frequency.value = ac.fan * mult; o.type = 'sine';
        const og = ctx.createGain(); og.gain.value = gain;
        o.connect(og).connect(pan); o.start();
      }
      this.zones.push({ z, pan, verb });
    }
    // electrical hum near equipment
    for (const p of this.station.props.filter((q) => ['fluidsRack', 'lifeSupport', 'glovebox', 'commsStation', 'treadmill'].includes(q.type))) {
      const pan = panner(ctx, p.p, 0.4, 3); pan.connect(this.cabin);
      for (const [f, g] of [[120, 0.006], [240, 0.003], [360, 0.0015]]) { const o = ctx.createOscillator(); o.frequency.value = f; const og = ctx.createGain(); og.gain.value = g; o.connect(og).connect(pan); o.start(); }
    }
    // suit loop (EVA): fan + breathing
    {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.value = 0.25; src.connect(bp).connect(g).connect(this.suit); src.start();
      const fan = ctx.createOscillator(); fan.frequency.value = 410; const fg = ctx.createGain(); fg.gain.value = 0.01; fan.connect(fg).connect(this.suit); fan.start();
      // breathing: noise through a formant filter, amplitude-modulated at ~0.25 Hz
      const b = ctx.createBufferSource(); b.buffer = this.white; b.loop = true;
      const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1400; bf.Q.value = 1.2;
      const bg = ctx.createGain(); bg.gain.value = 0;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.24; const lg = ctx.createGain(); lg.gain.value = 0.05;
      lfo.connect(lg).connect(bg.gain); lfo.start();
      b.connect(bf).connect(bg).connect(this.suit); b.start();
    }
    this.nextClunk = 6; this.nextBeep = 9;
  }

  /** Called each frame with the camera; handles listener, EVA mix and random events. */
  update(dt, camera, { eva, zoneId }) {
    if (!this.started) return;
    const ctx = this.ctx, L = ctx.listener, p = camera.position;
    const f = { x: 0, y: 0, z: -1 }, u = { x: 0, y: 1, z: 0 };
    const q = camera.quaternion;
    const fw = rot(q, f), up = rot(q, u);
    if (L.positionX) {
      const t = ctx.currentTime + 0.02;
      L.positionX.linearRampToValueAtTime(p.x, t); L.positionY.linearRampToValueAtTime(p.y, t); L.positionZ.linearRampToValueAtTime(p.z, t);
      L.forwardX.linearRampToValueAtTime(fw[0], t); L.forwardY.linearRampToValueAtTime(fw[1], t); L.forwardZ.linearRampToValueAtTime(fw[2], t);
      L.upX.linearRampToValueAtTime(up[0], t); L.upY.linearRampToValueAtTime(up[1], t); L.upZ.linearRampToValueAtTime(up[2], t);
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fw[0], fw[1], fw[2], up[0], up[1], up[2]); }
    if (eva !== this.eva) {
      this.eva = eva;
      const t = ctx.currentTime;
      this.cabin.gain.setTargetAtTime(eva ? 0 : 1, t, eva ? 0.6 : 0.3);
      this.suit.gain.setTargetAtTime(eva ? 1 : 0, t, 0.4);
    }
    this.cabinPressure = this.cabinPressure ?? 1;
    this.nextClunk -= dt; this.nextBeep -= dt;
    if (!eva && this.nextClunk < 0) { this.nextClunk = 8 + Math.random() * 20; this.thump(randomProp(this.station), 0.08, 180 + Math.random() * 300); }
    if (!eva && this.nextBeep < 0) { this.nextBeep = 15 + Math.random() * 40; this.tone(randomProp(this.station), [1320, 990], 0.03); }
  }

  /** Air pressure in the listener's space (0..1): sound fades out as the crew lock empties. */
  setAmbientPressure(x) { if (this.started) this.cabin.gain.setTargetAtTime(this.eva ? 0 : Math.max(0, Math.min(1, x)), this.ctx.currentTime, 0.2); }

  impact(p, impulse) { if (this.started && !this.eva) this.thump(p, Math.min(0.25, impulse * 2.5), 500 + Math.random() * 1500); }

  play(name, p = null) {
    if (!this.started) return;
    const at = p || null;
    switch (name) {
      case 'grab': return this.thump(at, 0.05, 900);
      case 'release': return this.thump(at, 0.03, 1400);
      case 'push': return this.whoosh(0.08);
      case 'bump': return this.thump(at, 0.12, 260);
      case 'hands': return this.thump(at, 0.012, 2200);
      case 'click': return this.tone(at, [2000], 0.02, 0.03);
      case 'chime': return this.tone(at, [880, 1320], 0.04, 0.25);
      case 'servo': return this.tone(at, [220], 0.006, 0.08);
      case 'radio': return this.radio();
      case 'depress': return this.whoosh(0.2, 6);
      case 'repress': return this.whoosh(0.2, 4);
      case 'suitbeep': return this.tone(null, [1760], 0.04, 0.12, this.suit);
    }
  }

  thump(p, gain, freq) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.white;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    src.connect(f).connect(g);
    if (p) g.connect(panner(ctx, p, 0.5, 4)).connect(this.cabin); else g.connect(this.cabin);
    src.start(t, Math.random()); src.stop(t + 0.2);
  }
  tone(p, freqs, gain, dur = 0.12, bus = this.cabin) {
    const ctx = this.ctx; let t = ctx.currentTime;
    for (const fr of freqs) {
      const o = ctx.createOscillator(); o.frequency.value = fr; o.type = 'sine';
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      if (p) g.connect(panner(ctx, p, 0.5, 4)).connect(bus); else g.connect(bus);
      o.start(t); o.stop(t + dur + 0.02); t += dur * 0.9;
    }
  }
  whoosh(gain, dur = 0.5) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1200, t + dur * 0.4); f.frequency.exponentialRampToValueAtTime(300, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.cabin); src.start(t); src.stop(t + dur + 0.05);
  }
  radio() {
    // band-limited "voice" made of formant-filtered noise bursts, framed by tones
    const ctx = this.ctx; let t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0.25; out.connect(this.cabin);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.7; bp.connect(out);
    this.tone(null, [2525], 0.03, 0.25);
    t += 0.3;
    for (let i = 0; i < 26; i++) {
      const src = ctx.createBufferSource(); src.buffer = this.white;
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 400 + Math.random() * 600; f1.Q.value = 6;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1200 + Math.random() * 1400; f2.Q.value = 8;
      const g = ctx.createGain(); const d = 0.06 + Math.random() * 0.16;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.02); g.gain.linearRampToValueAtTime(0, t + d);
      src.connect(f1).connect(g); src.connect(f2).connect(g); g.connect(bp);
      src.start(t, Math.random()); src.stop(t + d + 0.02);
      t += d + (Math.random() < 0.15 ? 0.25 : 0.03);
    }
    setTimeout(() => this.tone(null, [2475], 0.03, 0.25), (t - ctx.currentTime) * 1000);
  }
}

function panner(ctx, p, ref, max) {
  const n = ctx.createPanner();
  n.panningModel = 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = ref; n.maxDistance = max * 10; n.rolloffFactor = 1.4;
  if (n.positionX) { n.positionX.value = p[0] ?? p.x; n.positionY.value = p[1] ?? p.y; n.positionZ.value = p[2] ?? p.z; } else n.setPosition(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z);
  return n;
}
function makeNoise(ctx, seconds, kind) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function makeIR(ctx, seconds, damp) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n; const w = Math.random() * 2 - 1;
      lp += (w - lp) * (1 - damp * 0.8); // damping darkens the tail
      d[i] = lp * Math.pow(1 - t, 2.5 + damp * 3) * (i < 40 ? i / 40 : 1);
    }
  }
  return b;
}
function rot(q, v) {
  const x = v.x, y = v.y, z = v.z, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
}
function randomProp(station) { const p = station.props[Math.floor(Math.random() * station.props.length)]; return p.p; }
