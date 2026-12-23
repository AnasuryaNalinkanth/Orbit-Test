// The spacewalk as a small state machine, free of graphics and sound so tests can play it from start to end.
// Every task is "look at a target within reach and hold E". Each step names its targets, what holding does,
// and what makes the step finish. The host supplies the world through `ctx` and listens to `events`.
import { ANCHORS, BOLTS, FOOT, HATCH, HOOK_LENGTH, PLUG, REEL_LENGTH, SITE, SPARE } from '../scene/evaRoute.js';
import { tetherLimit } from '../sim/tether.js';
import { inSight } from './aim.js';

export const LOCK = 5.15; // past this z he is in the crew lock, with the inner hatch behind him
const xyz = ([x, y, z]) => ({ x, y, z }), SIZES = { suit: 0.42, inner: 0.40, hatch: 0.40, feet: 0.30, unit: 0.28, panel: 0.16 }; // metres from the middle that still count as looking at it; 0.14 for the rest
const SWING = { inner: 1 / 1.9, outer: 1 / 2.3 }; // per second
export const LEAK_CHECK = 34.5; // kPa (5 psi): venting pauses here until the suit has been checked
const unit = [SITE.p[0] - SITE.size[0] - 0.02, SITE.p[1], SITE.p[2]];

export class Spacewalk {
  /** sys: station systems (airlock pressure). places: { suit, panel, hatch, inner } world positions inside the airlock. */
  constructor({ sys, places }) {
    Object.assign(this, { sys, places });
    this.step = 'suitup'; this.repaired = false; this.hook = -1; this.reel = false; this.locked = false; this.hatchOpen = false;
    this.innerShut = false; this.inner = 0; this.outer = 1; // the two hatches, 0 open to 1 shut: never both open while the pressure differs
    this.bolts = [1, 1, 1, 1]; // 1 tight, 0 out
    this.unit = 'old';         // what sits in the slot: old | none | new
    this.carry = null; this.bracket = 'new'; // in the hands; on the stowage bracket
    this.plug = true; this.suited = false; this.hold = null; this.progress = 0; this.events = [];
  }
  emit(type, data = {}) { this.events.push({ type, ...data }); }
  go(step) { this.step = step; this.emit('step', { step }); }

  get text() {
    const n = this.bolts.filter((b) => b > 0).length;
    return {
      suitup: 'Put on the spacesuit in the equipment lock.',
      seal: this.inLock ? 'Close the inner hatch behind you.' : 'Go into the crew lock and close the inner hatch behind you.', sealing: 'The inner hatch is closing.',
      vent1: 'The inner hatch is locked. Start venting at the panel.',
      venting1: 'Venting. The pressure stops at 34 kPa for a suit check.',
      check: 'Suit pressure is steady. Confirm it at the panel to vent the rest.',
      venting2: 'Venting to vacuum. The hatch unlocks below 1 kPa.',
      hatch: 'Open the outer hatch.', opening: 'The outer hatch is opening.',
      clip: 'Go outside. Hook your tether to the ring beside the hatch.',
      travel: `Follow the yellow rails to the failed power unit on the truss. Move your hook along with T.`,
      unplug: 'Pull the power plug.', loosen: `Loosen the bolts (${n} left).`, pull: 'Pull the old unit out.', stow: 'Hang the old unit on the bracket and take the new one.',
      insert: 'Slide the new unit in.', tighten: `Tighten the bolts (${4 - n} left).`, replug: 'Reconnect the plug.', unlock: 'Free your boots from the foot plate.',
      return: 'Follow the rails back to the airlock.', close: 'Close the outer hatch.', closing: 'The outer hatch is closing.', repress: 'Air is coming back into the lock. The inner hatch stays locked until it is full.',
      unseal: 'The pressures match. Open the inner hatch.', unsealing: 'The inner hatch is opening.', done: '',
      free: 'The hatch is yours. Come back inside when you like.',
    }[this.step] ?? '';
  }

