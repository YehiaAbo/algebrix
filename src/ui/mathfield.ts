// The live math editor every typing box uses: what you type turns into math as you type it
// (int is ∫ at once, ^ raises, / makes a fraction), the way Desmos types. It speaks LaTeX; the app
// reads it through engine/latex.ts.
//
// MathQuill (Desmos's jQuery-free fork, vendored in src/vendor/mathquill) does the editing, and this
// file is the only one that talks to it: no box knows MathQuill is there, so it can be swapped.
// What this adds to MathQuill is how the app's math is typed:
//   int  ∫ with the cursor on its lower bound. _ stays there, ^ goes up, space moves on, and a
//        space with nothing in the bounds makes the integral indefinite (int x dx types ∫ x dx).
//        A curve needs no upper bound: int_C and a space types ∫_C, and oint ∮
//   sum  Σ the same way (n= is filled in; typing k= replaces it)
//   lim  lim with the cursor under it: lim x->0 sin x / x
//   d/dx a ( or space after the dx of d/dx, dy/dx, ∂/∂x leaves the fraction: d/dx(x^2)
//   ->   →, and in a subscript - and + stay there (x → 0⁺) instead of leaving it
//   xbar x̄, vec u, bold u, u dot v (ui/letterfield.ts)
//   space leaves a power, a subscript or a bound; elsewhere it types nothing (spacing is the math's)
import '../vendor/mathquill/mathquill.js';
import '../vendor/mathquill/mathquill.css';
import { latexToText } from '../engine/latex';
import { OPERATORS } from '../engine/parse';
import { matrixTyping, Cell, Editor, Grid } from './matrixfield';
import { letterTyping } from './letterfield';
import { FieldNode, Found, showFound } from './foundfield';

/** MathQuill's editable field, as far as this file uses it */
interface MQField {
  latex(): string; latex(s: string): void;
  focus(): void; blur(): void; select(): void;
  typedText(s: string): void; keystroke(k: string, e?: KeyboardEvent): void; cmd(s: string): void; write(s: string): void;
  selection(): { latex: string; startIndex: number; endIndex: number };
  selection(s: { latex: string; startIndex: number; endIndex: number }): void;
  config(o: object): void;
  // internals, read only here: where the cursor is
  __controller: { cursor: MQCursor };
}
interface MQNode { parent: MQNode; ctrlSeq?: string; sub?: MQNode; sup?: MQNode; ends: Record<number, MQNode | 0>; latex(): string; [-1]: MQNode | 0; [1]: MQNode | 0 }
interface MQCursor { parent: MQNode; [-1]: MQNode | 0; [1]: MQNode | 0; insRightOf(n: MQNode): void; insAtRightEnd(n: MQNode): void }

export interface MathField {
  /** the element the field lives in (its id is the box's id) */
  el: HTMLElement;
  latex(): string;
  setLatex(s: string): void;
  /** what is typed, as the app's text form (parse.ts reads it); an empty slot is □ */
  value: string;
  /** the LaTeX before the cursor */
  before(): string;
  /** puts the cursor at this place in the LaTeX */
  caretAt(i: number): void;
  /** chooses [from, to) of the LaTeX, so typing replaces it */
  selectRange(from: number, to: number): void;
  /** types text as keys would, with the same rules */
  typeText(s: string): void;
  /** puts LaTeX in place of [from, to) of the LaTeX, the cursor where it has a $ */
  splice(from: number, to: number, tex: string): void;
  focus(): void;
  blur(): void;
  select(): void;
  placeholder: string;
  /** what was worked out, drawn in place of each ? and after the end; nothing typed changes. The function
   *  it gives back plays it in, once the box has its new size (ui/foundfield.ts) */
  shown(found: (Found | null)[], tail?: string): () => void;
}

/** the letters a curve goes by, as LaTeX and as they are drawn */
const CURVE = /^(?:C|\\gamma|\\Gamma)(?:_(?:\w|\{\w+\}))?$/, CURVE_SEEN = /^[Cγ\u0393]\w*\u200b*$/;

