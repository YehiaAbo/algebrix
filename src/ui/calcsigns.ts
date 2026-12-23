// C, wide open: every sign of calculus you can put over the line, the choices inside one that are yours, and the box on
// top that takes any of them typed (int_0^1, d/dt, u = x² + 1). The maths is engine/signs.ts; these are its cards and box.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, add as plus, call, cloneFresh as fresh, deriv, eq as mkEq, evaluate, find, frac, int, isDiff, mul, neg, num, relOf, sym, symbols, walk } from '../engine/ast';
import { bothSides, hasCalc, hiddenHeight, slopeOfHeight } from '../engine/calcmoves';
import { dependsOn, unknowns } from '../engine/calculus';
import { bothVar, integrateBoth } from '../engine/general';
import { Checked, isErr } from '../engine/moves';
import { parseEquation, parseExpr } from '../engine/parse';
import { Ground, Sign, Tab, cutAt, eachTerm, groundOf, limitLetter, numberOut, ownLetter, signAt, signOf, signed, signsFor, startAt, takeOut, throughLog, turned } from '../engine/signs';
import { Inside, addAndTake, insideAs, insideShapes, topAndBottom } from '../engine/inside';
import { toText } from '../engine/print';
import { taylor } from '../engine/seriesmoves';
import { listed } from './calc';
import { hands } from './calchands';
import { IDEAS, intoBox } from './toolbox';
import { cardMath, mathLabel } from './mathlabel';
import { mathField, field } from './mathfield';
import { sound } from './sound';
import { $, Tech } from './shared';
import type { App } from './app';

/** the tabs C always has */
export const SIGNS: Tab[] = ['Derivatives', 'Integrals', 'Sums', 'Products', 'Limits'];
/** the keys that work from any tab, as they always have; every other sign's key is its own tab's */
const ANYWHERE = 'dialt';

const has = (n: Node, ks: Node['k'][], prod?: boolean) => { let f = false; walk(n, m => { if (ks.includes(m.k) && (prod === undefined || m.k !== 'sum' || !!m.prod === prod)) f = true; }); return f; };
/** is the sign of this tab in the line already? Then its cards are what to do with it */
export const written = (e: Node, tab: string): boolean => (tab === 'Derivatives' ? has(e, ['deriv']) : tab === 'Integrals' ? has(e, ['int', 'at']) : tab === 'Limits' ? has(e, ['lim']) : tab === 'Sums' ? has(e, ['sum'], false) : tab === 'Products' && has(e, ['sum'], true));

/** what a sign goes over: the line; else the piece aimed at; else what is under the sign in it (1/n² of Σ 1/n²) */
export function ground(this: App): Ground | null {
  const e = this.eq, aimed = this.sel && this.sel !== 'eq' ? find(e, this.sel) : null, alone = (n: Node, v: string | null) => groundOf(mkEq(n, num(0), 'expr'), v);
  const G = groundOf(e, aimed?.k === 'sym' ? aimed.name : null) ?? (aimed && aimed.k !== 'eq' && aimed.k !== 'sym' ? alone(aimed, null) : null);
  if (G) return G;
  for (const k of ['int', 'sum', 'lim', 'deriv'] as const) { const T = signAt(e, this.sel, k), g = T && !has(T.arg, ['int', 'sum', 'lim', 'deriv']) ? alone(T.arg, T.v) : null; if (g) return g; }
  return null;
}

