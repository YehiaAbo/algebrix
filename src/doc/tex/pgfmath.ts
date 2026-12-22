// What LaTeX's drawings write as numbers: a pgfmath expression (sin(deg(x)), x^2 - 5*x + 6), an option
// list, and an xcolor colour (blue!70!black). Pure.

export type Env = Record<string, number>;
const D = Math.PI / 180, FN: Record<string, (...a: number[]) => number> = {
  sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), tan: x => Math.tan(x * D), sec: x => 1 / Math.cos(x * D), cosec: x => 1 / Math.sin(x * D), cot: x => 1 / Math.tan(x * D),
  asin: x => Math.asin(x) / D, acos: x => Math.acos(x) / D, atan: x => Math.atan(x) / D, atan2: (y, x) => Math.atan2(y, x) / D,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign,
  deg: x => x / D, rad: x => x * D, floor: Math.floor, ceil: Math.ceil, round: Math.round, int: Math.trunc, frac: x => x - Math.trunc(x),
  mod: (a, b) => a % b, Mod: (a, b) => a - b * Math.floor(a / b), min: Math.min, max: Math.max, pow: (a, b) => a ** b, factorial: n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; },
};

/** the expression as a function of its letters (x, \x), or null when it says something else. As pgfmath reads
 *  it: a minus in front binds less than ^, and the angle of a sine is in degrees unless an r follows it, or the
 *  drawing works in radians */
export function pgfmath(src: string, radians = false): ((env: Env) => number) | null {
  const toks = src.replace(/\\left|\\right|\\pgfmath(?=[a-z])/g, '').match(/\d*\.?\d+(?:e[+-]?\d+)?|\\?[A-Za-z][A-Za-z0-9]*|\S/g) ?? [];
  type F = (env: Env) => number;
  let i = 0;
  const no = () => { throw new Error('pgfmath'); }, take = (t: string) => (toks[i] === t ? !!++i : false);
  const sum = (): F => { let a = prod(); for (;;) { if (take('+')) { const p = a, q = prod(); a = e => p(e) + q(e); } else if (take('-')) { const p = a, q = prod(); a = e => p(e) - q(e); } else return a; } };
  const prod = (): F => { let a = minus(); for (;;) { if (take('*')) { const p = a, q = minus(); a = e => p(e) * q(e); } else if (take('/')) { const p = a, q = minus(); a = e => p(e) / q(e); } else return a; } };
  const minus = (): F => { if (take('-')) { const a = minus(); return e => -a(e); } return take('+') ? minus() : power(); };
  const power = (): F => { let a = after(); while (take('^')) { const p = a, q = take('-') ? (n => (e: Env) => -n(e))(after()) : after(); a = e => p(e) ** q(e); } return a; };
  const after = (): F => { let a = one(); for (;;) { if (take('!')) { const p = a; a = e => FN.factorial(p(e)); } else if (take('r')) { const p = a; a = e => FN.deg(p(e)); } else return a; } };
  const one = (): F => {
    const t = toks[i++];
    if (t === undefined) return no();
    if (/^[\d.]/.test(t)) { const n = Number(t); return Number.isFinite(n) ? () => n : no(); }
    const close = t === '(' ? ')' : t === '{' ? '}' : '';
    if (close) { const a = sum(); return take(close) ? a : no(); }
    const w = t.replace('\\', '');
    if (w === 'pi') return () => Math.PI;
    if (w === 'e' && toks[i] !== '(') return () => Math.E;
    if (w in FN && toks[i] === '(') {
      i++;
      const args = [sum()], g = FN[w], f = radians && /^(sin|cos|tan|sec|cosec|cot)$/.test(w) ? (x: number) => g(x / D) : g;
      while (take(',')) args.push(sum());
      return take(')') ? e => f(...args.map(a => a(e))) : no();
    }
    return /^[A-Za-z]$/.test(w) ? e => (w in e ? e[w] : NaN) : no();
  };
  try { const f = sum(); return i === toks.length ? f : null; } catch { return null; }
}

/** where the bracket that opens at i closes, or -1 */
export function closeOf(s: string, i: number): number {
  const open = s[i], close = ({ '{': '}', '[': ']', '(': ')' } as Record<string, string>)[open];
  let brace = 0, depth = 0;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === '\\') { k++; continue; }
    if (open !== '{') { if (c === '{') brace++; else if (c === '}') brace--; if (brace) continue; }
    if (c === open) depth++; else if (c === close && !--depth) return k;
  }
  return -1;
}
/** split at these, outside every bracket and every $…$ */
export function splitAt(s: string, by: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0, maths = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '\\') k++;
    else if (c === '$') maths = !maths;
    else if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) depth--;
    else if (c === by && !depth && !maths) { out.push(s.slice(from, k)); from = k + 1; }
  }
  out.push(s.slice(from));
  return out.map(t => t.trim()).filter(Boolean);
}
/** xmin=-4, thick, xlabel={$x$}: each key with its value ('' for a word by itself), in order */
export const options = (s: string): [string, string][] => splitAt(s, ',').map(o => { const at = o.search(/=/); return at < 0 ? [o, ''] : [o.slice(0, at).trim(), bare(o.slice(at + 1).trim())]; });
/** {a} is a */
export const bare = (v: string): string => (v[0] === '{' && closeOf(v, 0) === v.length - 1 ? v.slice(1, -1).trim() : v);

const NAMED: Record<string, [number, number, number]> = {
  red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], cyan: [0, 1, 1], magenta: [1, 0, 1], yellow: [1, 1, 0], black: [0, 0, 0], white: [1, 1, 1],
  gray: [0.5, 0.5, 0.5], darkgray: [0.25, 0.25, 0.25], lightgray: [0.75, 0.75, 0.75], brown: [0.75, 0.5, 0.25], lime: [0.75, 1, 0], olive: [0.5, 0.5, 0], orange: [1, 0.5, 0],
  pink: [1, 0.75, 0.75], purple: [0.75, 0, 0.25], teal: [0, 0.5, 0.5], violet: [0.5, 0, 0.5],
};
/** blue!70!black as #0000b3; null when a name is not one of xcolor's own */
export function colour(s: string): string | null {
  const parts = s.trim().split('!');
  let c = NAMED[parts[0]];
  if (!c) return null;
  for (let i = 1; i < parts.length; i += 2) {
    const p = Number(parts[i]) / 100, to = parts[i + 1] === undefined ? NAMED.white : NAMED[parts[i + 1]];
    if (!to || !Number.isFinite(p)) return null;
    c = c.map((v, k) => v * p + to[k] * (1 - p)) as [number, number, number];
  }
  return `#${c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}
