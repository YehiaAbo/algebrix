// Matrices on the stage: 0 clears the aimed entry, + − . / typed on a row do that to the row, Shift +
// ↑ ↓ swaps rows, and e pivots, reduces, or finds the determinant, inverse or solution one row
// operation at a time. The rules are in engine/matrix.ts; this is which key plays which.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Mat, Node, find, relOf, MATS, matrixLetters, isMatrix, isVector, symbols, key, walk, num, fn, pow, sym, mat, eq as mkEq, cloneFresh } from '../engine/ast';
import { parseExpr } from '../engine/parse';
import { toText } from '../engine/print';
import { checked, isErr, solvedFor, Checked, CheckedResult } from '../engine/moves';
import { simplify, newHints } from '../engine/simplify';
import * as MX from '../engine/matrix';
import { field } from './mathfield';
import { mathLabel } from './mathlabel';
import { SMOOTH } from '../render/stage';
import { ms } from './prefs';
import { UNITS, VECTORS, unitsAmong } from '../engine/letters';
import { vectorLetters } from '../engine/vectors';
import { areCases } from './sheet';
import { $, escapeHtml, whatHtml, Tech } from './shared';
import type { App } from './app';

const has = (e: Node, p: (n: Node) => boolean) => { let f = false; walk(e, n => { if (!f && p(n)) f = true; }); return f; };
const lone = (n: Node): Eq => mkEq(n, num(0), 'expr');

/** the aimed row (or entry) of a matrix, where row operations go; null anywhere else */
export function matrixSpot(this: App): (MX.Spot & { i: number }) | null {
  if (!MATS.on || !this.eq || !this.sel || this.sel === 'eq') return null;
  const at = MX.matAt(this.eq, this.sel);
  return at && at.i !== null ? (at as MX.Spot & { i: number }) : null;
}

/** letters that stand for a matrix you typed (A = [1 2; 3 4]): their products keep their order */
export function syncMatrices(this: App) {
  const named: [string, Node][] = [];
  if (MATS.on) for (let i = 0; i < this.slots.length; i++) {
    const e = this.eqOf(i);
    if (relOf(e) !== '=') continue;
    for (const [a, b] of [[e.lhs, e.rhs], [e.rhs, e.lhs]]) if (a.k === 'sym' && b.k === 'mat' && b.rows[0].items.length > 1) named.push([a.name, b]);
  }
  matrixLetters(named);
  // u = ⟨1, 2, 0⟩ makes a vector of u wherever it stands; and 𝐢, 𝐣, 𝐤 are the unit vectors: 𝐢 × 𝐣 is 𝐤
  const lines = this.slots.map((_, i) => this.eqOf(i)), vectors = vectorLetters(lines);
  if (String([...vectors]) !== String([...VECTORS.size])) VECTORS.size = vectors;
  const units = unitsAmong(lines.flatMap(e => symbols(e)));
  if ([...units].join() !== [...UNITS.names].join()) UNITS.names = units;
}

/** a key that means something of its own inside a matrix: true when it was used */
export function matrixKey(this: App, e: KeyboardEvent): boolean {
  if (!MATS.on || !this.eq) return false;
  const at = this.matrixSpot();
  if (e.key === '0') {
    if (!at && !MX.matAt(this.eq, this.sel)) return false;
    this.apply(checked(this.eq, MX.clearEntry(this.eq, this.sel)), 1.15);
    return true;
  }
  if (!at) return false;
  if (e.shiftKey && /^(ArrowUp|ArrowDown|K|J)$/.test(e.key)) {
    const r = MX.swapRow(this.eq, this.sel, e.key === 'ArrowUp' || e.key === 'K' ? -1 : 1);
    if (!r) return false;
    this.apply(checked(this.eq, r), 0.9);
    return true;
  }
  if (e.key === 'm') { this.refuse('Inside a matrix, 0 clears an entry, + and − add another row, and Shift + ↑ ↓ swaps rows.'); return true; }
  return false;
}

/* ---------- + − . / on a row ---------- */

