// Typing into the maths tree (tree.ts): a caret in a slot, and what each key does to the tree.
// Keys, from the spec's key table:
//   ^ _      scripts on what is before the caret. In a subscript, ^ goes to the same atom's power
//            (so \int_0^1 types as int _ 0 ^ 1), in a power ^ makes a power of what is there
//            (so the upper bound x^2 is a power, never a subscript).
//   /        a fraction with what is before the caret on top (2x/, (a+b)/, \alpha/); a second / at
//            once makes it a written slash (1//n is 1/n)
//   → ←      through every slot in reading order, out at the end; Tab goes to the next slot or out
//   ↑ ↓      between a fraction's top and bottom, a power and a subscript
//   + - = < > at the end of a power or subscript leave it first (x^2+1, as Desmos types), but
//            not in a big operator's bounds (\sum_{n=1}, \lim_{x\to 0^+}); a subscript keeps + and -
//   space    leaves a power, a subscript or a fraction's bottom (1/2 x); in a lower bound of a big
//            operator it goes to the upper bound; elsewhere it types nothing (spacing is the maths')
//   ( [      brackets that grow with what they hold (as Desmos): what is right of the caret goes in,
//            the right bracket waits faint until ) or ] is typed, which closes it there (so [0, 1)
//            types as it reads) or, at a closed bracket's end, steps out of it
//   {        at the start of a power or subscript: holds it open as LaTeX's braces do (e^{x+1}), and }
//            leaves it; anywhere else set braces \{ \} that grow
//   ⇧← ⇧→    select whole atoms (past a slot's end, the structure around it); typing replaces the
//            selection, ( [ { wrap it, / makes it a top, a command (\sqrt) holds it
//   ⌫        deletes what is before the caret; a structure is entered first, and an empty one goes;
//            behind brackets it opens the right one again; at the start of a slot the structure is
//            taken apart (its slots stay, in a row)
// Pure: no DOM. tests/mathed.test.ts types the weird-nesting bank through these keys.
import { Row, Atom, latex, parse, TEXTS } from './tree';

/** a slot of an atom: a field name, an argument index, or an environment cell "r:c" */
export type Slot = 'a' | 'b' | 'n' | 'sub' | 'sup' | number | `${number}:${number}`;
export interface Step { at: number; slot: Slot }
export interface Caret { path: Step[]; i: number }

/** the slots of an atom in reading order */
export function slots(a: Atom): Slot[] {
  switch (a.k) {
    case 'frac': return ['a', 'b'];
    case 'sqrt': return a.n ? ['n', 'a'] : ['a'];
    // in the order they were written: x^2_n is the power, then the subscript
    case 'scr': return (a.src?.order === 'sup' ? ['sup', 'sub'] as const : ['sub', 'sup'] as const).filter(k => a[k]);
    case 'cmd': return a.args.map((_, i) => i);
    case 'delim': case 'grp': return ['a'];
    case 'env': return a.rows.flatMap((cells, r) => cells.map((_, c) => `${r}:${c}` as Slot));
    default: return [];
  }
}

export function slotRow(a: Atom, s: Slot): Row {
  if (typeof s === 'number') return (a as { args: Row[] }).args[s];
  if (typeof s === 'string' && s.includes(':')) { const [r, c] = s.split(':').map(Number); return (a as { rows: Row[][] }).rows[r][c]; }
  return (a as unknown as Record<string, Row>)[s as string];
}

/** signs that end an operand going left (what / takes for its top) */
/** signs that take what follows them: a space after one is a space, not the end of a slot */
const ARG = /^\\(partial|nabla|sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|coth|arcsin|arccos|arctan|log|ln|exp|det|neg|lnot|Delta)$/;
const STOPS = new Set(['+', '-', '=', '<', '>', ',', ';', ':', '|', '!', '\\cdot', '\\times', '\\div', '\\pm', '\\mp', '\\to',
  '\\le', '\\ge', '\\leq', '\\geq', '\\ne', '\\neq', '\\in', '\\notin', '\\subset', '\\subseteq', '\\approx', '\\equiv',
  '\\sim', '\\cup', '\\cap', '\\setminus', '\\mapsto', '\\Rightarrow', '\\iff', '\\implies', '\\int', '\\iint', '\\iiint',
  '\\oint', '\\sum', '\\prod', '\\lim', '\\,', '\\;', '\\quad', '\\qquad', '\\colon', '\\wedge', '\\vee', '\\circ']);

/** a sign and the key after it that make one sign (<= is ≤) */
/** accents over one letter (\\overline, \\widehat stretch over more and keep what follows) */
const ACCENTED = new Set(['hat', 'bar', 'vec', 'tilde', 'dot', 'ddot', 'check', 'breve', 'acute', 'grave']);
/** what a letter can wear, said right after it: xbar, uvec */
const WORN = new Set([...ACCENTED, 'widehat', 'widetilde', 'overline', 'mathbf']);
const isLetter = (a: Atom | undefined) => a?.k === 'sym' && /^(?:[a-zA-Z]|\\(?:var)?(?:alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|ell|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega))$/.test(a.t);

/** the delimiters \\left and \\right take, each with its partner */
const DELIMS: Record<string, string> = { '(': ')', '[': ']', '|': '|', '.': '.', '\\{': '\\}', '\\langle': '\\rangle', '\\|': '\\|', '\\lvert': '\\rvert', '\\lVert': '\\rVert', '\\lfloor': '\\rfloor', '\\lceil': '\\rceil', ')': '(', ']': '[', '\\}': '\\{', '\\rangle': '\\langle', '\\rvert': '\\lvert', '\\rVert': '\\lVert', '\\rfloor': '\\lfloor', '\\rceil': '\\lceil' };

const PAIRS: Record<string, string> = {
  '< =': '\\le', '> =': '\\ge', '! =': '\\ne', '- >': '\\to', '= >': '\\Rightarrow', '\\le >': '\\iff',
  '+ -': '\\pm', '- +': '\\mp', '< <': '\\ll', '> >': '\\gg', '~ =': '\\approx',
};

