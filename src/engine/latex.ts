// LaTeX in and out: the format the typing boxes speak (the live math editor reads and writes
// LaTeX) and the one the work can be exported in.
//
// toLatex: a tree (or an equation) as LaTeX, total over every node kind.
// latexToText: LaTeX (what the editor writes, or what people paste) as the app's text form, so
//   the one grammar of meaning stays parse.ts. An empty slot {} becomes □, a hole the live preview
//   already knows how to show.
// fromLatex: the two together, LaTeX to an equation.
// No DOM here.
import { alongIn } from './along';
import { writtenParts } from './series';
import { ungroup } from './select';
import { toText } from './print';
import { Node, Eq, crossHeld, FN_TEXT, beside, dOf, isDiff, isDiff2, isLeibniz2, dotted, setApart, logBase } from './ast';
import { isNeg, absOf } from './terms';
import { ACCENTS, GREEK, TAILS, alphabetLatex, inAlphabet, letterAt, nameParts, partialName, wordUnder } from './letters';
import { OPERATORS, parseEquation } from './parse';

const FROM_GREEK = Object.fromEntries(Object.entries(GREEK).map(([g, w]) => [w, g]));
const POWERED = ['sin', 'cos', 'tan', 'ln', 'log'];

/** a letter or a name as LaTeX: π → \pi, a_n → a_{n}, y′ → y', d²y → d^{2}y */
function name(s: string): string {
  if (s === '∞') return '\\infty';
  if (s === '∅') return '\\varnothing ';
  if (s === 'Ω') return '\\Omega ';
  if (isDiff2(s)) return `d^{2}${name(s.slice(2))}`;
  const A = alongIn(s);
  if (A) {
    const what = A.what.k === 'num' && A.what.v === 1 ? '' : A.by && (A.what.k === 'add' || isNeg(A.what)) ? paren(toLatex(A.what)) : toLatex(A.what);
    return cat(`${A.round ? '\\oint' : '\\int'}_{${name(A.on)}}`, what) + (A.by ? `${A.dot ? '\\cdot ' : '\\,'}d${name(A.by)}` : '');
  }
  if (isDiff(s)) return `d${name(s.slice(1))}`;
  const p = nameParts(s);
  if (!p) return letters(s);
  const base = letters(p.base), b = (p.delta ? '\\Delta ' : '') + (p.accent ? `\\${ACCENTS[p.accent]}{${base}}` : base);
  const under = !wordUnder(p.sub) ? name(p.sub) : /^(?:max|min|sup|inf|lim|det|ker|dim|deg|arg)$/.test(p.sub) ? `\\${p.sub}` : `\\mathrm{${p.sub}}`;
  return (p.sub ? `${b}_{${under}}` : b) + [...p.tail].map(c => TAILS[c]).join('');
}
const letters = (s: string) => [...s].map(c => (GREEK[c] ? `\\${GREEK[c]} ` : alphabetLatex(c) ?? c)).join('').trimEnd();

/** \mathbf{x_1} is \mathbf{x}_1: the alphabet is its letter's (null: \mathbb has nothing to give the text) */
const inLetters = (command: string, text: string): string | null => {
  const one = nameParts(text) && text.replace(/^(Δ?)(.)/u, (_, d: string, c: string) => d + (inAlphabet(command, c) ?? ''));
  return one && letterAt(one) ? one : /^b|bf$/.test(command) ? text : null;
};

const paren = (s: string) => `\\left(${s}\\right)`;

/** two pieces of LaTeX side by side: a command never runs into a letter after it (\int x, not \intx) */
const cat = (a: string, b: string) => a + (/\\[a-zA-Z]+$/.test(a) && /^[a-zA-Z0-9]/.test(b) ? ' ' : '') + b;

