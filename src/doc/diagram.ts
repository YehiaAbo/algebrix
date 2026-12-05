// Commutative diagrams as papers write them (xy-pic's \xymatrix{…}, tikz-cd's {tikzcd}) set as maths
// KaTeX can draw: a grid with a column and a row between the objects for the arrows. Across: a long
// arrow with its labels over and under; down: a tall arrow with its labels at its sides; slanting: the
// slanting arrow in the corner between. Hooks, two heads, dashes and = keep their look.
// Pure: no DOM (tests/diagram.test.ts).

/** an arrow's look: its heads and tails as tikz-cd names them */
export type Kind = 'to' | 'line' | 'eq' | 'imp' | 'hook' | 'hook2' | 'onto' | 'tail' | 'maps' | 'both';
/** an arrow out of a cell: how far it goes (cells right and down), its labels (above: left of the way
 *  it goes, tikz-cd's "f"; below: the other side, "f"'), its look, and the options kept as they came */
export interface Arrow {
  dx: number; dy: number; above: string; below: string; kind: Kind;
  dash?: 'dashed' | 'dotted'; bend?: number; shift?: number; phantom?: true; cross?: true;
  /** a label set across the arrow (description) or at a place along it (near start: .25) */
  mid?: string; pos?: number;
  rest: string[];
}
export interface Cell { obj: string; arrows: Arrow[] }
/** a commutative diagram: its rows of cells and the {tikzcd}'s own options (column sep=large) */
export interface CD { rows: Cell[][]; opts: string }

/** the group {…} that starts at i: its inside and the index after it */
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

/** s split at a separator standing outside every {…} and […] */
function split(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (s.startsWith(sep, i) && depth === 0) { out.push(s.slice(from, i)); i += sep.length - 1; from = i + 1; continue; }
    if (c === '\\') { i++; continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth = Math.max(0, depth - 1);
  }
  out.push(s.slice(from));
  return out;
}

const dir = (d: string) => ({ dx: (d.match(/r/g)?.length ?? 0) - (d.match(/l/g)?.length ?? 0), dy: (d.match(/d/g)?.length ?? 0) - (d.match(/u/g)?.length ?? 0) });