/** operators that carry limits */
const BIG = new Set(['\\int', '\\iint', '\\iiint', '\\oint', '\\sum', '\\prod', '\\coprod', '\\lim', '\\limsup', '\\liminf',
  '\\sup', '\\inf', '\\max', '\\min', '\\bigcup', '\\bigcap', '\\bigoplus']);

export class MathEdit {
  root: Row;
  caret: Caret;
  /** the other end of a selection: in the caret's row, so a selection is whole atoms of one row */
  anchor: Caret | null = null;
  constructor(src: string | Row = []) {
    this.root = typeof src === 'string' ? parse(src) : src;
    this.caret = { path: [], i: this.root.length };
  }

  get latex() { return latex(this.root); }

  /** Shift+arrow: the selection grows by a whole atom; past the end of a slot it takes the
   *  structure around it whole (as MathQuill), so a selection is always maths that makes sense */
  select(dir: -1 | 1) {
    if (!this.anchor || JSON.stringify(this.anchor.path) !== JSON.stringify(this.caret.path)) this.anchor = { path: this.caret.path, i: this.caret.i };
    const n = this.caret.i + dir;
    if (n >= 0 && n <= this.row().length) this.caret = { path: this.caret.path, i: n };
    else {
      const par = this.parent();
      if (!par) return;
      const path = this.caret.path.slice(0, -1);
      this.anchor = { path, i: dir > 0 ? par.at : par.at + 1 };
      this.caret = { path, i: dir > 0 ? par.at + 1 : par.at };
    }
    if (this.anchor.i === this.caret.i) this.anchor = null;
  }

  /** everything selected (Ctrl+A in a formula) */
  selectAll() { this.anchor = { path: [], i: 0 }; this.caret = { path: [], i: this.root.length }; if (!this.root.length) this.anchor = null; }

  /** the selected atoms, left in place */
  selected(): Row {
    if (!this.anchor) return [];
    const a = Math.min(this.anchor.i, this.caret.i), b = Math.max(this.anchor.i, this.caret.i);
    return this.row().slice(a, b);
  }

  /** the selected atoms taken out; the caret where they were */
  cut(): Row {
    if (!this.anchor) return [];
    const a = Math.min(this.anchor.i, this.caret.i), b = Math.max(this.anchor.i, this.caret.i);
    this.anchor = null;
    this.caret = { path: this.caret.path, i: a };
    return this.row().splice(a, b - a);
  }

  /** every place the caret can stand, in reading order (a click picks the nearest) */
  places(): Caret[] {
    const out: Caret[] = [];
    const walk = (row: Row, path: Step[]) => {
      for (let i = 0; i <= row.length; i++) {
        out.push({ path, i });
        const a = row[i];
        if (a) for (const s of slots(a)) walk(slotRow(a, s), [...path, { at: i, slot: s }]);
      }
    };
    walk(this.root, []);
    return out;
  }

  /** the row the caret is in */
  row(path = this.caret.path): Row {
    let r = this.root;
    for (const s of path) r = slotRow(r[s.at], s.slot);
    return r;
  }

  /** the atom that holds the caret's slot, and its row */
  private parent(): { row: Row; at: number; atom: Atom; slot: Slot } | null {
    const p = this.caret.path;
    if (!p.length) return null;
    const row = this.row(p.slice(0, -1));
    const { at, slot } = p[p.length - 1];
    return { row, at, atom: row[at], slot };
  }

  private enter(at: number, slot: Slot, end: boolean) {
    const path = [...this.caret.path, { at, slot }];
    this.caret = { path, i: end ? this.row(path).length : 0 };
  }

  private out(after: boolean) {
    const p = this.caret.path;
    const { at } = p[p.length - 1];
    this.caret = { path: p.slice(0, -1), i: after ? at + 1 : at };
  }

  /** empty scripts and a matrix's empty last rows out, everywhere (true if any went); the caret goes to the end */
  tidy(): boolean {
    let gone = false;
    const walk = (r: Row) => {
      for (let i = r.length - 1; i >= 0; i--) {
        const a = r[i];
        if (a.k === 'delim') delete a.open;
        if (a.k === 'scr') {
          if (a.sub && !a.sub.length) { delete a.sub; gone = true; }
          if (a.sup && !a.sup.length) { delete a.sup; gone = true; }
          if (!a.sub && !a.sup) { r.splice(i, 1); continue; }
        }
        // a matrix's empty last rows (an Enter too many) go
        if (a.k === 'env') while (a.rows.length > 1 && a.rows[a.rows.length - 1].every(c => !c.length)) { a.rows.pop(); gone = true; }
        for (const s of slots(a)) walk(slotRow(a, s));
      }
    };
    walk(this.root);
    if (gone) this.caret = { path: [], i: this.root.length };
    return gone;
  }

  /** \left( typed: brackets that grow with what they hold, the caret inside */
  openDelim(l: string) {
    const r = ({ '(': ')', '[': ']', '|': '|', '.': '.', '\\{': '\\}', '\\langle': '\\rangle', '\\|': '\\|' } as Record<string, string>)[l] ?? l;
    this.insert({ k: 'delim', l, r, a: [] });
    this.enter(this.caret.i - 1, 'a', false);
  }

  /** the letters typed just before the caret (a run of single-letter atoms) */
  letters(): string {
    const row = this.row();
    let s = '';
    // a word starts after a space typed before it (x in X is x ∈ X, never ξ n X)
    for (let i = this.caret.i - 1; i >= 0; i--) { const a = row[i]; if (a.k === 'sym' && /^[a-zA-Z]$/.test(a.t)) { s = a.t + s; if ((a as { gap?: true }).gap) break; } else break; }
    return s;
  }
  /** a space was the last key: the next letter starts a word */
  private spaced = false;

  /** a d is coming, after a space. Behind an integral it is a differential, set as books set it: f(x)\,dx, F·dr (also typed F . dr) */
  differential() {
    const row = this.row(), i = this.caret.i, last = row[i - 1], t = last?.k === 'sym' ? last.t : '';
    if (!row.slice(0, i).some(a => a.k === 'sym' && /^\\i*o?int$/.test(a.t)) || t === '\\cdot') return;
    if (t === '.') row[i - 1] = { k: 'sym', t: '\\cdot' };
    else this.insert({ k: 'sym', t: '\\,', dx: true } as Atom);
  }