export function toLatex(n: Node): string {
  const L = toLatex;
  const wrapIf = (m: Node, w: boolean) => (w ? paren(L(m)) : L(m));
  const loose = (m: Node) => m.k === 'add' || m.k === 'neg' || isNeg(m);
  switch (n.k) {
    case 'num': return n.v < 0 ? `-${Math.abs(n.v)}` : String(n.v);
    case 'sym': return name(n.name);
    case 'eq': {
      const rel = n.rel ?? '=';
      // (a line ends at its last sign: the space after a \rangle is for a letter that isn't there)
      if (rel === 'expr') return L(n.lhs).trimEnd();
      const r = ({ '≤': '\\le', '≥': '\\ge', '≟': '=', def: '=' } as Record<string, string>)[rel] ?? rel;
      return cat(cat(L(n.lhs), r), L(n.rhs)).trimEnd();
    }
    case 'neg': return '-' + wrapIf(n.arg, loose(n.arg) || (n.arg.k === 'num' && n.arg.v < 0));
    case 'add': {
      // written out with ⋯: each written term whole (bracketed when it is a difference), then \cdots
      const w = writtenParts(n);
      if (w) {
        const tex = w.parts.map((t, i) => {
          if (t.k === 'sum' && t.dots) return (i ? '+' : '') + '\\cdots';
          if (w.grouped.has(t)) return (i ? '+' : '') + `\\left(${L(t)}\\right)`;
          return (isNeg(t) ? '-' : i === 0 ? '' : '+') + wrapIf(absOf(t), (absOf(t).k === 'add' || isNeg(absOf(t))) && isNeg(t));
        }).join('');
        // only if it reads back as the same terms (2 − √3 hides the pattern of √(k + 1) − √k): else the Σ
        let back = '';
        try { back = toText(ungroup(fromLatex(tex).lhs)); } catch { back = ''; }
        if (back === toText(ungroup(n))) return tex;
      }
      return n.terms.flatMap(t => (t.k === 'add' ? t.terms : [t])).map((t, i) => {
        const inner = absOf(t);
        const body = wrapIf(inner, (inner.k === 'add' || isNeg(inner)) && isNeg(t));
        return (isNeg(t) ? '-' : i === 0 ? '' : '+') + body;
      }).join('');
    }
    case 'mul': {
      const asTex = (dots: boolean) => {
      let out = '';
      n.factors.forEach((f, i) => {
        if (dots && f.k === 'sum' && f.dots) { out += '\\cdots '; return; }
        if (i === 0 && f.k === 'num' && Math.abs(f.v) === 1 && n.factors.length > 1 && n.factors[1].k !== 'num' && n.factors[1].k !== 'frac') { if (f.v < 0) out += '-'; return; }
        // ∫ … dx, Σ, lim with more after them: brackets, or what follows would join them
        const s = wrapIf(f, f.k === 'add' || f.k === 'cross' || (i > 0 && isNeg(f)) || setApart(f, n.factors) || (i < n.factors.length - 1 && (f.k === 'int' || f.k === 'sum' || f.k === 'lim' || f.k === 'deriv')));
        // a number after anything takes a dot (x·3, never x3, which reads as x₃); so do a number and a
        // fraction of numbers (2·10/3, never 2 10/3, two and ten thirds), and anything next to |x|
        const mixed = i > 0 && n.factors[i - 1].k === 'num' && f.k === 'frac' && f.num.k === 'num' && f.den.k === 'num';
        const dot = i > 0 && out !== '' && out !== '-' && (f.k === 'num' || mixed || dotted(n.factors[i - 1], f) || /^\d/.test(s) || /\\right\|$/.test(out) || /^\\left\|/.test(s));
        // letters run together fine in LaTeX, but a command needs a space before a letter
        const gap = i > 0 && !dot && /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(s) ? ' ' : '';
        out += (dot ? '\\cdot ' : gap) + s;
      });
      return out;
      };
      // a written-out product shows ⋯ only if it reads back as the same factors
      if (n.factors.some(f => f.k === 'sum' && f.dots)) {
        const tex = asTex(true);
        let back = '';
        try { back = toText(ungroup(fromLatex(tex).lhs)); } catch { back = ''; }
        if (back === toText(ungroup(n))) return tex;
      }
      return asTex(false);
    }
    case 'frac': {
      const lb = logBase(n);
      if (lb) return `\\log_{${L(lb.base)}}${paren(L(lb.arg))}`;
      if (isNeg(n.num) && n.num.k !== 'add') return '-' + L({ ...n, num: absOf(n.num) });
      if (isLeibniz2(n)) return `\\frac{${L(n.num)}}{${L(n.den)}}`;
      return `\\frac{${L(n.num)}}{${L(n.den)}}`;
    }
    case 'pow': {
      if (n.base.k === 'fn' && POWERED.includes(n.base.name) && n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 1)
        return `\\${n.base.name}^{${n.exp.v}}${paren(L(n.base.arg))}`;
      const atomBase = (n.base.k === 'num' && n.base.v >= 0 && Number.isInteger(n.base.v)) || (n.base.k === 'sym' && !/[⋆†]$|^[∫∮]/.test(n.base.name)) || n.base.k === 'mat' || n.base.k === 'call' || (n.base.k === 'fn' && (n.base.name === 'abs'));
      return `${wrapIf(n.base, !atomBase)}^{${L(n.exp)}}`;
    }
    case 'sqrt': return `\\sqrt{${L(n.arg)}}`;
    case 'call': return `${name(n.name)}${paren(n.arg.k === 'vec' ? n.arg.items.map(L).join(',') : L(n.arg))}`;
    case 'deriv': return n.under ? `d${paren(L(n.arg))}` : n.partial ? `\\frac{\\partial}{\\partial ${name(n.v)}}${paren(L(n.arg))}` : `\\frac{d}{d${name(n.v)}}${paren(L(n.arg))}`;
    case 'vec': return `\\left\\langle ${n.items.map(L).join(',')}\\right\\rangle `;
    case 'row': return n.items.map(L).join('&');
    case 'mat': {
      const body = n.rows.map(L).join('\\\\'), cols = n.rows[0]?.items.length ?? 1;
      return n.bar ? `\\left[\\begin{array}{${'c'.repeat(n.bar)}|${'c'.repeat(cols - n.bar)}}${body}\\end{array}\\right]` : `\\begin{bmatrix}${body}\\end{bmatrix}`;
    }
    case 'set': {
      if (n.op === '{}') return `\\left\\{${n.args.map(L).join(',')}\\right\\}`;
      if (n.op === 'ᶜ') return `${wrapIf(n.args[0], n.args[0].k !== 'sym')}^{\\mathsf{c}}`;
      const op = { '∪': '\\cup', '∩': '\\cap', '∖': '\\setminus', '△': '\\triangle' }[n.op];
      return n.args.map(a => wrapIf(a, a.k === 'set' && a.op !== '{}' && a.op !== 'ᶜ')).join(`${op} `);
    }
    case 'grad': {
      const op = n.op === 'div' ? '\\cdot ' : n.op === 'curl' ? '\\times ' : '';
      return `\\nabla ${op}${wrapIf(n.arg, !(n.arg.k === 'sym' || n.arg.k === 'call' || (!!n.op && n.arg.k === 'vec')))}`;
    }
    case 'cross': { const [a, b] = crossHeld(n); return `${wrapIf(n.a, a)}\\times ${wrapIf(n.b, b)}`; }
    case 'int': {
      const b = n.lo && n.hi ? `_{${L(n.lo)}}^{${L(n.hi)}}` : '';
      const D = dOf(n), f = beside(n);
      if (D) return (f.k === 'num' && f.v === 1 ? `\\int${b}` : cat(`\\int${b}`, wrapIf(f, loose(f)))) + `\\,${L(D)}`;
      return cat(`\\int${b}`, wrapIf(n.arg, loose(n.arg))) + `\\,d${name(n.v)}`;
    }
    case 'at': return `\\left[${L(n.arg)}\\right]_{${name(n.v)}=${L(n.lo)}}^{${L(n.hi)}}`;
    case 'sum': return `\\${n.prod ? 'prod' : 'sum'}_{${name(n.v)}=${L(n.lo)}}^{${L(n.hi)}}${wrapIf(n.arg, loose(n.arg))}`;
    case 'lim': {
      const side = n.side ? `^{${n.side}}` : '';
      const at = n.v.includes(',') && n.to.k === 'vec'
        ? `\\left(${n.v.split(',').map(name).join(',')}\\right)\\to \\left(${n.to.items.map(L).join(',')}\\right)`
        : `${name(n.v)}\\to ${L(n.to)}`;
      return `\\lim_{${at}${side}}${wrapIf(n.arg, loose(n.arg) || n.arg.k === 'lim')}`;
    }
    case 'fn': {
      if (n.name === 'fact') return `${wrapIf(n.arg, !((n.arg.k === 'num' && n.arg.v >= 0) || n.arg.k === 'sym'))}!`;
      if (n.name === 'abs' || n.name === 'card') return `\\left|${L(n.arg)}\\right|`;
      if (n.name === 'det' && n.arg.k === 'mat') return `\\begin{vmatrix}${n.arg.rows.map(L).join('\\\\')}\\end{vmatrix}`;
      if (n.name === 'tr') return `\\operatorname{tr}${n.arg.k === 'mat' ? L(n.arg) : paren(L(n.arg))}`;
      const head = FN_TEXT[n.name] ? `\\${n.name.slice(1)}^{-1}` : `\\${n.name}`;
      return `${head}${n.arg.k === 'fn' && n.arg.name === 'abs' && (n.name === 'ln' || n.name === 'log') ? L(n.arg) : paren(L(n.arg))}`;
    }
  }
}

