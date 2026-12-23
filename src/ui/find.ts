// Ctrl K: type what you want to do and take it from the list. Every move Tab, C and the letters have for
// what is aimed (played on the stage as you go through them), every key, setting, tour and page action.
// Each row shows its own keys, so the next time you don't need it. The matching is ui/menu/search.ts.
import { Eq, Node, find, key } from '../engine/ast';
import { applyMove, checked, isErr, MoveResult } from '../engine/moves';
import { nextSign, shiftSideways, shiftVertical } from '../engine/levels';
import { moveAny, wrapBoth } from '../engine/wrap';
import { parseEquation } from '../engine/parse';
import type { App } from './app';
import { WRAPS } from './fntabs';
import type { Playable } from './hub';
import type { Way } from './push';
import { cardMath, mathLabel } from './mathlabel';
import { ranked, score } from './menu/search';
import { $, MOVE_KEYS } from './shared';
import { sound } from './sound';
import { TOURS } from './tour';

interface Entry {
  name: string;
  /** the keys that do it, as pressed: ['Tab', 'f'] */
  keys: string[];
  words?: string;
  ok?: boolean;
  /** what kind of thing it is, when it isn't a move */
  kind?: string;
  makes?: Node | null;
  move?: Playable | null;
  take: () => void;
}

