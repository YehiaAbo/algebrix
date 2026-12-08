// A LaTeX table (tabular) as the page draws it: KaTeX has no tabular, so it becomes an array whose
// cells are text (\text{…} keeps their words and their $maths$), with its rules (| and \hline). The
// page keeps the tabular's source; this is only how it is drawn. Pure (tests/table.test.ts).

/** the group {…} at i (s[i] === '{'): its inside and the index after it */
function group(s: string, i: number): [string, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

/** a column spec KaTeX's array reads: l c r and |, with p{…} as l, *{3}{c} spelled out, @{} > < gone */
function spec(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ('lcr|'.includes(c)) out += c;
    else if ('pmbX'.includes(c)) { out += 'l'; if (s[i + 1] === '{') i = group(s, i + 1)[1] - 1; }
    else if ('@!><'.includes(c) && s[i + 1] === '{') i = group(s, i + 1)[1] - 1;
    else if (c === '*' && s[i + 1] === '{') {
      const [n, e] = group(s, i + 1), [what, e2] = group(s, e);
      out += spec(what).repeat(Math.max(0, Math.min(40, Number(n) || 0)));
      i = e2 - 1;
    }
  }
  return out || 'l';
}

/** the cells of a body cut at & and \\ outside braces */
function rows(body: string): string[][] {
  const out: string[][] = [[]];
  let depth = 0, from = 0;
  const cell = (to: number) => out[out.length - 1].push(body.slice(from, to));
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\') {
      if (body[i + 1] === '\\' && depth === 0) { cell(i); out.push([]); i++; from = i + 1; continue; }
      i++; continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '&' && depth === 0) { cell(i); from = i + 1; }
  }
  cell(body.length);
  return out;
}

/** one cell as text: its rules (\hline at the start of a row) kept outside, \multicolumn's words kept */
function cell(s: string): { rule: string; tex: string } {
  let t = s.replace(/^\s*\[[^\]]*\]/, '').replace(/\\(?:toprule|midrule|bottomrule)\b(?:\[[^\]]*\])?|\\specialrule\s*\{[^}]*\}\s*\{[^}]*\}\s*\{[^}]*\}/g, '\\hline')
    .replace(/\\cline\s*\{[^}]*\}|\\(?:cmidrule)(?:\([^)]*\))?\s*\{[^}]*\}|\\(?:addlinespace|morecmidrules|noalign\s*\{[^}]*\}|endhead|endfirsthead|endfoot|endlastfoot)\b(?:\s*\[[^\]]*\])?/g, '');
  let rule = '';
  for (let m; (m = /^\s*\\hline\b/.exec(t));) { rule += '\\hline '; t = t.slice(m[0].length); }
  t = t.replace(/\\multicolumn\s*\{[^}]*\}\s*\{[^}]*\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, '$1').trim();
  return { rule, tex: t ? `\\text{${t}}` : '' };
}

/** every tabular in a formula drawn as an array */
export function tables(latex: string): string {
  let s = latex;
  for (let at; (at = s.search(/\\begin\{tabular\*?\}/)) >= 0;) {
    let i = s.indexOf('}', at) + 1;
    // tabular* takes a width first; a [t] or [b] place is not drawn
    if (s.startsWith('\\begin{tabular*}', at)) i = group(s, i)[1];
    while (s[i] === ' ') i++;
    if (s[i] === '[') i = s.indexOf(']', i) + 1;
    while (s[i] === ' ') i++;
    const [cols, e] = s[i] === '{' ? group(s, i) : ['l', i];
    const close = s.search(/\\end\{tabular\*?\}/), end = close < 0 ? s.length : close;
    const after = close < 0 ? s.length : s.indexOf('}', close) + 1;
    const body = rows(s.slice(e, end)).map(r => r.map(cell));
    // a last row with nothing in it but its rules (… \\ \hline) keeps only the rules
    const out = body.map((r, k) => {
      const lead = r[0]?.rule ?? '';
      const cells = r.map(c => c.tex);
      if (k === body.length - 1 && cells.every(c => !c)) return lead;
      return lead + cells.join(' & ');
    });
    // (rows as tall as tabular's struts: .7 and .3 of the baselineskip, a little more than an array's)
    s = s.slice(0, at) + `{\\def\\arraystretch{1.2}\\begin{array}{${spec(cols)}}${out.join(' \\\\ ')}\\end{array}}` + s.slice(after);
  }
  return s;
}
