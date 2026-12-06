// What the rows of a display claim, one after another, for the engine to check (port.check). Pure.
// A book's derivation says two kinds of thing: a chain (a = b, then a row "= c" under it: b = c for
// every value), and steps (2x + 3 = 7, then x = 2 under it, or after \implies: the same solutions).
// A row with words, commas or relations the engine can't weigh (\in, \approx, \to) claims nothing
// and breaks the chain; a row that names something new (f(x) = …, then g(x) = …) is a definition,
// not a step. tests/steps.test.ts
export type Rel = '=' | '<' | '>' | '≤' | '≥';
/** rel: a link of a chain, a rel b for every value; ⇒: line b follows from line a one way (\implies:
 *  more solutions are allowed). No rel: line b says what line a says (soft: rows that may be a system
 *  written one under another, so only a step that keeps some solutions counts) */
export interface Claim { row: number; a: string; b: string; rel?: Rel | '⇒'; soft?: true }

const REL: Record<string, Rel | 'imp' | 'iff' | 'other'> = {
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', lt: '<', gt: '>',
  implies: 'imp', Rightarrow: 'imp', Longrightarrow: 'imp', therefore: 'imp', iff: 'iff', Leftrightarrow: 'iff', Longleftrightarrow: 'iff', begin: 'other',
  ne: 'other', neq: 'other', approx: 'other', sim: 'other', simeq: 'other', cong: 'other', equiv: 'other', in: 'other', notin: 'other',
  subset: 'other', subseteq: 'other', supset: 'other', supseteq: 'other', to: 'other', mapsto: 'other', mid: 'other', perp: 'other',
  parallel: 'other', propto: 'other', ll: 'other', gg: 'other', prec: 'other', succ: 'other', colon: 'other', coloneqq: 'other',
  Leftarrow: 'other', impliedby: 'other', forall: 'other', exists: 'other', quad: 'other', qquad: 'other', text: 'other', mbox: 'other',
  textrm: 'other', textit: 'other', textbf: 'other', intertext: 'other', vdots: 'other', dots: 'other', ldots: 'other', cdots: 'other',
};
const TEX: Record<Rel, string> = { '=': '=', '<': '<', '>': '>', '≤': '\\le', '≥': '\\ge' };

type Tok = { seg: string } | { rel: Rel | 'imp' | 'iff' };