/** what one key does with nothing to preview: [key, name, other words] */
const KEYS: [string, string, string?][] = [
  ['e', 'solve it', 'work it all out'], ['=', 'add to both sides', 'plus'], ['-', 'subtract from both sides', 'minus take away'], ['.', 'multiply both sides', 'times'], ['/', 'divide both sides'], ['^', 'raise both sides to a power', 'square'],
  ['b', 'name the aimed piece', 'let u substitution letter'], ['p', 'put in a value', 'plug in evaluate at'], ['q', 'keep it in this form', 'leave it as it is'],
  ['n', 'new equation', 'add another system'], ['i', 'type over this equation', 'edit change'], ['?', 'write it another way', 'rewrite as in place form fill in unknown the rest what is missing'], ['Delete', 'remove this equation', 'delete'], [' ', 'aim with letters', 'select pick'], ['a', 'aim at all of it', 'select whole'],
  ['u', 'undo'], ['r', 'redo'], ['P', 'play the steps back', 'replay watch'], ['R', 'put every equation back at its start', 'reset restart'], ['v', 'see the whole tree', 'steps history'],
  ['y', 'put your steps on the page', 'copy write'], ['Y', 'add a curve, a point or a value to the graph', 'plot draw function'], ['V', 'walk on the graph', 'trace curve point keys stand slope tangent move'], ['G', 'move the graph', 'dock float hide show'], ['[', 'graph: zoom out'], [']', 'graph: zoom in'],
  ['w', 'your work', 'workspaces files'], [',', 'settings', 'preferences options'], ['t', 'dark or light', 'theme mode'], ['M', 'sound on or off'], ['z', 'flash speed on or off'], ['g', 'tours', 'learn tutorial'], ['F1', 'manual', 'every key help'],
];
/** techniques that need something else on the stage: found by name, they say what: [name, keys, what it needs] */
const ELSEWHERE: [string, string[], string][] = [
  ['simplify', ['s'], 'something in the line to work out'], ['move across', ['m'], 'a term you have aimed at'],
  ['factored', ['Tab', 'f'], 'a sum with a common factor, or a polynomial that factors'], ['completed square', ['Tab', 'h'], 'a quadratic'], ['quadratic formula', ['Tab', 'g'], 'a quadratic equation'],
  ['one fraction', ['Tab'], 'fractions added together'], ['partial fractions', ['Tab'], 'a fraction of polynomials whose bottom factors'], ['times the conjugate', ['C', 'j'], 'a root in a fraction or a limit'],
  ["L'Hôpital", ['C', 'l'], 'a limit that gives 0/0 or ∞/∞'], ['by parts', ['C', 'b'], 'an integral where a part gets simpler: x eˣ, ln x'], ['u-substitution', ['C', 'u'], 'an integral with the slope of a piece of it beside that piece'], ['two integrals as one double integral', ['C', 'p'], 'two integrals with ends, multiplied'],
  ['derivative', ['C', 'd'], 'an expression or a function of x'], ['antiderivative', ['C', 'i'], 'an expression or a function of x'], ['definite integral (area)', ['C', 'a'], 'a function of x'],
  ['Taylor polynomial', ['C', 't'], 'a function of x'], ['ratio test', ['C', 'r'], 'a Σ to infinity'], ['known sum', ['C', 'k'], 'a Σ whose value is known'], ['write the sum out', ['C', 'x'], 'a Σ or a ∏'],
  ['separate the variables', ['C', 's'], 'an equation with y′ in it'], ['integrating factor', ['C', 'f'], 'an equation like y′ + P y = Q'], ['gradient ∇', ['C', 'n'], 'a function of several letters'], ['curl and divergence', ['C'], 'a vector field'],
  ['the other order of ∫∫', ['C', 'y'], 'a double integral'], ['polar', ['C', 'p'], 'a double integral over something round'], ['velocity', ['C', 'd'], 'a path, like ⟨cos t, sin t⟩'], ['arc length', ['C', 'a'], 'a path, like ⟨cos t, sin t⟩'], ['curvature', ['C', 'k'], 'a path, like ⟨t, t²⟩'],
  ['angle between two vectors', ['C', 'a'], 'a vector, like ⟨3, 4⟩'], ['projection', ['C', 'p'], 'a vector, like ⟨3, 4⟩'], ['cross product', ['C', 'x'], 'a vector, like ⟨1, 2, 3⟩'], ['work along a path (line integral)', ['C', 'a'], 'a field, like ⟨−y, x⟩'], ['integral over a curve C', ['C', 'p'], 'a line like the one int_C F . dr types'], ['potential', ['C', 'p'], 'a field, like ⟨2xy, x²⟩'],
  ['reduce it (rref)', ['C', 'r'], 'a matrix'], ['determinant', ['C', 'd'], 'a square matrix'], ['inverse', ['C', 'i'], 'a square matrix'], ['eigenvalues', ['C', 'v'], 'a square matrix'], ['transpose', ['C', 't'], 'a matrix'], ['null space', ['C', 'n'], 'a matrix'],
  ['eliminate a letter', ['Tab', 'k'], 'two equations that share a letter'], ['compare coefficients', ['Tab', 'e'], 'an identity with unknown coefficients'],
];
const PUSHES: [Way, string][] = [['lift', '⇧↑'], ['drop', '⇧↓'], ['slideL', '⇧←'], ['slideR', '⇧→']];
/** what the sign ⇧↑ goes on with is called */
const SIGN_WORDS: Record<string, string> = { deriv: 'derivative differentiate', int: 'integral integrate', lim: 'limit', at: 'bounds ends', grad: 'gradient' };
const KEY_NAME: Record<string, string> = { ' ': 'Space', '-': '−', Delete: 'Del' };

export class Finder {
  private all: Entry[] = [];
  private shown: Entry[] = [];
  private at = 0;
  private query = '';

  constructor(private app: App) {}

  open() {
    const a = this.app;
    if (a.mode === 'find') return this.box?.focus();
    a.closeModes();
    a.flush();
    document.querySelectorAll('#stage .bubble').forEach(b => b.remove());
    a.setMode('find');
    this.query = '';
    this.all = this.entries();
    this.draw();
    a.renderHints();
    sound.labels();
  }

  /** shut it; back: the equation goes back to how it was before a preview */
  close(back = true) {
    const a = this.app;
    $('forms').hidden = true;
    a.setMode('solve');
    if (back) a.playStep(null);
    a.peek = null;
    a.giveBackRoom();
    a.renderHints();
  }

  private get box() { return document.getElementById('find-box') as HTMLInputElement | null; }

