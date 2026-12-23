// You write the part you know, and the rest of it is worked out: (x + 3)² for x² + 6x + 2 is 7 too much,
// (x − 1) for x³ − 1 is still to be times x² + x + 1, V/T for a gas is nR/P. It is what comes after
// "so this is …, plus something" on paper. In an integral the rest is the integral of what is left, so
// writing x eˣ for ∫ x eˣ dx is by parts. The part is yours; the rest is only arithmetic, and it is
// said only when it goes on from what is there: x² + 6x from x is no "+ x² + 5x", which takes the x
// back again. A form with ? in it is filled in at the same time (holes.ts). Pure.
import { Eq, Node, add, isMatrix, isVector, mul, relOf, sym, symbols, walk } from './ast';
import { Filled, fillHoles, settled } from './holes';
import { FilledLine, fillLine } from './holeline';
import { toLatex } from './latex';
import { parseExpr } from './parse';
import { toText } from './print';

/** the rest as it goes on the end of what is written (LaTeX), and the whole filled in */
export interface Rest<F> { tail: string; /** what was asked for, in full: (x + 3)^2 + ? */ text: string; filled: F }

const OPEN = /[+\-−*·]\s*$/, REL = /[=<>≤≥]/;
/** ends in a ? of its own, which is the rest already: (x + ?)² + ? */
const HAS = /(?:^|[+\-−=<>≤≥])\s*\?\s*$/;
const parts = (n: Node): Node[] => (n.k === 'add' ? n.terms.flatMap(parts) : n.k === 'neg' ? parts(n.arg) : n.k === 'frac' && n.den.k === 'num' && n.num.k === 'add' ? parts(n.num) : [n]);
/** written in brackets of its own, so that something can stand beside it: (x − 1) */
function bracketed(t: string): boolean {
  if (!/^\(.*\)$/.test(t)) return false;
  let d = 0;
  return [...t].every((c, i) => { if (c === '(') d++; if (c === ')') d--; return d > 0 || i === t.length - 1; });
}
const long = (n: Node) => toText(n).replace(/\s/g, '').length;
const numberOnly = (n: Node) => symbols(n).length === 0;

/** a term without its number and sign: 5x and −x are both x's, 3 and −7 both plain numbers */
function kind(t: Node): string {
  if (t.k === 'neg') return kind(t.arg);
  if (t.k === 'num') return '1';
  if (t.k === 'mul') { const fs = t.factors.filter(f => f.k !== 'num').map(kind).filter(k => k !== '1'); return fs.length ? fs.sort().join('·') : '1'; }
  if (t.k === 'frac') { const top = kind(t.num), under = kind(t.den); return under === '1' ? top : `${top}/${under}`; }
  if (t.k === 'int') return `∫${kind(t.arg)}`;
  return toText(t);
}
const below = (n: Node): Node[] => { const out: Node[] = []; walk(n, m => { if (m.k === 'frac') out.push(m.den); }); return out; };

/** does it go on from what is written, or take some of it back? */
function goesOn(target: Node, typed: Node, rest: Node, how: '+' | '·'): boolean {
  if (rest.k === 'num' && (how === '·' ? rest.v === 1 : rest.v === 0)) return false;
  if (how === '+') {
    if (numberOnly(target) && parts(rest).length === 1) return true;
    const mine = new Set(parts(typed).map(kind));
    if (rest.k === 'int' || (rest.k === 'neg' && rest.arg.k === 'int')) {
      // (what is left of the integral has nothing left of the whole one)
      const inside = rest.k === 'int' ? rest.arg : (rest.arg as Node & { k: 'int' }).arg;
      return target.k === 'int' && !(parts(inside).length > parts(target.arg).length) && !(parts(target.arg).length === 1 && parts(inside).some(t => kind(t) === kind(target.arg)));
    }
    return !parts(rest).some(t => mine.has(kind(t)) || kind(t) === kind(target));
  }
  if (toText(typed) === '1' || toText(typed) === '−1') return false;
  // times something with letters under it only where there were some: x²·(x + 6)/x is no way to say x² + 6x
  const under = (n: Node) => below(n).filter(d => !numberOnly(d)), own = under(target);
  const waves = /sin|cos|tan/.test(toText(target));
  if (under(rest).length && !own.length && !(waves && under(rest).every(d => /^(?:sin|cos)\([^()]*\)$/.test(toText(d))) && long(rest) < long(target) + 3)) return false;
  if (own.length && long(rest) >= long(target)) return false;
  return !(below(rest).some(numberOnly) && !below(target).some(numberOnly) && !below(typed).some(numberOnly));
}