/** what the row box starts with: what clears the aimed entry when the key fits it, ÷ the entry itself */
export function rowPrefill(this: App, op: string): string {
  const at = this.matrixSpot();
  if (!at) return '';
  if (op === '+' || op === '-') { const t = MX.clearingText(this.eq, this.sel); return t[0] === op ? t.slice(1) : ''; }
  const row = at.M.rows[at.i], x = at.j === null ? row.items.find(n => !MX.isZero(n)) : row.items[at.j];
  return op === '/' && x && !MX.isZero(x) && toText(x) !== '1' ? toText(x, true) : '';
}

export function rowResult(this: App): CheckedResult {
  const v = field('op-input').value.trim(), at = this.matrixSpot();
  if (!at) return { error: 'Aim at a row of the matrix first.' };
  const op = ({ '−': '-', '×': '*', '·': '*', '÷': '/' } as Record<string, string>)[v[0]] ?? v[0], body = v.slice(1).trim();
  if (!'+-*/'.includes(op)) return { error: 'Start with + or − and a row (− 3R1), or × ÷ a number.' };
  if (!body) return { error: '' };
  let arg: Node;
  try { arg = parseExpr(MX.rowText(body)); } catch (err) { return { error: (err as Error).message }; }
  return checked(this.eq, MX.typedRowOp(this.eq, this.sel, op, arg));
}

export function onRowType(this: App) {
  const at = this.matrixSpot(), r = this.rowResult(), empty = field('op-input').value.trim().length <= 1;
  $('op-sym').replaceChildren(mathLabel(isErr(r) ? `to ${at ? MX.rowName(at.i) : 'the row'}` : r.label, 14));
  $('op').classList.toggle('bad', isErr(r) && !empty);
  $('op-note').textContent = isErr(r) ? (empty ? 'like 3R1, or 1/2 R3' : r.error) : r.conditions?.length ? `needs ${r.conditions.join(', ')}` : 'Enter to apply';
  this.peek = isErr(r) ? null : r.eq;
  this.renderMain({ quick: true });
}

export function commitRow(this: App) {
  const r = this.rowResult();
  if (isErr(r)) { this.refuse(r.error || 'Type a row to add, like 3R1.'); return; }
  this.closeOp();
  this.apply(r, 1.05);
}

/* ---------- e ---------- */

/** slower than algebra: a row of numbers changing takes longer to read than one letter moving */
const rowsPlay = (app: App, steps: Checked[] | { error: string }, done?: () => void): true => {
  if ('error' in steps) app.refuse(steps.error); else { app.select(null, true); app.play(steps, done, 760); }
  return true;
};

/** e with a matrix here: true when it had something to do (or said why not) */
export function solveMatrix(this: App): boolean {
  if (!MATS.on || !has(this.eq, n => n.k === 'mat' || (n.k === 'sym' && isMatrix(n)))) return false;
  const e = this.eq, at = this.matrixSpot(), S = MX.system(e);
  const path = this.sel && this.sel !== 'eq' ? find(e, this.sel) : null;
  // on an entry: a pivot there (1 on it, 0 above and below)
  if (at && at.j !== null && !has(e, n => n.k === 'fn' && n.name === 'det')) {
    const r = MX.pivotHere(e, this.sel);
    if ('error' in r) { this.refuse(r.error); return true; }
    this.play(r, undefined, 760);
    return true;
  }
  // A x = b: beside its column, reduced, and read off
  if (S) {
    const a = checked(e, MX.augment(e));
    if (!isErr(a)) { const r = MX.reduceAll(a.eq); return rowsPlay(this, 'error' in r ? [a] : [a, ...r]); }
  }
  const only = e.lhs, rel = relOf(e);
  if (rel === 'expr' && only.k === 'mat') return rowsPlay(this, MX.reduceAll(e, path?.k === 'mat' ? path.id : null));
  if (rel === 'expr' && only.k === 'pow' && only.exp.k !== 'sym' && only.base.k === 'mat' && toText(only.exp) === '−1') return rowsPlay(this, MX.inverseSteps(e));
  if (rel === 'expr' && has(e, n => n.k === 'fn' && n.name === 'det' && n.arg.k === 'mat') && !(only.k === 'fn' && only.name === 'det' && only.arg.k === 'mat' && only.arg.rows.length < 3)) {
    const r = MX.detSteps(e, this.sel);
    if (!('error' in r)) return rowsPlay(this, r, () => { const t = this.tidied(); if (t) this.apply(t, 1.15); });
  }
  // everything else is worked out: products, sums, a 2 by 2 determinant, then what is left is solved
  const t = this.tidied();
  if (t) {
    this.select(null, true);
    this.apply(t, 1.15);
    if (rel === '=' && symbols(this.eq).length && !has(this.eq, n => isMatrix(n) || isVector(n))) this.later(700, () => this.solveKey());
    return true;
  }
  if (rel === '=' && !has(e, n => isMatrix(n))) return false;
  if (rel === '=' && isMatrix(e.lhs) && isMatrix(e.rhs) && e.lhs.k === 'mat' && e.rhs.k === 'mat') return false;
  this.refuse(rel === 'expr' ? 'This is as worked out as it gets.' : 'Nothing left to work out here. m on a matrix takes it across as its inverse.');
  return true;
}