export interface FieldOptions {
  /** a key the box handles itself (Enter, Esc, Tab, ↑ ↓…, and typed characters, which come as { key }):
   *  return true and the editor won't see it */
  onKey?: (e: KeyboardEvent) => boolean;
  placeholder?: string;
  /** names drawn upright as operators beyond the app's (sin, ln, lim…): a page has \det, \max, \ker… */
  operators?: string;
  /** * is a dot, as the stage draws it, not × */
  dot?: boolean;
  /** [1 2; 3 4] types a matrix (ui/matrixfield.ts) */
  matrices?: boolean;
}

/** LaTeX as MathQuill takes it: it has no thin space \, (it would read a comma), so a plain one;
 *  \{ reaches its parser as a group's brace, so \lbrace; a \left. or \right. (or \left without its
 *  \right) is a one-sided bracket it can't draw, so the brackets alone */
export function forMQ(s: string): string {
  let t = s.replace(/\\,/g, '\\ ');
  const lefts = t.match(/\\left(?![a-zA-Z])/g)?.length ?? 0, rights = t.match(/\\right(?![a-zA-Z])/g)?.length ?? 0;
  if (lefts !== rights || /\\(?:left|right)\s*\./.test(t)) t = t.replace(/\\(?:left|right)(?![a-zA-Z])\s*\.?/g, '');
  // \| (a norm) reaches it as | too: \Vert, and as a bracket \lVert … \rVert
  t = t.replace(/\\left\s*\\\|/g, '\\left\\lVert ').replace(/\\right\s*\\\|/g, '\\right\\rVert ').replace(/\\\|/g, '\\Vert ');
  return t.replace(/(?<!\\(?:left|right)\s*)\\\{/g, '\\lbrace ').replace(/(?<!\\(?:left|right)\s*)\\\}/g, '\\rbrace ');
}
/** what MathQuill writes, as a book would: \{ and \} for its braces */
const fromMQ = (s: string) => s.replace(/\\lbrace\s?/g, '\\{').replace(/\\rbrace\s?/g, '\\}').replace(/\\Vert\s?/g, '\\|');

/** LaTeX as the elements the editor draws it with, to stand in a box as if typed */
let slate: { el: HTMLElement; mq: { latex(s: string): void } } | null = null;
function drawn(tex: string): Element[] {
  if (!slate) {
    const el = document.createElement('span');
    el.hidden = true;
    document.body.append(el);
    slate = { el, mq: window.MathQuill.getInterface(3).StaticMath(el) };
  }
  slate.mq.latex(forMQ(tex));
  return [...slate.el.querySelector('.mq-root-block')!.children].map(c => c.cloneNode(true) as Element);
}

const FIELDS = new WeakMap<HTMLElement, MathField>();

declare global { interface Window { MathQuill: { getInterface(v: 3): { MathField(el: HTMLElement, o: object): MQField; StaticMath(el: HTMLElement): { latex(s: string): void } }; Matrix: new (...a: never[]) => MQMatrix } } }
/** a matrix, cases or aligned grid (vendor/mathquill: Algebrix additions): its cells row by row */
interface MQMatrix extends MQNode { env: string; spec: string; rows: number; cols: number; blocks: MQNode[] }


const OPTIONS = {
  spaceBehavesLikeTab: false,
  restrictMismatchedBrackets: true,
  sumStartsWithNEquals: true,
  // ^2 alone is a power of each side in the both-sides box
  supSubsRequireOperand: false,
  charsThatBreakOutOfSupSub: '+-=<>',
  autoSubscriptNumerals: true,
  typingAsteriskWritesTimesSymbol: true,
  autoCommands: 'pi theta alpha beta gamma delta epsilon lambda sigma phi omega tau rho sqrt sum prod int oint infty partial nabla nthroot cup cap union setminus emptyset Omega',
  autoOperatorNames: [...OPERATORS, 'lim'].join(' '),
  maxDepth: 12,
};