type Add = (group: string, t: Omit<Tech, 'group'>) => void;
/** a card for each sign over the line, on the tabs whose sign isn't in it yet (there: what to do with it) */
export function signTechniques(this: App, add: Add, there: Tech[]) {
  const G = this.ground();
  // x² + y² = 25: each letter on its own first, and then any sign goes over the rest
  if (!G && relOf(this.eq) === '=' && !hasCalc(this.eq)) {
    const vs = unknowns(this.eq);
    if (vs.length > 1 && vs.length < 5 && !vs.some(v => /[′″‴]$/.test(v) || isDiff(v))) for (const tab of SIGNS) if (!there.some(t => t.group === tab && t.ok)) for (const v of vs) add(tab, { key: v, near: true, label: `solve for ${v} first`, ok: true, run: () => this.solveFor(v) });
  }
  if (!G) return;
  const taken = (tab: string, key: string) => there.find(t => t.group === tab && t.key === key && t.ok);
  for (const s of signsFor(G)) {
    if (written(this.eq, s.tab) || (s.tab === 'Applications' && hasCalc(this.eq))) continue;
    const same = taken(s.tab, s.key);
    // d and i of an equation are of both its sides, and they are there already
    if (same && (same.label === s.label || (ANYWHERE.includes(s.key) && !(s.key === 'a' && G.vs.length > 1)))) continue;
    const card = this.signCard(s, [s.key, G.v, ''].find(k => !k || !taken(s.tab, k))!);
    // l is the line that touches it, where there is one; lim's own l is for its tab then
    if (s.key === 'l' && taken('Applications', 'l')) card.near = true;
    add(s.tab, card);
  }
  if (!written(this.eq, 'Sums') && G.vs.length === 1) {
    const poly = (text: string) => { const p = listed(text); if ('error' in p) return p; const n = p.length === 2 && p[1].k === 'num' ? p[1].v : NaN; if (!(n >= 1 && n <= 12 && Number.isInteger(n))) return { error: 'About which number, and to which power: like 0, 5.' }; const t = taylor(mkEq(G.f, num(0), 'expr'), G.v, n, p[0]); return 'error' in t ? t : t.poly; };
    add('Sums', { key: 'o', near: true, label: 'Taylor about a', ok: true, face: () => mkEq(parseExpr(`sum_{k=0}^n c_k (${G.v} - a)^k`), num(0), 'expr'), run: () => {}, ask: this.asks('about, to the power', 'like 0, 5', poly, 'Taylor polynomial') });
  }
  // the moves there are once the sign is there: a key that puts one over the line stays with that
  this.overIt((tab, t) => { if (!there.some(q => q.group === tab && q.key === t.key)) add(tab, t); }, G);
}
export function boxed(this: App, techs: Tech[]) {
  const V = { Derivatives: 'deriv', Integrals: 'int', Sums: 'sum', Products: 'sum', Limits: 'lim' } as const;
  for (const tab of Object.keys(V) as (keyof typeof V)[]) {
    const T = written(this.eq, tab) ? signAt(this.eq, this.sel, V[tab]) : null;
    intoBox(techs, tab, T?.v ?? this.ground()?.v ?? 'x', T?.k === 'int' && !!T.lo, !!T);
  }
}
export function signCard(this: App, s: Sign, key: string): Omit<Tech, 'group'> {
  const made = (text: string) => { const p = listed(text); return 'error' in p ? p : s.make(p); };
  return { key, near: !ANYWHERE.includes(s.key), lead: s.first, label: s.label, ok: true, brief: s.brief, ...(s.ask
    ? { face: () => s.shows, run: () => {}, ask: this.asks(s.ask.prompt, s.ask.hint, made, s.why) }
    : { makes: () => s.shows, run: () => this.addWork(s.shows, s.why) }) };
}