  /** everything it can find here, what applies to the aimed piece first */
  private entries(): Entry[] {
    const a = this.app, out: Entry[] = [];
    const press = (k: string) => () => a.key(new KeyboardEvent('keydown', { key: k }));
    if (a.slots.length) {
      for (const m of MOVE_KEYS) {
        const r: MoveResult = m.name === 'any' ? moveAny(a.eq, a.sel) : applyMove(m.name, a.eq, a.sel);
        if (!isErr(r)) out.push({ name: r.label || m.verb, words: m.verb, keys: [m.key], makes: shownPart(r), move: r, take: press(m.key) });
      }
      // Shift + an arrow, said as what it does here: power rule, one ∫ for each term
      for (const [way, k] of PUSHES) {
        const r = way === 'lift' || way === 'drop' ? shiftVertical(a.eq, a.sel, way === 'lift' ? -1 : 1) : shiftSideways(a.eq, a.sel, way === 'slideL' ? -1 : 1);
        if (!isErr(r) && r.label !== 'reorder') out.push({ name: r.label, words: `push${way === 'lift' ? ` rule next step open ${SIGN_WORDS[nextSign(a.eq)?.k ?? ''] ?? ''}` : ''}`, keys: [k], makes: shownPart(r), move: r, take: () => a.push(way) });
      }
      for (const calc of [false, true]) {
        for (const c of a.menuEntries(calc)) {
          // Tab's "sides swapped" is x, and a card may stand in two tabs: one row for one result
          if (c.move ? out.some(o => o.move && key(o.move.eq) === key(c.move!.eq)) : out.some(o => o.name === c.name && o.keys[1] === c.key)) continue;
          // (a card that only opens more cards is no move yet)
          out.push({ ...c, ...(c.name.startsWith('the moves of ') ? { kind: 'more cards' } : {}), keys: c.key ? [calc ? 'C' : 'Tab', c.key] : [calc ? 'C' : 'Tab'] });
        }
      }
    }
    for (const w of WRAPS) out.push({ name: `${w.label} of both sides`, words: w.show, keys: ['f', w.key], ...this.wrapped(w), take: () => { a.openPal(true); a.palKey(new KeyboardEvent('keydown', { key: w.key })); } });
    for (const [k, name, words] of KEYS) out.push({ name, words, keys: [KEY_NAME[k] ?? k], take: press(k) });
    a.slots.forEach((_, j) => { if (j !== a.cur) out.push({ name: `go to equation ${j + 1}`, words: 'switch', keys: [String(j + 1)], makes: a.eqOf(j), take: () => a.switchTo(j) }); });
    const page = a.pagePort.page.menus();
    for (const menu of ['File', 'View']) for (const it of page[menu]) if (it !== 'sep') out.push({ name: it.label, words: 'page document', keys: [], kind: `page, ${menu}`, take: it.run });
    if (a.graph.flat) out.push({ name: 'put the graph on the page', words: 'figure picture plot pgfplots tikz latex export', keys: ['V', 'y'], take: () => a.graphToPaper() });
    a.settings.names().forEach((name, row) => out.push({ name, keys: [','], kind: 'setting', take: () => a.settings.open(row) }));
    for (const t of TOURS) out.push({ name: t.name, words: t.blurb, keys: ['g'], kind: 'tour', take: () => a.tour.start(t.id) });
    // not when the menus have it here already, by this name or by its key (eliminate y with x + y = 5)
    const here = out.filter(o => o.ok !== false && !o.kind).map(o => ({ name: o.name.toLowerCase(), words: o.words, keys: o.keys.join() }));
    for (const [name, keys, needs] of ELSEWHERE) if (!here.some(h => h.name.startsWith(name.toLowerCase()) || (h.keys === keys.join() && (h.name.split(' ')[0] === name.split(' ')[0].toLowerCase() || score(name, h.name, h.words) > 0)))) out.push({ name, keys, ok: false, kind: `needs ${needs}`, take: () => a.say(`${name[0].toUpperCase()}${name.slice(1)} needs ${needs}.`) });
    return out;
  }

  /** what a function on both sides makes, when it needs no number */
  private wrapped(w: (typeof WRAPS)[number]): Pick<Entry, 'move' | 'makes'> {
    const a = this.app, r = w.ask || !a.slots.length ? null : checked(a.eq, wrapBoth(a.eq, w.f));
    return r && !isErr(r) ? { move: r, makes: r.eq } : {};
  }