  /** What can be worked on now: [{ id, label, p, time, reach }]. */
  targets() {
    const P = this.places, t = (id, label, p, time = 1, reach = 1.1) => ({ id, label, p, time, reach, size: SIZES[id] });
    const bolts = (label, open) => BOLTS.map((p, i) => ({ ...t('bolt' + i, label, p, 2.2), i })).filter((b) => (open ? this.bolts[b.i] > 0 : this.bolts[b.i] === 0));
    switch (this.step) {
      case 'suitup': return [t('suit', 'Put on the spacesuit', P.suit, 2.5, 1.6)];
      case 'seal': return this.inLock ? [t('inner', 'Close the inner hatch', P.inner, 1.2, 1.9)] : [];
      case 'unseal': return [t('inner', 'Open the inner hatch', P.inner, 1.8, 1.9)];
      case 'vent1': return [t('panel', 'Start venting', P.panel, 0.8, 1.6)];
      case 'check': return [t('panel', 'Suit holds pressure: continue venting', P.panel, 1.2, 1.6)];
      case 'hatch': return [t('hatch', 'Open the outer hatch', P.hatch, 2.5, 1.7)];
      case 'clip': return [this.outside ? t('ring', 'Hook on the tether', ANCHORS[0], 0.6, 1.5) : t('hatch', 'Close the outer hatch', P.hatch, 2.5, 1.7)];
      case 'travel': return this.outside ? [this.reel ? t('feet', 'Lock boots into the foot plate', FOOT.p, 0.8, 2.3) : t('ring', 'Hook on the tether', ANCHORS[0], 0.6, 1.5)] : [t('hatch', 'Close the outer hatch', P.hatch, 2.5, 1.7)]; // you may always go back in
      case 'unplug': return [t('plug', 'Pull the plug', PLUG, 1)];
      case 'loosen': return bolts('Loosen bolt', true);
      case 'pull': return [t('unit', 'Pull the unit out', unit, 1.4)];
      case 'stow': return [t('bracket', 'Swap the units', SPARE.p, 1.4, 1.6)];
      case 'insert': return [t('slot', 'Slide the new unit in', unit, 1.4)];
      case 'tighten': return bolts('Tighten bolt', false);
      case 'replug': return [t('plug', 'Connect the plug', PLUG, 1)];
      case 'unlock': return [t('feet', 'Free your boots', FOOT.p, 0.6, 2.3)];
      case 'free': return this.outside ? (this.reel ? [] : [t('ring', 'Hook on the tether', ANCHORS[0], 0.6, 1.5)]) : [t('hatch', 'Close the outer hatch', P.hatch, 2.5, 1.7)];
      case 'close': return [t('hatch', 'Close the outer hatch', P.hatch, 2.5, 1.7)];
      default: return [];
    }
  }

  complete(id) {
    const s = this.sys;
    this.emit('did', { id });
    if (id === 'suit') { this.suited = true; this.go('seal'); }
    else if (id === 'inner') { this.innerShut = this.step === 'seal'; this.go(this.innerShut ? 'sealing' : 'unsealing'); }
    else if (id === 'panel' && this.step === 'vent1') { s.airlockTarget = LEAK_CHECK; this.go('venting1'); }
    else if (id === 'panel') { s.airlockTarget = 0; this.go('venting2'); }
    else if (id === 'hatch' && this.step === 'hatch') { this.hatchOpen = true; this.go('opening'); }
    else if (id === 'hatch') { this.hatchOpen = false; this.go('closing'); }
    else if (id === 'ring') { this.reel = true; this.hook = 0; if (this.step === 'clip') this.go('travel'); }
    else if (id === 'feet' && this.step === 'unlock') { this.locked = false; this.go('return'); }
    else if (id === 'feet') { this.locked = true; this.hook = ANCHORS.length - 1; this.go('unplug'); } // the nearest ring, or an old one would hold you out of reach of the work
    else if (id === 'plug' && this.step === 'unplug') { this.plug = false; this.go('loosen'); }
    else if (id === 'plug') { this.plug = true; this.repaired = true; this.emit('power'); this.go('unlock'); }
    else if (id.startsWith('bolt')) {
      this.bolts[+id[4]] = this.step === 'loosen' ? 0 : 1;
      if (this.bolts.every((b) => b === (this.step === 'loosen' ? 0 : 1))) this.go(this.step === 'loosen' ? 'pull' : 'replug');
    } else if (id === 'unit') { this.unit = 'none'; this.carry = 'old'; this.go('stow'); }
    else if (id === 'bracket') { this.bracket = 'old'; this.carry = 'new'; this.go('insert'); }
    else if (id === 'slot') { this.unit = 'new'; this.carry = null; this.go('tighten'); }
  }