/** what is yours to do with the d/dx, Σ, ∏ or limit that is there (an ∫ has a file of its own: integralkeys.ts) */
export function ownTechniques(this: App, add: Add, e = this.eq, sel = this.sel) {
  const S = signAt(e, sel, 'sum'), L = signAt(e, sel, 'lim'), D = signAt(e, sel, 'deriv'), { step, says } = hands(this, e, sel, add);
  /** the inside written another way: by what you type, and among the ideas what a book would try */
  const inside = (tab: Tab, k: Inside, like: string) => {
    says(tab, '.', 'top and bottom ×', 'times', like, (e, s, text) => topAndBottom(e, s, k, text));
    says(tab, '+', 'add and subtract', 'add', '1', (e, s, text) => addAndTake(e, s, k, text));
    says(tab, '?', 'in your form', 'as', '? + ?/(x + 1)', (e, s, text) => insideAs(e, s, k, text));
    for (const { name } of insideShapes(e, sel, k).slice(0, 3)) step(IDEAS, '', name, (e, s) => insideShapes(e, s, k).find(q => q.name === name)?.move ?? { error: 'That is gone.' });
  };
  if (S && !S.dots) {
    const tab: Tab = S.prod ? 'Products' : 'Sums', k = S.v;
    says(tab, 'a', 'count from', `${k} from`, '0', startAt);
    says(tab, 'q', 'cut in two', `after ${k} =`, '3', (e, s, text) => cutAt(e, s, 'sum', text));
    step(tab, 'y', 'from the other end', turned, { near: true, off: true });
    inside(tab, 'sum', k);
    says(IDEAS, 'u', 'the first few out', 'how many', '3', takeOut);
  }
  if (L) {
    const x = L.v, used = [...symbols(e), ...this.lettersInUse()], u = ['u', 'w', 's', 'p'].find(c => !used.includes(c)) ?? 'q', a = evaluate(L.to, {});
    const letter = (text: string) => (e: Eq, s: string | null) => limitLetter(e, s, text, this.lettersInUse()), at = find(L.arg, sel ?? '');
    if (at && at.k !== 'sym' && dependsOn(at, x)) step('Limits', 'u', 'this piece as a letter', letter(`${u} = ${toText(at)}`), { near: true, off: true, shape: mkEq(sym(u), at) });
    else says('Limits', 'u', 'a letter for a piece', `${u} =`, `1/${x}`, (e, s, text) => letter(text)(e, s));
    step('Limits', 's', 'one for each term', (e, s) => eachTerm(e, s, 'lim'), { near: true, off: true });
    step('Limits', 'n', 'the number out', (e, s) => numberOut(e, s, 'lim'), { near: true, off: true });
    inside('Limits', 'lim', `${x} + 1`);
    // a letter that goes to 0
    if (!Number.isFinite(a) && !Number.isNaN(a)) step(IDEAS, '', `${u} = 1/${x}`, letter(`${u} = 1/${x}`));
    else if (a) step(IDEAS, '', `${u} = ${toText(plus([sym(x), neg(fresh(L.to))]))}`, letter(`${u} = ${x} - (${toText(L.to)})`));
  }
  if (D) {
    step('Derivatives', 's', 'one for each term', (e, s) => eachTerm(e, s, 'deriv'), { near: true, off: true });
    step('Derivatives', 'n', 'the number out', (e, s) => numberOut(e, s, 'deriv'), { near: true, off: true });
    step('Derivatives', 'g', 'through its log', throughLog, { near: true, off: true });
    says('Derivatives', '?', 'in your form', 'as', '? + ?/(x + 1)', (e, s, text) => insideAs(e, s, 'deriv', text));
    for (const { name } of insideShapes(e, sel, 'deriv').slice(0, 3)) step(IDEAS, '', name, (e, s) => insideShapes(e, s, 'deriv').find(q => q.name === name)?.move ?? { error: 'That is gone.' });
  }
}

/** no sign in the line yet: the moves there are once it is over it. Taking one puts the sign there first, a line of its
 *  own, and does it there */
export function overIt(this: App, add: Add, G: Ground) {
  const lay = (tab: Tab, V: Eq, why: string, of: (add: Add) => void) => of((t, card) => {
    if (t !== tab) return;
    const then = (go: (t: Tech) => void) => { this.addWork(V, why); const now = this.calcTechniques().find(q => q.group === tab && q.key === card.key); if (now?.ok) go(now); }, { ask } = card;
    add(tab, { ...card, near: true, lead: false, over: true, run: () => then(q => q.run()), ...(ask ? { ask: { ...ask, run: (text: string) => then(q => q.ask!.run(text)), ...(ask.bare ? { bare: () => then(q => q.ask!.bare?.()) } : {}) } } : {}) });
  });
  if (G.gap || G.vs.length !== 1) return;
  if (!written(this.eq, 'Integrals')) { const V = mkEq(int(G.v, fresh(G.f)), num(0), 'expr'); lay('Integrals', V, 'antiderivative', put => this.integralWork(V, null, put)); }
  if (!written(this.eq, 'Derivatives')) { const V = mkEq(deriv(G.v, fresh(G.f)), num(0), 'expr'); lay('Derivatives', V, 'derivative', put => this.ownTechniques(put, V, null)); }
}

/** your own choice, taken: a letter of yours gets an equation of its own, to put back at the end */
export function takeOwnFrom(this: App, r: { move: Checked; side?: Eq } | { error: string }) { if ('error' in r) this.refuse(r.error); else this.takeOwn(r); }
export function takeOwn(this: App, r: { move: Checked; side?: Eq }) {
  if (r.side && this.slots.length >= 9) return this.refuse('Nine equations is the limit for now.');
  if (this.apply(r.move, 1.1) && r.side) this.addDefinition(r.side, 'letter');
}

/* ---------- the box on top ---------- */