/* ---------------- LaTeX → text ---------------- */

type Tok = { cmd: string } | { ch: string } | { group: Tok[] };

/** LaTeX as tokens: \commands, braced groups (nested), and single characters */
function lex(src: string): Tok[] {
  let i = 0;
  const read = (close: boolean): Tok[] => {
    const out: Tok[] = [];
    while (i < src.length) {
      const c = src[i];
      if (c === '}') { i++; if (close) return out; continue; }
      if (c === '{') { i++; out.push({ group: read(true) }); continue; }
      if (c === '\\') {
        const m = /^\\(?:[a-zA-Z]+|.)/.exec(src.slice(i))!;
        out.push({ cmd: m[0].slice(1) }); i += m[0].length;
        continue;
      }
      out.push({ ch: c }); i++;
    }
    return out;
  };
  return read(false);
}

const WORDS = [...OPERATORS, 'tr', 'lim'];
const ENDS_IN_WORD = new RegExp(`(?:^|[^a-zA-Z])(?:${[...OPERATORS, 'lim', 'int', 'sum', 'prod'].join('|')})$`);
const CMD_TEXT: Record<string, string> = {
  cup: '∪', union: '∪', intersect: '∩', bigcup: '∪', cap: '∩', bigcap: '∩', setminus: '∖', smallsetminus: '∖', backslash: '∖', triangle: '△', bigtriangleup: '△', emptyset: '∅', varnothing: '∅', Omega: 'Ω', complement: 'ᶜ',
  infty: '∞', to: '->', rightarrow: '->', le: '<=', leq: '<=', ge: '>=', geq: '>=', ne: '!=', neq: '!=',
  cdots: ' … ', ldots: ' … ', dots: ' … ', cdot: '*', times: '×', div: '/', partial: '∂', nabla: '∇', int: 'int', oint: '∮', iint: 'int int', iiint: 'int int int', sum: 'sum', prod: 'prod',
  langle: '⟨', rangle: '⟩', lt: '<', gt: '>', square: '□', '{': '⦃', '}': '⦄', '%': '%', '#': '#',
  prime: '′', ast: '⋆', star: '⋆', dagger: '†', '|': '|', lvert: '|', rvert: '|', vert: '|', lVert: '|', rVert: '|', Vert: '|',
  ' ': ' ', ',': ' ', ';': ' ', ':': ' ', '!': '', quad: ' ', qquad: ' ',
};