  /** an equation typed here goes on the stage */
  private typed(): Entry[] {
    const text = this.query.trim();
    if (!/[=<>≤≥^/∫]|\d/.test(text)) return [];
    let eq: Eq;
    try { eq = parseEquation(text, true); } catch { return []; }
    return [{ name: 'work on it as a new equation', keys: ['n'], makes: eq, take: () => { this.app.writing = 'new'; this.app.commit(text); } }];
  }

  private draw() {
    const host = $('forms');
    host.className = 'forms hub find';
    host.innerHTML = '<input id="find-box" type="text" spellcheck="false" autocomplete="off" aria-label="Find anything" placeholder="What do you want to do?"><div class="fd-list" role="listbox"></div>';
    host.hidden = false;
    const box = this.box!;
    box.addEventListener('input', () => { this.query = box.value; this.list(); });
    // the stage's own mouse handling must not take the click that puts the caret in the box
    box.addEventListener('mousedown', e => e.stopPropagation());
    this.list();
    this.app.place(host);
    box.focus();
  }

  private list() {
    this.shown = [...ranked(this.query, this.all), ...this.typed()].slice(0, 40);
    this.at = 0;
    const list = $('forms').querySelector<HTMLElement>('.fd-list')!;
    list.replaceChildren(...this.shown.map((en, i) => this.row(en, i)));
    if (!this.shown.length) list.innerHTML = '<p class="fd-none">Nothing by that name. Try another word, or type an equation.</p>';
    list.scrollTop = 0;
    // the row it found is the one you are on: the equation shows it, as it does when you browse to one
    this.app.playStep(this.query.trim() ? this.shown[0]?.move ?? null : null);
    this.mark();
  }

  private row(en: Entry, i: number): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `fd-row${en.ok === false ? ' off' : ''}`;
    b.setAttribute('role', 'option');
    const name = document.createElement('span');
    name.className = 'fd-name';
    name.append(mathLabel(en.name, 12.5));
    const end = document.createElement('span');
    end.className = 'fd-end';
    if (en.makes) end.append(cardMath(en.makes, 14, 170, 26));
    else if (en.kind) end.textContent = en.kind;
    const keys = document.createElement('span');
    keys.className = 'fd-keys';
    keys.innerHTML = en.keys.map(k => `<kbd>${k}</kbd>`).join('');
    b.append(name, end, keys);
    b.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); this.at = i; this.take(); });
    return b;
  }

  private mark() {
    $('forms').querySelectorAll('.fd-row').forEach((r, i) => { r.classList.toggle('on', i === this.at); if (i === this.at) r.scrollIntoView({ block: 'nearest' }); });
  }

  /** the row picked: what it does is played on the stage, as Tab does */
  private go(d: number) {
    if (!this.shown.length) return;
    this.at = (this.at + d + this.shown.length) % this.shown.length;
    sound.tick(1);
    this.mark();
    this.app.playStep(this.shown[this.at].move ?? null);
  }

  private take() {
    const en = this.shown[this.at];
    if (!en) return;
    this.close(false);
    en.take();
    // it names its keys once taken, so the next time is faster
    if (en.ok !== false && en.keys.length && !this.app.message) this.app.say(`Next time: ${en.keys.join(', then ')}.`);
  }

  key(e: KeyboardEvent) {
    const k = e.key;
    if (k === 'Escape' || ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'k')) { e.preventDefault(); return this.close(); }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Tab') { e.preventDefault(); return this.go(k === 'ArrowUp' || e.shiftKey ? -1 : 1); }
    if (k === 'Enter') { e.preventDefault(); return this.take(); }
    this.box?.focus();
  }
}

/** the part of the equation a move changed, for its row; the whole line when it changed all of it */
function shownPart(r: { eq: Eq; select?: string | null }): Node {
  return (r.select && r.select !== 'eq' && find(r.eq, r.select)) || r.eq;
}