/** what a value looks like after what is written: − 7, + 2/(x − 1), (x² + x + 1) */
function tailOf(value: Node, how: '' | '+' | '·', before = ''): string {
  if (how === '') return value.k === 'add' && /[-−*·]\s*$/.test(before) ? `\\left(${toLatex(value)}\\right)` : toLatex(value);
  const { is } = settled(how === '+' ? add([sym('x'), sym('⟦?⟧')]) : mul([sym('x'), sym('⟦?⟧')]), ['⟦?⟧'], [value]);
  return toLatex(is).replace(/^x\s*/, '').replace(/^([+-]) /, '$1').trim();
}

/** nothing in it but letters the line doesn't have */
const onlyNew = (n: Node, here: string[]): boolean => { let any = false; walk(n, m => { any ||= m.k === 'num' || (m.k === 'sym' && here.includes(m.name)) || m.k === 'fn' || m.k === 'call'; }); return !any; };

/** what is written so far for a piece, and what makes it equal; null when there is nothing worth saying */
export function restOf(target: Node, text: string, here = symbols(target)): Rest<Filled> | null {
  const at = (text.match(/\?/g) ?? []).length, open = OPEN.test(text), whole = open ? text.replace(OPEN, '') : text;
  if (!whole.trim() || HAS.test(text) || isMatrix(target) || isVector(target)) return null;
  let sum: boolean;
  // (a new letter alone says nothing yet: it may be the d of d/dx)
  try { if (!at && onlyNew(parseExpr(whole), here)) return null; const n = parseExpr(whole.replace(/\?/g, 'x')); sum = (n.k === 'add' || n.k === 'neg') && !bracketed(whole.trim()); } catch { return null; }
  const tries: ['' | '+' | '·', string][] = open ? [['', `${text} ?`]] : [['+', `${text} + ?`], ...(sum ? [] : [['·', `(${text})*(?)`]] as ['·', string][])];
  const got = tries.flatMap(([how, form]) => {
    const r = fillHoles(target, form, here);
    if ('error' in r) return [];
    const value = r.values[at], typed = settledTyped(whole, r, at), on = how || (/[+\-−]\s*$/.test(text) ? '+' : '·');
    if (!typed) return [];
    return goesOn(target, typed, value, on as '+' | '·') ? [{ how, form, r, value }] : [];
  }).sort((a, b) => long(a.value) - long(b.value))[0];
  return got ? { tail: tailOf(got.value, got.how, text), text: got.form, filled: got.r } : null;
}
/** what is written, with its own ? filled in */
function settledTyped(text: string, r: { values: Node[]; names: (string | null)[] }, at: number): Node | null {
  let i = 0;
  const own = Array.from({ length: at }, (_, k) => `⟦${k}⟧`), letters = r.names.map((n, k) => [n, r.values[k]] as const).filter(([n]) => n);
  try {
    const marks = [...'HKLMQRSTUVWABGFJOXYZ'].filter(l => !text.includes(l)).slice(0, own.length);
    const n = parseExpr(text.replace(/\?/g, () => `(${marks[i++]})`));
    return settled(n, [...marks, ...letters.map(([l]) => l!)], [...r.values.slice(0, at), ...letters.map(([, v]) => v)]).is;
  } catch { return null; }
}

/** the same for a whole line: its other side, or what the right side still needs */
export function restOfLine(e: Eq, text: string): Rest<FilledLine> | null {
  const at = (text.match(/\?/g) ?? []).length, rel = relOf(e);
  if (!text.trim() || rel === 'expr' || HAS.test(text)) return null;
  const turned: Record<string, string> = { '<': '>', '>': '<', '≤': '≥', '≥': '≤' };
  const said = REL.exec(text);
  const forms: ['=' | '' | '+', string, string][] = !said ? (OPEN.test(text) ? [] : [rel, ...(turned[rel] ? [turned[rel]] : [])].map(r => ['=', `${text} ${r} ?`, r]))
    : /[=<>≤≥]\s*$/.test(text) || OPEN.test(text) ? [['', `${text} ?`, '']] : [['+', `${text} + ?`, '']];
  for (const [how, form, r] of forms) {
    const f = fillLine(e, form);
    if ('error' in f) continue;
    const value = f.values[at], [l, right] = said ? text.split(REL) : [text, ''], typed = settledTyped(said && right.trim() && how ? right : l, f, at);
    if (!typed || !goesOn(e.lhs, typed, value, '+')) continue;
    return { tail: how === '=' ? `${toLatex(sym(r)).trim()}${toLatex(value)}` : tailOf(value, how, text), text: form, filled: f };
  }
  return null;
}
