// Spatial audio (Web Audio). Every sound is computed by synth.js; nothing is sampled.
//   ambience + effects -> cabin (air pressure, helmet) -> master -> limiter
//   suit fan, breathing, vibration through the gloves  -> master
//   radio, music                                       -> master
import { BreathSound } from '../game/alive.js';
import { Rooms, through } from './rooms.js';
import { materials, voices, TAKES } from './synth.js';
import { PITCH, COMMS } from './radioScript.js';
import { LAYERS, Score } from './score.js';

const SR = 48000, TAKE_COUNT = 5, BREATHS = [1, 1.5, 2.3];
const CONTACT = new Set(['grab', 'release', 'hands', 'bump', 'latch', 'hook', 'bolt', 'hatch', 'drawer', 'click', 'skin', 'slide', 'shove', 'pick', 'button', 'toggle', 'key', 'turnkey', 'buckle', 'webbing', 'wheel', 'grind', 'pry', 'thud']); // felt through the gloves in vacuum
const LEVEL = { grab: 0.11, release: 0.12, hands: 0.09, bump: 0.5, click: 0.16, latch: 0.4, hook: 0.3, bolt: 0.3, hatch: 0.5, drawer: 0.3, servo: 0.05, creak: 0.16, tick: 0.1, cloth: 0.058, skin: 0.163, slide: 0.05, shove: 0.24, pick: 0.169, toss: 0.12, blip: 0.09, button: 0.255, toggle: 0.24, key: 0.26, turnkey: 0.42, buckle: 0.24, webbing: 0.2, rubber: 0.2, wheel: 0.26, grind: 0.3, pry: 0.34, thud: 0.4, relay: 0.3, lamp: 0.126, done: 0.066 };
const HUGE = { 'blast-door': 1.6, crash: 1.4, 'wing-off': 1.8 }; // after these the ears need a moment (seconds)
const MADE_OF = { pen: 'plastic', 'tape roll': 'plastic', flashlight: 'metal', 'drink pouch': 'fabric', checklist: 'fabric', wrench: 'metal', camera: 'plastic', headphones: 'plastic', notebook: 'fabric', 'food packet': 'fabric', 'water droplet': null };
export const DEFAULT_VOLUME = { ambience: 0.8, effects: 0.9, alarms: 0.8, radio: 0.9, music: 0.6 };

export class AudioEngine {
  constructor(station, { preload = true } = {}) {
    this.station = station; this.rooms = new Rooms(station.zones);
    this.ctx = null; this.started = false; this.eva = false; this.suited = false; this.room = 0; this.pressure = 1; this.dry = 1;
    this.volume = { ...DEFAULT_VOLUME, ...read() };
    this.lib = new Map(); this.jobs = new Map(); this.nextId = 0; this.queue = []; this.played = new Set();
    this.nextCreak = 12; this.stress = 0;
    if (preload) this.#prepare();
  }

