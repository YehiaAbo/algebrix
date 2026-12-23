// Settings (,): one row per choice. ↑ ↓ pick a row, ← → change it, Enter runs an action.
import { prefs, setPref, Prefs } from './prefs';
import { SOUND_PACKS, LOOKS } from '../packs';
import { sound } from './sound';

interface Option { v: unknown; name: string; blurb?: string }
interface Row { key?: keyof Prefs; label: string; options?: Option[]; range?: { min: number; max: number; step: number; show: (v: number) => string; blurb: string }; action?: { name: string; run: () => void } }

const $ = (id: string) => document.getElementById(id)!;

/** the accent colours: the theme's own first, then presets; the last swatch takes any colour */
const ACCENTS: Option[] = [
  { v: '', name: 'Theme', blurb: 'Blue in light, ember in dark.' },
  { v: '#d97757', name: 'Ember' }, { v: '#2d5be3', name: 'Blue' }, { v: '#7c5cff', name: 'Violet' }, { v: '#14958a', name: 'Teal' },
  { v: '#3f9a4a', name: 'Green' }, { v: '#c98a12', name: 'Amber' }, { v: '#d6453d', name: 'Red' }, { v: '#d4508f', name: 'Pink' },
];

export class Settings {
  private row = 0;
  private rows: Row[];

  constructor(actions: { tour: () => void }) {
    this.rows = [
      { key: 'theme', label: 'Theme', options: [{ v: 'system', name: 'System' }, { v: 'dark', name: 'Dark' }, { v: 'light', name: 'Light' }] },
      { key: 'accent', label: 'Accent', options: ACCENTS },
      { key: 'look', label: 'Look', options: LOOKS.map(l => ({ v: l.id, name: l.name, blurb: l.blurb })) },
      { key: 'graphAt', label: 'Graph', options: [{ v: 'right', name: 'Under the page' }, { v: 'below', name: 'Below', blurb: 'Under the work, with a wide sheet. Shift+G cycles. Drag the gaps between panels to resize.' }, { v: 'float', name: 'Floating', blurb: 'A window you move and stretch anywhere: drag its top bar, pull its edges.' }, { v: 'hidden', name: 'Hidden' }] },
      { key: 'size', label: 'Math size', options: [{ v: 0.85, name: 'Small' }, { v: 1, name: 'Normal' }, { v: 1.15, name: 'Large' }, { v: 1.3, name: 'Huge' }] },
      { key: 'tempo', label: 'Speed', range: { min: 0.5, max: 3, step: 0.25, show: v => `${v}×`, blurb: 'How fast every move animates. z jumps to flash speed and back.' } },
      { key: 'sounds', label: 'Sounds', options: SOUND_PACKS.map(p => ({ v: p.id, name: p.name, blurb: p.blurb })) },
      { key: 'volume', label: 'Volume', options: [{ v: 0.3, name: 'Low' }, { v: 0.55, name: 'Medium' }, { v: 0.8, name: 'Normal' }, { v: 1, name: 'Loud' }] },
      { key: 'muted', label: 'Sound', options: [{ v: false, name: 'On' }, { v: true, name: 'Off' }] },
      { key: 'motion', label: 'Writing motion', options: [{ v: true, name: 'On', blurb: 'On the page, words slide as lines reflow, the caret glides and a typed symbol rises into place.' }, { v: false, name: 'Off', blurb: 'The page changes at once as you type.' }] },
      { key: 'hints', label: 'Key hints', options: [{ v: true, name: 'Show' }, { v: false, name: 'Hide', blurb: 'The bottom bar keeps only messages.' }] },
      { label: 'Tours', action: { name: 'Pick a tour', run: () => { this.close(); actions.tour(); } } },
    ];
    $('settings').addEventListener('mousedown', e => { if (e.target === $('settings')) this.close(); });
    $('settings-close').addEventListener('click', () => this.close());
  }