  /** the last n letters become this LaTeX; the caret goes into its first empty slot, or after it */
  take(n: number, src: string) {
    if (this.inText()) { if (n) return; while (this.inText()) this.nextSlot(); }
    const row = this.row();
    this.caret.i -= n;
    const [first] = row.splice(this.caret.i, n) as (Atom & { gap?: true })[];
    // the d of dot or delta was no differential: the space set before it goes
    if (n && (row[this.caret.i - 1] as { dx?: true } | undefined)?.dx) row.splice(--this.caret.i, 1);
    // xbar: a word said right after a letter goes on it (x bar, with a space, waits for the next one)
    const on = /^\\([a-z]+)\{\}$/.exec(src)?.[1], over = row[this.caret.i - 1];
    if (first && !first.gap && on && WORN.has(on) && isLetter(over)) {
      row[this.caret.i - 1] = { k: 'cmd', cmd: on, args: [[over]] };
      // (x_i - xbar: a mean is no index)
      return this.signEnds();
    }
    const atoms = parse(src).map((a): Atom => a.k === 'text' && !a.s ? { k: 'cmd', cmd: a.cmd, args: [[]] } : a);
    // (bold u, vec v: a word's bold or arrow is for one letter, \\mathbf{…} written as LaTeX for as many as its braces hold)
    if (n && atoms.length === 1 && atoms[0].k === 'cmd' && (ACCENTED.has(atoms[0].cmd) || /^math(bf|bb|cal|frak)$/.test(atoms[0].cmd))) (atoms[0] as { one?: true }).one = true;
    const at = this.caret.i;
    for (const a of atoms) this.insert(a);
    const path = this.caret.path;
    const hole = (r: Row, p: Step[]): Caret | null => {
      for (let i = 0; i < r.length; i++) for (const s of slots(r[i])) {
        const q = [...p, { at: i, slot: s }], row2 = slotRow(r[i], s);
        if (!row2.length) return { path: q, i: 0 };
        const deeper = hole(row2, q);
        if (deeper) return deeper;
      }
      return null;
    };
    for (let i = at; i < at + atoms.length; i++) {
      for (const s of slots(row[i])) {
        const q = [...path, { at: i, slot: s }], r = slotRow(row[i], s);
        const c = !r.length ? { path: q, i: 0 } : hole(r, q);
        if (c) { this.caret = c; return; }
      }
    }
  }

  insert(a: Atom) {
    this.row().splice(this.caret.i, 0, a);
    this.caret.i++;
  }

  /** the subscript the caret ends was over at its last sign: what stands from there on comes out of it */
  private signEnds() {
    const par = this.parent();
    if (par?.atom.k !== 'scr' || par.slot !== 'sub' || this.held(par) || this.caret.i !== this.row().length) return;
    const row = this.row(), base = par.row[par.at - 1];
    let s = row.length - 1;
    const sign = (a: Atom | undefined) => a?.k === 'sym' && /^([+\-,=]|\\dots|\\ldots|\\cdots)$/.test(a.t);
    while (s >= 0 && !sign(row[s])) s--;
    while (s > 0 && sign(row[s - 1])) s--;
    if (s < 0 || (base?.k === 'sym' && BIG.has(base.t))) return;
    const moved = row.splice(s);
    this.out(true);
    for (const a of moved) this.insert(a);
  }

  /** one typed key (a character, or Backspace/Arrow…/Tab) */
  key(k: string): void {
    const spaced = this.spaced;
    this.spaced = false;
    if (this.delimKey(k.length === 1 ? k : '')) return;
    // |bold u|, bb R^n: any key but a letter goes on after it
    const e = /^[^a-zA-Z\s]$/.test(k) ? this.ending() : null;
    if (e?.par.atom.k === 'cmd' && (e.par.atom as { one?: true }).one) this.out(true);
    // words inside maths (\text{…}): every key is the character, } leaves
    if (this.inText()) {
      if (this.anchor && (k.length === 1 || k === 'Backspace' || k === 'Delete')) { this.cut(); if (k.length !== 1) return; }
      if (k === '}') return this.nextSlot();
      if (k === '{' && !this.row().length) return;   // \text{ as LaTeX types it
      if (k.length === 1) { this.insert({ k: 'sym', t: '#$%&_{}'.includes(k) ? '\\' + k : ({ '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' } as Record<string, string>)[k] ?? k }); return; }
    }
    if (this.anchor) {
      // with a selection: ⌫ takes it, ( wraps it in brackets, / makes it a top, ← → go to its ends,
      // anything else typed takes its place
      const sel = this.selected(), lo = Math.min(this.anchor.i, this.caret.i), hi = lo + sel.length;
      if (k === 'ArrowLeft' || k === 'ArrowRight') { this.anchor = null; this.caret = { path: this.caret.path, i: k === 'ArrowLeft' ? lo : hi }; return; }
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Tab' || k === ' ') { this.anchor = null; this.key(k); return; }
      const atoms = this.cut();
      if (k === 'Backspace' || k === 'Delete') return;
      if (k === '(' || k === '[' || k === '{') { const l = k === '{' ? '\\{' : k; this.insert({ k: 'delim', l, r: ({ '(': ')', '[': ']', '\\{': '\\}' } as Record<string, string>)[l], a: atoms, fit: true }); return; }
      if (k === '/') { this.insert({ k: 'frac', cmd: 'frac', a: atoms, b: [] }); this.enter(this.caret.i - 1, 'b', false); return; }
    }
    switch (k) {
      case '^': case '_': {
        // already in an empty power (or subscript) of that kind: nothing more to do (lim_ after lim)
        const par = this.parent(), key = k === '^' ? 'sup' : 'sub';
        if (par?.atom.k === 'scr' && par.slot === key && !this.row().length) return;
        // _ after a sign in a subscript (a_n+a_1, x_1,\dots,x_n): the sign ended that subscript
        if (k === '_') this.signEnds();
        return this.script(key);
      }
      case '&': return this.cell();
      case 'newrow': return this.newRow();
      case 'Delete': return this.del();
      case '/': return this.fraction();
      case 'ArrowRight': return this.right();
      case 'ArrowLeft': return this.left();
      case 'ArrowUp': return this.vertical('up');
      case 'ArrowDown': return this.vertical('down');
      case 'Tab': return this.tab();
      case 'Backspace': return this.backspace();
      case ' ': this.space(); this.spaced = true; return;
      case '(': case '[': {
        // \sqrt[3]{x} as LaTeX types it: [ at the start of a root's empty inside opens its index, ] leaves it
        const par = this.parent();
        if (k === '[' && par?.atom.k === 'sqrt' && par.slot === 'a' && !this.row().length && !par.atom.n) { par.atom.n = []; this.out(false); this.enter(par.at, 'n', false); return; }
        return this.bracket(k);
      }
      case ')': case ']': {
        const par = this.parent();
        if (k === ']' && par?.atom.k === 'sqrt' && par.slot === 'n') return this.nextSlot();
        return this.closeBracket(k);
      }
      case '{': return this.brace();
      case '}': return this.unbrace();
      default:
        if (k.length !== 1) return;
        // two signs typed as they are written in plain text become the one sign they mean, as in
        // Desmos: <= is ≤, -> is →, ... is …
        {
          const row = this.row(), prev = row[this.caret.i - 1], t = prev?.k === 'sym' ? prev.t : '';
          const both = PAIRS[t + ' ' + k];
          if (both) {
            (prev as { t: string }).t = both;
            // <-> is ↔ (the < was left standing when - > met)
            const before = row[this.caret.i - 2] as { k: string; t?: string } | undefined;
            if (both === '\\to' && before?.k === 'sym' && before.t === '<') { row.splice(this.caret.i - 2, 1); this.caret.i--; (prev as { t: string }).t = '\\leftrightarrow'; }
            // |-> is ↦
            else if (both === '\\to' && before?.k === 'sym' && before.t === '|') { row.splice(this.caret.i - 2, 1); this.caret.i--; (prev as { t: string }).t = '\\mapsto'; }
            return;
          }
          if (k === '.' && t === '.' && (row[this.caret.i - 2] as { t?: string } | undefined)?.t === '.') { this.caret.i--; row.splice(this.caret.i, 1); (row[this.caret.i - 1] as { t: string }).t = '\\dots'; return; }
        }
        if ('+-=<>,'.includes(k)) this.breakOut(k);
        else if (/[a-zA-Z]/.test(k)) this.logBase();
        if (k === '~') return this.insert({ k: 'sym', t: '\\sim' });
        this.insert(spaced && /[a-zA-Z]/.test(k) ? { k: 'sym', t: k, gap: true } as Atom : { k: 'sym', t: k });
        this.oneToken();
    }
  }