  // ---- making sounds in the background
  #job(fn, ...args) {
    if (!this.worker) { this.worker = new Worker(new URL('./synthWorker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = ({ data }) => { this.jobs.get(data.id)?.(data.d); this.jobs.delete(data.id); }; }
    return new Promise((ok) => { this.jobs.set(++this.nextId, ok); this.worker.postMessage({ id: this.nextId, fn, args }); });
  }
  #prepare() {
    if (this.ready) return this.ready;
    const want = [], add = (key, ...job) => want.push(this.#job(...job).then((d) => this.lib.set(key, d)));
    for (const n of Object.keys(TAKES)) for (let k = 0; k < TAKE_COUNT; k++) add(`${n}${k}`, 'take', SR, n, k + 1);
    for (const m of materials) for (let k = 0; k < TAKE_COUNT; k++) add(`hit-${m}${k}`, 'strike', SR, m, { size: 0.6, seed: 40 + k });
    for (const v of voices) add(`voice-${v}`, 'voice', SR, v);
    this.station.zones.forEach((z, i) => { const a = z.acoustic ?? { size: 0.4, damp: 0.5 }; for (const c of 'LR') add(`room${i}${c}`, 'room', SR, 0.25 + a.size * 1.2, a.damp, i * 2 + (c === 'L' ? 1 : 2)); });
    BREATHS.forEach((s, i) => { add(`in${i}`, 'breath', SR, false, s, 11 + i); add(`out${i}`, 'breath', SR, true, s, 21 + i); });
    add('heart', 'heartbeat', SR); add('gasp', 'breath', SR, false, 0.42, 31);
    for (const a of ['power', 'air', 'orbit']) add(`alarm-${a}`, 'alarm', SR, a); add('call', 'call', SR); add('line', 'openLine', SR); add('tape-room', 'tapeRoom', SR); add('ratchet', 'clockTick', SR, 720, 0.016); for (const n of [1, 2, 3]) add(`static-${n}`, 'radioStatic', SR, n); add('sizzle', 'sizzle', SR); add('sear', 'sear', SR); add('jet', 'jet', SR); add('pumps', 'pumps', SR); add('scream', 'scream', SR); add('tick-wall', 'clockTick', SR, 2100, 0.03); add('ring', 'ringNote', SR); add('pass-hum', 'passHum', SR); add('pass-air', 'passAir', SR); add('fire-roar', 'fireRoar', SR); add('wind', 'wind', SR); add('buzz', 'buzz', SR); for (const n of [1, 2, 3]) add(`groan-${n}`, 'groan', SR, n); add('wing-off', 'wingOff', SR); add('blast-door', 'blastDoor', SR); add('hooks', 'hooks', SR); add('crash', 'crash', SR); for (const n of [1, 2, 3]) add(`strap-${n}`, 'strap', SR, n);
    for (const k of ['thin', 'spit', 'whistle', 'frost']) add(`gas-${k}`, 'gas', SR, k); add('rush-out', 'rush', SR, 7, 3); add('rush-in', 'rush', SR, 5, 4);
    for (const l of LAYERS) add(`tension-${l}`, 'tension', SR, l);
    add('music-earth', 'pad', SR, [73.4, 110, 164.8, 246.9, 370], 28, 9); add('music-hatch', 'pad', SR, [55, 82.4, 123.5, 185, 277.2], 28, 12);
    return (this.ready = Promise.all(want));
  }
  #buf(key) {
    const v = this.lib.get(key); if (!v) return null; if (v instanceof AudioBuffer) return v;
    const b = this.ctx.createBuffer(1, v.length, SR); b.copyToChannel(v, 0); this.lib.set(key, b); return b;
  }

  /** Makes the sounds while the menu is up, so they are there from the first moment. */
  early() { if (window.AudioContext || window.webkitAudioContext) this.#prepare(); }
  start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (this.started || !AC) return;
    this.started = true; const ctx = (this.ctx = new AC({ sampleRate: SR })), gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.limiter = ctx.createDynamicsCompressor(); Object.entries({ threshold: -9, knee: 6, ratio: 20, attack: 0.002, release: 0.18 }).forEach(([k, v]) => { this.limiter[k].value = v; });
    this.output = gain(0.8, ctx.destination); this.limiter.connect(this.output); this.master = gain(0.9, this.limiter);
    this.helmet = ctx.createBiquadFilter(); this.helmet.type = 'lowpass'; this.helmet.frequency.value = 19500; this.helmet.connect(this.master);
    this.cabin = gain(1, this.helmet); this.suit = gain(0, this.master);
    this.space = gain(1, this.cabin); this.fans = gain(1, this.space); this.wet = ctx.createGain(); // space: the rooms themselves, which step back after a blast; wet: everything sent into the room's echo
    this.bus = { ambience: [gain(1, this.fans), gain(1, this.suit)], effects: [gain(1, this.cabin), gain(1, this.suit), gain(1, this.master)], alarms: [gain(1, this.cabin)], radio: [gain(1, this.master)], music: [gain(1, this.master)] };
    for (const k in this.bus) this.setVolume(k, this.volume[k]);
    this.#prepare().then(() => this.#ambience());
  }
  setVolume(kind, v) { this.volume[kind] = v; for (const g of this.bus?.[kind] ?? []) g.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03); write(this.volume); }

