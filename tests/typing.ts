// How a person types a formula on the paper, worked out from its tree (tests/booktyped.test.ts).
import { Row, Atom } from '../src/doc/mathed/tree';
import { MathEdit } from '../src/doc/mathed/edit';

export type Act = { key: string } | { cmd: string } | { put: Atom } | { delim: string };
const BREAKS = /^[+\-=<>]$/;

/** the keys for a row, as a person presses them */
export function keysOf(row: Row): Act[] {
  const out: Act[] = [];
  row.forEach(a => out.push(...keysOfAtom(a)));
  return out;
}

function inside(r: Row): Act[] { return keysOf(r); }

function keysOfAtom(a: Atom): Act[] {
  switch (a.k) {
    case 'sym':
      if (a.t.startsWith('\\') && /^\\[a-zA-Z]+$/.test(a.t)) return [{ cmd: a.t.slice(1) }];
      if (a.t === '{' || a.t === '}' || a.t === '(' || a.t === ')' || a.t === '[' || a.t === ']' || a.t === ' ') return [{ put: a }];
      if (a.t === '/') return [{ key: '/' }, { key: '/' }];
      if (a.t.length === 1) return [{ key: a.t }];
      return [{ put: a }];
    case 'scr': {
      const one = (k: 'sub' | 'sup'): Act[] => {
        const r = a[k]!;
        // more than one thing, or a sign that would leave it: held open with { … }, as LaTeX writes it
        const hold = r.length !== 1 || r.some(x => x.k === 'sym' && BREAKS.test(x.t));
        return [{ key: k === 'sub' ? '_' : '^' }, ...(hold ? [{ key: '{' }] : []), ...inside(r), { key: hold ? '}' : 'ArrowRight' }];
      };
      const order: ('sub' | 'sup')[] = a.src?.order === 'sup' ? ['sup', 'sub'] : ['sub', 'sup'];
      return order.filter(k => a[k]).flatMap(one);
    }
    case 'frac': return [{ cmd: a.cmd }, ...inside(a.a), { key: 'Tab' }, ...inside(a.b), { key: 'Tab' }];
    case 'sqrt': return a.n ? [{ cmd: 'root' }, ...inside(a.n), { key: 'Tab' }, ...inside(a.a), { key: 'Tab' }] : [{ cmd: 'sqrt' }, ...inside(a.a), { key: 'Tab' }];
    case 'cmd': return a.args.length ? [{ cmd: a.cmd }, ...a.args.flatMap((r, i) => [...inside(r), { key: 'Tab' }])] : [{ put: a }];
    case 'delim':
      if (a.plain && (a.l === '(' || a.l === '[' || a.l === '\\{')) return [a.l === '\\{' ? { delim: '\\{' } : { key: a.l }, ...inside(a.a), a.r === '\\}' ? { delim: '\\}' } : { key: a.r }];
      return [{ put: a }];
    default: return [{ put: a }];
  }
}

export function play(acts: Act[]): MathEdit {
  const e = new MathEdit();
  for (const x of acts) {
    if ('key' in x) e.key(x.key);
    else if ('cmd' in x) e.command(x.cmd);
    else if ('delim' in x) { if (x.delim === '\\{') e.bracket('\\{'); else e.closeBracket('\\}'); }
    else e.insert(structuredClone(x.put));
  }
  e.tidy();
  return e;
}