/** the body of \begin{…} from ts[from], as rows of cells, and where its \end{…} is */
function cells(ts: Tok[], from: number): { rows: Tok[][][]; end: number } | null {
  const rows: Tok[][][] = [[[]]];
  let depth = 0;
  for (let i = from; i < ts.length; i++) {
    const t = ts[i];
    if ('cmd' in t && t.cmd === 'begin') depth++;
    if ('cmd' in t && t.cmd === 'end') {
      if (!depth) {
        const last = rows[rows.length - 1];
        if (rows.length > 1 && last.length === 1 && !last[0].some(x => !('ch' in x) || x.ch.trim())) rows.pop();
        return { rows, end: i + 1 };
      }
      depth--;
    }
    if (!depth && 'cmd' in t && t.cmd === '\\') { rows.push([[]]); continue; }
    if (!depth && 'cmd' in t && t.cmd === 'hline') continue;
    const row = rows[rows.length - 1];
    if (!depth && 'ch' in t && t.ch === '&') { row.push([]); continue; }
    row[row.length - 1].push(t);
  }
  return null;
}
const MATRIX_ENVS = /^(?:[bBpvV]?matrix|smallmatrix|array)$/;

const ACCENT: Record<string, string> = { ...Object.fromEntries(Object.entries(ACCENTS).map(([mark, c]) => [c, mark])), overline: '\u0304', widehat: '\u0302', widetilde: '\u0303' };
/** \max and the like, which the parser has its own words for */
const SAID = /^(?:max|min|sup|inf|gcd|lcm|mod|bmod|arg|deg|dim|ker|sgn|floor|ceil|grad|curl)$/;
/** the text of a group: an empty one is a slot still to fill, □ */
function slot(ts: Tok[]): string {
  const s = conv(ts).trim();
  return s === '' ? '□' : s;
}