/** a row cut at its relations outside brackets, or null when it says something the engine can't check */
function cut(row: string): Tok[] | null {
  let s = row.replace(/\\(?:label|tag)\*?\{[^{}]*\}|\\(?:nonumber|notag|displaystyle)\b|&/g, ' ')
    // (a note at the end of a row, {\text{ (by definition)}}, says why, not what)
    .replace(/(?:\\q?quad|\\[,;:]|\s)*\{?\s*\\(?:text|mbox|textrm)\s*\{\s*\([^{}]*(?:\{[^{}]*\}[^{}]*)*\)\s*\}\s*\}?\s*[.,;]?\s*$/, '').replace(/(?:\\[,;:!]|\s)*[.,;](?:\\[,;:!]|\s)*$/, '').trim();
  if (!s) return null;
  // braces that only group (\frac{1}{6}\left\{6+13\right\}) are brackets; a set keeps its \{ \}
  for (let k = 0; k < 4 && /\\left\\\{/.test(s); k++) s = s.replace(/\\left\\\{((?:(?!\\left\\\{|\\right\\\})[^,:<>=|])*)\\right\\\}/g, (m, x: string) => (/\\mid|\\in\b/.test(x) ? m : `\\left(${x}\\right)`));
  // vectors, points and norms ((2,4), f(x,y), ||v||, \langle 1,6\rangle): the engine's letters are numbers
  { const st: string[] = []; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\\') { i++; continue; } if ('([{'.includes(c)) st.push(c); else if (')]}'.includes(c)) st.pop(); else if (c === ',' && st.length && st[st.length - 1] !== '{') return null; } }
  if (/\|\||\\\||\\[Vv]ert\b|\\[lr]Vert\b|\\langle\b|\\times\b/.test(s)) return null;
  // sets of numbers (\{1.1, 0.1\}), rows and columns written in brackets ([-\sin t\,\,\cos t]), and letters
  // indexed by a bound letter (x_i in \prod_{i=1}^3 x_i^{\alpha_i}): not numbers the engine can weigh
  if (/\\\{[^{}]*,/.test(s) || /[[(][^[\]()]*\\[,;]\s*\\[,;][^[\]()]*[\])]/.test(s)) return null;
  for (const m of s.matchAll(/_\{\s*([a-zA-Z])\s*=/g)) if (new RegExp(`_\\{?\\s*${m[1]}\\s*\\}?(?![a-zA-Z=\\s])`).test(s.replace(m[0], ''))) return null;
  // a limit, sum or product followed by more terms (\lim_{h\to 0} 8h^4 + 120h^3): how far it reaches is
  // what the book means, not what the symbols say
  if (/\\(?:lim|sum|prod)(?![a-zA-Z])/.test(s) && /\\(?:lim|sum|prod)(?:_\{[^{}]*\}|_[a-zA-Z0-9])?(?:\^\{[^{}]*\}|\^[a-zA-Z0-9])?\s*[^=<>]*?[^\s=<>(\[{^_][+-]/.test(s.replace(/\{[^{}]*\}/g, '{}').replace(/\([^()]*\)/g, '()'))) return null;
  // words joining two statements, even in braces ({\text{ and }}): the row says two things, not one
  if (/\\(?:text|mbox|textrm|textit|mathrm|quad\s*\\text)\s*\{\s*(?:and|or|if|iff|for|where|when|whenever|with|so|then|since|but|hence|thus|i\.e\.|e\.g\.|for all|for some|all|each|every|is|are|as|at|on|in)\b/.test(s)) return null;
  const out: Tok[] = [];
  let depth = 0, from = 0;
  const push = (to: number, rel: Rel | 'imp' | 'iff', next: number) => { out.push({ seg: s.slice(from, to).trim() }, { rel }); from = next; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const name = /^\\([a-zA-Z]+)/.exec(s.slice(i))?.[1];
      if (!name) { const n = s[i + 1]; if (n === '{') depth++; if (n === '}') depth--; i++; continue; }
      if (name === 'left') depth++;
      else if (name === 'right') depth--;
      else if (depth === 0 && REL[name] === 'other') return null;
      else if (depth === 0 && REL[name]) { push(i, REL[name] as Rel | 'imp' | 'iff', i + 1 + name.length); }
      i += name.length;
      // \left( \right): the bracket after them is theirs
      if ((name === 'left' || name === 'right') && /[()[\]|.]/.test(s[i + 1] ?? '')) i++;
      continue;
    }
    if ('{(['.includes(c)) depth++;
    else if ('})]'.includes(c)) depth--;
    else if (depth === 0) {
      if (c === ',' || c === ';' || c === ':' || c === '≠' || c === '≈' || c === '∈' || c === '→') return null;
      if (c === '=' || c === '<' || c === '>' || c === '≤' || c === '≥') push(i, c as Rel, i + 1);
      else if (c === '⇒' || c === '⇔') push(i, c === '⇒' ? 'imp' : 'iff', i + 1);
    }
    if (depth < 0) return null;
  }
  if (depth !== 0) return null;
  out.push({ seg: s.slice(from).trim() });
  // a piece of one long formula broken over rows (multline: a + b + \\ c = d) is not a claim of its own
  if (/^[+\-*/]|(?:[+\-*/]|\\cdot|\\times)\s*$/.test(s)) return null;
  // i as the imaginary unit (e^{i\pi}, i^2): the engine's letters are real, so it can't judge it
  if (/(?:^|[^\\a-zA-Z])i\s*\^|e\^\{[^}]*\bi\b|\\mathrm\{i\}/.test(s) && !/_\{?i\b/.test(s)) return null;
  return out;
}

/** a name standing alone (y, f(x), \alpha_1, \mathbf{v}): what a definition puts on the left */
const LONE = /^(?:\\(?:mathbf|mathcal|mathrm|mathbb|boldsymbol|vec|hat|bar|tilde|operatorname)\s*\{[^{}]*\}|\\[a-zA-Z]+|[a-zA-Z])(?:\s*_(?:\{[^{}]*\}|[a-zA-Z0-9]))?\s*'*(?:\s*\^\{?\*\}?)?(?:\s*(?:\(|\\left\()[^()]*(?:\)|\\right\)))?$/;
const lone = (s: string) => LONE.test(s.trim());
const GREEK = /\\(alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Sigma|Phi|Psi|Omega)(?![a-zA-Z])/g;
/** the letters a line uses (roughly: commands taken out, Greek letters kept by name) */
const letters = (s: string) => new Set([...(s.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-zA-Z]/g) ?? []), ...[...s.matchAll(GREEK)].map(m => m[1])]);
/** the letters a side doesn't bind: k in \sum_{k=1}, x in \int … dx, n in \lim_{n\to\infty} */
function free(s: string): Set<string> {
  const all = letters(s), bound = new Set<string>();
  for (const m of s.matchAll(/_\{?\s*\\?([a-zA-Z]+)\s*(?:=|\\to\b|\\rightarrow\b)/g)) bound.add(m[1]);
  if (/\\i+nt\b/.test(s)) for (const m of s.matchAll(/(?:\\[,;!]|\s|\b)d\s*([a-zA-Z])\b/g)) bound.add(m[1]);
  for (const x of bound) all.delete(x);
  return all;
}
/** one set inside the other */
const nested = (a: Set<string>, b: Set<string>) => [...a].every(x => b.has(x)) || [...b].every(x => a.has(x));
/** the small letters of analysis (ε, δ): an inequality with them leans on a hypothesis said in words */
const HYP = /\\(?:epsilon|varepsilon|delta|eta)(?![a-zA-Z])/;
/** an integral with no bounds: known only up to a constant, so its chain is not compared */
const INDEF = /\\int(?!\s*_|\s*\\limits)/;

interface St { segs: string[]; rels: Rel[]; arrow: false | 'imp' | 'iff' }

/** what each row after the first claims (and a row's own chain a = b = c) */
export function claims(rows: string[]): Claim[] {
  const out: Claim[] = [];
  let cur: { start: string; end: string; eq: string | null; indef: boolean } | null = null;
  const toks = rows.map(cut);
  const link = (row: number, a: string, rel: Rel, b: string, indef: boolean) => {
    if (indef || INDEF.test(a + b) || (rel !== '=' && HYP.test(a + b))) return;
    // a link whose free letters come or go puts in what the words around it say (x = 1/2 given above:
    // \sqrt{x^2+y^2} = \sqrt{1/4 + y^2}; T(x) = -5x said in a sentence): the engine can't see those
    // (an inequality may well drop letters: a bound)
    const A = free(a), B = free(b);
    if (rel === '=' && (A.size !== B.size || [...A].some(x => !B.has(x)))) return;
    out.push({ row, a, b, rel });
  };
  rows.forEach((_, row) => {
    const t = toks[row];
    if (!t) { cur = null; return; }
    // statements: the row cut at its arrows (2x = 4 \implies x = 2)
    const sts: St[] = [];
    let st: St = { segs: [], rels: [], arrow: false };
    for (const x of t) {
      if ('seg' in x) st.segs.push(x.seg);
      else if (x.rel === 'imp' || x.rel === 'iff') { sts.push(st); st = { segs: [], rels: [], arrow: x.rel }; }
      else st.rels.push(x.rel);
    }
    sts.push(st);
    // the row under this one starts at = (or ≤): this row's own relation is a link of that chain
    const next = toks[row + 1], chained = !!next && 'seg' in next[0] && !next[0].seg && !!next[1] && 'rel' in next[1] && next[1].rel !== 'imp' && next[1].rel !== 'iff';
    sts.forEach((st, j) => {
      const { segs, rels } = st;
      if (segs.every(s => !s)) return;
      if (segs.some((s, i) => !s && i > 0)) { cur = null; return; }
      const bare = !segs[0], last = j === sts.length - 1;
      const indef = bare && cur && !st.arrow ? cur.indef : segs.some(x => INDEF.test(x));
      // a row that goes on from the one above (= c): its first link is the last side above to this one
      if (bare && cur && !st.arrow) link(row, cur.end, rels[0], segs[1], indef);
      for (let i = bare ? 1 : 0; i < rels.length; i++) {
        // the first relation is a link when the chain goes on (a = b = c, or a = b over = c), its left
        // side is not a name being defined (y = …), or it is a fact about numbers alone (\sqrt 2 < 1.5)
        const numbers = !letters(segs[0] + segs[1]).size && rels.length === 1;
        if (i === 0 && !numbers && (lone(segs[0]) || !(rels.length > 1 || (last && chained)))) continue;
        link(row, segs[i], rels[i], segs[i + 1], indef);
      }
      const start = bare ? (cur && !st.arrow ? cur.start : '') : segs[0];
      const eq = start && !indef ? lineOf(start, rels, segs[segs.length - 1]) : null;
      // a new line, under another or after an arrow: a step from that line to this one
      if (!bare && cur?.eq && eq && (st.arrow || j === 0)) {
        const before = cur.start, A = letters(cur.eq), B = letters(eq);
        const ineq = /[<>]|\\[lg]e/.test(cur.eq + eq);
        // (rows with no letter in common are two facts, e^{i\pi} + 1 = 0 under a derivative; rows whose
        // letters come and go, |f(x) − L| < ε over |x − 2| < δ, lean on words around them: not steps)
        const step = st.arrow || ([...A].some(l => B.has(l)) && nested(A, B) && !(lone(before) && lone(start) && before.replace(/\s/g, '') !== start.replace(/\s/g, '')));
        if (step && !(ineq && HYP.test(cur.eq + eq))) {
          // (two rows that each give a letter a value, 2/6 = α over 0 = α, may be a system: soft too)
          const val = (a: string, b: string) => (lone(a) && !letters(b).size) || (lone(b) && !letters(a).size);
          const soft = !st.arrow && ((A.size > 1 && B.size > 1) || (val(before, cur.end) && val(start, segs[segs.length - 1])));
          out.push({ row, a: cur.eq, b: eq, ...(st.arrow === 'imp' ? { rel: '⇒' as const } : {}), ...(soft ? { soft: true as const } : {}) });
        }
      }
      cur = { start, end: segs[segs.length - 1], eq, indef };
    });
  });
  return out;
}

/** a chain read as one line: a = b = c says a = c; a = b ≤ c says a ≤ c; < and > mixed say nothing */
function lineOf(start: string, rels: Rel[], end: string): string | null {
  if (!rels.length) return null;
  const ords = rels.filter(r => r !== '=');
  if (!ords.length) return `${start} = ${end}`;
  const up = ords.every(r => r === '<' || r === '≤'), down = ords.every(r => r === '>' || r === '≥');
  if (!up && !down) return null;
  const strict = ords.some(r => r === '<' || r === '>');
  return `${start} ${TEX[up ? (strict ? '<' : '≤') : strict ? '>' : '≥']} ${end}`;
}