  /** type a string of keys; {Name} is a named key: "x^2{ArrowRight}+1". tex: \names are typed LaTeX (\frac12) */
  type(s: string, tex = false) {
    for (const m of s.matchAll(/\{(\w+)\}|\\begin\{(\w+)\}|\\[a-zA-Z]+|./g)) {
      if (m[1]) this.key(m[1]);
      else if (m[2]) this.command(m[2], tex);
      else if (m[0].length > 1) this.command(m[0].slice(1), tex);
      else this.key(m[0]);
    }
  }

  /** a command by name, as the menu above or \name puts it: structures open with the caret in their first slot */
  command(name: string, tex = false) {
    if (this.delimKey('\\' + name)) return;
    while (this.inText()) this.nextSlot();
    // \right: the next delimiter closes the \left the caret is in (\right\rangle), then on after it
    if (name === 'right') { if (this.parent()?.atom.k === 'delim') this.rightNext = true; return; }
    const empty: Record<string, string> = { frac: '{}{}', dfrac: '{}{}', binom: '{}{}', sqrt: '{}', text: '{}' };
    const t = parse('\\' + name + (empty[name] ?? ''));
    const ENVS: Record<string, [number, number]> = { pmatrix: [2, 2], bmatrix: [2, 2], vmatrix: [2, 2], matrix: [2, 2], cases: [2, 2], aligned: [2, 2] };
    const a: Atom | undefined = ENVS[name]
      ? { k: 'env', name, rows: Array.from({ length: ENVS[name][0] }, () => Array.from({ length: ENVS[name][1] }, (): Row => [])) }
      : name === 'left' ? { k: 'delim', l: '(', r: ')', a: [] }
      : name === 'root' ? { k: 'sqrt', n: [], a: [] } : t[0];
    if (!a) return;
    if (a.k === 'cmd') for (let i = a.args.length; i < 1; i++) a.args.push([]);
    if (a.k === 'text' && !a.s) return this.insertAtoms([{ k: 'cmd', cmd: a.cmd, args: [[]] }]);
    const atoms = this.cut();
    if (a.k === 'cmd' && !a.args.length) { this.insert({ k: 'sym', t: '\\' + name }); return this.oneToken(); }
    this.insert(a);
    const s = slots(a);
    if (!s.length) this.oneToken();
    // typed as LaTeX (\frac12, \sqrt2): a slot without braces holds one character, as TeX reads it
    if (tex && s.length && !atoms.length && (a.k === 'frac' || a.k === 'sqrt')) this.tex.add(a);
    // a selection goes into the first slot (select x+1, type \sqrt: \sqrt{x+1})
    if (s.length) { this.enter(this.caret.i - 1, s[0], false); for (const x of atoms) this.insert(x); }
    if (name === 'left') this.leftNext = a;
  }

  /** \end{name} typed: out after the environment of that name the caret is in */
  leave(name: string) {
    for (let n = this.caret.path.length - 1; n >= 0; n--) {
      const at = this.caret.path[n].at, a = this.row(this.caret.path.slice(0, n))[at];
      if (a.k === 'env' && a.name === name) { this.caret = { path: this.caret.path.slice(0, n), i: at + 1 }; return; }
    }
  }