const LEIB_TOP = { test: (s: string) => /^(?:d|∂|d\^2|d\^2[a-zA-Zα-ω])$/.test(s) || isDiff(s) };
const LEIB_BOT = /^(?:d[a-zA-Zα-ω](?:\^2)?|∂ ?[a-zA-Zα-ω])$/;

function conv(ts: Tok[]): string {
  let out = '';
  // a word (sin, lim, int) or ∂ glued to a letter after it reads as one word: keep a space
  const push = (s: string) => {
    if (/[a-zA-Z]$/.test(out) && /^[a-zA-Z]/.test(s) && ENDS_IN_WORD.test(out)) out += ' ';
    out += s;
  };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    /** what comes next, past the spaces TeX skips */
    const after = (k: number) => { do k++; while (ts[k] && ('ch' in ts[k] ? /\s/.test((ts[k] as { ch: string }).ch) : 'cmd' in ts[k] && /^[,;:! ]$/.test((ts[k] as { cmd: string }).cmd))); return k; };
    const group = (k: number): Tok[] => { const g = ts[k]; return g && 'group' in g ? g.group : g ? [g] : []; };
    if ('group' in t) { push(conv(t.group)); continue; }
    if ('ch' in t) {
      // ^ and _ with their group: a power, a subscript, or the bounds of ∫ Σ lim
      if (t.ch === '^' || t.ch === '_') {
        const g = group(i + 1); i++;
        const s = slot(g);
        // A^{\mathsf{c}}, A^\complement: the complement
        if (t.ch === '^' && (s === 'ᶜ' || (g.length === 2 && 'cmd' in g[0] && g[0].cmd === 'mathsf' && s.endsWith('c')))) { push('ᶜ'); continue; }
        // ∫ with both bounds empty (as the editor writes one before any are typed) has none
        const nx = ts[i + 1];
        if (t.ch === '_' && s === '□' && /(?:∮|(?:^|[^a-zA-Z])int)$/.test(out) && nx && 'ch' in nx && nx.ch === '^' && slot(group(i + 2)) === '□') { i += 2; continue; }
        // ∫_C: no upper bound, though the editor has a slot for one
        if (t.ch === '^' && s === '□' && /(?:∮_\{(?:[^{}]|\{[^{}]*\})*\}|(?:^|[^a-zA-Z])int_\{(?:C|γ|Γ)(?:_\{?(?:\w+|□)\}?)?\})$/.test(out)) { push(' '); continue; }
        if (t.ch === '_') { push(`_{${s.replace(/\\([a-zA-Z]+)\s*/g, '$1')}}`); continue; }
        // x^\prime, x^*, A^\dagger: part of the name; 90^\circ: degrees
        if (/^[′″‴]+$/.test(s) || /^[*⋆†]$/.test(s) && /[^\s(*/+\-=]$/.test(out)) { push(s.replace('*', '⋆')); continue; }
        if (s === '\\circ') { push('°'); continue; }
        // a one-sided limit, x → 0⁺, is a ^{+} on where it goes
        if (s === '+' || s === '-') { push(s); continue; }
        // the bounds of ∫ and Σ stay braced; a power is (…) unless it is one plain thing
        const bounds = /(?:int|sum|prod|_\{[^{}]*\})$/.test(out);
        // (a number power with a digit after it, x^{2}3 or x^12, keeps its brackets: TeX's ^ takes one token)
        const digit = !!nx && 'ch' in nx && /[0-9.]/.test(nx.ch);
        push(bounds ? `^{${s}}` : /^(?:-?\d+(?:\.\d+)?|[π∞□])$/.test(s) && !digit ? `^${s}` : `^(${s})`);
        continue;
      }
      // 3!=y is 3! = y in LaTeX (≠ is \ne)
      push(t.ch === '=' && out.endsWith('!') ? ' =' : t.ch === '−' ? '-' : t.ch);
      continue;
    }
    const c = t.cmd;
    if (c === 'frac' || c === 'dfrac' || c === 'tfrac') {
      const a = slot(group(i + 1)), b = slot(group(i + 2)); i += 2;
      // Leibniz: d/dx, dy/dx, d²y/dx², ∂/∂x stay the notation they are
      if (LEIB_TOP.test(a) && LEIB_BOT.test(b)) { push(` ${a}/${b.replace(" ", "")} `); continue; }
      const slope = partialName(a, b);
      push(slope ? ` ${slope.replace(/_(.+)/, '_{$1}')} ` : `((${a})/(${b}))`);
      continue;
    }
    // \begin{bmatrix} a & b \\ c & d \end{bmatrix}: [a, b; c, d], and |…| around one is its determinant
    if (c === 'begin') {
      const g = ts[i + 1], env = g && 'group' in g ? g.group.map(x => ('ch' in x ? x.ch : '')).join('') : '';
      let from = i + 2, bar = 0;
      const spec = ts[from];
      if (env === 'array' && spec && 'group' in spec) {
        const s = spec.group.map(x => ('ch' in x ? x.ch : '')).join('').replace(/\s/g, '');
        if (s.includes('|')) bar = s.slice(0, s.indexOf('|')).length;
        from++;
      }
      const m = MATRIX_ENVS.test(env) ? cells(ts, from) : null;
      if (m) {
        const wide = Math.max(...m.rows.map(r => r.length));
        const body = `[${m.rows.map(r => Array.from({ length: wide }, (_, j) => (j ? (j === bar ? ' ¦ ' : ', ') : '') + (r[j] ? slot(r[j]) : '□')).join('')).join('; ')}${m.rows.length === 1 ? ';' : ''}]`;
        // \left[ … \right] or ( … ) around the array is its own bracket, and | … | its determinant
        const open = /[[(|]$/.exec(out)?.[0], a = ts[m.end + 1], b = ts[m.end + 2];
        const shut = open && a && 'cmd' in a && a.cmd === 'right' && b && 'ch' in b && b.ch === ({ '[': ']', '(': ')', '|': '|' } as Record<string, string>)[open];
        i = m.end;
        if (shut) { out = out.slice(0, -1); i += 2; }
        push((env === 'vmatrix' || (shut && open === '|') ? ' det' : '') + body);
        continue;
      }
    }
    if (c === 'top' || c === 'intercal') { push('T'); continue; }
    if (c === 'binom' || c === 'dbinom' || c === 'tbinom') {
      const a = slot(group(i + 1)), b = slot(group(i + 2)); i += 2;
      push(` C(${a}, ${b}) `);
      continue;
    }
    if (c === 'sqrt') {
      // \sqrt[n]{x}: an nth root
      let idx: string | null = null;
      const nx = ts[i + 1];
      if (nx && 'ch' in nx && nx.ch === '[') {
        let j = i + 2; const inside: Tok[] = [];
        while (j < ts.length && !('ch' in ts[j] && (ts[j] as { ch: string }).ch === ']')) inside.push(ts[j++]);
        idx = slot(inside); i = j;
      }
      const a = slot(group(i + 1)); i++;
      push(idx === null ? `sqrt(${a})` : idx === '3' ? `cbrt(${a})` : `(${a})^(1/(${idx}))`);
      continue;
    }
    if (c === 'left' || c === 'right' || c === 'big' || c === 'Big' || c === 'bigl' || c === 'bigr') {
      // \left( … \right): the delimiter after it is what counts
      const d = ts[i + 1];
      if (d && 'ch' in d) { push(d.ch === '.' ? '' : d.ch); i++; }
      else if (d && 'cmd' in d) { push(d.cmd === 'langle' ? '⟨' : d.cmd === 'rangle' ? '⟩' : /^(?:\||[lr]?[vV]ert)$/.test(d.cmd) ? '|' : d.cmd === '{' ? '⦃' : d.cmd === '}' ? '⦄' : ''); i++; }
      continue;
    }
    if (c === 'operatorname' || c === 'mathrm' || c === 'text' || c === 'mathit' || c === 'rm' || c === 'mathsf' || c === 'mathnormal') {
      push(conv(group(i + 1)).replace(/\s+/g, '')); i++;
      continue;
    }
    if (c === 'displaystyle' || c === 'limits' || c === 'nolimits' || c === 'textstyle') continue;
    // \Delta x is one quantity, Δx (\Delta alone, or before a bracket, a letter)
    if (c === 'Delta') {
      const j = after(i), nx = ts[j];
      if (nx && ('ch' in nx ? /[a-zA-Z]/.test(nx.ch) : 'cmd' in nx && (FROM_GREEK[nx.cmd] || ACCENT[nx.cmd]))) i = j - 1;
      push('Δ');
      continue;
    }
    // {\bf x}: all that is left of the group
    if (c === 'bf' || c === 'bfseries') { const a = conv(ts.slice(i + 1)).trim(); push(inLetters('mathbf', a)!); break; }
    if (FROM_GREEK[c]) { push(FROM_GREEK[c]); continue; }
    // \bar{x} is a letter of its own, x̄ (and \bar{x_1}, x̄_1), as are \mathbb{R} and \mathcal{L}
    if (ACCENT[c]) {
      const j = after(i), a = conv(group(j)).trim(), base = letterAt(a);
      if (base && nameParts(a.replace(/_\{(\w)\}/g, '_$1')) && !nameParts(base)!.accent) { push(base + ACCENT[c] + a.slice(base.length)); i = j; continue; }
    }
    // (bold words, a bold 0 and a bold bracket are what they are without it)
    if (/^(?:math(?:bb|cal|scr|frak|bf)|boldsymbol|bm)$/.test(c)) {
      const j = after(i), a = inLetters(c, conv(group(j)).trim());
      if (a) { push(a); i = j; continue; }
    }
    if (c === 'varphi') { push('φ'); continue; }
    if (c === 'varepsilon') { push('ε'); continue; }
    if (WORDS.includes(c)) { if (/[a-zA-Z0-9α-ωπ]$/.test(out)) out += ' '; push(c === 'arcsin' || c === 'arccos' || c === 'arctan' ? c.slice(3) + '^-1' : c === 'exp' ? 'e^' : c); continue; }
    if (c in CMD_TEXT) { if (/^[a-z∞∂∇]/.test(CMD_TEXT[c]) && /[a-zA-Z0-9α-ωπ]$/.test(out)) out += ' '; push(CMD_TEXT[c]); continue; }
    // anything else: its name, so the parser can say what it doesn't know (never its letters, as a product)
    push(SAID.test(c) ? c : `\\${c} `);
  }
  return out;
}

/** LaTeX as the app's text form (what parse.ts reads) */
export function latexToText(src: string): string {
  let t = conv(lex(src)).replace(/\s+/g, ' ').trim();
  // in an integral, a d-letter run into what is before it is a differential: xydx is xy dx, dydx dy dx
  if (/int/.test(t)) for (let k = 0; k < 3; k++) t = t.replace(/([a-zA-Z0-9α-ω)])(d[a-zA-Zα-ω])(?=$|[^a-zA-Zα-ω(_^])/g, '$1 $2');
  return t;
}

/** LaTeX to an equation (or a lone expression when allowExpr) */
export function fromLatex(src: string, allowExpr = true): Eq {
  return parseEquation(latexToText(src), allowExpr);
}
