// Typing a letter that wears something in a maths box, written the way it is said: xbar, thetahat, xdot,
// uvec, or vec u, bold u (a space, then its letter), and u dot v or u cross v for the products of two. A number after such a
// letter is its index, as after any other. Ctrl+B makes the letter before the cursor bold, or plain again.
// Only for mathfield.ts, which owns the editor: this file is handed the few things of it that it needs.
import { GREEK } from '../engine/letters';
import type { Cell, Editor } from './matrixfield';

export interface LetterEditor extends Editor {
  /** the LaTeX before the cursor */
  before(): string;
  /** opens a LaTeX command with the cursor in it */
  cmd(s: string): void;
}

const WORN = /^\\(?:bar|hat|tilde|vec|dot|ddot|mathbf)$/;
/** what is typed after a letter, on it: xbar */
const AFTER = /(bar|hat|tilde|vec|ddot|dot)$/;
/** and before it, with a space: vec u */
const FIRST = /(bold|bf|bar|hat|tilde|vec|dot|cross)$/;
/** Greek letters by name; some turn into their letter as they are typed (theta), mu could be m·u */
const NAMES = Object.values(GREEK);
/** the longest of them that ends here: muhat is μ̂ */
const named = (s: string) => NAMES.filter(n => s.endsWith(n)).sort((a, b) => b.length - a.length)[0];
const digits = (n: Cell | 0 | undefined) => !!n && /^\d+$/.test(n.latex().trim());

export function letterTyping(ed: LetterEditor) {
  /** the LaTeX before the cursor when a space was last typed: x bar isn't xbar */
  let gap: string | null = null;
  const seq = (n: Cell | 0) => (n && n.ctrlSeq ? n.ctrlSeq.trim() : '');
  const worn = (n: Cell | 0): n is Cell => WORN.test(seq(n));
  /** the letter wearing something that the cursor is inside */
  const inside = () => { const c = ed.cursor().parent?.parent; return c && worn(c) ? c : null; };
  /** a letter, by itself */
  const letter = (n: Cell | 0): n is Cell => {
    const l = n ? n.latex().trim() : '';
    return /^[a-zA-Z]$/.test(l) || (l[0] === '\\' && NAMES.includes(l.slice(1)));
  };
  const back = (n: number) => { for (let i = 0; i < n; i++) ed.keystroke('Backspace'); };
  /** the piece before the cursor, written another way */
  const instead = (tex: string) => { ed.keystroke('Shift-Left'); ed.keystroke('Backspace'); ed.write(tex); };

  /** one typed character: true when it was taken here */
  function type(t: string): boolean {
    const w = inside();
    if (w && !ed.cursor()[1]) {
      const had = (w.ends[-1] as Cell).latex().trim();
      if (!had) return t === ' ';
      // one letter, or a name on its way to being one (vec theta)
      if (NAMES.some(n => n.startsWith(had + t))) return false;
      ed.leave(w);
      if (NAMES.includes(had)) instead(`${seq(w)}{\\${had}}`);
      if (t === ' ') return true;
    }
    const left = ed.cursor()[-1];
    if (/^\d$/.test(t) && left) {
      const sub = (left as Cell & { sub?: Cell }).sub;
      if (worn(left)) { ed.write(`_{${t}}`); return true; }
      if (sub && digits(sub) && worn(left[-1])) { ed.cursor().insAtRightEnd(sub); ed.write(t); ed.leave(left); return true; }
    }
    const b = ed.before();
    if (t === ' ') {
      const word = FIRST.exec(b)?.[1], rest = word ? b.slice(0, -word.length) : '';
      const alone = !!word && (rest === gap || !/[a-zA-Z]$/.test(rest));
      gap = b;
      if (!word || !alone) return false;
      if (word === 'dot' || word === 'cross') {
        // u dot v, u cross v: something has to stand before it
        if (!rest || !/<[^<>]*>$/.test(rest) && /(?:[-+=<>(|,]|\\(?:cdot|times|le|ge|left\())\s*$/.test(rest)) return false;
        back(word.length); ed.cmd(word === 'dot' ? '\\cdot' : '\\times');
        return true;
      }
      back(word.length); ed.cmd(word === 'bold' || word === 'bf' ? '\\mathbf' : `\\${word}`);
      return true;
    }
    const word = /[a-z]/.test(t) && AFTER.exec(b + t)?.[1];
    if (!word) return false;
    const rest = (b + t).slice(0, -word.length);
    // the letter is the piece before the word, typed right before it
    let n: Cell | 0 = left;
    for (let i = 0; i < word.length - 1 && n; i++) n = n[-1];
    if (!letter(n) || rest === gap) return false;
    const name = named(rest), whole = name && !/\\$/.test(rest.slice(0, -name.length)) && !(gap !== null && gap.length > rest.length - name.length && rest.startsWith(gap));
    back(word.length - 1 + (whole ? name.length - 1 : 0)); instead(`\\${word}{${whole ? `\\${name}` : n.latex().trim()}}`);
    return true;
  }

  /** Ctrl+B */
  function bold() {
    const w = inside(), left = ed.cursor()[-1];
    if (w) { ed.leave(w); return; }
    if (left && seq(left) === '\\mathbf') instead((left.ends[-1] as Cell).latex());
    else if (letter(left)) instead(`\\mathbf{${left.latex().trim()}}`);
    else ed.cmd('\\mathbf');
  }
  return { type, bold };
}