  /** \left and \right typed as LaTeX writes them: the delimiter after \left is the bracket's own
   *  (\left\langle … \rangle), the one after \right closes it and the caret goes on after */
  private leftNext: Atom | null = null;
  /** structures typed as LaTeX whose slots still take one character each (until { is typed in one) */
  private tex = new WeakSet<Atom>();
  /** the one character a TeX slot holds has been typed: on to the next slot, or out */
  private oneToken() {
    const par = this.parent();
    if (par && this.tex.has(par.atom) && this.row().length === 1 && this.caret.i === 1) this.nextSlot();
  }
  private rightNext = false;
  private delimKey(d: string): boolean {
    const left = this.leftNext, right = this.rightNext;
    this.leftNext = null; this.rightNext = false;
    const par = this.parent();
    if (!par || par.atom.k !== 'delim' || !(d in DELIMS)) return false;
    if (left && par.atom === left && !this.row().length && !/^[)\]]$|^\\r/.test(d)) { left.l = d; left.r = DELIMS[d]; return true; }
    if (right) { if (!/^[([]$|^\\l(?!Vert|vert)/.test(d) || d === '|') par.atom.r = d; this.out(true); return true; }
    return false;
  }

  /** { typed: at the start of a power or subscript it holds it open as LaTeX's braces do (e^{x+1}:
   *  + and space no longer leave it, } does); anywhere else it opens set braces \{ \} */
  private brace() {
    const par = this.parent();
    if (par && (par.atom.k === 'frac' || par.atom.k === 'cmd' || par.atom.k === 'sqrt') && !this.row().length) { this.tex.delete(par.atom); return; }
    if (par?.atom.k === 'scr' && !this.row().length && (par.slot === 'sub' || par.slot === 'sup')) {
      if (!par.atom.hold?.includes(par.slot)) (par.atom.hold ??= []).push(par.slot);
      return;
    }
    this.bracket('\\{');
  }

  /** } typed: out of the held script it is in, or the end of set braces */
  private unbrace() {
    for (let n = this.caret.path.length - 1; n >= 0; n--) {
      const up = this.row(this.caret.path.slice(0, n)), st = this.caret.path[n], a = up[st.at];
      if (a.k === 'delim') break;
      // } closes a slot of \frac{…}{…}, \sqrt{…}, \mathbb{…}: on to the next slot, or out
      if (a.k === 'frac' || a.k === 'cmd' || a.k === 'sqrt') {
        this.caret = { path: this.caret.path.slice(0, n + 1), i: this.row(this.caret.path.slice(0, n + 1)).length };
        return this.nextSlot();
      }
      if (a.k === 'scr' && a.hold?.includes(st.slot as 'sub' | 'sup')) { this.caret = { path: this.caret.path.slice(0, n), i: st.at + 1 }; return; }
    }
    this.closeBracket('\\}');
  }

  /** ( typed: a pair that grows, holding what is right of the caret; the right one waits */
  bracket(l: string) {
    const row = this.row();
    const inside = row.splice(this.caret.i);
    this.insert({ k: 'delim', l, r: ({ '(': ')', '[': ']', '\\{': '\\}' } as Record<string, string>)[l] ?? l, a: inside, fit: true, open: true });
    this.enter(this.caret.i - 1, 'a', false);
  }

  /** ) typed: the nearest waiting bracket closes here (what follows goes out after it); at the end of
   *  a closed one, it steps out; with no bracket to close it is just the character */
  closeBracket(r: string) {
    // at the end of a power, a bottom or a root inside the brackets: leave it first, (x^2) and (1/2) as they read
    for (let p = this.parent(); p && p.atom.k !== 'delim' && this.caret.i === this.row().length && this.inDelim(); p = this.parent()) this.out(true);
    const par = this.parent();
    if (par?.atom.k === 'delim' && (par.atom.open || (par.atom.r === r && this.caret.i === this.row().length))) {
      const d = par.atom;
      const rest = d.a.splice(this.caret.i);
      d.r = r;
      delete d.open;
      this.out(true);
      par.row.splice(par.at + 1, 0, ...rest);
      return;
    }
    this.insert({ k: 'sym', t: r });
  }

  private inDelim() {
    let r = this.root;
    for (const st of this.caret.path) { const a = r[st.at]; if (a.k === 'delim') return true; r = slotRow(a, st.slot); }
    return false;
  }

  /** the script the caret ends, and whether its base is a big operator */
  private ending(): { par: NonNullable<ReturnType<MathEdit['parent']>>; big: boolean } | null {
    const par = this.parent();
    if (!par || this.caret.i !== this.row().length || !this.row().length) return null;
    const base = par.row[par.at - 1];
    return { par, big: par.atom.k === 'scr' && base?.k === 'sym' && BIG.has(base.t) };
  }

  private held(par: NonNullable<ReturnType<MathEdit['parent']>>) {
    return par.atom.k === 'scr' && !!par.atom.hold?.includes(par.slot as 'sub' | 'sup');
  }

  private breakOut(k: string) {
    const e = this.ending();
    if (!e) return;
    // an accent holds one letter: \hat x + … goes on after it
    if (this.single(e.par.atom)) return this.out(true);
    if (e.par.atom.k !== 'scr' || e.big || this.held(e.par)) return;
    // x_{n+1}, a_{i,j}: a letter's subscript holds + - , ; one of digits ends there (x_1, x_2; a_1+a_2)
    if (e.par.slot === 'sub' && (k === '+' || k === '-' || k === ',') && !this.row().every(a => a.k === 'sym' && /^[0-9]$/.test(a.t))) return;
    this.out(true);
  }

  /** a letter after the digits of a log's base: log_2 x, the x after the base */
  private logBase() {
    const e = this.ending();
    if (!e || e.par.atom.k !== 'scr' || e.par.slot !== 'sub' || this.held(e.par)) return;
    const base = e.par.row[e.par.at - 1];
    if (base?.k === 'sym' && base.t === '\\log' && this.row().every(a => a.k === 'sym' && /^[0-9.]$/.test(a.t))) this.out(true);
  }

  private space() {
    // u dot v: the dot between two things, not over the next one
    const p = this.parent(), left = p?.row[p.at - 1];
    if (p?.atom.k === 'cmd' && p.atom.cmd === 'dot' && !this.row().length && left && !(left.k === 'sym' && !isLetter(left) && !/^[\d)\]|]$/.test(left.t))) {
      this.out(false);
      this.row()[this.caret.i++] = { k: 'sym', t: '\\cdot' };
      return;
    }
    const e = this.ending();
    if (!e) return;
    const { par, big } = e;
    if (this.held(par)) return;
    // after a sign that takes what follows (\partial f/\partial x, \nabla f): the space is only a space
    const last = this.row()[this.caret.i - 1];
    if (last?.k === 'sym' && ARG.test(last.t)) return;
    const base = par.row[par.at - 1];
    const under = base?.k === 'sym' && /^\\(lim|liminf|limsup|max|min|sup|inf)$/.test(base.t);
    // bounds that come in pairs: a space in the lower one goes to the upper (\oint_C, \iint_D stay single)
    const pair = base?.k === 'sym' && /^\\(int|sum|prod|coprod|bigcup|bigcap)$/.test(base.t);
    // \sum_i a_i: the space ends the bound; only a bound that waits for its pair goes on up (\sum_{n=1} ∞, \int_0 1)
    const waits = this.row().some(a => a.k === 'sym' && a.t === '=') || (base?.k === 'sym' && /int$/.test(base.t) && !this.row().some(a => a.k === 'sym' && /^[A-Z]$/.test(a.t)));
    if (par.atom.k === 'scr' && big && !under && pair && waits && par.slot === 'sub') {
      if (!par.atom.sup) par.atom.sup = [];
      this.out(false);
      this.enter(par.at, 'sup', true);
      return;
    }
    // the bound's empty pair goes with it (\sum_i a_i, not \sum_i^{} a_i)
    if (par.atom.k === 'scr' && par.slot === 'sub' && par.atom.sup && !par.atom.sup.length) delete par.atom.sup;
    if (par.atom.k === 'scr' || (par.atom.k === 'frac' && par.slot === 'b') || this.single(par.atom)) this.out(true);
    // \int_{C_1}: a curve has no upper bound to go to, so one space leaves both
    const up = this.ending();
    if (par.atom.k === 'scr' && par.slot === 'sub' && up?.big && up.par.slot === 'sub' && this.row().length === 2 && this.row()[0].k === 'sym' && /^(?:C|\\gamma|\\Gamma)$/.test((this.row()[0] as { t: string }).t)) this.space();
  }

  /** it holds one letter, so what is no letter goes on after it */
  private single(a: Atom) { return a.k === 'cmd' && (ACCENTED.has(a.cmd) || !!(a as { one?: true }).one); }

  private script(key: 'sup' | 'sub') {
    const par = this.parent();
    const before = this.row()[this.caret.i - 1];
    // in a subscript, ^ goes to the same atom's power: \int_0^1 is typed int _ 0 ^ 1. Not after a
    // big operator in the subscript (\sum_{\int^…}), and _ in a power stays there (e^{x_n}).
    const base = par?.atom.k === 'scr' ? par.row[par.at - 1] : undefined;
    const under = base?.k === 'sym' && /^\\(lim|liminf|limsup|max|min|sup|inf)$/.test(base.t);
    if (key === 'sup' && par && par.atom.k === 'scr' && par.slot === 'sub' && !under && !this.held(par) && !(before?.k === 'sym' && BIG.has(before.t))) {
      this.out(false);
      const at = this.caret.i;
      if (!par.atom[key]) par.atom[key] = [];
      this.enter(at, key, true);
      return;
    }
    const row = this.row();
    const i = this.caret.i;
    const prev = row[i - 1];
    if (prev?.k === 'scr') {
      if (!prev[key]) prev[key] = [];
      this.enter(i - 1, key, true);
      return;
    }
    const next = row[i];
    if (next?.k === 'scr' && !next[key]) { next[key] = []; this.enter(i, key, false); return; }
    this.insert({ k: 'scr', [key]: [], ...(key === 'sup' ? { src: { order: 'sup' } } : {}) } as Atom);
    this.enter(this.caret.i - 1, key, false);
  }

  private fraction() {
    // // : a slash as it is written (1/n in a sentence's maths), not a fraction
    const par = this.parent();
    if (par?.atom.k === 'frac' && !this.row().length && (par.slot === 'b' || !par.atom.b.length)) {
      const top = par.atom.a;
      par.row.splice(par.at, 1, ...top, { k: 'sym', t: '/' });
      this.caret = { path: this.caret.path.slice(0, -1), i: par.at + top.length + 1 };
      return;
    }
    // x^2/2 reads (x^2)/2: a / at the end of a one-character power leaves it first
    {
      const e = this.ending();
      if (e && e.par.atom.k === 'scr' && e.par.slot === 'sup' && !this.held(e.par) && this.row().length === 1) this.out(true);
    }
    const row = this.row();
    const i = this.caret.i;
    let j = i;
    while (j > 0) {
      const a = row[j - 1];
      // a closing bar takes its whole |…| (|h|/h), as a bracket does; an opening one stops
      if (a.k === 'sym' && a.t === '|') {
        const bars = row.slice(0, j).filter(b => b.k === 'sym' && b.t === '|').length;
        if (bars % 2) break;
        let k = j - 2;
        while (k >= 0 && !(row[k].k === 'sym' && (row[k] as { t: string }).t === '|')) k--;
        if (k < 0) break;
        j = k;
        continue;
      }
      // n!/k!: a ! after what it follows is a factorial and goes with it
      if (a.k === 'sym' && a.t === '!' && j > 1 && !(row[j - 2].k === 'sym' && STOPS.has((row[j - 2] as { t: string }).t))) { j--; continue; }
      if (a.k === 'sym' && STOPS.has(a.t)) break;
      // scripts go with their base: \sum_{n=1}^\infty is not part of a top
      if (a.k === 'scr') { const base = row[j - 2]; if (base?.k === 'sym' && (STOPS.has(base.t) || BIG.has(base.t))) break; }
      if (a.k === 'sym' && a.t === ')') {
        // take the whole bracket (a+b)
        let depth = 0, k = j - 1;
        for (; k >= 0; k--) { const b = row[k]; if (b.k === 'sym' && b.t === ')') depth++; if (b.k === 'sym' && b.t === '(' && --depth === 0) break; }
        if (k < 0) break;
        j = k;
        continue;
      }
      if (a.k === 'sym' && a.t === '(') break;
      j--;
    }
    const top = row.splice(j, i - j);
    // (a+b)/ drops the brackets that only grouped the top
    if (top.length > 2 && top[0].k === 'sym' && top[0].t === '(' && top[top.length - 1].k === 'sym' && (top[top.length - 1] as { t: string }).t === ')') {
      let depth = 0, whole = true;
      top.forEach((a, n) => { if (a.k === 'sym' && a.t === '(') depth++; if (a.k === 'sym' && a.t === ')') { depth--; if (!depth && n < top.length - 1) whole = false; } });
      if (whole) { top.shift(); top.pop(); }
    }
    if (top.length === 1 && top[0].k === 'delim' && top[0].l === '(' && top[0].r === ')' && (top[0].plain || top[0].fit)) top.splice(0, 1, ...top[0].a);
    this.caret.i = j;
    this.insert({ k: 'frac', cmd: 'frac', a: top, b: [] });
    this.enter(j, top.length ? 'b' : 'a', false);
  }

  private right() {
    const row = this.row();
    const i = this.caret.i;
    if (i < row.length) {
      const s = slots(row[i]);
      if (s.length) this.enter(i, s[0], false);
      else this.caret.i++;
      return;
    }
    this.nextSlot();
  }

  /** to the start of the next slot of the structure the caret is in, or out after it */
  private nextSlot() {
    const par = this.parent();
    if (!par) return;
    const s = slots(par.atom);
    const n = s.indexOf(par.slot);
    if (n < s.length - 1) { this.out(false); this.enter(par.at, s[n + 1], false); }
    else this.out(true);
  }

  private left() {
    const row = this.row();
    const i = this.caret.i;
    if (i > 0) {
      const s = slots(row[i - 1]);
      if (s.length) this.enter(i - 1, s[s.length - 1], true);
      else this.caret.i--;
      return;
    }
    const par = this.parent();
    if (!par) return;
    const s = slots(par.atom);
    const n = s.indexOf(par.slot);
    if (n > 0) { this.out(false); this.enter(par.at, s[n - 1], true); }
    else this.out(false);
  }

  private tab() {
    if (this.caret.path.length) this.nextSlot();
  }

  private vertical(dir: 'up' | 'down') {
    // the innermost structure on the path where up/down means something
    const p = this.caret.path;
    for (let d = p.length - 1; d >= 0; d--) {
      const row = this.row(p.slice(0, d));
      const a = row[p[d].at];
      const s = p[d].slot;
      let to: Slot | null = null;
      if (a.k === 'frac') to = dir === 'up' ? (s === 'b' ? 'a' : null) : (s === 'a' ? 'b' : null);
      if (a.k === 'scr') {
        to = dir === 'up' ? (s === 'sub' ? 'sup' : null) : (s === 'sup' ? 'sub' : null);
        if (to && !a[to]) a[to] = [];
      }
      if (a.k === 'env' && typeof s === 'string') {
        const [r, c] = s.split(':').map(Number);
        const r2 = dir === 'up' ? r - 1 : r + 1;
        if (a.rows[r2]?.[c]) to = `${r2}:${c}`;
      }
      if (to) {
        const path = [...p.slice(0, d), { at: p[d].at, slot: to }];
        this.caret = { path, i: Math.min(this.caret.i, this.row(path).length) };
        return;
      }
    }
    // beside scripts at this level: up goes into the power, down into the subscript
    const row = this.row();
    const prev = row[this.caret.i - 1];
    const key = dir === 'up' ? 'sup' : 'sub';
    if (prev?.k === 'scr' && prev[key]) this.enter(this.caret.i - 1, key, true);
  }

  /** atoms put in at the caret, the caret into the first one's first slot */
  private insertAtoms(atoms: Row) {
    for (const a of atoms) this.insert(a);
    const a = atoms[0], s = a ? slots(a) : [];
    if (s.length) this.enter(this.caret.i - atoms.length, s[0], false);
  }

  /** is the caret in words inside maths (\text{…})? */
  inText(): boolean {
    let r = this.root;
    for (const st of this.caret.path) { const a = r[st.at]; if (a.k === 'cmd' && TEXTS.has(a.cmd)) return true; r = slotRow(a, st.slot); }
    return false;
  }

  /** the matrix (or cases, aligned) cell the caret is in, nearest first */
  private envAt(): { depth: number; atom: Extract<Atom, { k: 'env' }>; r: number; c: number } | null {
    const p = this.caret.path;
    for (let d = p.length - 1; d >= 0; d--) {
      const a = this.row(p.slice(0, d))[p[d].at];
      if (a.k === 'env' && typeof p[d].slot === 'string') { const [r, c] = (p[d].slot as string).split(':').map(Number); return { depth: d, atom: a, r, c }; }
    }
    return null;
  }
  inEnv() { return !!this.envAt(); }

  /** & typed: the next cell along (a new column at the row's end); outside a matrix, the sign & */
  private cell() {
    const e = this.envAt();
    if (!e) return this.insert({ k: 'sym', t: '\\&' });
    if (e.c === e.atom.rows[e.r].length - 1) for (const row of e.atom.rows) while (row.length <= e.c + 1) row.push([]);
    this.caret = { path: [...this.caret.path.slice(0, e.depth), { at: this.caret.path[e.depth].at, slot: `${e.r}:${e.c + 1}` as Slot }], i: 0 };
  }

  /** \\ or Enter in a matrix: a new row under this one, as wide, the caret in its first cell; on an
   *  empty last row (Enter twice) the row goes and the caret leaves the matrix, as a list's empty item */
  private newRow() {
    const e = this.envAt();
    if (!e) return;
    const rows = e.atom.rows, empty = (r: number) => rows[r].every(c => !c.length);
    const at = (r: number) => ({ path: [...this.caret.path.slice(0, e.depth), { at: this.caret.path[e.depth].at, slot: `${r}:0` as Slot }], i: 0 });
    if (e.r > 0 && rows.slice(e.r).every((_, k) => empty(e.r + k))) {
      rows.splice(e.r);
      this.caret = { path: this.caret.path.slice(0, e.depth), i: this.caret.path[e.depth].at + 1 };
      return;
    }
    // the template's next row, still empty, is the new row
    if (e.r + 1 < rows.length && empty(e.r + 1)) { this.caret = at(e.r + 1); return; }
    const w = Math.max(...e.atom.rows.map(r => r.length));
    e.atom.rows.splice(e.r + 1, 0, Array.from({ length: w }, (): Row => []));
    this.caret = { path: [...this.caret.path.slice(0, e.depth), { at: this.caret.path[e.depth].at, slot: `${e.r + 1}:0` as Slot }], i: 0 };
  }

  /** Delete: what is after the caret goes (a structure is entered at its start, as ⌫ enters from the end) */
  private del() {
    const row = this.row(), a = row[this.caret.i];
    if (!a) return;
    const s = slots(a);
    if (!s.length || s.every(x => !slotRow(a, x).length)) row.splice(this.caret.i, 1);
    else this.enter(this.caret.i, s[0], false);
  }

  private backspace() {
    const row = this.row();
    const i = this.caret.i;
    if (i > 0) {
      const a = row[i - 1];
      const s = slots(a);
      if (a.k === 'delim' && (a.plain || a.fit) && a.a.length) { a.open = true; a.fit = true; delete a.plain; this.enter(i - 1, 'a', true); return; }
      if (!s.length || s.every(x => !slotRow(a, x).length)) { row.splice(i - 1, 1); this.caret.i--; }
      else this.enter(i - 1, s[s.length - 1], true);
      return;
    }
    const par = this.parent();
    if (!par) return;
    const s = slots(par.atom);
    // an empty script goes on its own: x^{} ⌫ leaves x, and keeps x's subscript
    if (par.atom.k === 'scr' && !slotRow(par.atom, par.slot).length && s.length > 1) {
      delete par.atom[par.slot as 'sub' | 'sup'];
      const rest = slots(par.atom)[0];
      this.out(false);
      this.enter(par.at, rest, true);
      return;
    }
    // take the structure apart: its slots, in reading order, stay in the row (the spaces of words are
    // nothing in maths)
    const words = this.inText();
    this.caret = { path: this.caret.path.slice(0, -1), i: par.at };
    const parts = s.map(x => slotRow(par.atom, x)).map(r => (words && !this.inText() ? r.filter(a => a.k !== 'sym' || a.t !== ' ') : r));
    par.row.splice(par.at, 1, ...parts.flat());
    this.caret.i += parts.slice(0, s.indexOf(par.slot)).reduce((n, r) => n + r.length, 0);
  }
}

