// What the rows of a display claim, one after another, for the engine to check (port.check). Pure.
// A book's derivation says two kinds of thing: a chain (a = b, then a row "= c" under it: b = c for
// every value), and steps (2x + 3 = 7, then x = 2 under it, or after \implies: the same solutions).
// A row with words, commas or relations the engine can't weigh (\in, \approx, \to) claims nothing
// and breaks the chain; a row that names something new (f(x) = …, then g(x) = …) is a definition,
// not a step. tests/steps.test.ts
export type Rel = '=' | '<' | '>' | '≤' | '≥';
/** rel: a link of a chain, a rel b for every value. No rel: line b follows from line a (soft: rows
 *  that may be a system written one under another, so only a step that keeps some solutions counts) */
export interface Claim { row: number; a: string; b: string; rel?: Rel; soft?: true }

const REL: Record<string, Rel | 'imp' | 'other'> = {
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', lt: '<', gt: '>',
  implies: 'imp', Rightarrow: 'imp', Longrightarrow: 'imp', iff: 'imp', Leftrightarrow: 'imp', Longleftrightarrow: 'imp', therefore: 'imp',
  ne: 'other', neq: 'other', approx: 'other', sim: 'other', simeq: 'other', cong: 'other', equiv: 'other', in: 'other', notin: 'other',
  subset: 'other', subseteq: 'other', supset: 'other', supseteq: 'other', to: 'other', mapsto: 'other', mid: 'other', perp: 'other',
  parallel: 'other', propto: 'other', ll: 'other', gg: 'other', prec: 'other', succ: 'other', colon: 'other', coloneqq: 'other',
  Leftarrow: 'other', impliedby: 'other', forall: 'other', exists: 'other', quad: 'other', qquad: 'other', text: 'other', mbox: 'other',
  textrm: 'other', textit: 'other', textbf: 'other', intertext: 'other', vdots: 'other', dots: 'other', ldots: 'other', cdots: 'other',
};
const TEX: Record<Rel, string> = { '=': '=', '<': '<', '>': '>', '≤': '\\le', '≥': '\\ge' };

type Tok = { seg: string } | { rel: Rel | 'imp' };

/** a row cut at its relations outside brackets, or null when it says something the engine can't check */
function cut(row: string): Tok[] | null {
  const s = row.replace(/\\(?:label|tag)\*?\{[^{}]*\}|\\(?:nonumber|notag|displaystyle)\b|&/g, ' ').replace(/(?:\\[,;:!]|\s)*[.,;](?:\\[,;:!]|\s)*$/, '').trim();
  if (!s) return null;
  const out: Tok[] = [];
  let depth = 0, from = 0;
  const push = (to: number, rel: Rel | 'imp', next: number) => { out.push({ seg: s.slice(from, to).trim() }, { rel }); from = next; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const name = /^\\([a-zA-Z]+)/.exec(s.slice(i))?.[1];
      if (!name) { const n = s[i + 1]; if (n === '{') depth++; if (n === '}') depth--; i++; continue; }
      if (name === 'left') depth++;
      else if (name === 'right') depth--;
      else if (depth === 0 && REL[name] === 'other') return null;
      else if (depth === 0 && REL[name]) { push(i, REL[name] as Rel | 'imp', i + 1 + name.length); }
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
      else if (c === '⇒' || c === '⇔') push(i, 'imp', i + 1);
    }
    if (depth < 0) return null;
  }
  if (depth !== 0) return null;
  out.push({ seg: s.slice(from).trim() });
  return out;
}

/** a name standing alone (y, f(x), \alpha_1, \mathbf{v}): what a definition puts on the left */
const LONE = /^(?:\\(?:mathbf|mathcal|mathrm|mathbb|boldsymbol|vec|hat|bar|tilde|operatorname)\s*\{[^{}]*\}|\\[a-zA-Z]+|[a-zA-Z])(?:\s*_(?:\{[^{}]*\}|[a-zA-Z0-9]))?\s*'*(?:\s*\^\{?\*\}?)?(?:\s*(?:\(|\\left\()[^()]*(?:\)|\\right\)))?$/;
const lone = (s: string) => LONE.test(s.trim());
/** the letters a line uses (roughly: commands taken out) */
const letters = (s: string) => new Set(s.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-zA-Z]/g) ?? []);

interface St { segs: string[]; rels: Rel[]; arrow: boolean }

/** what each row after the first claims (and a row's own chain a = b = c) */
export function claims(rows: string[]): Claim[] {
  const out: Claim[] = [];
  let cur: { start: string; end: string; eq: string | null } | null = null;
  rows.forEach((raw, row) => {
    const toks = cut(raw);
    if (!toks) { cur = null; return; }
    // statements: the row cut at its arrows (2x = 4 \implies x = 2)
    const sts: St[] = [];
    let st: St = { segs: [], rels: [], arrow: false };
    for (const t of toks) {
      if ('seg' in t) st.segs.push(t.seg);
      else if (t.rel === 'imp') { sts.push(st); st = { segs: [], rels: [], arrow: true }; }
      else st.rels.push(t.rel);
    }
    sts.push(st);
    sts.forEach((st, j) => {
      const { segs, rels } = st;
      if (segs.every(s => !s)) return;
      if (segs.some((s, i) => !s && i > 0)) { cur = null; return; }
      const bare = !segs[0];
      // a row that goes on from the one above (= c): its first link is the last side above to this one
      if (bare && cur && !st.arrow) out.push({ row, a: cur.end, b: segs[1], rel: rels[0] });
      for (let i = bare ? 1 : 0; i < rels.length; i++) {
        if (i === 0 && (rels.length < 2 || lone(segs[0]))) continue;
        out.push({ row, a: segs[i], b: segs[i + 1], rel: rels[i] });
      }
      const start = bare ? (cur && !st.arrow ? cur.start : '') : segs[0];
      const eq = start ? lineOf(start, rels, segs[segs.length - 1]) : null;
      // a new line, under another or after an arrow: a step from that line to this one
      if (!bare && cur?.eq && eq && (st.arrow || j === 0)) {
        const before = cur.start;
        // (rows with no letter in common are two facts, e^{i\pi} + 1 = 0 under a derivative: not a step)
        const shared = [...letters(cur.eq)].some(l => letters(eq).has(l));
        if (st.arrow || (shared && !(lone(before) && lone(start) && before.replace(/\s/g, '') !== start.replace(/\s/g, '')))) {
          const soft = !st.arrow && letters(cur.eq).size > 1 && letters(eq).size > 1;
          out.push({ row, a: cur.eq, b: eq, ...(soft ? { soft: true as const } : {}) });
        }
      }
      cur = { start, end: segs[segs.length - 1], eq };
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
