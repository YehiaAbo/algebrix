// Commutative diagrams as papers write them (xy-pic's \xymatrix{…}, tikz-cd's {tikzcd}) set as maths
// KaTeX can draw: a grid with a column and a row between the objects for the arrows. Across: a long
// arrow with its labels over and under; down: a tall arrow with its labels at its sides; slanting: the
// slanting arrow in the corner between. Hooks, two heads, dashes and = keep their look.
// Pure: no DOM (tests/diagram.test.ts).

interface Arrow { dx: number; dy: number; above: string; below: string; kind: 'to' | 'eq' | 'hook' | 'onto' | 'dash' | 'maps' }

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
    const a: Arrow = { dx: 0, dy: 0, above: '', below: '', kind: 'to' };
    for (;;) {
      while (cell[i] === ' ') i++;
      if (cell[i] === '@') {
        i++;
        let style = '';
        if (cell[i] === '{') { [style, i] = group(cell, i); } else { const w = /^[^\s[\]^_|{\\]*/.exec(cell.slice(i))![0]; style = w; i += w.length; }
        if (/=/.test(style)) a.kind = 'eq'; else if (/\^\{?\(|\(/.test(style)) a.kind = 'hook'; else if (/>>/.test(style)) a.kind = 'onto'; else if (/--|\.>/.test(style)) a.kind = 'dash'; else if (/\|->/.test(style)) a.kind = 'maps';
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
    const opts = split(cell.slice(start + 1, e), ',').map(o => o.trim());
    const a: Arrow = { dx: 0, dy: 0, above: '', below: '', kind: 'to' };
    for (const o of opts) {
      const q = /^"((?:[^"\\]|\\.|\{[^}]*\})*)"\s*('?)/.exec(o);
      if (q) { if (q[2]) a.below = q[1]; else a.above = q[1]; continue; }
      if (/^[udlr]+$/.test(o)) Object.assign(a, dir(o));
      else if (/^(equal|equals|no head)/.test(o) || o === '-') a.kind = 'eq';
      else if (/hook/.test(o)) a.kind = 'hook';
      else if (/two heads/.test(o)) a.kind = 'onto';
      else if (/dashed/.test(o)) a.kind = 'dash';
      else if (/mapsto/.test(o)) a.kind = 'maps';
    }
    arrows.push(a);
    i = e + 1;
  }
  return { obj: obj.trim(), arrows };
}

const across = (a: Arrow, left: boolean) => {
  // as long as tikz-cd draws it: the label padded, an unlabelled arrow still a column wide
  const lab = (x: string) => `{\\quad ${x}\\quad}`;
  if (a.kind === 'eq') return '=';
  const cmd = a.kind === 'hook' ? (left ? '\\xhookleftarrow' : '\\xhookrightarrow') : a.kind === 'maps' ? (left ? '\\xleftarrow' : '\\xmapsto') : left ? '\\xleftarrow' : '\\xrightarrow';
  const head = a.kind === 'onto' ? (left ? '\\twoheadleftarrow' : '\\twoheadrightarrow') : a.kind === 'dash' ? (left ? '\\dashleftarrow' : '\\dashrightarrow') : '';
  if (head) return `\\overset{${a.above}}{\\underset{${a.below}}{${head}}}`;
  return `${cmd}${a.below ? `[\\quad ${a.below}\\quad]` : ''}${lab(a.above)}`;
};
const down = (a: Arrow, up: boolean) => {
  // xy-pic's ^ is left of the way the arrow goes: right of a down arrow, left of an up one
  const [l, r] = up ? [a.above, a.below] : [a.below, a.above];
  const sym = a.kind === 'eq' ? '\\Big\\Vert' : a.kind === 'onto' && !up ? '\\Big\\downarrow\\!\\!\\!\\!\\!\\downarrow' : up ? '\\Big\\uparrow' : '\\Big\\downarrow';
  return `${l ? `\\mathllap{\\scriptstyle ${l}\\,}` : ''}${sym}${r ? `\\mathrlap{\\scriptstyle \\,${r}}` : ''}`;
};
const slant = (a: Arrow) => {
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

const cells = (body: string, cell: (c: string) => { obj: string; arrows: Arrow[] }) =>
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
