// Typing a matrix in a maths box, written the way it is said: [1 2; 3 4]. A space goes to the next
// entry, ; to the next row, | draws the bar of an augmented matrix and ] ends it; it is a grid from
// the first space on. An operator after a space joins what it stands between (x + 1 is one entry),
// and a minus stays with the number it touches (1 -2 is two). Only for mathfield.ts, which owns the
// editor: this file is handed the few things of it that it needs.
import { OPERATORS } from '../engine/parse';

export interface Cell { parent: Cell; ctrlSeq?: string; ends: Record<number, Cell | 0>; latex(): string; [-1]: Cell | 0; [1]: Cell | 0 }
export interface Grid extends Cell { env: string; spec: string; rows: number; cols: number; blocks: Cell[] }
export interface Editor {
  cursor(): { parent: Cell; [-1]: Cell | 0; [1]: Cell | 0; insRightOf(n: Cell): void; insAtRightEnd(n: Cell): void };
  isGrid(n: unknown): n is Grid;
  keystroke(k: string): void;
  write(tex: string): void;
  /** types one character by the box's own rules */
  type(t: string): void;
  leave(n: Cell): void;
  /** a bracket the box swallowed (e^(x + 1)): only its own ) ends it */
  swallowed(n: Cell): boolean;
}

/** what is typed isn't finished: an operator or a function's name is waiting for what comes next */
const WAITS = new RegExp(`(?:[-+=*/,<>]|\\\\(?:cdot|times|div|pm|le|ge|to|d|partial|${OPERATORS.join('|')}))\\s*$`);
const barOf = (g: Grid) => (g.env === 'array' && g.spec.includes('|') ? g.spec.slice(0, g.spec.indexOf('|')).replace(/[^a-z]/g, '').length : 0);
/** a, b at the top level of a bracket's content */
const commas = (s: string) => { const out = ['']; let d = 0; for (const c of s) { if ('{([⟨'.includes(c)) d++; else if ('})]⟩'.includes(c)) d--; if (c === ',' && !d) out.push(''); else out[out.length - 1] += c; } return out; };