/** one label after ^ _ |: a group, a control word, or one character (a <, >, - before it only places it) */
function label(s: string, i: number): [string, number] {
  while (/[<>\-+(]/.test(s[i] ?? '') || s[i] === ' ') i++;
  if (s[i] === '{') return group(s, i);
  const w = /^\\[a-zA-Z]+|^./.exec(s.slice(i));
  return w ? [w[0], i + w[0].length] : ['', i];
}

/** a cell of an \xymatrix: its object and the arrows that leave it */
function xyCell(cell: string): { obj: string; arrows: Arrow[] } {
  const arrows: Arrow[] = [];
  let obj = '';
  for (let i = 0; i < cell.length;) {
    const m = /^\\ar(?![a-zA-Z])/.exec(cell.slice(i));
    if (!m) { obj += cell[i]; i++; continue; }
    i += 3;
    const a: Arrow = { dx: 0, dy: 0, above: '', below: '', kind: 'to', rest: [] };
    for (;;) {
      while (cell[i] === ' ') i++;
      if (cell[i] === '@') {
        i++;
        let style = '';
        if (cell[i] === '{') { [style, i] = group(cell, i); } else { const w = /^[^\s[\]^_|{\\]*/.exec(cell.slice(i))![0]; style = w; i += w.length; }
        if (/=/.test(style)) a.kind = 'eq'; else if (/\^\{?\(|\(/.test(style)) a.kind = /_\{?\(/.test(style) ? 'hook2' : 'hook'; else if (/>>/.test(style)) a.kind = 'onto'; else if (/\|->/.test(style)) a.kind = 'maps'; else if (/^-$|^\{-\}$/.test(style)) a.kind = 'line';
        if (/--|\.>/.test(style)) a.dash = 'dashed'; else if (/\.\./.test(style)) a.dash = 'dotted';
        continue;
      }
      if (cell[i] === '[') { const e = cell.indexOf(']', i); Object.assign(a, dir(cell.slice(i + 1, e))); i = e + 1; continue; }
      if (cell[i] === '^' || cell[i] === '_' || cell[i] === '|') { const k = cell[i]; const [t, e] = label(cell, i + 1); if (k === '^') a.above = t; else if (k === '_') a.below = t; else a.above ||= t; i = e; continue; }
      break;
    }
    arrows.push(a);
  }
  return { obj: obj.trim(), arrows };
}

/** a cell of a {tikzcd}: \arrow[r, "f"', hook] (or \ar) after its object */
function tikzCell(cell: string): { obj: string; arrows: Arrow[] } {
  const arrows: Arrow[] = [];
  let obj = '';
  for (let i = 0; i < cell.length;) {
    const m = /^\\(?:arrow|ar)(?![a-zA-Z])\s*\[/.exec(cell.slice(i));
    if (!m) { obj += cell[i]; i++; continue; }
    const start = i + m[0].length - 1;
    let depth = 0, e = start;
    for (; e < cell.length; e++) { if (cell[e] === '{') depth++; else if (cell[e] === '}') depth--; else if (cell[e] === ']' && depth === 0) break; }
    arrows.push(tikzArrow(split(cell.slice(start + 1, e), ',').map(o => o.trim()).filter(Boolean)));
    i = e + 1;
  }
  return { obj: obj.trim(), arrows };
}

const KINDS: [RegExp, Kind][] = [[/^(equal|equals)$/, 'eq'], [/^(no head|dash|-)$/, 'line'], [/^(Rightarrow|Leftarrow|Leftrightarrow|implies)$/, 'imp'],
  [/^(hook|hookrightarrow|hookleftarrow)$/, 'hook'], [/^hook'$/, 'hook2'], [/^(two heads|twoheadrightarrow|twoheadleftarrow)$/, 'onto'],
  [/^(tail|rightarrowtail|leftarrowtail)$/, 'tail'], [/^(maps to|mapsto|mapsfrom)$/, 'maps'], [/^leftrightarrow$/, 'both']];
const POS: Record<string, number> = { 'very near start': 0.125, 'near start': 0.25, 'midway': 0.5, 'near end': 0.75, 'very near end': 0.875, 'at start': 0, 'at end': 1 };

/** a group's braces match: {a}{b} is not one group */
const balanced = (x: string) => { let d = 0; for (let i = 0; i < x.length; i++) { if (x[i] === '\\') { i++; continue; } if (x[i] === '{') d++; else if (x[i] === '}' && --d < 0) return false; } return d === 0; };
/** "label"' rest: the label read to its closing quote outside every {…} */
function quoted(o: string): [string, string, string, string] | null {
  if (o[0] !== '"') return null;
  let d = 0;
  for (let i = 1; i < o.length; i++) {
    const c = o[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') d++; else if (c === '}') d--;
    else if (c === '"' && d <= 0) { const m = /^\s*('?)\s*([\s\S]*)$/.exec(o.slice(i + 1))!; return [o, o.slice(1, i), m[1], m[2]]; }
  }
  return null;
}

/** \arrow[…]'s options read: what this page draws and edits, the rest kept to write back as it came */
export function tikzArrow(opts: string[]): Arrow {
  const a: Arrow = { dx: 0, dy: 0, above: '', below: '', kind: 'to', rest: [] };
  for (const o of opts) {
    const q = quoted(o);
    if (q) {
      const t = q[1].replace(/^\{([\s\S]*)\}$/, (all, x) => (balanced(x) ? x : all)), more = q[3].trim();
      if (/^description$/.test(more) || (more in POS)) { a.mid = t; if (more in POS) a.pos = POS[more]; else a.pos = 0.5; if (more !== 'description') a.rest.push(o); continue; }
      if (more) { a.rest.push(o); continue; }
      if (q[2]) a.below = t; else a.above = t;
      continue;
    }
    if (/^[udlr]+$/.test(o)) { Object.assign(a, dir(o)); continue; }
    const k = KINDS.find(([re]) => re.test(o));
    if (k) { a.kind = k[1]; continue; }
    if (o === 'dashed' || o === 'dotted') { a.dash = o; continue; }
    const b = /^bend (left|right)(?:\s*=\s*([\d.]+))?$/.exec(o);
    if (b) { a.bend = (b[1] === 'left' ? 1 : -1) * Number(b[2] ?? 30); continue; }
    const sh = /^shift (left|right)(?:\s*=\s*([\d.]+))?$/.exec(o);
    if (sh) { a.shift = (sh[1] === 'left' ? 1 : -1) * Number(sh[2] ?? 1); continue; }
    if (o === 'phantom') { a.phantom = true; continue; }
    if (o === 'crossing over') { a.cross = true; continue; }
    // very near start, pos=.3: where the arrow's labels stand along it (kept to write back as it came)
    if (o in POS) { a.pos = POS[o]; a.rest.push(o); continue; }
    const ps = /^pos\s*=\s*([\d.]+)$/.exec(o);
    if (ps) { a.pos = Number(ps[1]); a.rest.push(o); continue; }
    a.rest.push(o);
  }
  if (a.phantom && !a.mid) { a.mid = a.above || a.below; a.above = a.below = ''; a.pos ??= 0.5; }
  return a;
}

const DIRS = (a: Arrow) => (a.dy > 0 ? 'd' : 'u').repeat(Math.abs(a.dy)) + (a.dx > 0 ? 'r' : 'l').repeat(Math.abs(a.dx));
const WORD: Record<Kind, string> = { to: '', line: 'dash', eq: 'equal', imp: 'Rightarrow', hook: 'hook', hook2: "hook'", onto: 'two heads', tail: 'tail', maps: 'maps to', both: 'leftrightarrow' };
const quote = (t: string) => `"${/[",\]=]/.test(t) && !(/^\{[\s\S]*\}$/.test(t) && balanced(t.slice(1, -1))) ? `{${t}}` : t}"`;

/** an arrow as tikz-cd writes it: \arrow[r, "f", hook] */
export function arrowLatex(a: Arrow): string {
  const pos = a.pos !== undefined && a.pos !== 0.5 ? Object.keys(POS).find(k => POS[k] === a.pos) : undefined;
  const o = [DIRS(a),
    ...(a.above ? [quote(a.above)] : []), ...(a.below ? [quote(a.below) + "'"] : []),
    ...(a.mid !== undefined && !a.rest.some(r => r.startsWith('"')) ? [quote(a.mid) + (a.rest.some(r => r in POS || r.startsWith('pos')) ? (a.phantom ? '' : ' description') : a.phantom ? (pos ? ' ' + pos : '') : pos ? ' ' + pos : ' description')] : []),
    ...(WORD[a.kind] ? [WORD[a.kind]] : []), ...(a.dash ? [a.dash] : []),
    ...(a.bend ? [`bend ${a.bend > 0 ? 'left' : 'right'}${Math.abs(a.bend) !== 30 ? '=' + Math.abs(a.bend) : ''}`] : []),
    ...(a.shift ? [`shift ${a.shift > 0 ? 'left' : 'right'}${Math.abs(a.shift) !== 1 ? '=' + Math.abs(a.shift) : ''}`] : []),
    ...(a.phantom ? ['phantom'] : []), ...(a.cross ? ['crossing over'] : []), ...a.rest];
  return `\\arrow[${o.filter(Boolean).join(', ')}]`;
}

/** the diagram as a {tikzcd} (what the page keeps and writes out) */
export function cdLatex(cd: CD): string {
  const rows = cd.rows.map(r => r.map(c => [c.obj, ...c.arrows.map(arrowLatex)].filter(Boolean).join(' ')).join(' & '));
  return `\\begin{tikzcd}${cd.opts ? `[${cd.opts}]` : ''}\n${rows.map(r => '  ' + r).join(' \\\\\n')}\n\\end{tikzcd}`;
}

/** a piece of maths that is one diagram and nothing else, read; null for anything else */
export function readCD(latex: string): CD | null {
  const s = latex.trim();
  let m = /^\\begin\{tikzcd\}\s*(\[[^\]]*\])?([\s\S]*)\\end\{tikzcd\}$/.exec(s);
  if (m) {
    if (m[2].includes('\\end{tikzcd}')) return null;
    const rows = cells(m[2], tikzCell);
    return { rows: rows.length ? rows : [[{ obj: '', arrows: [] }]], opts: m[1] ? m[1].slice(1, -1) : '' };
  }
  m = /^\\xymatrix((?:@[^{]*)?)\{/.exec(s);
  if (m) {
    const [body, e] = group(s, m[0].length - 1);
    if (s.slice(e).trim()) return null;
    const C = /@C=?([\d.]+\s*(?:pc|pt|em|ex|cm|mm))/.exec(m[1])?.[1], R = /@R=?([\d.]+\s*(?:pc|pt|em|ex|cm|mm))/.exec(m[1])?.[1];
    return { rows: cells(body, xyCell), opts: [C ? `column sep=${C}` : '', R ? `row sep=${R}` : ''].filter(Boolean).join(', ') };
  }
  return null;
}

const across = (a: Arrow, left: boolean) => {
  // as long as tikz-cd draws it: the label padded, an unlabelled arrow still a column wide
  const lab = (x: string) => `{\\quad ${x}\\quad}`;
  if (a.phantom) return a.mid ?? '';
  if (a.kind === 'eq') return '=';
  const cmd = a.kind === 'hook' || a.kind === 'hook2' ? (left ? '\\xhookleftarrow' : '\\xhookrightarrow') : a.kind === 'maps' ? (left ? '\\xleftarrow' : '\\xmapsto') : left ? '\\xleftarrow' : '\\xrightarrow';
  const head = a.kind === 'onto' ? (left ? '\\twoheadleftarrow' : '\\twoheadrightarrow') : a.dash ? (left ? '\\dashleftarrow' : '\\dashrightarrow') : a.kind === 'imp' ? (left ? '\\Leftarrow' : '\\Rightarrow') : a.kind === 'line' ? '\\rule[0.25em]{2em}{0.04em}' : '';
  if (head) return `\\overset{${a.above}}{\\underset{${a.below}}{${head}}}`;
  return `${cmd}${a.below ? `[\\quad ${a.below}\\quad]` : ''}${lab(a.above)}`;
};
const down = (a: Arrow, up: boolean) => {
  // xy-pic's ^ is left of the way the arrow goes: right of a down arrow, left of an up one
  const [l, r] = up ? [a.above, a.below] : [a.below, a.above];
  if (a.phantom) return a.mid ?? '';
  const sym = a.kind === 'eq' ? '\\Big\\Vert' : a.kind === 'onto' && !up ? '\\Big\\downarrow\\!\\!\\!\\!\\!\\downarrow' : up ? '\\Big\\uparrow' : '\\Big\\downarrow';
  return `${l ? `\\mathllap{\\scriptstyle ${l}\\,}` : ''}${sym}${r ? `\\mathrlap{\\scriptstyle \\,${r}}` : ''}`;
};
const slant = (a: Arrow) => {
  if (a.phantom) return a.mid ?? '';
  const sym = a.dy > 0 ? (a.dx > 0 ? '\\searrow' : '\\swarrow') : (a.dx > 0 ? '\\nearrow' : '\\nwarrow');
  const lab = a.above || a.below;
  return lab ? `${sym}\\mathrlap{\\scriptstyle ${lab}}` : sym;
};

/** a grid of cells as a KaTeX array with rows and columns between for the arrows */
function grid(rows: { obj: string; arrows: Arrow[] }[][]): string {
  const R = rows.length, C = Math.max(1, ...rows.map(r => r.length));
  const out: string[][] = Array.from({ length: 2 * R - 1 }, () => Array.from({ length: 2 * C - 1 }, () => ''));
  rows.forEach((row, i) => row.forEach((cell, j) => {
    out[2 * i][2 * j] = cell.obj;
    for (const a of cell.arrows) {
      if (!a.dx && !a.dy) continue;
      const y = 2 * i + Math.sign(a.dy), x = 2 * j + Math.sign(a.dx);
      if (y < 0 || x < 0 || y >= out.length || x >= out[0].length) continue;
      const text = !a.dy ? across(a, a.dx < 0) : !a.dx ? down(a, a.dy < 0) : slant(a);
      out[y][x] = out[y][x] ? out[y][x] + '\\;' + text : text;
    }
  }));
  // a row of arrows only, or a column: drawn close (the objects keep their spacing)
  return `\\begin{array}{${'c'.repeat(2 * C - 1)}}${out.map(r => r.join(' & ')).join(' \\\\ ')}\\end{array}`;
}

const cells = (body: string, cell: (c: string) => Cell): Cell[][] =>
  split(body, '\\\\').filter((r, i, all) => r.trim() || i < all.length - 1).map(r => split(r, '&').map(cell));

/** \xymatrix{…} and \begin{tikzcd}…\end{tikzcd} in a piece of maths, set as arrays KaTeX draws */
export function diagrams(latex: string): string {
  let s = latex;
  for (let at; (at = s.search(/\\xymatrix(?![a-zA-Z])/)) >= 0;) {
    let i = at + 9;
    while (i < s.length && s[i] !== '{') i++;
    const [body, e] = group(s, i);
    s = s.slice(0, at) + grid(cells(body, xyCell)) + s.slice(e);
  }
  for (let at; (at = s.indexOf('\\begin{tikzcd}')) >= 0;) {
    let i = at + 14;
    if (s[i] === '[') i = s.indexOf(']', i) + 1;
    const end = s.indexOf('\\end{tikzcd}', i);
    const e = end < 0 ? s.length : end;
    s = s.slice(0, at) + grid(cells(s.slice(i, e), tikzCell)) + s.slice(end < 0 ? s.length : e + 12);
  }
  return s;
}
