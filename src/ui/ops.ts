// Both sides: type an operator, watch it live, Enter applies it.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, find, findPath } from '../engine/ast';
import { toText } from '../engine/print';
import { applyBothChecked, isErr, CheckedResult, checked } from '../engine/moves';
import { areCases } from './sheet';
import { wrapBoth, Wrap, fnTemplate, applyFn } from '../engine/wrap';
import { parseExpr } from '../engine/parse';
import { absOf, coefOf } from '../engine/terms';
import { $, OP_SHOW } from './shared';
import type { App } from './app';
import { field } from './mathfield';

/** What you most likely want to apply, given what is aimed: the thing that cancels it. */
export function prefill(this: App, op: string): string {
  const n = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
  // ^ undoes the root that is aimed, or the one a side is
  if (op === '^') {
    const rootOf = (r: Node) => r.k === 'sqrt' ? '2' : r.k === 'pow' && r.exp.k === 'frac' && r.exp.num.k === 'num' && r.exp.num.v === 1 && r.exp.den.k === 'num' ? String(r.exp.den.v) : '';
    const e = this.eq;
    return (n && rootOf(n)) || (e.k === 'eq' ? rootOf(e.lhs) || rootOf(e.rhs) : '');
  }
  if (!n) return '';
  const path = findPath(this.eq, n.id)!;
  const side = path[1];
  const txt = (m: Node) => toText(m, true);
  if (op === '+' || op === '-') return txt(absOf(n));
  if (op === '/') {
    if (n === side && n.k === 'mul') { const c = coefOf(n); return c ? txt(absOf(c)) : txt(n.factors[0]); }
    return txt(n);
  }
  if (op === '*') {
    if (side.k === 'frac' && (n === side || n === side.den)) return txt(side.den);
    return txt(n);
  }
  // ^ undoes the root that is aimed (or the one that a side is)
  return '';
}

export function openOp(this: App, op: string) {
  this.opKind = op !== '^' && this.matrixSpot() ? 'row' : 'both';
  this.closeHub(false);
  this.setMode('op');
  const box = $('op');
  const input = field('op-input');
  const fill = this.opKind === 'row' ? this.rowPrefill(op) : this.prefill(op);
  input.value = op === '*' ? '*' + fill : op + fill;
  box.hidden = false;
  this.place(box);
  input.focus();
  // the value after + − × ÷ ^ is chosen, so typing replaces it
  const l = input.latex(), m = /^(?:\\div|\\cdot|[-+]|\^\{)\s*/.exec(l);
  if (m) input.selectRange(m[0].length, l.length - (m[0].startsWith('^') ? 1 : 0));
  this.onOpType();
  this.renderHints();
}

export function opResult(this: App): CheckedResult { return this.bothTyped(this.eq, field('op-input').value.trim()); }

/** what was typed to both sides, done to this line */
export function bothTyped(this: App, eq: Eq, v: string): CheckedResult {
  if (v.length <= 1) return { error: 'Type what to apply, like 7 or 3x.' };
  const w = wrapOf(v);
  if (w) return 'error' in w ? w : checked(eq, wrapBoth(eq, w.f, w.arg));
  // any function of each side, typed with _ (or □) where the side goes: = e^_, = _^2 + 1, = I(_)
  const body = v.replace(/^[=+]\s*/, '');
  if (/[_□]/.test(body)) { const F = fnTemplate(body); return 'error' in F ? F : checked(eq, applyFn(eq, F)); }
  const j = Number(/#\s*(\d)/.exec(v)?.[1] ?? 0) - 1;
  if (j >= 0 && areCases(this, this.cur, j)) return { error: `Equation ${j + 1} is another case of the same split: one or the other holds, not both.` };
  return applyBothChecked(eq, v, this.slots.map((_, j) => this.eqOf(j)));
}

const WORDS: Record<string, Wrap> = { sqrt: 'sqrt', '√': 'sqrt', cbrt: 'cbrt', '∛': 'cbrt', ln: 'ln', log: 'log', exp: 'exp', 'e^': 'exp', sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', '1/': 'recip', flip: 'recip' };

/** = ^2, = sqrt, = ln: a power or a function on both sides, typed the way the + − × ÷ ones are */
function wrapOf(v: string): { f: Wrap; arg?: ReturnType<typeof parseExpr> } | { error: string } | null {
  const t = v.replace(/^[+]\s*(?=[\^a-z√∛]|1\/$)/, '').replace(/\s+/g, '');
  const pw = /^(?:\^|\*\*)(.+)$/.exec(t);
  if (pw) {
    let arg;
    try { arg = parseExpr(pw[1]); } catch (e) { return { error: (e as Error).message }; }
    const k = arg.k === 'num' ? arg.v : arg.k === 'frac' && arg.num.k === 'num' && arg.num.v === 1 && arg.den.k === 'num' ? 1 / arg.den.v : NaN;
    return k === 2 ? { f: 'square' } : k === 3 ? { f: 'cube' } : k === 1 / 2 ? { f: 'sqrt' } : k === 1 / 3 ? { f: 'cbrt' } : { f: 'power', arg };
  }
  return WORDS[t] ? { f: WORDS[t] } : null;
}

export function onOpType(this: App) {
  $('op-note').classList.remove('made');
  if (this.opKind === 'row') return this.onRowType();
  if (this.opKind !== 'both') return this.onNameType();
  const r = this.opResult();
  const v = field('op-input').value.trim();
  const op = ({ '−': '-', '×': '*', '·': '*', '÷': '/' } as Record<string, string>)[v[0]] ?? v[0];
  $('op-sym').textContent = !isErr(r) && wrapOf(v) ? r.label : OP_SHOW[op] ? `${OP_SHOW[op]} both sides` : 'both sides';
  $('op').classList.toggle('bad', isErr(r) && v.length > 1);
  $('op-note').textContent = isErr(r) ? (v.length > 1 ? r.error : 'start with + − × ÷, or ^2, sqrt, ln') : r.conditions?.length ? `needs ${r.conditions.join(', ')}` : 'Enter to apply';
  this.peek = isErr(r) ? null : r.eq;
  this.renderMain({ quick: true });
}

export function closeOp(this: App) {
  $('op').hidden = true;
  $('op').classList.remove('naming', 'bad');
  this.giveBackRoom();
  this.opKind = 'both';
  field('op-input').blur();
  const had = !!this.peek;
  this.peek = null;
  this.setMode('solve');
  if (had) this.renderMain({ quick: true });
  this.renderHints();
}
