// The list in the top right: what to do now, and what is done in this chapter. And the clue key (Q): a marker on the next step, for a few seconds.
import * as THREE from 'three';

const V = (...a) => new THREE.Vector3(...a), SECONDS = 7, KEEP = 4, REMIND = 22;
/** Things that can be looked at but lead nowhere. */
const ASIDE = new Set(['pod', 'left-lock', 'right-lock', 'far', 'pane', 'ines-belt', 'tape-off']);
const HATCH = V(4.5, 0, 0), RING = V(-0.75, 0, 0), BEYOND = V(-2.6, 0.1, -0.2), POD = V(13.9, 0, 0), CATCH = V(14.62, 1.75, 1.0);

/** Where to go when nothing in reach is the answer: mission → (story, player) → [words, place or null]. */
export const CLUES = {
  1.1: () => ['Move the mouse to look around.', null],
  1.2: (s, pl) => (s.away ? ['Hold the right mouse button near a blue handrail to grab it.', rail(s, pl)] : ['Look where you want to go. Hold Space, then let go to push off.', null]),
  1.3: () => ['Silence the alarms on the panel.', null],
  1.4: () => ['The hatch to the Lab.', HATCH],
  1.5: (s) => (s.floating.held === s.shears ? ['Cut the strap with the shears.', V(4.36, 0, -0.52)] : ['The shears, from the medical kit. Click to take them.', V().fromArray(s.floating.state, s.shears * 16)]),
  2.1: () => ['Through the Lab, to the ring.', RING],
  2.2: () => ['Go in low, along the pipe. Wait for the jet to stop.', BEYOND],
  2.3: () => ['Check on Mei.', V(-3.1, 0, -0.6)],
  3.1: () => ['Ines is in the next room.', V(-6.6, 0.1, 0)],
  3.2: () => ['The intercom on the wall beside her.', null],
  4.1: (s) => ['Down here, in the Cupola.', s.node.crankAt],
  4.2: (s) => ['The orbit screen.', s.node.props.screenAt],
  4.3: (s) => { const u = s.node.units, f = u?.held && u.frames.findIndex((_, i) => !u.list.some((b) => b.tied === i)); return f >= 0 && u?.held ? ['An empty frame. Slow the unit down here and press E.', V(...u.frames[f])] : ['Take hold of a loose unit.', null]; },
  5.1: (s, pl) => (s.pass.ch.goalText || /screen/i.test(s.ch.goalText ?? '') ? ['The orbit screen, down in the Cupola.', s.node.props.screenAt] : ['Hold the right mouse button to keep hold of a rail.', rail(s, pl)]),
  6.1: () => ['The ring’s panel, beside Mei.', V(-3.1, 0.3, -0.4)],
  6.2: () => ['Back through the ring to Harmony, and shut the hatch.', HATCH],
  7.1: () => ['The escape pod, at the end of Harmony.', POD],
  7.2: () => ['The row of lights in front of the seat.', null],
  8.1: () => ['The hatch to the Lab.', HATCH],
  8.2: () => ['The hatch to Unity, at the far end of the Lab.', V(-4.4, 0, 0)],
  9.1: () => ['Tomas is in the airlock.', null],
  9.2: () => ['Reach for the floating glove.', null],
  10.1: (s) => ['Out through the hatch, to the next place to hook your line.', s.walk.items[Math.min(s.walk.items.length - 1, s.walk.ch.line.at + 1)].v],
  11.1: () => ['Hook 7, on the pod’s ring.', null],
  11.2: (s) => { const p = s.gap.ch.phase; return p === 'push' || p === 'flight' ? ['The yellow rail on the pod.', CATCH] : ['The pod.', V(15.2, 0, 0)]; },
  12.1: (s) => (s.homeward.ch?.run > 0 ? ['Use W A S D to keep the dot in the middle.', null] : ['The console.', null]),
};
const words = (it) => { const verb = it.verb ?? 'open it'; return verb === 'press' ? `${it.label}. Press E.` : verb.endsWith(' (hold)') ? `${it.label}. Hold E to ${verb.slice(0, -7)}.` : `${it.label}. Press E to ${verb}.`; };
/** The nearest handrail inside. */
function rail(s, pl) { let best = null, d = Infinity; for (const r of pl.rails ?? []) { const a = V(...(r.a ?? r.p)), b = V(...(r.b ?? r.p)), m = new THREE.Line3(a, b).closestPointToPoint(pl.pos, true, V()), l = m.distanceTo(pl.pos); if (l < d) { d = l; best = m; } } return best; }

/** The list itself, kept apart from the page so that it can be tested. */
export class ObjectiveList {
  constructor() { this.chapter = 0; this.items = []; }
  /** Returns true when something changed. */
  set(chapter, goal) {
    const now = this.items.at(-1); let changed = false;
    if (chapter !== this.chapter) { changed = this.items.length > 0 || !!goal; this.items = []; this.chapter = chapter; }
    const open = this.items.find((i) => !i.done); if (open?.text === goal || (!open && !goal)) return changed;
    if (open) open.done = true; if (goal) { const again = now && this.items.findIndex((i) => i.text === goal); if (again >= 0 && now) this.items.splice(again); this.items.push({ text: goal, done: false }); } return true; // a checkpoint takes him back up the list
  }
}

