// What the player can change on the pause screen, remembered between visits.
// The story, the camera and the mouse all read this one object, so a change takes effect at once.
export const DEFAULTS = { speed: 1, invert: false, fov: 72, shake: 1, flicker: true, guided: true, pressOnce: false, quality: 'auto' };
const LIMITS = { speed: [0.25, 3], fov: [60, 100], shake: [0, 1] }, QUALITY = ['auto', 'low', 'medium', 'high', 'ultra'];

/** Only known settings with sensible values; anything else falls back to the default. */
export function clean(o) {
  const out = { ...DEFAULTS };
  for (const k in DEFAULTS) {
    const v = o?.[k]; if (typeof v !== typeof DEFAULTS[k]) continue;
    if (LIMITS[k]) { if (Number.isFinite(v)) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v)); } else if (k !== 'quality' || QUALITY.includes(v)) out[k] = v;
  }
  return out;
}
export const load = (store = globalThis.localStorage) => { try { return clean(JSON.parse(store.getItem('settings'))); } catch { return { ...DEFAULTS }; } };
export const save = (s, store = globalThis.localStorage) => { try { store.setItem('settings', JSON.stringify(clean(s))); } catch { /* private window: not remembered */ } };

/** The form on the pause screen. onChange(key) runs after each change. */
export function settingsForm(settings, onChange) {
  const form = document.createElement('form'); form.className = 'mixer settings';
  const row = (k, name, input, read, show) => {
    const l = document.createElement('label'), out = document.createElement('output'), say = () => { out.textContent = show ? show(settings[k]) : ''; };
    input.addEventListener(input.type === 'range' ? 'input' : 'change', () => { settings[k] = read(input); say(); save(settings); onChange(k); }); say(); l.append(name, input, out); form.append(l);
  };
  const range = (k, name, step, show) => row(k, name, Object.assign(document.createElement('input'), { type: 'range', min: LIMITS[k][0], max: LIMITS[k][1], step, value: settings[k] }), (i) => +i.value, show);
  const tick = (k, name) => row(k, name, Object.assign(document.createElement('input'), { type: 'checkbox', checked: settings[k] }), (i) => i.checked);
  range('speed', 'Mouse speed', 0.05, (v) => `${v.toFixed(2)}×`); range('fov', 'Field of view', 1, (v) => `${v}°`); range('shake', 'Camera shake', 0.05, (v) => (v ? `${Math.round(v * 100)}%` : 'Off'));
  tick('invert', 'Invert up and down'); tick('flicker', 'Flickering lights'); tick('guided', 'Camera turns by itself in story moments'); tick('pressOnce', 'Press E once instead of holding');
  const pick = document.createElement('select'); for (const q of QUALITY) pick.append(new Option(q[0].toUpperCase() + q.slice(1), q, false, q === settings.quality)); row('quality', 'Picture quality', pick, (i) => i.value);
  form.addEventListener('click', (e) => e.stopPropagation()); form.addEventListener('submit', (e) => e.preventDefault());
  return form;
}
