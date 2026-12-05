// The maths a person writes on the paper, as a tree of slots: one model for typing and for the set
// page (docs/specs: "Algebrix Paper: writing maths spec", one renderer). A Row is what a slot holds;
// an Atom is one thing in a row. LaTeX goes in with parse() and comes out with latex(), and
// latex(parse(s)) draws the same as s (tests/mathed.test.ts checks that with KaTeX on a corpus).
// Commands the model does not know are kept as they are, so nothing pasted is ever lost.
// Pure: no DOM.

export type Row = Atom[];
export type Atom =
  /** one token: a letter, digit, sign, or a command with no argument (\alpha, \int, \sin, \,) */
  | { k: 'sym'; t: string }
  /** scripts on the atom before it (or on nothing, as in {}^2) */
  | { k: 'scr'; sub?: Row; sup?: Row; src?: { order?: 'sup'; bare?: ('sub' | 'sup')[] }; hold?: ('sub' | 'sup')[] }
  /** \frac, \dfrac, \tfrac, \cfrac, \binom: two slots */
  | { k: 'frac'; cmd: string; a: Row; b: Row }
  | { k: 'sqrt'; n?: Row; a: Row }
  /** a command with brace arguments: \mathbb{R}, \hat{x}, \overset{a}{b}, \operatorname{grad} */
  | { k: 'cmd'; cmd: string; args: Row[] }
  /** words inside maths, kept raw: \text{ for all }, \mbox{...} */
  | { k: 'text'; cmd: string; s: string }
  /** brackets around a slot. \left( … \right) as written; plain: ( … ) or [ … ] as the source wrote
   *  them (they go back out as plain characters); fit: typed with ( on the paper, they go out plain,
   *  or with \left \right when they hold something tall; open: the right one is not typed yet */
  | { k: 'delim'; l: string; r: string; a: Row; plain?: true; fit?: true; open?: true }
  /** a bare group {…} */
  | { k: 'grp'; a: Row }
  /** \begin{pmatrix} a & b \\ c & d \end{pmatrix}, cases, aligned, array */
  | { k: 'env'; name: string; arg?: string; rows: Row[][] };

/** commands with two maths slots drawn as a fraction */
const FRACS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac', 'binom', 'dbinom', 'tbinom']);
/** commands whose arguments are words, not maths */
export const TEXTS = new Set(['text', 'textrm', 'textbf', 'textit', 'textsf', 'texttt', 'textup', 'mbox', 'hbox', 'intertext']);
/** how many brace arguments a known command takes */
const ARITY: Record<string, number> = {
  overset: 2, underset: 2, stackrel: 2, overbrace: 1, underbrace: 1, xrightarrow: 1, xleftarrow: 1,
  mathbb: 1, mathcal: 1, mathfrak: 1, mathscr: 1, mathbf: 1, mathrm: 1, mathit: 1, mathsf: 1, mathtt: 1,
  boldsymbol: 1, bm: 1, pmb: 1, operatorname: 1, 'operatorname*': 1,
  hat: 1, widehat: 1, bar: 1, overline: 1, underline: 1, tilde: 1, widetilde: 1, vec: 1, dot: 1, ddot: 1,
  dddot: 1, acute: 1, grave: 1, breve: 1, check: 1, mathring: 1,
  overrightarrow: 1, overleftarrow: 1, overleftrightarrow: 1, underrightarrow: 1,
  pmod: 1, bmod: 0, pod: 1, cancel: 1, bcancel: 1, xcancel: 1, cancelto: 2, boxed: 1, phantom: 1,
  hphantom: 1, vphantom: 1, displaystyle: 0, color: 1, textcolor: 2, tag: 1, label: 1, sideset: 2,
};

/** the tokens of a maths string: control words and symbols, single characters, with spaces dropped */
function tokens(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '%') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') {
      let j = i + 1;
      if (/[a-zA-Z]/.test(s[j] ?? '')) { while (/[a-zA-Z]/.test(s[j] ?? '')) j++; if (s[j] === '*' && /^\\(operatorname|begin|end)/.test(s.slice(i, j))) j++; }
      else j++;
      out.push(s.slice(i, j));
      i = j;
      continue;
    }
    out.push(c);
    i++;
  }
  return out;
}