/** both sides worked out, when that changes something */
export function tidied(this: App): Checked | null {
  const h = newHints(), e = this.eq;
  const next = { ...e, lhs: simplify(e.lhs, h), rhs: relOf(e) === 'expr' ? e.rhs : simplify(e.rhs, h) } as Eq;
  if (key(next) === key(e)) return null;
  const r = checked(e, { eq: next, label: 'work it out', hints: h, factor: () => 1, select: null });
  return isErr(r) ? null : r;
}

/* ---------- the bar, and the tags beside the rows ---------- */

export function matrixHints(this: App): string | null {
  const at = this.matrixSpot();
  if (!at) return null;
  const e = this.eq, x = at.j === null ? null : at.M.rows[at.i].items[at.j], parts: string[] = [];
  const hint = (keys: string, text: string) => parts.push(`<span class="hint">${keys} <span class="ml">${escapeHtml(text)}</span></span>`);
  parts.push(whatHtml(x ? toText(x) : MX.rowName(at.i)));
  const zero = x ? MX.clearEntry(e, this.sel) : null;
  if (zero && !isErr(zero)) hint('<kbd>0</kbd>', `make it 0: ${zero.label}`);
  if (x && !MX.isZero(x)) hint('<kbd>e</kbd>', 'pivot on it');
  hint('<kbd>-</kbd><kbd>=</kbd>', 'add rows'); hint('<kbd>.</kbd><kbd>/</kbd>', 'scale the row');
  if (at.M.rows.length > 1) hint('<kbd class="wide">⇧↑</kbd><kbd class="wide">⇧↓</kbd>', 'swap rows');
  if (!x) hint('<kbd>→</kbd>', 'into the row');
  parts.push('<span class="hint"><kbd>Tab</kbd> forms</span><span class="hint"><kbd>C</kbd> inverse, eigenvalues…</span>');
  if (this.at) parts.push('<span class="hint"><kbd>u</kbd> undo</span>');
  return parts.join('');
}

/** what a row operation did, written beside each row it changed, the way it is on paper */
export function besideRows(this: App, notes: [string, string][]) {
  const all = this.stage.box('eq'), W = $('stage').clientWidth;
  $('stage').querySelectorAll('.bubble').forEach(x => x.remove());
  if (!all) return;
  for (const [i, [id, text]] of notes.entries()) {
    const r = this.stage.box(id);
    if (!r) continue;
    const b = document.createElement('div');
    b.className = 'bubble beside';
    b.append(mathLabel(text, 14));
    b.style.left = `${all.x + all.w + 14}px`;
    b.style.top = `${r.y + r.h / 2}px`;
    $('stage').append(b);
    b.animate([{ opacity: 0, transform: 'translate(-8px, -50%)' }, { opacity: 1, transform: 'translate(0, -50%)' }], { duration: ms(200), delay: ms(60 * i), easing: SMOOTH, fill: 'both' });
    // no room on the right: over the matrix instead, never on it
    requestAnimationFrame(() => { if (all.x + all.w + 14 + b.offsetWidth > W - 8) { b.style.left = `${Math.max(8, Math.min(W - b.offsetWidth - 8, all.x + all.w / 2 - b.offsetWidth / 2))}px`; b.style.top = `${all.y - 16 - 24 * (notes.length - 1 - i)}px`; } });
    setTimeout(() => { b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(260), fill: 'forwards' }).onfinish = () => b.remove(); }, ms(1500));
  }
}