/** the field on an element made with mathField */
export function field(id: string): MathField {
  const el = document.getElementById(id)!;
  const f = FIELDS.get(el);
  if (!f) throw new Error(`#${id} is not a math field`);
  return f;
}

/** makes `host` a live math field (once; later calls give the same field) */
export function mathField(host: HTMLElement, opts: FieldOptions = {}): MathField {
  const had = FIELDS.get(host);
  if (had) return had;
  host.classList.add('mf');
  host.textContent = '';
  let quiet = false;
  /** ∫_C has no upper bound: its empty slot shows only while you stand in it */
  const alongs = () => host.querySelectorAll('.mq-int').forEach(el => {
    const at = (s: string) => el.querySelector(`:scope > .mq-supsub ${s}`), top = at('> .mq-sup > .mq-sup-inner');
    el.classList.toggle('along', !!top?.classList.contains('mq-empty') && !top.classList.contains('mq-hasCursor') && (el.classList.contains('mq-oint') || CURVE_SEEN.test(at('> .mq-sub')?.textContent ?? '')));
  });
  const changed = () => {
    alongs();
    host.classList.toggle('mf-empty', mq.latex() === '');
    if (!quiet) host.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const mq: MQField = window.MathQuill.getInterface(3).MathField(host, {
    ...OPTIONS, typingAsteriskWritesTimesSymbol: !opts.dot,
    ...(opts.operators ? { autoOperatorNames: `${OPTIONS.autoOperatorNames} ${opts.operators}` } : {}),
    handlers: { edit: changed },
    overrideTypedText: (t: string) => { if (!opts.onKey?.({ key: t } as KeyboardEvent)) typeOnce(t); },
    overrideKeystroke: (k: string, e: KeyboardEvent) => {
      // in a matrix, Enter is a new row and Backspace in an empty row or column takes it away
      const own = mx ? (k === 'Backspace' && edit(() => mx.back())) || (k === 'Shift-Enter' && edit(() => mx.type(';'))) : (k === 'Enter' && grid('row')) || (k === 'Backspace' && grid('del'));
      if (own) { e.preventDefault(); changed(); return; }
      if (opts.onKey?.(e)) { e.preventDefault(); return; }
      if (k === 'Ctrl-B' || k === 'Meta-B') { e.preventDefault(); edit(() => { letters.bold(); return true; }); changed(); return; }
      mq.keystroke(k, e);
      // Tab steps out of a slot inside the box, never out of the box: focus leaving it would strand the keys
      if (k === 'Tab' || k === 'Shift-Tab') e.preventDefault();
    },
  });
  // keys typed here are the field's: the app's own single-letter keys must not see them
  host.addEventListener('keydown', e => e.stopPropagation());
  host.addEventListener('keyup', e => e.stopPropagation());

  const cur = () => mq.__controller.cursor;
  /** powers and roots whose ( was swallowed (e^(x + 1)): their ) steps out */
  const ownBracket = new WeakSet<MQNode>();
  /** the command that holds the cursor's block, and which of its blocks that is */
  const where = () => {
    const block = cur().parent, cmd = block?.parent;
    if (!cmd || !cmd.ctrlSeq) return null;
    return { block, cmd, seq: cmd.ctrlSeq.trim(), lower: cmd.ends[-1] === block, upper: cmd.ends[1] === block };
  };
  const atEnd = () => !cur()[1];
  /** a matrix's grid, typed as LaTeX is: & goes to the next cell (a new column after the last),
   *  Enter adds a row below (on an empty last row, leaves the matrix), Backspace in an empty cell of an empty row (or column) removes it */
  function grid(op: 'col' | 'row' | 'del'): boolean {
    const block = cur().parent, m = block?.parent as MQMatrix | undefined;
    if (!m || !(m instanceof window.MathQuill.Matrix)) return false;
    const i = m.blocks.indexOf(block), r = Math.floor(i / m.cols), c = i % m.cols;
    const cells = Array.from({ length: m.rows }, (_, y) => m.blocks.slice(y * m.cols, (y + 1) * m.cols).map(b => b.latex()));
    let to: [number, number] | null;
    if (op === 'col') {
      if (c + 1 < m.cols) { cur().insAtRightEnd(m.blocks[i + 1]); return true; }
      cells.forEach(row => row.push('')); to = [r, c + 1];
    } else if (op === 'row') {
      // Enter on an empty last row ends the matrix, as Enter twice ends a line
      if (r === m.rows - 1 && m.rows > 1 && cells[r].every(x => !x.trim())) { cells.pop(); to = null; }
      else { cells.splice(r + 1, 0, cells[0].map(() => '')); to = [r + 1, 0]; }
    } else {
      if (cells[r][c].trim() || cur()[-1]) return false;
      if (m.rows > 1 && cells[r].every(x => !x.trim())) { cells.splice(r, 1); to = [Math.max(0, r - 1), r ? m.cols - 1 : 0]; }
      else if (m.cols > 1 && cells.every(row => !row[c].trim())) { cells.forEach(row => row.splice(c, 1)); to = [r, Math.max(0, c - 1)]; }
      else return false;
    }
    const tex = `\\begin{${m.env}}${m.spec ? `{${m.spec}}` : ''}${cells.map(row => row.join('&')).join('\\\\')}\\end{${m.env}}`;
    quiet = true;
    cur().insRightOf(m); mq.keystroke('Shift-Left'); mq.keystroke('Backspace'); mq.write(tex);
    quiet = false;
    const n = cur()[-1] as MQMatrix;
    if (n instanceof window.MathQuill.Matrix && to) cur().insAtRightEnd(n.blocks[to[0] * n.cols + to[1]]);
    return true;
  }
  /** moves right until the cursor is just after cmd */
  const leave = (cmd: MQNode) => { for (let i = 0; i < 40 && cur()[-1] !== cmd; i++) mq.keystroke('Right'); };
  const before = () => { const s = mq.selection(); return s.latex.slice(0, s.startIndex); };
  /** ∫, Σ, ∏ and lim x→a: what follows them is theirs, so a / after them starts after them */
  const boundary = (n: MQNode) => /^\\(?:o?int|sum|prod)\b/.test(n.latex().trim()) || (!!n.sub && /\\to/.test(n.sub.latex()));
  /** the fraction holding the cursor when it is d/dx, dy/dx, d²y/dx², ∂/∂x, and its bottom is done */
  const leibniz = (): MQNode | null => {
    const w = where();
    let cmd = w?.cmd, block = w?.block;
    // d²/dx²: the cursor may be in the ² of the bottom
    if (w && w.cmd.sup === w.block && w.cmd.parent?.parent?.ctrlSeq === '\\frac') { block = w.cmd.parent; cmd = block.parent; }
    if (!cmd || cmd.ctrlSeq !== '\\frac' || cmd.ends[1] !== block) return null;
    const top = (cmd.ends[-1] as MQNode).latex().replace(/\s/g, ''), bottom = (cmd.ends[1] as MQNode).latex().replace(/\s/g, '');
    return /^(?:d|\\partial|d\^\{?2\}?|d[a-zA-Z]|d\^\{?2\}?[a-zA-Z])$/.test(top) && /^(?:d[a-zA-Z]|\\partial[a-zA-Z])(?:\^\{?2\}?)?$/.test(bottom) ? cmd : null;
  };

  /** 2x dx/dt: / took all of 2x dx on top, but over a dt only dx goes there, so 2x steps out in front */
  const rateAlone = (): boolean => {
    const w = where();
    if (w?.seq !== '\\frac' || !w.upper || !atEnd() || !/^(?:d|\\partial)[a-zA-Z]$/.test(w.block.latex().replace(/\s/g, ''))) return false;
    const m = /^(.*\S)\s*((?:d|\\partial)\s*[a-zA-Z])$/.exec((w.cmd.ends[-1] as MQNode).latex().trim()), bottom = w.block.latex();
    if (!m || /\\$/.test(m[1])) return false;
    leave(w.cmd); mq.keystroke('Shift-Left'); mq.write(`${m[1]}\\frac{${m[2]}}{${bottom}}`); mq.keystroke('Left');
    return true;
  };

  /** standing under an ∫ or ∮ in the name of a curve, with nothing over it: ∫_C, ∮_γ, ∫_{C_1} */
  const along = (w: NonNullable<ReturnType<typeof where>>) => /^\\o?int$/.test(w.seq) && w.lower && !(w.cmd.ends[1] as MQNode).latex().trim() && CURVE.test(w.block.latex().replace(/\s/g, ''));

  /** several editor steps that the box hears of as one */
  const edit = (f: () => boolean) => { const was = quiet; quiet = true; try { return f(); } finally { quiet = was; } };
  const editor: Editor = {
    cursor: cur as never, isGrid: (n): n is Grid => n instanceof window.MathQuill.Matrix, keystroke: k => mq.keystroke(k), write: s => mq.write(s),
    type: t => type(t), leave: n => leave(n as never), swallowed: (n: Cell) => ownBracket.has(n as never),
  };
  const mx = opts.matrices ? matrixTyping(editor) : null;
  const letters = letterTyping({ ...editor, before: () => before(), cmd: s => mq.cmd(s) });
  /** text put in whole is no longer being said: its letters stay letters */
  let given = false;

  /** a typed key may take several editor steps (int, then into its bound): the box hears of it once */
  function typeOnce(t: string) {
    const was = quiet, l0 = mq.latex();
    quiet = true;
    try { type(t); } finally { quiet = was; }
    if (mq.latex() !== l0) changed();
  }

  /** one typed character, by the app's rules (see the top of this file), else as MathQuill types it */
  function type(t: string) {
    // typing over everything chosen (Ctrl+A, or a box that opened chosen) replaces it, as in any box
    { const sel = mq.selection(); if (sel.endIndex > sel.startIndex && sel.startIndex === 0 && sel.endIndex >= sel.latex.length) mq.keystroke('Backspace'); }
    if (t === '&' && grid('col')) return;
    if (mx?.type(t)) return;
    if (!given && letters.type(t)) return;
    const w = where();
    const big = w && (w.seq === '\\int' || w.seq === '\\oint' || w.seq === '\\sum' || w.seq === '\\prod');
    const inSub = w && w.cmd.sub === w.block;
    const inSup = w && w.cmd.sup === w.block;
    const limSub = inSub && /\\lim\s*$/.test(before().replace(/_\{[^{}]*$/, ''));
    // ∇ ⟨ √ ∫ Σ typed as characters (a keyboard or a paste that has them)
    const CHARS: Record<string, string> = { '∇': 'nabla', '√': 'sqrt', '∫': 'int', '∮': 'oint', 'Σ': 'sum', '∑': 'sum', '∏': 'prod', 'π': 'pi', '−': '-', '·': '*', '×': '*', '≤': '<=', '≥': '>=', '→': '->', '′': "'", '″': "''" };
    if (CHARS[t]) { for (const c of CHARS[t]) type(c); return; }
    if (t === '⟨') { mq.cmd('\\langle'); return; }
    if (t === '⟩') { if (w && /langle/.test(w.seq)) leave(w.cmd); return; }
    const OP = /^(?:[-+=<>,]|\\(?:le|ge|cdot|div|ne|to|times|pm))$/;
    // inf (or oo) then anything but a letter is ∞
    { const m = !/[a-zA-Z]/.test(t) && /(?:^|[^a-zA-Z\\])(inf|oo)$/.exec(before()); if (m) { for (let i = 0; i < m[1].length; i++) mq.keystroke('Backspace'); mq.cmd('\\infty'); } }
    // inter, intersect: int was ∫ at once, and with er after it, it is ∩
    if (t === 'r' && /\\int_\{e$/.test(before())) { while (/\\int\S*$/.test(before())) mq.keystroke('Backspace'); mq.cmd('\\cap'); return; }
    if (t === 't' && /\\cap\s*\\?sec\s*$/.test(before())) { for (let i = 0; i < 3; i++) mq.keystroke('Backspace'); return; }
    // int typed inside the bounds of another (int_0^1int …) or as iint / iiint: ∫ after ∫, each in the body of the last
    if (t === 't') {
      const m = /(?:^|[^a-zA-Z\\])(i{0,2})in$/.exec(before());
      if (m && (m[1] || big)) {
        for (let i = 0; i < m[1].length + 2; i++) mq.keystroke('Backspace');
        if (big) leave(w.cmd);
        for (let k = 0; k <= m[1].length; k++) { mq.typedText('i'); mq.typedText('n'); mq.typedText('t'); if (k < m[1].length) type(' '); }
        return;
      }
    }
    // a power -1 on a name is its inverse: tan^-1( and f^-1( go on after the power
    if (t === '(' && inSup && /^-1$/.test(w.block.latex().replace(/\s/g, ''))) leave(w.cmd);
    // the bottom of d/dx, dy/dx, d²y/dx² is done once something else comes
    { const lb = leibniz(); if (lb && atEnd() && /[ =+\-<>()]/.test(t)) { leave(lb); if (t === ' ') return; } }
    // d²y and d²/dx²: what comes next is after the ², not in it
    if (inSup && /[a-zA-Z/]/.test(t) && /(?:^|[^a-zA-Z\\])d\^\{2$/.test(before())) leave(w.cmd);
    // braces are how LaTeX groups bounds and powers; here the slots group them already
    if ((t === '{' || t === '}') && (big || inSub || inSup)) return;
    if (t === ' ') {
      // inside a bracket that was swallowed (1/(t + 1), e^(x + 1)), only its ) ends it
      if (w && ownBracket.has(w.cmd)) return;
      const empty = w && !w.block.latex().trim();
      // lim x: the space after lim (or after the n= Σ fills in) is just a space
      if ((limSub && empty) || ((w?.seq === '\\sum' || w?.seq === '\\prod') && w.lower && /^n=$/.test(w.block.latex().replace(/\s/g, '')))) return;
      // a space after the bottom of a fraction ends it, as in 1/2 x (but ln x on the bottom is ln of x)
      if (w?.seq === '\\frac' && w.upper && atEnd() && !empty && !/\\[a-z]+\s*$/.test(before())) return leave(w.cmd);
      if (big && w.lower) {
        // nothing in either bound: an indefinite ∫, so on to its body
        if (!(w.block.latex().trim()) && !(w.cmd.ends[1] as MQNode).latex().trim()) return leave(w.cmd);
        if (along(w)) return leave(w.cmd);
        return mq.keystroke('Up');
      }
      if (big) return leave(w.cmd);
      if ((inSub || inSup) && atEnd()) {
        leave(w.cmd);
        // and the bottom it was on: 1/x^2 dx
        const o = where();
        if (o && along(o)) return leave(o.cmd);
        if (o?.seq === '\\frac' && o.upper && atEnd() && !ownBracket.has(o.cmd)) leave(o.cmd);
      }
      return;
    }
    if (big && w.lower && t === '_' && !along(w)) return;
    if (big && w.lower && t === '^') return mq.keystroke('Up');
    if (big && w.upper && t === '^') return;
    // sum_{k=1}: n= was filled in for you; a letter and = takes its place
    if ((w?.seq === '\\sum' || w?.seq === '\\prod') && w.lower && t === '=' && /^n=[a-zA-Z]$/.test(w.block.latex().replace(/\s/g, ''))) {
      const v = w.block.latex().replace(/\s/g, '').slice(-1);
      for (let i = 0; i < 3; i++) mq.keystroke('Backspace');
      mq.typedText(v); mq.typedText('=');
      return;
    }
    if (t === '(' || t === '[') { const lb = leibniz(); if (lb && atEnd()) leave(lb); }
    // e^(x + 1), sqrt(x + 1): a ( straight into an empty power or root is the power's own bracket,
    // so it isn't drawn, and the ) that matches it steps back out
    if (t === '(' && w && !w.block.latex().trim() && (inSup || w.seq === '\\sqrt' || (w.seq === '\\frac' && w.upper))) { ownBracket.add(w.cmd); return; }
    if (t === ')' && w) {
      // the ) of a swallowed bracket, however deep inside it the cursor is: e^(−x^2)
      for (let b: MQNode | undefined = w.block; b?.parent?.ctrlSeq; b = b.parent.parent) {
        const c = b.parent;
        if (/^\\left/.test(c.ctrlSeq!)) break;
        if (ownBracket.has(c)) { while (where() && where()!.cmd !== c) leave(where()!.cmd); return leave(c); }
      }
    }
    // + − = < > after the bottom of a fraction come after the fraction, as typed on one line: x/3 + x/4 = 7
    // (1/(x + 1) keeps them: its bracket holds them)
    if ('+-=<>'.includes(t) && w?.seq === '\\frac' && w.upper && atEnd() && w.block.latex().trim() && !ownBracket.has(w.cmd)) { leave(w.cmd); return type(t); }
    // and inside it, + − = don't end the power early: 2^(x + 1)
    if ('+-=<>'.includes(t) && inSup && ownBracket.has(w.cmd)) { mq.write(t); return; }
    // a ) for a bracket outside: out of the power, root or fraction first (d/dx(x^3))
    if ((t === ')' || t === ']') && w && (inSup || inSub || w.seq === '\\sqrt' || w.seq === '\\frac') && (t === ')' ? /\\left\(/ : /\\left\[/).test(before())) { leave(w.cmd); return type(t); }
    // ÷ 3 in the both-sides box: a / with nothing before it is the operation, not a fraction
    if (t === '/' && !mq.latex()) { mq.cmd('\\div'); return; }
    // (x + 1)/(x − 1): a bracket alone on top of a fraction is only grouping, so it goes
    const left = cur()[-1];
    if (t === '/' && left && /^\\left\(.*\\right\)$/.test(left.latex().trim()) && (!left[-1] || OP.test((left[-1] as MQNode).latex().trim()) || boundary(left[-1] as MQNode))) {
      const inner = left.latex().trim().slice(6, -7);
      mq.keystroke('Shift-Left'); mq.keystroke('Backspace');
      mq.cmd('\\frac'); mq.write(inner); mq.keystroke('Down');
      return;
    }
    // / after lim x→0 sin x, ∫ … or Σ …: the fraction is of what comes after them, not of the limit
    if (t === '/') {
      let k = 0, n = cur()[-1];
      for (; n; n = n[-1], k++) {
        const l = n.latex().trim();
        if (OP.test(l)) break;
        if (boundary(n)) {
          if (!k) { mq.cmd('\\frac'); return; }
          for (let j = 0; j < k; j++) mq.keystroke('Shift-Left');
          mq.typedText('/');
          return;
        }
      }
    }
    // _ with nothing before it is a slot to fill, □: e^_ and _^2 + 1 in the f menu (x_1 is still x₁)
    if (t === '_' && (!cur()[-1] || /[-+=*/(,]$|\\(?:cdot|div|le|ge|left\()$/.test(before()))) { mq.write('□'); return; }
    // -> is →
    if (t === '>' && /-$/.test(before())) { mq.keystroke('Backspace'); mq.cmd('\\to'); return; }
    // in a subscript (lim x → 0⁺), - and + belong to it
    if ((t === '-' || t === '+') && limSub) { mq.write(t); return; }
    mq.typedText(t);
    if (/[a-zA-Z]/.test(t)) edit(rateAlone);
    // lim takes the cursor under it at once
    if (t === 'm' && /\\lim\s*$/.test(before())) mq.cmd('_');
  }

  // LaTeX the editor can't read: shown as code in its place, kept exactly, drawn again once it reads
  let raw: string | null = null, rawEl: HTMLElement | null = null;
  function showRaw(s: string) {
    raw = s;
    if (!rawEl) {
      rawEl = document.createElement('code');
      rawEl.className = 'mf-raw';
      rawEl.contentEditable = 'plaintext-only';
      rawEl.spellcheck = false;
      rawEl.title = 'Kept as LaTeX: the editor can\'t draw this yet. Edit it here; it is drawn as soon as it can be';
      rawEl.addEventListener('input', () => { raw = rawEl!.textContent ?? ''; });
      rawEl.addEventListener('blur', () => { if (raw !== null) tryMath(); });
      rawEl.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); tryMath(); if (raw === null) mq.focus(); }
        e.stopPropagation();
      });
      host.append(rawEl);
    }
    rawEl.textContent = s;
    host.classList.add('mf-israw');
  }
  function hideRaw() { raw = null; rawEl?.remove(); rawEl = null; host.classList.remove('mf-israw'); }
  function tryMath() {
    const s = raw ?? '';
    quiet = true; mq.latex(forMQ(s)); quiet = false;
    if (mq.latex() || !s.trim()) { hideRaw(); host.dispatchEvent(new Event('input', { bubbles: true })); }
  }

  const f: MathField = {
    el: host,
    latex: () => raw ?? fromMQ(mq.latex()),
    setLatex(s: string) {
      quiet = true; mq.latex(forMQ(s)); quiet = false; alongs();
      // maths the editor can't draw is never lost: it stays as its LaTeX, which you can edit
      if (s.trim() && !mq.latex()) showRaw(s); else hideRaw();
      host.classList.toggle('mf-empty', s === '');
    },
    get value() { return latexToText(mq.latex()); },
    set value(text: string) {
      // typed in key by key, as you would type it: the text keeps its shape (I(5) stays a call of I
      // even before I means anything, and a start like f( stays open)
      quiet = given = true;
      mq.latex('');
      for (const ch of text) type(ch);
      quiet = given = false;
      host.classList.toggle('mf-empty', mq.latex() === '');
    },
    before,
    caretAt(i: number) { const l = mq.latex(); mq.selection({ latex: l, startIndex: i, endIndex: i }); },
    selectRange(from: number, to: number) { const l = mq.latex(); mq.selection({ latex: l, startIndex: from, endIndex: to }); },
    typeText(s: string) { for (const ch of s) typeOnce(ch); },
    splice(from: number, to: number, tex: string) {
      const l = mq.latex();
      quiet = true;
      mq.latex(forMQ(l.slice(0, from) + tex.replace('$', '\\square ') + l.slice(to)));
      quiet = false;
      // the □ marks where the cursor goes: stand after it and take it away
      const now = mq.latex(), m = /\\square\s?/.exec(now);
      if (m) { const at = m.index + m[0].length; mq.selection({ latex: now, startIndex: at, endIndex: at }); mq.keystroke('Backspace'); }
      else changed();
    },
    focus: () => (rawEl ? rawEl.focus() : mq.focus()),
    blur: () => mq.blur(),
    select: () => mq.select(),
    get placeholder() { return host.dataset.placeholder ?? ''; },
    set placeholder(p: string) { host.dataset.placeholder = p; },
    shown: (found, tail = '') => { let root: MQNode = cur().parent; while (root.parent) root = root.parent; return showFound(host, root as unknown as FieldNode, drawn, found, tail); },
  };
  f.placeholder = opts.placeholder ?? '';
  host.classList.add('mf-empty');
  FIELDS.set(host, f);
  return f;
}