/** the raw source of a brace group starting at s[i] === '{' (for \text and environment names) */
function rawGroup(s: string, i: number): [string, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

/** A parser over the raw string, so \text{…} keeps its spaces. */
class Reader {
  i = 0;
  constructor(readonly s: string) {}
  /** skip spaces and comments */
  ws() {
    for (;;) {
      while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
      if (this.s[this.i] === '%') { while (this.i < this.s.length && this.s[this.i] !== '\n') this.i++; continue; }
      return;
    }
  }
  /** the next token without taking it */
  peek(): string | undefined {
    this.ws();
    const save = this.i;
    const t = this.next();
    this.i = save;
    return t;
  }
  next(): string | undefined {
    this.ws();
    if (this.i >= this.s.length) return undefined;
    const t = tokens(this.s.slice(this.i, this.i + 64))[0];
    this.i += t.length;
    return t;
  }
}

/** LaTeX maths into a row. Never throws: what it cannot read stays as tokens. */
export function parse(src: string): Row {
  const r = new Reader(src);
  const row = readRow(r, new Set());
  // a stray } or \right at the top: keep it as a token and read on
  while (r.peek() !== undefined) { row.push({ k: 'sym', t: r.next()! }); row.push(...readRow(r, new Set())); }
  return row;
}

/** read atoms until one of the stop tokens (not taken) or the end */
function readRow(r: Reader, stop: Set<string>): Row {
  const row: Row = [];
  for (;;) {
    const t = r.peek();
    if (t === undefined || stop.has(t) || t === '}' || t === '\\right' || t === '\\end') return pair(row);
    readAtom(r, row, stop);
  }
}

/** plain brackets that match in one row become one atom, so they are edited as a pair; a bracket
 *  without its partner ([0, 1) or a lone ")") stays a token */
function pair(row: Row): Row {
  const close: Record<string, string> = { ')': '(', ']': '[', '\\}': '\\{' };
  const opens: number[] = [];
  for (let i = 0; i < row.length; i++) {
    const a = row[i];
    if (a.k !== 'sym') continue;
    if (a.t === '(' || a.t === '[' || a.t === '\\{') { opens.push(i); continue; }
    if (!close[a.t]) continue;
    let k = opens.length - 1;
    while (k >= 0 && (row[opens[k]] as { t: string }).t !== close[a.t]) k--;
    if (k < 0) continue;
    const at = opens[k];
    opens.length = k;
    const inner = row.splice(at, i - at + 1);
    row.splice(at, 0, { k: 'delim', l: close[a.t], r: a.t, a: inner.slice(1, -1), plain: true });
    i = at;
  }
  return row;
}

/** what makes typed brackets grow: a fraction, a big operator, a matrix (or brackets that grew) */
function tall(row: Row): boolean {
  return row.some(a => a.k === 'frac' || a.k === 'env' || (a.k === 'sym' && BIG_OPS.test(a.t))
    || (a.k === 'delim' && (!a.plain && (!a.fit || tall(a.a))))
    || (a.k !== 'sym' && a.k !== 'text' && a.k !== 'delim' && a.k !== 'scr' && slotsOf(a).some(r => tall(r))));
}
const BIG_OPS = /^\\(sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|bigoplus|bigotimes|bigsqcup|bigvee|bigwedge)$/;
function slotsOf(a: Atom): Row[] {
  switch (a.k) {
    case 'scr': return [a.sub ?? [], a.sup ?? []];
    case 'frac': return [a.a, a.b];
    case 'sqrt': return [a.n ?? [], a.a];
    case 'cmd': return a.args;
    case 'grp': case 'delim': return [a.a];
    case 'env': return a.rows.flat();
    default: return [];
  }
}

/** one argument: a {group}, or a single token (a command takes its own arguments) */
function readArg(r: Reader, stop: Set<string>): Row {
  const t = r.peek();
  if (t === undefined) return [];
  if (t === '{') { r.next(); const a = readRow(r, new Set()); if (r.peek() === '}') r.next(); return a; }
  const row: Row = [];
  readAtom(r, row, stop);
  return row;
}

/** an optional [..] argument */
function readOpt(r: Reader): Row | undefined {
  if (r.peek() !== '[') return undefined;
  r.next();
  const a = readRow(r, new Set([']']));
  if (r.peek() === ']') r.next();
  return a;
}

function readAtom(r: Reader, row: Row, stop: Set<string>) {
  const t = r.next()!;
  if (t === '^' || t === '_') {
    const key = t === '^' ? 'sup' : 'sub';
    const prev = row[row.length - 1];
    const braced = r.peek() === '{';
    const arg = readArg(r, stop);
    let a: Extract<Atom, { k: 'scr' }>;
    if (prev?.k === 'scr' && !prev[key]) { a = prev; a[key] = arg; }
    else { a = { k: 'scr', [key]: arg }; row.push(a); if (key === 'sup') a.src = { order: 'sup' }; }
    // how the source wrote it (x^-_\odot), so it goes back out drawn the same
    if (!braced && arg.length === 1 && arg[0].k === 'sym') (a.src ??= {}).bare = [...(a.src.bare ?? []), key];
    return;
  }
  if (t === "'" ) {
    // f' is f^{\prime}: keep it as the token people type
    row.push({ k: 'sym', t }); return;
  }
  if (t === '{') {
    const a = readRow(r, new Set());
    if (r.peek() === '}') r.next();
    row.push({ k: 'grp', a });
    return;
  }
  if (t[0] !== '\\' || t.length === 1) { row.push({ k: 'sym', t }); return; }
  const name = t.slice(1);
  if (FRACS.has(name)) { const a = readArg(r, stop); const b = readArg(r, stop); row.push({ k: 'frac', cmd: name, a, b }); return; }
  if (name === 'sqrt') { const n = readOpt(r); const a = readArg(r, stop); row.push(n ? { k: 'sqrt', n, a } : { k: 'sqrt', a }); return; }
  if (TEXTS.has(name)) {
    r.ws();
    if (r.s[r.i] === '{') { const [s, j] = rawGroup(r.s, r.i); r.i = j; row.push({ k: 'text', cmd: name, s }); }
    else row.push({ k: 'sym', t });
    return;
  }
  if (name === 'left') {
    const l = delimTok(r);
    const a = readRow(r, new Set());
    let rr = '.';
    if (r.peek() === '\\right') { r.next(); rr = delimTok(r); }
    row.push({ k: 'delim', l, r: rr, a });
    return;
  }
  if (name === 'begin') {
    r.ws();
    const [env, j] = rawGroup(r.s, r.i); r.i = j;
    let arg: string | undefined;
    r.ws();
    if ((env === 'array' || env === 'alignat' || env === 'alignat*' || env === 'subarray') && r.s[r.i] === '{') { const [a, k] = rawGroup(r.s, r.i); arg = a; r.i = k; }
    const rows: Row[][] = [[[]]];
    const cellStop = new Set(['&', '\\\\', '\\cr']);
    for (;;) {
      const cur = rows[rows.length - 1];
      cur[cur.length - 1].push(...readRow(r, cellStop));
      const n = r.peek();
      if (n === '&') { r.next(); cur.push([]); continue; }
      if (n === '\\\\' || n === '\\cr') { r.next(); if (r.peek() === '[') { r.next(); while (r.peek() !== undefined && r.next() !== ']'); } rows.push([[]]); continue; }
      if (n === '\\end') { r.next(); r.ws(); if (r.s[r.i] === '{') r.i = rawGroup(r.s, r.i)[1]; break; }
      if (n === undefined) break;
      // a stray } inside a cell: keep it
      cur[cur.length - 1].push({ k: 'sym', t: r.next()! });
    }
    const last = rows[rows.length - 1];
    if (rows.length > 1 && last.length === 1 && !last[0].length) rows.pop();
    row.push(arg === undefined ? { k: 'env', name: env, rows } : { k: 'env', name: env, arg, rows });
    return;
  }
  const n = ARITY[name];
  if (n) {
    const args: Row[] = [];
    for (let i = 0; i < n; i++) args.push(readArg(r, stop));
    row.push({ k: 'cmd', cmd: name, args });
    return;
  }
  row.push({ k: 'sym', t });
}

/** the delimiter after \left or \right: (, \{, \langle, ., | */
function delimTok(r: Reader): string {
  const t = r.next();
  return t ?? '.';
}

// ---------------------------------------------------------------- out

/** a row as LaTeX */
export function latex(row: Row): string {
  let s = '';
  row.forEach((a, i) => {
    let p = atom(a, row[i - 1]);
    // a control word before a letter needs a space: \alpha x, \in A
    if (/\\[a-zA-Z]+\*?$/.test(s) && /^[a-zA-Z@]/.test(p)) s += ' ';
    s += p;
  });
  return s;
}

/** symbols a script can hold without braces (a function such as \\sum or \\sin can't) */
const BARE = /^\\(alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|infty|circ|prime|ast|star|dagger|ddagger|bullet|top|bot|perp|pm|mp|cdot|times|ell|hbar|partial|nabla|emptyset|odot|oplus|otimes|ominus|wedge|vee|cap|cup)$/;

/** an argument: braces unless it is one character */
function arg(row: Row): string {
  const s = latex(row);
  if (row.length === 1 && row[0].k === 'sym' && /^[a-zA-Z0-9+\-*]$/.test(s)) return s;
  // one command as a script, as books write it: ^\circ, _\infty (KaTeX draws ^\circ as a degree sign)
  if (row.length === 1 && row[0].k === 'sym' && BARE.test(s)) return s;
  return '{' + s + '}';
}

function atom(a: Atom, prev: Atom | undefined): string {
  switch (a.k) {
    case 'sym': return a.t;
    case 'scr': {
      // scripts after scripts need something to sit on
      const base = prev?.k === 'scr' ? '{}' : '';
      const bare = (k: 'sub' | 'sup') => a.src?.bare?.includes(k) && a[k]!.length === 1 && a[k]![0].k === 'sym';
      const one = (k: 'sub' | 'sup') => a[k] ? (k === 'sub' ? '_' : '^') + (bare(k) ? (a[k]![0] as { t: string }).t : arg(a[k]!)) : '';
      return base + (a.src?.order === 'sup' ? one('sup') + one('sub') : one('sub') + one('sup'));
    }
    case 'frac': return '\\' + a.cmd + '{' + latex(a.a) + '}{' + latex(a.b) + '}';
    case 'sqrt': {
      // a ] inside the index must be hidden in braces, or it ends the index early
      let n = a.n ? latex(a.n) : '';
      if (a.n && n.includes(']') && !(a.n.length === 1 && a.n[0].k === 'grp')) n = '{' + n + '}';
      return '\\sqrt' + (a.n ? '[' + n + ']' : '') + '{' + latex(a.a) + '}';
    }
    case 'cmd': return '\\' + a.cmd + a.args.map(x => '{' + latex(x) + '}').join('');
    case 'text': return '\\' + a.cmd + '{' + a.s + '}';
    case 'delim': return a.plain || (a.fit && !tall(a.a)) ? a.l + latex(a.a) + a.r : '\\left' + a.l + ' ' + latex(a.a) + ' \\right' + a.r;
    case 'grp': return '{' + latex(a.a) + '}';
    case 'env': return '\\begin{' + a.name + '}' + (a.arg !== undefined ? '{' + a.arg + '}' : '')
      // a row starting with [ would be read as \\[…]'s spacing: {} keeps it maths
      + a.rows.map((cells, i) => { const t = cells.map(latex).join(' & '); return i && t.startsWith('[') ? '{}' + t : t; }).join(' \\\\ ') + '\\end{' + a.name + '}';
  }
}