type Said = { add: Eq; why: string } | { move: Checked; side?: Eq } | { error: string };
/** what was typed in C's box, over this line */
export function calcSaid(this: App, text: string): Said {
  const e = this.eq, G = this.ground();
  if (/^\s*[a-zA-Zα-ω]\s*=/.test(text)) return ownLetter(e, this.sel, text, this.lettersInUse());
  // ∂z/∂y, dz/dy or ∂/∂y over x³ + y³ + z³ = 6xyz: z is a height over the others
  const H = hiddenHeight(e), along = H && /^(?:∂([a-zA-Z]?)\/∂|d([a-zA-Z])\/d)([a-zA-Z])$/.exec(text.replace(/partial/g, '∂').replace(/[\s()]/g, ''));
  if (along && (!(along[1] || along[2]) || (along[1] || along[2]) === H!.name)) { const r = slopeOfHeight(e, along[3]); return isErr(r) ? r : { move: r }; }
  const S = signOf(text, G?.v ?? bothVar(e, this.sel) ?? 'x');
  if ('error' in S) return S;
  // d/dx and ∫ … dx go over both sides of an equation, when that follows
  if (relOf(e) === '=' && (S.k === 'deriv' || (S.k === 'int' && !S.lo)) && S.arg.k === 'sym') {
    const r = S.k === 'deriv' ? bothSides(e, S.v) : integrateBoth(e, S.v);
    if (!isErr(r) || !G) return isErr(r) ? r : { move: r };
  }
  if (!G) return { error: this.noGround() };
  const made = signed(S, G);
  if ('error' in made) return made;
  let why = 'new line';
  walk(S, n => { if (why === 'new line') why = n.k === 'deriv' ? 'derivative' : n.k === 'int' ? 'integral' : n.k === 'lim' ? 'limit' : n.k === 'sum' ? (n.prod ? 'product' : 'sum') : why; });
  return { add: made, why };
}

/** why there is nothing here for a sign to go over */
export function noGround(this: App): string {
  const vs = symbols(this.eq);
  return vs.some(v => /[′″‴]$/.test(v) || isDiff(v)) ? 'This line says how something changes. Find it first: its own tab has the ways.' : vs.length > 1 ? 'Letters change together here. Solve for one of them first (Tab, then i), and any sign goes over the other side.' : 'There is no letter here for it to run over.';
}

/** what a book writes for the line that touches a curve, and for Newton's next guess */
const af = (n: Node, slope = false) => call(slope ? 'f′' : 'f', n);
export const tangentFace = (by: string[]) => (by.length === 1 ? mkEq(sym('y'), plus([af(sym('a')), mul([af(sym('a'), true), plus([sym(by[0]), neg(sym('a'))])])])) : mkEq(plus([sym(by[1]), neg(sym('b'))]), mul([sym('m'), plus([sym(by[0]), neg(sym('a'))])])));
export const planeFace = parseEquation('z - c = m(x - a) + n(y - b)'), volumeFace = mkEq(parseExpr('int_a^b int_c^d f dy dx'), num(0), 'expr'),
  alongFace = (field: boolean) => mkEq(parseExpr(field ? 'int_C F · dr' : 'int_C f ds'), num(0), 'expr');
export const newtonFace = (v: string) => mkEq(sym(`${v}_2`), plus([sym(`${v}_1`), neg(frac(af(sym(`${v}_1`)), af(sym(`${v}_1`), true)))]));

/** the examples beside the box, for the tab you are on: as they are written, and what a click types */
function examples(app: App, tab: string): [string, string][] {
  const v = app.ground()?.v ?? bothVar(app.eq, null) ?? 'x', T = signAt(app.eq, app.sel, 'int');
  if (tab === 'Integrals' && T) return [[`u = ${T.v}^2`, `u = ${T.v}^2`], [`${T.v} = sin(θ)`, `${T.v} = sin(θ)`]];
  const k = /^[nkijm]$/.test(v) ? v : 'k', top = k === 'n' ? 'N' : 'n';
  switch (tab) {
    case 'Integrals': return [[`int_0^1 □ d${v}`, `int_0^1 d${v}`], [`2π int_0^1 ${v} □ d${v}`, `2π int_0^1 ${v} d${v}`]];
    case 'Sums': return [[`sum_{${k}=1}^{${top}} □`, `sum_{${k}=1}^{${top}}`], [`sum_{${k}=0}^{∞} □`, `sum_{${k}=0}^{∞}`]];
    case 'Products': return [[`prod_{${k}=1}^{${top}} □`, `prod_{${k}=1}^{${top}}`], [`prod_{${k}=1}^{∞} □`, `prod_{${k}=1}^{∞}`]];
    case 'Limits': return [[`lim ${v}->0 □`, `lim ${v}->0`], [`lim ${v}->∞ □`, `lim ${v}->∞`]];
    default: return [[`d/d${v}(□)`, `d/d${v}`], ['d/dt(□)', 'd/dt']];
  }
}