/** the caret as the page draws it: nothing is added to the formula (an added atom would change
 *  TeX's spacing: a caret before -x made the minus binary, and the maths jumped as the caret moved).
 *  The atom beside the caret is wrapped instead (\htmlId keeps its class, so its spacing): the caret
 *  stands at the left edge of #tx-caret, or at the right edge of #tx-caret-e (the end of a row). */
export const CARET_ID = 'tx-caret';
/** the other end of a selection, found the same way */
export const SEL_ID = 'tx-sel-end';
/** a right bracket that waits to be typed */
const GHOST = (r: string) => `\\htmlClass{tx-ghost}{${r}}`;
/** an empty slot, drawn so it can be seen and filled */
export const HOLE = '\\htmlClass{tx-hole}{\\square}';

const tag = (id: string, a: Row): Atom => ({ k: 'cmd', cmd: 'htmlId', args: [[...id].map(t => ({ k: 'sym', t }) as Atom), a] });

/** marks in one row: the atom beside each place (with its scripts, so \sum keeps its limits) wrapped */
function mark(row: Row, marks: { i: number; id: string }[]) {
  // a place between a letter and its scripts: the letter alone, its right edge
  for (const m of marks) if (m.i > 0 && row[m.i]?.k === 'scr' && row[m.i - 1].k !== 'scr') { row[m.i - 1] = tag(m.id + '-e', [row[m.i - 1]]); m.id = ''; }
  // the rest: the unit after the place (its left edge), or at the end of the row the last unit (right edge)
  const units: [number, number][] = [];
  for (let i = 0; i < row.length;) { let j = i + 1; while (row[j]?.k === 'scr') j++; units.push([i, j]); i = j; }
  const wraps = new Map<number, string[]>();
  for (const m of marks) {
    if (!m.id || !units.length) continue;
    const u = m.i < row.length ? units.findIndex(([a, b]) => m.i >= a && m.i < b) : units.length - 1;
    const id = m.i < row.length ? m.id : m.id + '-e';
    wraps.set(u, [...(wraps.get(u) ?? []), id]);
  }
  for (const [u, ids] of [...wraps].sort((x, y) => y[0] - x[0])) {
    const [a, b] = units[u];
    let inner: Row = row.slice(a, b);
    for (const id of ids) inner = [tag(id, inner)];
    row.splice(a, b - a, ...inner);
  }
}

/** the formula as it is drawn while it is written: the caret where it stands, and every empty slot a
 *  faint box (what is saved has neither: MathEdit.latex) */
export function marked(e: MathEdit): string {
  const copy: Row = structuredClone(e.root);
  let row = copy;
  for (const s of e.caret.path) row = slotRow(row[s.at], s.slot);
  const fill = (r: Row, words = false) => {
    // an empty slot of words (\text{}) holds a space's width: \square is maths only
    if (!r.length) r.push({ k: 'sym', t: words ? '\\htmlClass{tx-hole}{\\ \\ }' : HOLE });
    for (const a of r) for (const s of slots(a)) fill(slotRow(a, s), a.k === 'cmd' && TEXTS.has(a.cmd));
    // a right bracket not typed yet is drawn faint (when it goes out plain; a grown one stays whole)
    for (const a of r) if (a.k === 'delim' && a.open && latex([a]).startsWith(a.l)) a.r = GHOST(a.r);
  };
  fill(copy);
  mark(row, [{ i: e.caret.i, id: CARET_ID }, ...(e.anchor ? [{ i: e.anchor.i, id: SEL_ID }] : [])]);
  return latex(copy);
}