export function matrixTyping(ed: Editor) {
  /** the bracket or grid the cursor is in, if nothing with an ending of its own is in between */
  const around = (): { cell: Cell; host: Cell; grid: Grid | null; inner: boolean } | null => {
    for (let b = ed.cursor().parent, inner = false; b?.parent?.ctrlSeq; b = b.parent.parent, inner = true) {
      const c = b.parent;
      if (ed.isGrid(c)) return { cell: b, host: c, grid: c, inner };
      if (/^\\left\s*\[/.test(c.ctrlSeq!)) return { cell: b, host: c, grid: null, inner };
      if (/^\\left/.test(c.ctrlSeq!) || ed.swallowed(c) || /^\\(?:int|sum|prod)/.test(c.ctrlSeq!)) return null;
    }
    return null;
  };
  const cellsOf = (g: Grid) => Array.from({ length: g.rows }, (_, y) => g.blocks.slice(y * g.cols, (y + 1) * g.cols).map(b => b.latex()));

  /** the grid written again, with the cursor at the end of one entry (or after it all) */
  function put(host: Cell, cells: string[][], bar: number, to: [number, number] | null) {
    // an augmented grid sits in a bracket of its own: both go together
    const outer = host.parent?.parent;
    if (ed.isGrid(host) && host.env === 'array' && outer?.ctrlSeq && /^\\left\s*\[/.test(outer.ctrlSeq)) host = outer;
    const cols = cells[0].length;
    // (an empty last row is written {}: LaTeX reads \\ before \end as no row at all)
    const body = cells.map((r, i) => (cols === 1 && i && blank(r[0]) ? '{}' : r.join('&'))).join('\\\\');
    const tex = cells.length === 1 && cols === 1 ? `\\left[${cells[0][0]}\\right]`
      : bar ? `\\left[\\begin{array}{${'c'.repeat(bar)}|${'c'.repeat(Math.max(1, cols - bar))}}${body}\\end{array}\\right]` : `\\begin{bmatrix}${body}\\end{bmatrix}`;
    ed.cursor().insRightOf(host); ed.keystroke('Shift-Left'); ed.keystroke('Backspace'); ed.write(tex);
    if (!to) return;
    let n = ed.cursor()[-1] as Cell;
    if (!ed.isGrid(n)) { const b = n.ends[-1] as Cell, g = b.ends[-1]; if (g && ed.isGrid(g)) n = g; else { ed.cursor().insAtRightEnd(b); return; } }
    if (ed.isGrid(n)) ed.cursor().insAtRightEnd(n.blocks[to[0] * n.cols + to[1]]);
  }
  const blank = (s: string) => !s.trim();
  /** a last column nothing was typed in (a space before ; or ]) is not a column */
  const trimmed = (cells: string[][], bar: number) => { while (cells[0].length > 1 && cells[0].length > bar + (bar ? 1 : 0) && cells.every(r => blank(r[r.length - 1]))) cells.forEach(r => r.pop()); return cells; };

  /** one typed character: true when it was the matrix's */
  function type(t: string): boolean {
    if (!' ;|],-+*/=^_'.includes(t)) return false;
    // [x sin x]_0^1: the bracket of an evaluated integral after all, not a row of a matrix
    const last = ed.cursor()[-1];
    if (t === '_' && last && ed.isGrid(last) && last.env === 'bmatrix' && last.rows === 1) {
      const row = cellsOf(last)[0].join(' ');
      ed.keystroke('Shift-Left'); ed.keystroke('Backspace'); ed.write(`\\left[${row}\\right]`);
      return false;
    }
    const at = around();
    if (!at) return false;
    const g = at.grid, i = g ? g.blocks.indexOf(at.cell) : 0, r = g ? Math.floor(i / g.cols) : 0, c = g ? i % g.cols : 0;
    const text = at.cell.latex(), bar = g ? barOf(g) : 0;
    if (t === ']') {
      if (!g) return false;
      const cells = trimmed(cellsOf(g), bar);
      if (cells[0].length < g.cols) { put(g, cells, bar, null); return true; }
      const outer = g.parent?.parent;
      ed.leave(g);
      if (g.env === 'array' && outer?.ctrlSeq && /^\\left\s*\[/.test(outer.ctrlSeq)) ed.leave(outer);
      return true;
    }
    if (t === ';') {
      if (blank(text) && !g) return true;
      const cells = trimmed(g ? cellsOf(g) : [commas(text)], bar);
      cells.splice(r + 1, 0, cells[0].map(() => ''));
      put(at.host, cells, bar, [r + 1, 0]);
      return true;
    }
    if (t === ' ' || (t === ',' && g)) {
      // x - 1 with spaces: the minus was between two things, not the sign of a new entry
      if (g && t === ' ' && text.trim() === '-' && c > 0 && !blank(g.blocks[i - 1].latex())) return joinBack(g, r, c, '-');
      if (blank(text) || WAITS.test(text)) return true;
      if (g && c + 1 < g.cols) { ed.cursor().insAtRightEnd(g.blocks[i + 1]); return true; }
      if (g && r > 0) return true; // the rows below are as long as the first
      const cells = g ? cellsOf(g) : [[text]];
      cells.forEach(row => row.push(''));
      put(at.host, cells, bar, [r, c + 1]);
      return true;
    }
    if (!g) return false;
    if (t === '|') {
      if (at.inner) return false;
      if (bar && r > 0) {
        if (blank(text) && c === bar) return true;
        if (!blank(text) && c + 1 === bar) { ed.cursor().insAtRightEnd(g.blocks[i + 1]); return true; }
        return false;
      }
      if (bar || r > 0 || (blank(text) && c === 0)) return false;
      const cells = cellsOf(g);
      if (!blank(text)) { if (c + 1 === g.cols) cells.forEach(row => row.push('')); put(g, cells, c + 1, [0, c + 1]); } else put(g, cells, c, [0, c]);
      return true;
    }
    // an operator typed into a fresh entry belongs to the one before it
    if ('+*/=^_'.includes(t) && blank(text) && c > 0 && !blank(g.blocks[i - 1].latex())) return joinBack(g, r, c, t);
    return false;
  }
  function joinBack(g: Grid, r: number, c: number, op: string): true {
    const cells = cellsOf(g), bar = barOf(g);
    cells[r][c] = '';
    if (c === cells[0].length - 1 && cells.every(row => blank(row[c]))) cells.forEach(row => row.pop());
    put(g, cells, bar && bar >= cells[0].length ? 0 : bar, [r, c - 1]);
    ed.type(op);
    return true;
  }

  /** Backspace at the start of an entry: an empty row or column goes, else back to the entry before */
  function back(): boolean {
    const at = around();
    if (!at?.grid || at.inner || ed.cursor()[-1]) return false;
    const g = at.grid, i = g.blocks.indexOf(at.cell), r = Math.floor(i / g.cols), c = i % g.cols, cells = cellsOf(g), bar = barOf(g);
    if (cells.every(row => row.every(blank))) { put(g, [['']], 0, [0, 0]); return true; }
    if (g.rows > 1 && cells[r].every(blank)) { cells.splice(r, 1); put(g, cells, bar, r ? [r - 1, g.cols - 1] : [0, 0]); return true; }
    if (g.cols > 1 && cells.every(row => blank(row[c]))) { cells.forEach(row => row.splice(c, 1)); put(g, cells, bar > c || bar >= cells[0].length ? bar - 1 : bar, [r, Math.max(0, c - 1)]); return true; }
    // the bar goes before the entry on its right does
    if (bar && c === bar && r === 0) { put(g, cells, 0, [0, c]); return true; }
    if (i > 0) ed.cursor().insAtRightEnd(g.blocks[i - 1]);
    return true;
  }
  return { type, back };
}