/** C's box: closed, it says what goes in it, with examples as maths; open, what you type is drawn as it will be */
export function calcBox(this: App, tab: string): HTMLElement {
  const h = this.hub!, box = document.createElement('div');
  box.className = 'pal-type' + (h.typing ? '' : ' idle');
  box.innerHTML = `<span class="pal-glyph">∂</span>${h.typing ? '<span id="calc-type" aria-label="a sign to put over it"></span><span id="calc-note" class="pal-note"></span>' : `<span id="calc-idle" class="pal-ph" tabindex="0" role="textbox" aria-label="any sign over it">${signAt(this.eq, this.sel, 'int') ? 'your own u, or any sign over it' : 'put any sign over it'} <kbd>=</kbd></span><span class="pal-note hub-eg"></span>`}`;
  box.querySelector('#calc-idle')?.addEventListener('mousedown', ev => { ev.preventDefault(); this.calcType(''); });
  box.querySelector('.hub-eg')?.replaceChildren(...this.calcEgs(tab));
  return box;
}

/** beside C's box: what the card you are on writes, in full; on none, examples as maths (a click types one) */
export function calcEgs(this: App, tab: string, made?: Node | null): HTMLElement[] {
  if (made) return [cardMath(made, 15, 300, 30)];
  return examples(this, tab).flatMap(([show, typed]) => {
    let n: Node;
    try { n = / = /.test(show) ? mkEq(parseExpr(show.split(' = ')[0]), parseExpr(show.split(' = ')[1])) : parseExpr(show); } catch { return []; }
    const b = document.createElement('button');
    b.className = 'pal-eg';
    b.title = 'type it';
    b.append(cardMath(n, 14, 120, 27));
    b.addEventListener('mousedown', ev => { ev.preventDefault(); this.calcType(typed); });
    return [b];
  });
}

/** the box open, with this in it */
export function calcType(this: App, typed: string) {
  const h = this.hub!;
  h.typing = h.sticky = true;
  h.asking = undefined;
  h.typed = typed || undefined;
  h.menu = { ...h.menu, sticky: true, at: null };
  sound.tick(2);
  this.renderHub();
  this.renderHints();
}

/** once the box is on screen: its field, what each key in it does */
export function calcTypeReady(this: App) {
  const h = this.hub!;
  const input = mathField($('calc-type'), {
    placeholder: 'd/dt, int_0^1, sum, prod, lim, or u =',
    onKey: ev => {
      if (ev.key === 'Escape') { h.typing = false; this.playStep(null); this.renderHub(); this.renderHints(); return true; }
      if (ev.key !== 'Enter') return false;
      const r = this.calcSaid(input.value);
      if ('error' in r) { this.refuse(r.error); return true; }
      this.closeHub(false);
      if ('add' in r) this.addWork(r.add, r.why); else this.takeOwn(r);
      return true;
    },
  });
  input.el.addEventListener('input', () => this.calcTyped());
  const pre = h.typed;
  if (pre) { input.value = pre; h.typed = undefined; }
  this.calcTyped();
  setTimeout(() => input.focus(), 0);
}

/** what the box makes so far: drawn beside it, and played on the stage when it changes this line */
export function calcTyped(this: App) {
  const text = field('calc-type').value, note = $('calc-note'), r = text.trim() ? this.calcSaid(text) : null;
  const made = !r || 'error' in r ? null : 'add' in r ? r.add : r.move.eq;
  note.classList.toggle('bad', !!r && !made);
  if (!made) note.replaceChildren(...(r ? [mathLabel((r as { error: string }).error, 12)] : []));
  else note.replaceChildren(cardMath(relOf(made) === 'expr' ? made.lhs : made, 15, 300, 40), Object.assign(document.createElement('span'), { className: 'pal-then', textContent: 'Enter' }));
  this.playStep(r && 'move' in r ? r.move : null);
  // (the box grows with what is in it: the menu still keeps off the maths)
  this.place($('forms'));
}