/** R₁, R₂, … faint beside the matrix you are in, so a row operation can name its rows */
export function renderRowTags(this: App) {
  const host = $('rowtags');
  const at = this.mode === 'solve' || this.mode === 'op' ? this.matrixSpot() : null;
  const boxes = at && at.M.rows.length > 1 ? at.M.rows.map(r => this.stage.box(r.id)) : [];
  const M = at ? this.stage.box(at.M.id) : null;
  // a factor in front of the matrix is not written over
  const front = M && this.stage.layout?.glyphs.some(g => g.x + this.stage.ox + g.w > M.x - 34 && g.x + this.stage.ox + g.w < M.x && g.y + this.stage.oy > M.y - 4);
  host.classList.toggle('on', !!M && boxes.length > 0 && !front);
  if (!M || !boxes.length) return;
  const S = this.stage.layout?.glyphs[0]?.s ?? 48;
  while (host.childElementCount < boxes.length) host.append(document.createElement('span'));
  while (host.childElementCount > boxes.length) host.lastElementChild!.remove();
  boxes.forEach((b, i) => {
    const el = host.children[i] as HTMLElement;
    if (el.textContent !== MX.rowName(i)) el.textContent = MX.rowName(i);
    el.classList.toggle('at', i === at!.i);
    el.style.fontSize = `${Math.max(11, S * 0.3)}px`;
    el.style.transform = b ? `translate(${M.x - 0.22 * S}px, ${b.y + b.h / 2}px) translate(-100%, -50%)` : '';
  });
}

/* ---------- the Matrices section of C ---------- */

export function matrixTechniques(this: App, put: (group: string, t: Omit<Tech, 'group'>) => void) {
  if (!MATS.on) return;
  const e = this.eq, at = MX.matAt(e, this.sel), S = MX.system(e), G = 'Matrices';
  const A = at?.M ?? null;
  if (S) put(G, { lead: true, key: 'm', label: 'as an augmented matrix', ok: true, move: checked(e, MX.augment(e)), run: () => this.apply(checked(this.eq, MX.augment(this.eq)), 1.1) });
  if (!A) {
    // on λ = 3, back to the matrix it came from
    const l = eigenvalueSaid(e), on = l && this.slots.map((_, i) => squareOf(this.eqOf(i))).find(M => M && !('error' in MX.eigenSystem(M, l)));
    if (l && on) eigenTile(this, put, on, l);
    return;
  }
  const n = A.rows.length, m = A.rows[0].items.length, square = n === m && !A.bar, W = () => cloneFresh(A) as Mat;
  const make = (key: string, label: string, node: () => Node, why: string, lead = false) => put(G, { lead, key, label, ok: true, makes: () => lone(node()), run: () => this.addWork(lone(node()), why) });
  const step = MX.reduceStep(e, this.sel);
  put(G, { lead: !square, key: 'r', label: 'reduce it', shortcut: true, ok: !isErr(step), move: isErr(step) ? undefined : last(MX.reduceAll(e, this.sel)), why: isErr(step) ? step.error : undefined, run: () => { this.solveReduce(); } });
  if (!isErr(step)) put(G, { key: 's', label: step.label, ok: true, move: checked(e, step), run: () => this.apply(checked(this.eq, MX.reduceStep(this.eq, this.sel)), 1.05) });
  if (square && n > 1) {
    make('d', 'determinant', () => fn('det', W()), 'determinant', true);
    make('i', 'inverse', () => pow(W(), num(-1)), 'inverse');
    put(G, { key: 'v', label: 'eigenvalues', ok: true, makes: () => MX.characteristic(A), run: () => this.addWork(MX.characteristic(A), 'equation its eigenvalues solve') });
    // an eigenvalue you have found and not used yet, else one you type
    const have = new Set(this.slots.map((_, i) => key(this.slots[i].steps[0].eq))), values = this.slots.map((_, i) => eigenvalueSaid(this.eqOf(i))).filter((l): l is Node => !!l && !('error' in MX.eigenSystem(A, l))), found = values.find(l => !have.has(key(MX.eigenSystem(A, l) as Eq)));
    const D = MX.diagonalised(A, this.slots.flatMap((s, i) => { const l = values.find(l => key(MX.eigenSystem(A, l) as Eq) === key(s.steps[0].eq)); return l ? MX.eigenvectorsSaid(this.eqOf(i)).map(v => ({ l, v })) : []; }));
    if (D) put(G, { lead: true, key: 'p', label: 'A = P D P⁻¹', ok: true, makes: () => D, run: () => this.addWork(D, 'matrix as its eigenvectors, its eigenvalues, and back', true) });
    if (found) eigenTile(this, put, A, found);
    else put(G, { key: 'w', label: 'eigenvectors for λ =', ok: true, run: () => {}, ask: { prompt: 'λ =', hint: 'an eigenvalue', run: text => this.eigenvectors(A, text) } });
  }
  if (!A.bar) {
    make('t', 'transpose', () => pow(W(), sym('T')), 'transpose');
    make('n', 'null space', () => mat(A.rows.map(r => [...r.items.map(x => cloneFresh(x)), num(0)]), { bar: m }), 'system A x = 0');
  }
  put(G, { key: 'k', label: 'rank', ok: true, run: () => this.sayRank(A) });
}