  #ambience() {
    const ctx = this.ctx, bus = this.bus.ambience;
    const loop = (key, to) => { // two copies half a loop apart, one per ear, so the room surrounds you
      const m = ctx.createChannelMerger(2), b = this.#buf(key);
      for (let c = 0; c < 2; c++) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; if (key.startsWith('voice-') && key !== 'voice-suit') (this.motors ??= []).push(s); s.connect(m, 0, c); s.start(0, c * b.duration / 2); } m.connect(to);
    };
    this.hums = this.station.zones.map((z) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; const near = ctx.createGain(), far = ctx.createGain(), pan = panner(ctx, [0, 0, 0], 1.5);
      near.gain.value = far.gain.value = 0; lp.connect(near).connect(bus[0]); lp.connect(far).connect(pan).connect(bus[0]); loop(`voice-${voices.includes(z.id) ? z.id : 'unity'}`, lp); return { lp, near, far, pan };
    });
    this.echo = this.station.zones.map((_, i) => { const c = ctx.createConvolver(), g = ctx.createGain(), b = ctx.createBuffer(2, this.lib.get(`room${i}L`).length, SR); ['L', 'R'].forEach((s, k) => b.copyToChannel(this.lib.get(`room${i}${s}`), k)); c.buffer = b; g.gain.value = 0; this.wet.connect(c).connect(g).connect(this.bus.effects[0]); return g; });
    this.score = new Score(); this.layers = LAYERS.map((l) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(this.bus.music[0]); loop(`tension-${l}`, g); return g; });
    loop('voice-suit', bus[1]); this.live = true; this.#enter(this.room);
  }
  /** The listener is now in this room: re-aim every other room's hum at the hatch it comes through. */
  #enter(room) {
    this.room = room; if (!this.live) return; const t = this.ctx.currentTime; this.echo.forEach((g, i) => g.gain.setTargetAtTime(i === room ? 0.42 : 0, t, 0.15));
    this.hums.forEach((h, i) => { const { hops, door } = this.rooms.path(room, i), s = through(hops); if (door) place(h.pan, door); h.near.gain.setTargetAtTime(hops ? 0 : 1, t, 0.35); h.far.gain.setTargetAtTime(hops && hops < 4 ? s.gain : 0, t, 0.35); h.lp.frequency.setTargetAtTime(s.cutoff, t, 0.3); });
  }

  /** His own heart, 0 (not noticed) to 1 (pounding), and a sharp breath in. */
  heart(x) { if (this.live && x > 0) this.#one(this.#buf('heart'), Math.min(0.5, 0.10 + 0.42 * x), this.bus.effects[2]); }
  gasp() { if (this.live) { this.#one(this.#buf('gasp'), 0.22, this.bus.effects[2]); this.held = this.ctx.currentTime + 0.5; } }

  /** Each frame. breath: { out, seconds, effort } from the chest, or from the fog on the visor, so what you see and hear agree. */
  update(dt, camera, { eva = false, suited = false, breath = null, sunVisible = 1 } = {}) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime, L = ctx.listener, p = camera.position, e = camera.matrixWorld.elements;
    if (L.positionX) { [['positionX', p.x], ['positionY', p.y], ['positionZ', p.z], ['forwardX', -e[8]], ['forwardY', -e[9]], ['forwardZ', -e[10]], ['upX', e[4]], ['upY', e[5]], ['upZ', e[6]]].forEach(([k, v]) => { L[k].value = v; }); } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }
    this.eva = eva; this.suited = suited; const room = this.rooms.at(p); if (room !== this.room) this.#enter(room);
    const air = eva ? 0 : this.pressure; // no air, no sound; the helmet dulls whatever is left
    this.cabin.gain.setTargetAtTime(Math.sqrt(air) * (suited ? 0.45 : 1), t, 0.15); this.helmet.frequency.setTargetAtTime(Math.min(suited ? 900 : 19500, 19500 * 0.022 ** (this.dull ?? 0)), t, 0.15); // dull: ears still waking up
    this.suit.gain.setTargetAtTime(suited ? 1 : 0, t, 0.3);
    if (!this.live) return;
    if (breath && breath.out !== this._out && t > (this.held ?? 0)) { this._out = breath.out; const s = breath.seconds, i = BREATHS.reduce((b, v, k) => (Math.abs(v - s) < Math.abs(BREATHS[b] - s) ? k : b), 0), b = (this.breaths ??= new BreathSound()).next(breath.out, breath.effort, suited); this.#one(this.#buf(`${breath.out ? 'out' : 'in'}${i}`), b.gain, this.bus.effects[2], b.rate * BREATHS[i] / Math.max(0.7, Math.min(2.6, s)), b.late); }
    // the hull creaks while it warms or cools, for about two minutes after sunrise and sunset
    const lit = sunVisible > 0.5; if (this._lit !== undefined && lit !== this._lit) this.stress = 1; this._lit = lit; this.stress = Math.max(0, this.stress - dt / 120);
    if ((this.nextCreak -= dt * (1 + 7 * this.stress)) < 0) { this.nextCreak = 18 + Math.random() * 30; const z = this.station.zones[Math.floor(Math.random() * this.station.zones.length)]; this.play(Math.random() < 0.4 + 0.3 * this.stress ? 'creak' : 'tick', z.min.map((v, k) => (Math.random() < 0.5 ? v : z.max[k]))); }
    this.#talk();
  }
  /** Air pressure around the listener, 0 to 1. */
  setAmbientPressure(x) { this.pressure = Math.max(0, Math.min(1, x)); }

  #one(buffer, gain, to, rate = 1, late = 0) { if (!buffer) return null; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(to); s.start(late ? this.ctx.currentTime + late : 0); return { stop: () => { g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); s.stop(this.ctx.currentTime + 0.12); }, node: g }; }
  #hit(key, gain, p, contact) {
    if (!this.live) return null; const ctx = this.ctx, rate = 0.94 + Math.random() * 0.12, b = this.#buf(key + Math.floor(Math.random() * TAKE_COUNT));
    if (this.suited && contact) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.connect(this.bus.effects[1]); const h = this.#one(b, gain * 1.5, lp, rate); if (this.eva || this.pressure < 0.02) return h; }
    if (this.eva) return null;
    const { hops, door } = p ? this.rooms.path(this.room, this.rooms.at(p)) : { hops: 0, door: null }, s = through(hops); if (hops > 3) return null;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = s.cutoff; if (p) lp.connect(panner(ctx, door ?? p, 0.7)).connect(this.bus.effects[0]); else lp.connect(this.bus.effects[0]); lp.connect(this.wet);
    return this.#one(b, gain * s.gain, lp, rate);
  }
  /** A named sound, at a place or (without one) at the player's own hands. Returns { stop() } or null. */
  play(name, p = null, strength = 1) {
    if (!this.live) return null;
    if (name === 'depress' || name === 'repress') return this.#one(this.#buf(name === 'depress' ? 'rush-out' : 'rush-in'), 0.35, this.bus.effects[0]);
    if (name === 'push') return this.#hit('shove', LEVEL.shove, null, true);
    if (name === 'grab' || name === 'hands') this.#hit(name === 'grab' ? 'skin' : 'cloth', name === 'grab' ? 0.10 : 0.035, null, true); // skin meets the thing, cloth follows the arm
    if (name === 'chime') return this.#tones([880, 1320], 0.035, 0.28);
    if (name === 'suitbeep') return this.#tones([1760], 0.035, 0.12, this.bus.effects[1]);
    if (name === 'warning') return this.#tones([1175, 880, 1175, 880], 0.05, 0.16, this.bus.effects[this.suited ? 1 : 0]);
    return LEVEL[name] ? this.#hit(name, LEVEL[name] * Math.min(1.4, strength), p, CONTACT.has(name)) : null;
  }
  /** A sound that loops at a place until stopped: { level(x), stop() }. Quieter and duller through hatches, like everything else. */
  loopAt(key, p, gain, bus = 'effects', ref = 0.7) {
    if (!this.live || !this.lib.has(key)) return null; const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(); const pan = panner(ctx, p, ref); s.buffer = this.#buf(key); s.loop = true; g.gain.value = 0; s.connect(g).connect(pan).connect(this.bus[bus][0]); if (bus === 'effects' || bus === 'alarms') pan.connect(this.wet); s.start(0, Math.random() * s.buffer.duration);
    return { at: (q) => place(pan, q), rate: (x) => s.playbackRate.setTargetAtTime(x, ctx.currentTime, 0.3), level: (x) => g.gain.setTargetAtTime(gain * x, ctx.currentTime, 0.12), stop: () => { g.gain.setTargetAtTime(0, ctx.currentTime, 0.04); s.stop(ctx.currentTime + 0.4); } };
  }
  /** The tension music, each frame: base is how tense the mission is (0: none), shock what has just happened. It makes room for voices. */
  danger(dt, base, shock, quiet = false) {
    if (!this.live) return; const t = this.ctx.currentTime, g = this.score.update(dt, { base, shock, hush: (this.talking ? 0.5 : 1) * (this.dipped ?? 1) * (this.rest = Math.max(0, Math.min(1, (this.rest ?? 1) + (quiet ? -dt / 0.8 : dt / 4)))) }); // it gets out of the way at once and comes back slowly
    if ((this.scored = (this.scored ?? 0) + dt) < 0.1) return; this.scored = 0; g.forEach((v, i) => this.layers[i].gain.setTargetAtTime(v, t, 0.25));
  }
  /** The fans and pumps, each frame: with less power (0 to 1) they run down after the lamps, and when danger is close the station falls back behind it. */
  machines(power, threat) {
    if (!this.live) return; const t = this.ctx.currentTime, r = 0.70 + 0.30 * power, g = (0.45 + 0.55 * power) * (1 - 0.45 * Math.max(0, Math.min(1, threat))); if (Math.abs(r - (this._run ?? 1)) > 0.004) { this._run = r; for (const s of this.motors ?? []) s.playbackRate.setTargetAtTime(r, t, 0.55); }
    if (Math.abs(g - (this._fans ?? 1)) > 0.01) { this._fans = g; this.fans.gain.setTargetAtTime(g, t, 0.45); }
  }
  /** Everything but voices steps back: x is how much of it is left. */
  dip(x) { if (!this.live || Math.abs(x - (this.dipped ?? 1)) < 0.01 && x !== 1 || x === (this.dipped ?? 1)) return; this.dipped = x; for (const k of ['ambience', 'effects']) this.bus[k][0].gain.setTargetAtTime(this.volume[k] ** 2 * x, this.ctx.currentTime, 0.15); }
  /** A single prepared sound at a place. */
  once(key, p, gain, bus = 'effects') {
    if (!this.live) return null; const to = p ? panner(this.ctx, p, 0.7, this.bus[bus][0]) : this.bus[bus][0]; if (p && bus !== 'radio') to.connect(this.wet);
    if (HUGE[key] && gain > 0.3 && !this.eva) { const g = this.space.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.25, t, 0.04); g.setTargetAtTime(1, t + HUGE[key], 0.9); }
    return this.#one(this.#buf(key), gain, to, p ? 0.97 + Math.random() * 0.06 : 1);
  }
  /** Something loose knocked against the station: what it is made of sets the sound, how hard sets the loudness. */
  /** He takes hold of something loose: his sleeve, his fingers, and what it is made of. */
  pick(name) { const m = name in MADE_OF ? MADE_OF[name] : 'plastic'; if (!m) return this.play('blip'); this.play('pick'); this.#hit(`hit-${m}`, 0.05, null, true); return null; }
  impact(p, impulse, name) { const m = name in MADE_OF ? MADE_OF[name] : 'plastic'; if (m) this.#hit(`hit-${m}`, Math.min(0.35, 0.02 + impulse * 1.6), p, false); }
  #tones(freqs, gain, dur, to = this.bus.effects[0]) {
    const ctx = this.ctx; let t = ctx.currentTime;
    for (const f of freqs) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02); t += dur * 0.9; } return null;
  }
  /** A few quiet moments of music, each only once. */
  music(name) { if (this.live && !this.played.has(name)) { this.played.add(name); this.#one(this.#buf(`music-${name}`), 0.16, this.bus.music[0]); } }

  // ---- radio: lines wait their turn; onLine(who, text) shows the subtitle and onLine(null) clears it
  say(lines) { for (const [who, text] of lines) this.queue.push({ who, text, voice: this.#job('murmur', SR, text, { pitch: PITCH[who] ?? 120, seed: text.length }) }); }
  /** Dev speaks: heard from inside his own head, without the radio's beeps. */
  speak(text, who = 'Dev') { this.queue.push({ who, text, own: true, voice: this.#job('murmur', SR, text, { pitch: 118, seed: text.length }) }); }
  /** A line off a recording: small and tinny, from a loudspeaker on a wall. */
  tape(who, text, at, gap = 1400) { this.queue.push({ who, text, at, gap, voice: this.#job('murmur', SR, text, { pitch: PITCH[who] ?? 120, seed: text.length }) }); }
  /** Forget lines that have not been spoken yet. */
  hush() { this.queue.length = 0; if (!this.talking) this.onLine?.(null); }
  chatter() { if (!this.queue.length && !this.talking) this.say([COMMS[(this.said = (this.said ?? -1) + 1) % COMMS.length]]); }
  #talk() {
    if (this.talking || !this.queue.length || !this.live) return; const l = this.queue.shift(); this.talking = true;
    l.voice.then((d) => {
      const b = this.ctx.createBuffer(1, d.length, SR), s = this.ctx.createBufferSource(), g = this.ctx.createGain(); b.copyToChannel(d, 0); s.buffer = b; g.gain.value = l.own ? 0.09 : 0.13; if (l.own) s.playbackRate.value = 0.96; if (l.at) { const lo = this.ctx.createBiquadFilter(), hi = this.ctx.createBiquadFilter(); hi.type = 'highpass'; hi.frequency.value = 520; lo.type = 'peaking'; lo.frequency.value = 1900; lo.gain.value = 7; g.gain.value = 0.34; s.connect(hi).connect(lo).connect(g).connect(panner(this.ctx, l.at, 0.7, this.bus.radio[0])); } else s.connect(g).connect(this.bus.radio[0]);
      if (!l.own && !l.at) this.#tones([2525], 0.02, 0.1, this.bus.radio[0]); this.onLine?.(l.who, l.text); s.start(this.ctx.currentTime + 0.15);
      s.onended = () => { if (!l.own && !l.at) this.#tones([2475], 0.02, 0.1, this.bus.radio[0]); setTimeout(() => { this.talking = false; if (!this.queue.length) this.onLine?.(null); }, l.gap ?? (l.own || l.at ? 1400 : 700)); }; // the audio clock stops while paused, and so does the line
    });
  }
}

const read = () => { try { return JSON.parse(localStorage.getItem('volume')) ?? {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem('volume', JSON.stringify(v)); } catch { /* private window: not remembered */ } };
function place(n, p) { const [x, y, z] = p.x === undefined ? p : [p.x, p.y, p.z]; if (n.positionX) { n.positionX.value = x; n.positionY.value = y; n.positionZ.value = z; } else n.setPosition(x, y, z); }
function panner(ctx, p, ref, to = null) { const n = ctx.createPanner(); n.panningModel = 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = ref; n.rolloffFactor = 1.2; place(n, p); if (to) n.connect(to); return n; }