export class Objectives {
  constructor({ hud, camera, story, player, interaction }) {
    Object.assign(this, { camera, story, player, interaction, list: new ObjectiveList(), left: 0 });
    this.el = document.createElement('div'); this.el.className = 'objectives'; this.mark = document.createElement('div'); this.mark.className = 'clue'; this.mark.innerHTML = '<i></i><b></b><span></span>'; this.meter = document.createElement('div'); this.meter.className = 'meter'; this.meter.innerHTML = '<span></span><b></b><i><u></u></i>'; this.idle = 0; hud.append(this.el, this.mark, this.meter);
  }
  get now() { const s = this.story, c = s.chapters.find((h) => h.on && h.ch); return { n: c ? 12 - s.chapters.indexOf(c) : 1, ch: c?.ch ?? s.ch, items: c ? c.items : s.items }; }
  /** What the chapter being played says comes next, if it does: { goal, v, meter }. */
  get guide() { return this.story.chapters.find((h) => h.on && h.ch)?.guide ?? null; }
  /** What the clue key points at. */
  find() {
    const g = this.guide; if (g) return { text: g.goal, v: g.v };
    const s = this.story, pl = this.player, { ch, items } = this.now, on = items.filter((i) => !ASIDE.has(i.id) && (!i.on || i.on()) && Number.isFinite(i.v.x)), chain = on.filter((i) => /^(place|line)-/.test(i.id));
    const it = chain.length ? chain.sort((a, b) => +b.id.split('-')[1] - +a.id.split('-')[1])[0] : on.sort((a, b) => a.v.distanceTo(pl.pos) - b.v.distanceTo(pl.pos))[0];
    const c = CLUES[ch.mission]?.(s, pl); if (it && !s.node.units?.held && ch.mission !== '1.5' && ch.mission !== '1.2') return { text: words(it), v: it.v }; return c ? { text: c[0], v: c[1] } : null;
  }
  clue() { if (!this.story.active) return; const f = this.find(); if (!f) return; this.target = f; this.left = SECONDS; this.interaction.notify(f.text, SECONDS * 1000); this.interaction.audio?.play('tick'); }
  update(dt) {
    const s = this.story; this.el.classList.toggle('on', s.active && this.list.items.length > 0); if (!s.active) { this.left = 0; this.mark.classList.remove('on'); this.meter.classList.remove('on'); this.list = new ObjectiveList(); return; }
    // a chapter that guides step by step: each step is an objective, comes back if nothing happens for a while, and is marked where it is
    const g = this.guide; if (g && s.ch.goalText !== g.goal) { s.ch.goalText = g.goal; s.showGoal(); this.idle = 0; } else if (g && !g.meter && (this.idle += dt) > REMIND) { this.idle = 0; s.showGoal(); } this.gauge(g?.meter);
    if (g) this.led = g.goal; else if (this.led) { if (s.ch.goalText === this.led) { s.ch.goalText = ''; s.goal.classList.remove('on'); } this.led = null; } // that step is done and nothing follows it yet: it must not stay up as if it were not
    const { n } = this.now; if (this.list.set(n, s.ch.goalText || null)) this.draw(n);
    this.left = Math.max(0, this.left - dt); const soft = this.left <= 0 && !!g?.v && s.settings.marker !== false && !(this.interaction.focus && this.interaction.focus.v.distanceTo(g.v) < 0.25), v = soft ? g.v : g?.v ?? this.target?.v, show = soft || this.left > 0 && !!v && !!this.target?.v; this.mark.classList.toggle('on', show); this.mark.classList.toggle('soft', soft); if (!show) return;
    const cam = this.camera, p = v.clone().applyMatrix4(cam.matrixWorldInverse), f = 1 / Math.tan(cam.fov * Math.PI / 360), z = Math.max(Math.abs(p.z), 0.05); let x = p.x * f / cam.aspect / z, y = p.y * f / z;
    const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.80), out = p.z > -0.05 || m > 1; if (out) { const k = 1 / Math.max(m, 1e-3); x *= k; y *= k; }
    this.mark.classList.toggle('out', out); this.mark.style.transform = `translate(${(x * 50 + 50).toFixed(2)}vw, ${(50 - y * 50).toFixed(2)}vh)`; this.mark.children[1].style.transform = `rotate(${(Math.atan2(x * cam.aspect, y) * 57.2958).toFixed(0)}deg)`;
    const d = `${v.distanceTo(cam.position).toFixed(0)} m`; if (d !== this.far) this.mark.lastChild.textContent = this.far = d;
  }
  /** A bar with a name and a number, low in the middle: how far something that takes time has got. */
  gauge(m) { const e = this.meter; e.classList.toggle('on', !!m); if (!m) return; const [a, b, i] = e.children; if (a.textContent !== m.label) a.textContent = m.label; if (b.textContent !== m.text) b.textContent = m.text; const w = `scaleX(${Math.max(0, Math.min(1, m.p)).toFixed(3)})`; if (w !== this.wide) i.firstChild.style.transform = this.wide = w; }
  draw(n) {
    const ticked = this.list.items.filter((i) => i.done).length; if (ticked > (this.ticked ?? 0) && n === this.drawn) this.interaction.audio?.play('done'); this.ticked = ticked; this.drawn = n;
    const items = this.list.items.slice(-KEEP); this.el.replaceChildren(); const add = (tag, text, cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; this.el.append(e); };
    add('h4', `Chapter ${n}`); for (const i of items) add('p', i.text, i.done ? 'done' : 'now'); add('small', 'Q  show a clue');
  }
}