/** where a run of steps ends */
const last = (steps: Checked[] | { error: string }) => ('error' in steps ? undefined : steps[steps.length - 1]);

export function solveReduce(this: App) { rowsPlay(this, MX.reduceAll(this.eq, this.sel)); }

/** how many independent rows it has, and what that leaves free */
export function sayRank(this: App, A: Mat) {
  const r = MX.rankOf(A.bar ? mat(A.rows.map(q => q.items.slice(0, A.bar))) : A), m = A.bar ?? A.rows[0].items.length, free = m - r;
  this.say(`Rank ${r}: ${r} of its ${A.rows.length} rows are independent${free ? `, which leaves ${free} free ${free === 1 ? 'letter' : 'letters'} in A x = 0` : ', and A x = 0 only at 0'}.`);
}

/** (A − λI) v = 0 for one eigenvalue, ready to reduce */
export function eigenvectors(this: App, A: Mat, text: string) {
  let l: Node;
  try { l = parseExpr(text.replace(/^\s*(λ|lambda)\s*=/, '')); } catch (err) { this.refuse((err as Error).message); return; }
  const s = MX.eigenSystem(A, l);
  if ('error' in s) { this.refuse(s.error); return; }
  this.addWork(s, `system ${MX.lessI(l) === 'A' ? 'A' : `(${MX.lessI(l)})`}v = 0; its solutions are the eigenvectors`);
}
/** λ = 3 on a line by itself: the 3 */
const eigenvalueSaid = (e: Eq): Node | null => { const v = solvedFor(e), side = v && (e.lhs.k === 'sym' && e.lhs.name === v ? e.rhs : e.lhs); return v === 'λ' && side && !symbols(side).length ? side : null; };
const squareOf = (e: Eq): Mat | null => (relOf(e) === 'expr' && e.lhs.k === 'mat' && !e.lhs.bar && e.lhs.rows.length === e.lhs.rows[0].items.length ? e.lhs : null);
const eigenTile = (app: App, put: (group: string, t: Omit<Tech, 'group'>) => void, A: Mat, l: Node) => put('Matrices', { lead: true, key: 'w', label: `eigenvectors for λ = ${toText(l)}`, ok: true, makes: () => MX.eigenSystem(A, l), run: () => app.eigenvectors(A, toText(l)) });

/** equations in the same letters, all linear, as one augmented matrix; e then solves them together */
export function systemAsMatrix(this: App): { eq: Eq; from: number[] } | null {
  const from = this.slots.map((_, i) => i).filter(i => relOf(this.eqOf(i)) === '=' && !this.slots[i].focus && !has(this.eqOf(i), n => isMatrix(n) || isVector(n)));
  if (from.length < 2 || !from.includes(this.cur)) return null;
  const mine = symbols(this.eq), kin = from.filter(i => i === this.cur || (!areCases(this, this.cur, i) && symbols(this.eqOf(i)).some(v => mine.includes(v))));
  if (kin.length < 2) return null;
  const r = MX.asMatrix(kin.map(i => this.eqOf(i)));
  return 'error' in r ? null : { eq: r.eq, from: kin };
}