  /** Move the short hook: clips to the nearest anchor first, and only then lets go of the last one. */
  moveHook(pos) {
    if (!this.reel) return null;
    let best = -1, bd = 1.5;
    ANCHORS.forEach((a, i) => { const d = Math.hypot(pos.x - a[0], pos.y - a[1], pos.z - a[2]); if (d < bd && i !== this.hook) { bd = d; best = i; } });
    if (best >= 0) { this.hook = best; this.emit('hook', { anchor: best }); return best; }
    if (this.hook >= 0) this.emit('nohook');
    return null;
  }

  /** The target being looked at, from the eye along a unit direction. */
  aim(eye, dir) {
    let best = null, bs = 0.9;
    for (const t of this.targets()) {
      const d = [t.p[0] - eye.x, t.p[1] - eye.y, t.p[2] - eye.z], l = Math.hypot(...d); if (l > t.reach) continue;
      const c = (d[0] * dir.x + d[1] * dir.y + d[2] * dir.z) / Math.max(l, 1e-3); if (c > bs) { bs = c; best = t; }
    }
    return best;
  }

  /** May he pass through the outer hatch? */
  get passable() { return this.hatchOpen && this.outer < 0.1; }
  /** Swing the hatches. clear: { inner, outer }, false while he is in the way of one. */
  doors(dt, clear) {
    const move = (k, to) => { if (this[k] === to || clear?.[k] === false) return; const d = to - this[k]; this[k] = Math.abs(d) <= dt * SWING[k] ? to : this[k] + Math.sign(d) * dt * SWING[k]; if (this[k] === to) this.emit('swung', { door: k, shut: to === 1 }); };
    move('inner', this.innerShut ? 1 : 0); move('outer', this.hatchOpen ? 0 : 1);
    if (this.step === 'sealing' && this.inner === 1) this.go('vent1');
    if (this.step === 'opening' && this.outer === 0) this.go(this.repaired ? 'free' : 'clip');
    if (this.step === 'closing' && this.outer === 1) { this.sys.airlockTarget = 101.3; this.go('repress'); }
    if (this.step === 'unsealing' && this.inner === 0) { this.suited = false; this.go('done'); }
  }

  /** ctx: { pos, vel, dir, holding, outside, clear } — pos and vel may be changed by the tether. */
  update(dt, { pos, vel, dir, holding, outside = this.hatchOpen && pos.z > HATCH.z + 0.2, clear }) {
    const s = this.sys; this.outside = outside; this.inLock = pos.z > LOCK && !outside; this.doors(dt, clear);
    if (this.step === 'venting1' && s.airlock <= LEAK_CHECK + 0.05) this.go('check');
    if (this.step === 'venting2' && s.airlock < 1) this.go('hatch');
    if (this.step === 'return' && !this.outside) { this.reel = false; this.hook = -1; this.go('close'); }
    if ((this.step === 'free' || this.step === 'travel') && !this.outside && this.reel) { this.reel = false; this.hook = -1; }
    if (this.step === 'repress' && s.airlock > 101) this.go('unseal');
    // hold to work: progress runs only while the cursor is on the thing, and waits while he looks away
    this.target = this.aim(pos, dir);
    if (!holding || this.target && this.target.id !== 'hatch') this.letGo = false;
    const id = this.target?.id, key = this.target && id + this.target.p, on = holding && this.target && !this.letGo && inSight(pos, dir, xyz(this.target.p), this.target.size ?? 0.14);
    if (this.target && this.kept?.key !== key) { this.kept = { key }; this.progress = 0; }
    if (on) {
      if (this.hold !== id) { this.hold = id; this.emit('start', { id }); }
      this.progress += dt / this.target.time;
      if (this.progress >= 1) { this.hold = this.kept = null; this.progress = 0; this.letGo = id === 'hatch'; this.complete(id); } // or opening the hatch would run on into closing it
    } else this.hold = null;
    // tethers
    if (this.outside && this.reel) {
      let jerk = tetherLimit(pos, vel, ANCHORS[0], REEL_LENGTH);
      if (this.hook >= 0) jerk = Math.max(jerk, tetherLimit(pos, vel, ANCHORS[this.hook], HOOK_LENGTH));
      if (jerk > 0.15) this.emit('tug', { jerk });
    }
  }
  /** Start again from inside after a finished spacewalk (or a rescue). */
  again() { this.hook = -1; this.reel = this.locked = this.hatchOpen = false; this.go(this.suited ? 'seal' : 'suitup'); }
}