  get isOpen() { return !$('settings').hidden; }
  /** the settings by name, for Ctrl K */
  names() { return this.rows.map(r => r.label); }
  open(row = this.row) { this.row = row; $('settings').hidden = false; this.render(); sound.labels(); }
  close() { $('settings').hidden = true; }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  private render() {
    const list = $('settings-rows');
    list.replaceChildren();
    this.rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'set-row' + (i === this.row ? ' focus' : '');
      row.addEventListener('mouseenter', () => { this.row = i; this.mark(); });
      const label = document.createElement('div');
      label.className = 'set-label';
      label.textContent = r.label;
      const opts = document.createElement('div');
      opts.className = 'set-opts';
      if (r.options) {
        const cur = prefs[r.key!];
        for (const o of r.options) {
          const b = document.createElement('button');
          b.className = 'set-opt' + (o.v === cur ? ' on' : '');
          b.textContent = o.name;
          if (r.key === 'accent' && o.v) { b.className = 'set-swatch' + (o.v === cur ? ' on' : ''); b.textContent = ''; b.title = o.name; b.setAttribute('aria-label', o.name); b.style.setProperty('--c', o.v as string); }
          b.addEventListener('click', () => { this.row = i; this.set(r, o); });
          opts.append(b);
        }
        if (r.key === 'accent') {
          // any colour: the last swatch opens the colour picker
          const own = !r.options.some(o => o.v === cur);
          const lab = document.createElement('label');
          lab.className = 'set-swatch own' + (own ? ' on' : '');
          lab.title = 'Your own colour';
          if (own) lab.style.setProperty('--c', String(cur));
          const pick = document.createElement('input');
          pick.type = 'color'; pick.value = own ? String(cur) : '#d97757'; pick.tabIndex = -1; pick.setAttribute('aria-label', 'Your own colour');
          pick.addEventListener('input', () => { this.row = i; setPref('accent', pick.value); lab.style.setProperty('--c', pick.value); lab.classList.add('on'); opts.querySelectorAll('.set-swatch:not(.own), .set-opt').forEach(x => x.classList.remove('on')); });
          pick.addEventListener('change', () => { sound.tick(1); this.render(); });
          lab.append(pick);
          opts.append(lab);
        }
        const now = r.options.find(o => o.v === cur);
        if (now?.blurb) { const p = document.createElement('div'); p.className = 'set-blurb'; p.textContent = now.blurb; opts.append(p); }
      } else if (r.range) {
        const R = r.range, cur = Number(prefs[r.key!]);
        const input = document.createElement('input');
        input.type = 'range'; input.min = String(R.min); input.max = String(R.max); input.step = String(R.step); input.value = String(cur);
        input.className = 'set-range'; input.tabIndex = -1;
        const val = document.createElement('span');
        val.className = 'set-val'; val.textContent = R.show(cur);
        input.addEventListener('input', () => { this.row = i; setPref(r.key!, Number(input.value) as never); val.textContent = R.show(Number(input.value)); sound.tick(1); });
        const p = document.createElement('div'); p.className = 'set-blurb'; p.textContent = R.blurb;
        opts.append(input, val, p);
      } else if (r.action) {
        const b = document.createElement('button');
        b.className = 'set-opt';
        b.textContent = r.action.name;
        b.addEventListener('click', r.action.run);
        opts.append(b);
      }
      row.append(label, opts);
      list.append(row);
    });
  }

  private mark() { [...$('settings-rows').children].forEach((c, k) => c.classList.toggle('focus', k === this.row)); }

  private hearing: number[] = [];
  /** a sound pack chosen: a few moves in a row, and the end of a problem */
  private hear() {
    this.hearing.forEach(clearTimeout);
    this.hearing = [0, 140, 270, 380].map((t, k) => window.setTimeout(() => sound.move(1 + 0.04 * k), t));
    this.hearing.push(window.setTimeout(() => sound.solved(), 640));
  }

  private set(r: Row, o: Option) {
    setPref(r.key!, o.v as never);
    if (r.key === 'sounds') this.hear();
    else if (r.key === 'volume') sound.move(1);
    else sound.tick(1);
    this.render();
  }

  key(e: KeyboardEvent) {
    e.preventDefault();
    const r = this.rows[this.row];
    switch (e.key) {
      case 'Escape': case ',': return this.close();
      case 'ArrowDown': case 'j': this.row = (this.row + 1) % this.rows.length; sound.tick(0); return this.mark();
      case 'ArrowUp': case 'k': this.row = (this.row + this.rows.length - 1) % this.rows.length; sound.tick(0); return this.mark();
      case 'ArrowLeft': case 'ArrowRight': case 'h': case 'l': {
        const d = e.key === 'ArrowLeft' || e.key === 'h' ? -1 : 1;
        if (r.range) {
          const v = Math.max(r.range.min, Math.min(r.range.max, Number(prefs[r.key!]) + d * r.range.step));
          if (v !== prefs[r.key!]) { setPref(r.key!, v as never); sound.tick(1); this.render(); }
          return;
        }
        if (!r.options) return;
        const at = r.options.findIndex(o => o.v === prefs[r.key!]);
        const next = r.options[Math.max(0, Math.min(r.options.length - 1, at + d))];
        if (next.v !== prefs[r.key!]) this.set(r, next);
        return;
      }
      case 'Enter': case ' ': return r.action?.run();
    }
  }
}
