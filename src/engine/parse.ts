// Parses what people type ("7y + 3x = 20", "(x+1)/2 = 3x^2") and pasted LaTeX
// ("\frac{x+1}{2}=3x^{2}") into the tree. Juxtaposition binds tighter than "/",
// like Desmos: 1/2x is 1/(2x).
import { fromDots } from './series';
import { opened, setOf, isSet, SetOp, EMPTY, ALL, mat, Mat, newId, Node, Eq, num, sym, add, mul, neg, frac, pow, sqrt, fn, eq, FnName, Rel, call, FUNC_NAMES, DEFS, deriv, lim, int, at, sum, symbols, pointed, aVector, cross, partial, under, grad, vec, varOrder, fieldOp, key as keyOf, cloneFresh, children as childrenOf, withChildren as withKids } from './ast';

/** f, g, h, and any function you named (b, then I(t)) read as calls when a bracket follows */
/** a letter this equation defines as a function (I in I(t) = …), while it is being read */
let DEFINING: string | null = null;
/** letters that a letter before them in brackets is a function of: x(t) is x at the time t, and so is a(s) in f(s) = … */
let AT: string[] = ['t'];
const isFnName = (name: string): boolean => FUNC_NAMES.includes(name) || DEFS.has(name) || name === DEFINING || (name.endsWith('⁻¹') && isFnName(name.slice(0, -2))) || ofFunctions(name);
/** Φ(x), 𝔼(X), ℒ(f), f̂(ξ), g₁(x): letters papers write functions with (Δ aside: Δ(x + 1) is a product) */
const ofFunctions = (name: string): boolean => { const p = nameParts(name); return !!p && !p.delta && (/^[ΓΘΛΞΦΨ]$/.test(p.base) || p.base !== 'Ω' && !!alphabetLatex(p.base) && !vectorName(p.base) || (!!p.accent || !!p.sub) && FUNC_NAMES.includes(p.base)); };
import { negate, gcd, isNeg } from './terms';
import { LETTERISH, alphabetLatex, ONE, letterAt, nameParts, partialName, subscript, vectorName } from './letters';
import { simplify, newHints } from './simplify';
import { toText } from './print';

type Tok = ({ t: 'num'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string } | { t: 'cmd'; v: string }) & { space?: boolean; /** a product written × */ cross?: boolean };

/** functions written upright by name, the longer names first (sinh before sin) */
export const OPERATORS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'exp', 'ln', 'log', 'det'];
/** … and the ones that are only typed: √x comes out of sqrt */
export const FNS = [...OPERATORS, 'sqrt', 'cbrt', 'asin', 'acos', 'atan', 'abs'];
/** functions that take a power before their argument: sin^2 x, ln² x */
const POWERED = OPERATORS.filter(f => !/^arc|^exp$|^det$/.test(f));
/** Greek letters typed as words (two-letter ones like mu stay letters, so m u is still m·u) */
const GREEK_WORDS = /^(alpha|beta|gamma|delta|theta|lambda|sigma|omega|epsilon|phi|rho|tau)(?![a-zA-Z])/;
/** words people type that aren't functions here yet: say so instead of reading them as letters */
const NOT_YET = /^(floor|ceil|max|min|mod|gcd|lcm|round|sgn|sign)(?![a-zA-Z])/;
const SUPER: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+',
  'ⁿ': 'n', 'ˣ': 'x', 'ʸ': 'y', 'ᶻ': 'z', 'ᵃ': 'a', 'ᵇ': 'b', 'ᵏ': 'k', 'ᵐ': 'm', 'ᵗ': 't', 'ᵘ': 'u', 'ˢ': 's', 'ʷ': 'w', 'ⁱ': 'i', 'ʲ': 'j' };
const SUB: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const VULGAR: Record<string, string> = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅙': '1/6', '⅛': '1/8' };

/** what people paste or type that means something plainer: x² is x^2, ½ is (1/2), ** is ^ */
function plain(src: string): string {
  return src
    // î on the keyboard is one character: here it is i with its hat
    .replace(/[ÀÂÃÄÈÊËÎÏÑÔÕÖÛÜŸàâãäèêëîïñôõöûüÿĀāĈĉĊċĒēĖėĜĝĠġĤĥĨĩĪīĴĵŌōŜŝŨũŪūŴŵŶŷŻż]/g, c => c.normalize('NFD'))
    // LaTeX dressing that changes nothing: \mathrm{d}x is dx, \limits and \displaystyle are looks
    .replace(/\\(?:mathrm|operatorname|text|mathit|rm)\{d\}/g, 'd').replace(/\\(?:limits|nolimits|displaystyle|textstyle)(?![a-zA-Z])/g, '')
    // \frac12 and \frac1x: TeX takes one character each when there are no braces
    .replace(/\\[dt]?frac\s*([0-9a-zA-Z])\s*([0-9a-zA-Z])/g, '\\frac{$1}{$2}')
    // superscripts with a digit or a letter (x², x⁻¹, eˣ, 2ⁿ⁺¹), but not a lone ⁺ or ⁻, which is a side of a limit
    .replace(/(?:[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿˣʸᶻᵃᵇᵏᵐᵗᵘˢʷⁱʲ])+/g, m => `^{${[...m].map(c => SUPER[c]).join('')}}`)
    .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, m => `_{${[...m].map(c => SUB[c]).join('')}}`)
    .replace(/[½⅓⅔¼¾⅕⅙⅛]/g, m => `(${VULGAR[m]})`)
    // 50° is 5π/18
    .replace(/(\d+(?:\.\d+)?|[a-zα-ω])\s*(?:°|\^\s*\{?\\circ\s*\}?|\\degree)/g, (_, d: string) => inRadians(d))
    .replace(/∛/g, 'cbrt').replace(/∜/g, '\\sqrt[4]')
    .replace(/\*\*/g, '^').replace(/[–—]/g, '-').replace(/∗/g, '*')
    // <1, 2, 3> is the vector ⟨1, 2, 3⟩ (a comma inside, so never a less-than), as is \langle … \rangle
    .replace(/\\langle\s*/g, '⟨').replace(/\s*\\rangle/g, '⟩')
    .replace(/<([^<>=]*,[^<>=]*)>/g, '⟨$1⟩')
    .replace(/=</g, '≤').replace(/=>/g, '≥')
    // f_xy(x, y): the small letters are all f's, when the brackets hold them
    .replace(/([a-zA-Z])_([a-z]{2,6})(?=\(([^()]*,[^()]*)\))/g, (m, f: string, under: string, of: string) => ([...under].every(w => of.includes(w)) ? `${f}_{${under}}` : m));
}

function inRadians(d: string): string {
  const x = Number(d), n = Number.isNaN(x) ? 0 : Math.round(x * 1000), q = 180000, g = (a: number, b: number): number => (b ? g(b, a % b) : a), k = g(n, q);
  return Number.isNaN(x) ? `(${d}π/180)` : `(${n === k ? '' : n / k}π/${q / k})`;
}

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π',
  sigma: 'σ', phi: 'φ', omega: 'ω', tau: 'τ', rho: 'ρ', epsilon: 'ε',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Phi: 'Φ', Psi: 'Ψ', ell: 'ℓ', hbar: 'ℏ', imath: 'ı', jmath: 'ȷ',
};

const SET_SIGNS: Record<string, string> = { '∪': '∪', '∩': '∩', '∖': '∖', '△': '△', 'ᶜ': 'ᶜ', '∁': 'ᶜ', '∅': EMPTY, 'Ω': ALL, '⦃': '⦃', '⦄': '⦄' };
const SET_CMDS: Record<string, string> = {
  cup: '∪', bigcup: '∪', union: '∪', cap: '∩', bigcap: '∩', inter: '∩', intersect: '∩', intersection: '∩', setminus: '∖', smallsetminus: '∖', backslash: '∖', triangle: '△', bigtriangleup: '△',
  emptyset: EMPTY, varnothing: EMPTY, Omega: ALL, '{': '⦃', '}': '⦄',
};
const SET_OPS = ['∪', '∩', '∖', '△'];

/** ∫_C 𝐅·d𝐫, ∮_C f ds, ∫_C P dx + Q dy at the start of a text: the name it goes by, and how much of the text it is */
function named(s: string): { name: string; length: number } | null {
  const C = `(?:${ONE}|□)(?:_(?:[a-zA-Z0-9]|\\{(?:\\w+|□)\\}))?`, m = new RegExp(`^(∮|∫|\\\\?o?int(?![a-zA-Z]))\\s*_\\s*(?:(${C})(?![a-zA-Z0-9])|\\{\\s*(${C})\\s*\\})(?!\\s*\\^)`, 'u').exec(s);
  if (!m) return null;
  const body = s.slice(m[0].length), stop = /[=<>≤≥]/.exec(body)?.index ?? body.length, on = (m[2] ?? m[3]).replace(/_\{(\w|□)\}$/, '_$1'), sign = /^\\?o|∮/.test(m[1]) ? '∮' : '∫';
  const by = new RegExp(`(?:^|[^a-zA-Z])d\\s?([𝐫𝐬𝐥□]|[rsl]\u20d7?)(?![a-zA-Z(])`, 'u').exec(body.slice(0, stop));
  if (by) {
    const what = body.slice(0, by.index + by[0].indexOf('d')).trim(), dot = /(?:[·*.]|\\cdot|dot)$/.exec(what), inner = what.slice(0, dot?.index).trim();
    return { name: `${sign}_${on} ${inner ? toText(parseExpr(inner)) : ''}${dot ? '·' : inner ? ' ' : ''}d${by[1]}`, length: m[0].length + by.index + by[0].length };
  }
  const forms = [...body.slice(0, stop).matchAll(/d[xyz](?![a-zA-Z])/g)].pop();
  if (!forms) throw new ParseError(`Finish ∫_${on} with d𝐫, ds, or dx and dy.`);
  // each d takes what stands before it: x/(y + 1) dx is x/(y + 1) times dx
  const length = forms.index + forms[0].length, parts: Node[] = [];
  for (let at = 0; at < length;) {
    const d = /d([xyz])(?![a-zA-Z])/.exec(body.slice(at, length))!, t = body.slice(at, at + d.index).trim(), minus = /^[-−]/.test(t), f = t.replace(/^[-−+]\s*/, '');
    const one = mul([...(f ? [parseExpr(f)] : []), sym(`d${d[1]}`)]), term = f ? one : sym(`d${d[1]}`);
    parts.push(minus ? neg(term) : term); at += d.index + d[0].length;
  }
  return { name: `${sign}_${on} ${toText(parts.length > 1 ? add(parts) : parts[0])}`, length: m[0].length + length };
}

/** the dx or dy that closes an ∫ */
const isD = (t: Tok | undefined) => t?.t === 'op' && /^d:[^(]/.test(t.v);
const isOp = (t: Tok | undefined, v: string) => t?.t === 'op' && t.v === v;
/** ∫ (x dx)/(x² + 1), \\frac{dx}{x}: a d written on top of the fraction goes after it, ∫ x/(x² + 1) dx,
 *  and one at the end of a bracket after the bracket, ∫ (2x) dx */
function dsBelow(ts: Tok[]): Tok[] {
  const closeOf = (at: number) => { let open = 0, k = at; for (; k < ts.length; k++) { if (isOp(ts[k], '(') || isOp(ts[k], '{')) open++; else if ((isOp(ts[k], ')') || isOp(ts[k], '}')) && !--open) break; } return k; };
  for (let a = 0; a < ts.length; a++) {
    const inFrac = isOp(ts[a], '{') && ts[a - 1]?.t === 'cmd' && /^[dt]?frac$/.test(ts[a - 1].v);
    if (!inFrac && !isOp(ts[a], '(')) continue;
    const shut = closeOf(a);
    if (!isD(ts[shut - 1]) || ['/', '^', '_'].some(o => isOp(ts[a - 1], o))) continue;
    // (∫ x dx)/2 keeps its own
    const inside = ts.slice(a + 1, shut), spare = inside.filter(isD).length - inside.filter(t => t.t === 'cmd' && t.v === 'int').length;
    let from = shut; while (shut - from < spare && isD(ts[from - 1])) from--;
    // (nothing but a dx in a plain bracket is one still being typed)
    const over = inFrac || isOp(ts[shut + 1], '/');
    if (from === shut || (from === a + 1 && !over)) continue;
    const after = (at: number) => (isOp(ts[at], '(') || isOp(ts[at], '{') ? closeOf(at) : at);
    let end = inFrac ? after(shut + 1) : isOp(ts[shut + 1], '/') ? after(shut + 2) : shut;
    if (isOp(ts[end + 1], '^')) end = after(end + 2);
    const ds = ts.slice(from, shut), top = ts.slice(a + 1, from);
    ts = [...ts.slice(0, a + 1), ...(top.length ? top : [{ t: 'num', v: '1' } as Tok]), ...ts.slice(shut, end + 1), ...ds, ...ts.slice(end + 1)];
    a = -1; // (and out of the bracket around it)
  }
  return ts;
}

const UP = '(?:\\^?[({]?[23][)}]?|[²³])?', OF = `∂ ?[a-zA-Zα-ω]${UP} ?`;
const PARTIAL = new RegExp(`^(\\(∂${UP} ?[a-zA-Zα-ω]\\)|∂${UP} ?[a-zA-Zα-ω])\\/(\\((?:${OF})+\\)|(?:${OF})+)`, 'u');
const D_GREEK = /(?<![a-zA-Z\\])((?:d[a-zA-Z])*d)(theta|phi|psi|rho|sigma|tau|alpha|beta|gamma|lambda|omega)(?![a-zA-Z])/g;
const last = (ts: Tok[]) => ts[ts.length - 1];
function tokenize(src: string): Tok[] {
  const s = plain(src).replace(/\\?binom(?=\s*\()/g, 'C').replace(D_GREEK, (_, d: string, g: string) => d + GREEK[g]);
  const out: Tok[] = [];
  let i = 0;
  // integrals still waiting for their dx
  let open = 0;
  const noInt = !/int|∫|∬|∭/.test(s);
  while (i < s.length) {
    const c = s[i];
    // a space after a token is remembered: 4/3 π r³ reads as (4/3)·π r³
    if (/\s/.test(c)) { if (last(out)) last(out).space = true; i++; continue; }
    // calculus: d/dx, d²/dx², dy/dx (= y′), \frac{d}{dx}, lim, →, ∞
    const rest = s.slice(i), prevLetter = i > 0 && LETTERISH.test(s.slice(Math.max(0, i - 2), i));
    const cal = prevLetter ? null
      : /^(?:d\/d|\\frac\{d\}\{d)([a-zA-Zα-ω])\}?/.exec(rest) ?? /^(?:d\^2\/d|d²\/d|\\frac\{d\^\{?2\}?\}\{d)([a-zA-Zα-ω])(?:\^\{?2\}?|²)\}?/.exec(rest);
    if (cal) { out.push({ t: 'cmd', v: `${/2|²/.test(cal[0]) ? 'deriv2' : 'deriv'}:${cal[1]}` }); i += cal[0].length; continue; }
    // ∂z/∂x, however its brackets fall, is z_x
    const pz = PARTIAL.exec(rest), slope = pz && partialName(pz[1], pz[2]);
    if (slope) { out.push({ t: 'id', v: slope }); i += pz![0].length; continue; }
    const par = /^(?:∂\/∂|\\frac\{\\partial\}\{\\partial ?)([a-zA-Zα-ω])\}?/.exec(rest);
    if (par) { out.push({ t: 'cmd', v: `pderiv:${par[1]}` }); i += par[0].length; continue; }
    // u dot v, u cross v as said, and ⟨1, 2⟩ . ⟨3, 4⟩ (typed, the words turn into their sign at the space)
    const between = out.length && last(out).t !== 'op' || /^[)}\]>⟩|]$/.test(last(out)?.v ?? '') ? /^(?:(dot|cross)(?=\s)|\.(?=\s*[<⟨]))/.exec(rest) : null;
    if (between && (between[1] ? /\s$/.test(s.slice(0, i)) : /[>⟩]\s*$/.test(s.slice(0, i)))) { out.push({ t: 'op', v: '*', cross: between[1] === 'cross' }); i += between[0].length; continue; }
    // ∇· and ∇× (or div, curl) before plain ∇
    const vop = /^(?:(?:∇|\\nabla) ?(?:·|\\cdot|\*)|div(?![a-zA-Z]))/.exec(rest) ?? null;
    const cop = /^(?:(?:∇|\\nabla) ?(?:×|\\times)|curl(?![a-zA-Z]))/.exec(rest) ?? null;
    if ((vop || cop) && (!prevLetter || /^[∇\\]/.test(rest))) { out.push({ t: 'cmd', v: vop ? 'div' : 'curl' }); i += (vop ?? cop)![0].length; continue; }
    const nab = /^(?:∇|\\nabla(?![a-zA-Z])|grad(?![a-zA-Z]))/.exec(rest);
    if (nab && (nab[0] === '∇' || !prevLetter)) { out.push({ t: 'cmd', v: 'grad' }); i += nab[0].length; continue; }
    // sets: ∪ ∩ ∖ △ ᶜ ∅ Ω, as symbols, as LaTeX, or typed as words between their letters
    const setSign = SET_SIGNS[c] ?? (c === '\\' ? SET_CMDS[/^\\([a-zA-Z]+|[{}])/.exec(rest)?.[1] ?? ''] : undefined);
    if (setSign) { out.push({ t: setSign === EMPTY || setSign === ALL ? 'id' : 'op', v: setSign }); i += c === '\\' ? /^\\(?:[a-zA-Z]+|.)/.exec(rest)![0].length : 1; continue; }
    const setWord = prevLetter ? null : /^(cup|cap|union|inter(?:sect(?:ion)?)?|setminus|emptyset)(?![a-zA-Z])/.exec(rest);
    if (setWord) { const v = SET_CMDS[setWord[1]]; out.push({ t: v === EMPTY ? 'id' : 'op', v }); i += setWord[0].length; continue; }
    // A \ B, typed plainly: without
    if (c === '\\' && /^\\\s*[A-Z({]/.test(rest) && /[A-Za-z)}\]′']\s*$/.test(s.slice(0, i)) && !/\\[a-zA-Z]/.test(s)) { out.push({ t: 'op', v: '∖' }); i++; continue; }
    if (c === '⟨' || c === '⟩' || c === ',' || c === ';' || c === '¦') { out.push({ t: 'op', v: c }); i++; continue; }
    // □: a hole the live preview puts where something is still to come
    if (c === '□') { out.push({ t: 'id', v: '□' }); i++; continue; }
    // … ⋯ \cdots: the terms carry on in the pattern of the ones before (to ∞, or to the term after)
    const dots = /^(?:\.\.\.|…|⋯|\\[lc]?dots(?![a-zA-Z]))/.exec(rest);
    if (dots) { out.push({ t: 'id', v: '⋯' }); i += dots[0].length; continue; }
    // d²y/dx² (or d^2y/dx^2, \frac{d^2y}{dx^2}): the second derivative, before d² could read as d squared
    const leib2 = prevLetter ? null : /^(?:d(?:\^\{?2\}?|²) ?([a-zA-Z]) ?\/ ?d([a-zA-Z])(?:\^\{?2\}?|²)|\\frac\{d(?:\^\{?2\}?|²) ?([a-zA-Z])\}\{d([a-zA-Z])(?:\^\{?2\}?|²)\})(?![a-zA-Z0-9])/.exec(rest);
    if (leib2) { out.push({ t: 'id', v: `leib2:${leib2[1] ?? leib2[3]}:${leib2[2] ?? leib2[4]}` }); i += leib2[0].length; continue; }
    const leib = prevLetter ? null : new RegExp(`^(?:d(${ONE})\\/d([a-zA-Z])|\\\\frac\\{d(${ONE})\\}\\{d([a-zA-Z])\\})(?![a-zA-Z])`, 'u').exec(rest);
    // dy/dx stays dy/dx (a fraction of two differentials); the methods read it as y′
    if (leib) { out.push({ t: 'id', v: `leib:${leib[1] ?? leib[3]}:${leib[2] ?? leib[4]}` }); i += leib[0].length; continue; }
    // dy = x y dx: outside an integral, d and one letter on its own is a differential
    const diff = noInt && !prevLetter ? /^d([a-zA-Zα-ω])(?![a-zA-Zα-ω0-9(′'_])/.exec(rest) : null;
    if (diff) { out.push({ t: 'id', v: 'd' + diff[1] }); i += 2; continue; }
    // ∫_C f ds: along a curve that is only named, one piece (engine/along.ts)
    const lastCmd = out[out.length - 1], alongC = (prevLetter && !/^[∫∮\\]/.test(rest)) || (lastCmd?.t === 'cmd' && lastCmd.v === 'int') ? null : named(rest);
    if (alongC) { out.push({ t: 'id', v: alongC.name }); i += alongC.length; continue; }
    // integral signs stack, even typed together: intint, \int\int, ∫∫, iint, ∬, \iiint
    const stacking = /^(?:[∫∬∭\\])/.test(rest) || /(?:int|integral|∫|\^pi|\^[a-zA-Zα-ω])$/.test(s.slice(0, i));
    const big = prevLetter && !stacking ? null : /^(?:[∫∬∭]|\\i{0,2}int(?:(?![a-zA-Z])|(?=i{0,2}int))|integral(?:(?![a-zA-Z])|(?=i{0,2}int))|i{0,2}int(?:(?![a-zA-Z])|(?=i{0,2}int))|Σ|∑|\\sum(?![a-zA-Z])|sum(?![a-zA-Z])|∏|Π|\\prod(?![a-zA-Z])|prod(?![a-zA-Z]))/.exec(rest);
    if (big) {
      const isInt = /[∫∬∭]|int/.test(big[0]);
      const many = big[0] === '∬' ? 2 : big[0] === '∭' ? 3 : isInt ? 1 + (/^\\?(i*)int/.exec(big[0])?.[1].length ?? 0) : 1;
      for (let k = 0; k < many; k++) out.push({ t: 'cmd', v: isInt ? 'int' : /∏|Π|prod/.test(big[0]) ? 'prod' : 'sum' });
      if (isInt) open += many;
      i += big[0].length;
      if (s[i] === '_') { out.push({ t: 'op', v: '_' }); i++; }
      continue;
    }
    // the dx that closes an integral
    // (dxdy and xdx too, and a dx past the last ∫ is one more integral: ∫ f dy dx is ∫∫ f dy dx)
    const lastD = out.length > 0 && out[out.length - 1].t === 'op' && /^d\+?:/.test(out[out.length - 1].v);
    const dx = open > 0 || lastD ? /^d([a-zA-Zα-ω□])(?:(?![a-zA-Zα-ω(])|(?=(?:d[a-zA-Zα-ω□])+(?![a-zA-Zα-ω(])))/.exec(rest) : null;
    if (dx && (!prevLetter || lastD || /^.{2}(?:\s|$|[)=+\-<>≤≥,\\]|(?:d[a-zA-Zα-ω])+(?![a-zA-Zα-ω(]))/.test(rest))) {
      out.push({ t: 'op', v: (open > 0 ? 'd:' : 'd+:') + dx[1] });
      open = Math.max(0, open - 1); i += dx[0].length; continue;
    }
    // ∫ cos(x²) d(x²): the integral is against d(…), when no dx after it closes the ∫
    if ((open > 0 || LABEL) && !prevLetter && /^d\s*\(/.test(rest)) {
      const from = rest.indexOf('(');
      let depth = 0, to = from;
      do { if (rest[to] === '(') depth++; else if (rest[to] === ')') depth--; to++; } while (depth && to < rest.length);
      if ((rest.slice(to).match(/d[a-zA-Zα-ω](?![a-zA-Zα-ω(])/g) ?? []).length < Math.max(open, 1)) { out.push({ t: 'op', v: 'd:(' }); open = Math.max(0, open - 1); i += from + 1; continue; }
    }
    if (c === '_' && s[i - 1] === ']') { out.push({ t: 'op', v: '_' }); i++; continue; }
    if (/^\\?lim(?![a-zA-Z])/.test(rest)) { out.push({ t: 'cmd', v: 'lim' }); i += rest[0] === '\\' ? 4 : 3; if (s[i] === '_') i++; continue; }
    const arrow = /^(?:->|→|\\to(?![a-zA-Z])|\\rightarrow)/.exec(rest);
    if (arrow) { out.push({ t: 'op', v: '→' }); i += arrow[0].length; continue; }
    const inf = prevLetter ? null : /^(?:∞|\\infty|infinity|inf(?![a-zA-Z])|oo(?![a-zA-Z]))/.exec(rest);
    if (inf) { out.push({ t: 'id', v: '∞' }); i += inf[0].length; continue; }
    if (c === '⁺' || c === '⁻') { out.push({ t: 'op', v: c }); i++; continue; }
    // a one-sided limit in LaTeX: 0^+ or 0^{-} (but not x^-1)
    const sideMark = /^\^(?:\{([+-])\}|([+-]))(?=\s*[})]|\s|$)/.exec(rest);
    if (sideMark) { out.push({ t: 'op', v: (sideMark[1] ?? sideMark[2]) === '+' ? '⁺' : '⁻' }); i += sideMark[0].length; continue; }
    // and typed plainly: lim x->0+ 1/x (the sign stuck to where x goes, then a space)
    if ((c === '+' || c === '-') && /(?:->|→)\s*-?[\w∞.]+$/.test(s.slice(0, i)) && /^\s/.test(s.slice(i + 1, i + 2))) { out.push({ t: 'op', v: c === '+' ? '⁺' : '⁻' }); i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      out.push({ t: 'num', v: s.slice(i, j) }); i = j; continue;
    }
    if (c === '\\') {
      let j = i + 1;
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
      const name = s.slice(i + 1, j);
      // \sin, \log: the same as typing the word (so \sin^2 x and \log_2 x work too)
      if (FNS.includes(name)) { i++; continue; }
      i = j === i + 1 ? i + 2 : j; // "\," "\;" etc. are spacing
      if (!name || name === 'left' || name === 'right') continue;
      if (name === 'cdot' || name === 'times') out.push({ t: 'op', v: '*', cross: name === 'times' });
      else if (name === 'le' || name === 'leq') out.push({ t: 'op', v: '≤' });
      else if (name === 'ge' || name === 'geq') out.push({ t: 'op', v: '≥' });
      else if (name === 'lt' || name === 'gt') out.push({ t: 'op', v: name === 'lt' ? '<' : '>' });
      else if (name === 'lvert' || name === 'rvert' || name === 'vert') out.push({ t: 'op', v: '|' });
      else if (name === 'div') out.push({ t: 'op', v: '/' });
      else if (GREEK[name]) out.push({ t: 'id', v: GREEK[name] });
      else out.push({ t: 'cmd', v: name });
      continue;
    }
    if (c === '≠' || (c === '!' && s[i + 1] === '=')) throw new ParseError('“≠” isn\'t something I can solve yet. Solve the “=” version, then leave that answer out.', true);
    const nope = prevLetter ? null : NOT_YET.exec(rest);
    if (nope) throw new ParseError(`${nope[1]} isn't built in yet.`, true);
    // tr(A), tr[…] and trace: the trace (t r on its own is still t times r)
    const tr = prevLetter ? null : /^(?:trace(?![a-zA-Z])|tr(?=\s*[([]))/.exec(rest);
    if (tr) { out.push({ t: 'cmd', v: 'tr' }); i += tr[0].length; continue; }
    const word = FNS.find(f => s.startsWith(f, i));
    if (word) {
      i += word.length;
      // sin⁻¹, sin^-1 and sin^(-1) are the inverse, like arcsin
      const inv = ['sin', 'cos', 'tan'].includes(word) ? /^(?:⁻¹|\^-1|\^\(-1\)|\^\{-1\})/.exec(s.slice(i)) : null;
      if (inv) i += inv[0].length;
      // sin^2 x is (sin x)^2
      const sq = !inv && POWERED.includes(word) ? /^\^(?:\{(\d+)\}|(\d+))/.exec(s.slice(i)) : null;
      if (sq) i += sq[0].length;
      out.push({ t: 'cmd', v: inv ? 'a' + word : sq ? `${word}^${sq[1] ?? sq[2]}` : word });
      // log_2 x: the base
      if (word === 'log' && s[i] === '_') { out.push({ t: 'op', v: '_' }); i++; }
      // log2(x) and log10 x, as in code: the digits straight after log are the base
      else if (word === 'log' && !sq && /^\d+(?=[\s(a-zA-Z])/.test(s.slice(i))) out.push({ t: 'op', v: '_' });
      continue;
    }
    const greek = prevLetter ? null : GREEK_WORDS.exec(rest);
    if (greek) { out.push({ t: 'id', v: GREEK[greek[1]] }); i += greek[1].length; continue; }
    // 50% is 50/100
    if (c === '%') { out.push({ t: 'op', v: '/' }, { t: 'num', v: '100' }); i++; continue; }
    if (s.startsWith('pi', i)) { out.push({ t: 'id', v: 'π' }); i += 2; continue; }
    const letter = letterAt(rest);
    if (letter) {
      i += letter.length;
      // a subscript makes a new name: x_1, v_0, x_12, a_n, x_{max}, x_{n+1}
      // (and like Desmos, digits straight after a letter: x1 is x_1, but 2e3 stays 2e·3)
      const sub = /^_(?:\{((?:[^{}=<>]|\{[^{}]*\})+)\}|([0-9]+|[a-zA-Zα-ω]))/.exec(s.slice(i)) ?? (c !== 'e' && !/[0-9.]/.test(s[i - letter.length - 1] ?? '') ? /^()([0-9]+)(?![0-9.])/.exec(s.slice(i)) : null);
      let name = sub ? letter + subscript(sub[1] || sub[2]) : letter;
      i += sub ? sub[0].length : 0;
      // primes: y′, f'(x), y''; a star, a dagger
      while (s[i] === "'" || s[i] === '′' || s[i] === '″') { name += s[i] === '″' ? '′′' : '′'; i++; }
      while (s[i] === '⋆' || s[i] === '†') name += s[i++];
      // f⁻¹(x), f^-1(x): the inverse of a function (only of a function: x^-1(x + 1) is still a power)
      const inv = isFnName(name) ? /^\^(?:\{-1\}|-1|\(-1\))(?=\s*\()/.exec(s.slice(i)) : null;
      if (inv) { name += '⁻¹'; i += inv[0].length; }
      out.push({ t: 'id', v: name.replace(/′′/g, '″').replace(/″′/g, '‴') }); continue;
    }
    if ((c === '<' || c === '>') && s[i + 1] === '=') { out.push({ t: 'op', v: c === '<' ? '≤' : '≥' }); i += 2; continue; }
    const map: Record<string, string> = { '−': '-', '×': '*', '·': '*', '÷': '/', '√': 'sqrt', '⩽': '≤', '⩾': '≥' };
    const v = map[c] ?? c;
    if (v === 'sqrt') out.push({ t: 'cmd', v });
    else if ('+-*/^=(){}[]|<>≤≥!'.includes(v)) out.push({ t: 'op', v, ...(c === '×' ? { cross: true } : {}) });
    else throw new ParseError(`I don't know the symbol “${c}”.`);
    i++;
  }
  return out.some(isD) ? dsBelow(out) : out;
}

/** the letter an integral against d(g) is in: the one g holds, the one it shares with f when it holds several */
function letterOf(g: Node, f: Node | null): string | null {
  const of = symbols(g).filter(w => !['e', 'π', 'i', '∞'].includes(w)), both = f ? of.filter(w => symbols(f).includes(w)) : [];
  const usual = ['x', 'y', 'z', 't', 'u', 'v', 'w', 'r', 's', 'θ', 'φ'];
  const pick = (ws: string[]) => usual.find(w => ws.includes(w)) ?? ws[0];
  return pick(both) ?? pick(of) ?? null;
}

/** `sure`: no amount of further typing fixes it, so it can show while you type */
export class ParseError extends Error { constructor(message: string, public sure = false) { super(message); } }

class Parser {
  i = 0;
  abs = 0;
  constructor(readonly toks: Tok[], readonly greedyBars = false) {}
  peek() { return this.toks[this.i]; }
  isOp(v: string) { const t = this.peek(); return !!t && t.t === 'op' && t.v === v; }
  eat(v: string) {
    if (!this.isOp(v)) throw new ParseError(this.peek() ? `Expected “${v}”.` : `Unfinished: expected “${v}”.`);
    this.i++;
  }

  /** ∩ binds tighter than ∪, ∖ and △, which read left to right; a + or − binds tighter than all of them */
  expr(): Node {
    const meet = (): Node => {
      const fs = [this.sumOf()];
      while (this.isOp('∩')) { this.i++; fs.push(this.sumOf()); }
      return fs.length > 1 ? setOf('∩', fs) : fs[0];
    };
    let left = meet(), open = false;
    while (this.isOp('∪') || this.isOp('∖') || this.isOp('△')) {
      const op = this.peek()!.v as SetOp;
      this.i++;
      const right = meet();
      // A ∪ B ∪ C is one union of three; brackets that were typed stay
      left = op === '∪' && open && left.k === 'set' ? setOf('∪', [...left.args, right]) : setOf(op, [left, right]);
      open = op === '∪';
    }
    return left;
  }

  sumOf(): Node {
    const terms: Node[] = [this.term()];
    while (this.isOp('+') || this.isOp('-')) {
      const minus = this.peek()!.v === '-';
      this.i++;
      const t = this.term();
      // x − (y + 1) stays as typed: a group taken away keeps its brackets
      // (1 − 0 is not 1 + 0: what is written stays)
      terms.push(minus ? (t.k === 'add' || (t.k === 'num' && t.v === 0) ? neg(t) : negate(t)) : t);
    }
    return terms.length === 1 ? terms[0] : add(terms);
  }

  term(): Node {
    let left = this.signed();
    while (this.isOp('*') || this.isOp('/')) {
      const op = this.peek()!.v, times = this.peek()!.cross; this.i++;
      // a number on the bottom with a space after it is the whole bottom: 1/2 x is x/2, 4/3 π r³
      const n = this.peek();
      const after = this.toks[this.i + 1];
      if (op === '/' && n?.t === 'num' && n.space && after && (after.t !== 'op' || after.v === '(')) {
        const bottom = this.atom();
        const fs: Node[] = [frac(left, bottom)];
        while (this.startsAtom()) fs.push(this.power());
        left = mulOf(fs);
        continue;
      }
      const right = this.signed();
      if (times) { const x = crossOf(left, right); if (x) { left = x; continue; } }
      left = op === '/' ? frac(left, right) : mulOf([left, right]);
    }
    // −x·y is −(xy), the same as −xy
    const f0 = left.k === 'mul' ? left.factors[0] : null;
    if (left.k === 'mul' && f0?.k === 'frac' && isNeg(f0.num)) return negate(mulOf([negate(f0), ...left.factors.slice(1)]));
    return left;
  }

  signed(): Node {
    if (this.isOp('-')) { this.i++; const t = this.signed(); return t.k === 'add' ? neg(t) : negate(t); }
    if (this.isOp('+')) { this.i++; return this.signed(); }
    return this.group();
  }

  startsAtom() {
    const t = this.peek();
    if (!t) return false;
    if (t.t === 'num' || t.t === 'id' || t.t === 'cmd') return true;
    return t.t === 'op' && (t.v === '(' || t.v === '{' || t.v === '[' || t.v === '⟨' || t.v === '⦃' || (LABEL && t.v === 'd:(') || (t.v === '|' && this.abs === 0));
  }

  group(): Node {
    const fs: Node[] = [this.power()];
    for (;;) {
      if (this.startsAtom()) { fs.push(this.power()); continue; }
      // inside |…|, a bar followed by something may open another: |2|x|| is |2·|x||.
      // Try it; if it doesn't close, the bar was the end of the outer one after all
      const next = this.toks[this.i + 1];
      if (this.greedyBars && this.abs > 0 && this.isOp('|') && next && (next.t !== 'op' || '({[⟨-'.includes(next.v))) {
        const at = this.i, depth = this.abs;
        try { this.abs = 0; fs.push(this.power()); this.abs = depth; continue; } catch { this.i = at; this.abs = depth; }
      }
      return mulOf(fs);
    }
  }

  power(): Node {
    let base = this.atom();
    while (this.isOp('!')) { this.i++; base = fn('fact', base); }
    while (this.isOp('ᶜ')) { this.i++; base = setOf('ᶜ', [base]); }
    if (this.isOp('^')) { this.i++; const p = pow(base, this.exponent()); return this.isOp('ᶜ') ? (this.i++, setOf('ᶜ', [p])) : p; }
    return base;
  }

  /** what follows ^: a signed atom, and powers stack to the right (e^x^2 is e^(x^2)) */
  exponent(): Node {
    if (this.isOp('-')) { this.i++; return negate(this.exponent()); }
    if (this.isOp('+')) { this.i++; return this.exponent(); }
    let b = this.atom();
    while (this.isOp('!')) { this.i++; b = fn('fact', b); }
    if (this.isOp('^')) { this.i++; return pow(b, this.exponent()); }
    return b;
  }

  /** x(t), and a vector at a letter or at a point, 𝐫(s) and 𝐅(𝐫(t)), is what it is there; 𝐯(t₂ − t₁) is a product */
  moving(name: string): boolean {
    if (!this.isOp('(')) return false;
    const at1 = this.toks[this.i + 1], alone = this.toks[this.i + 2]?.v === ')';
    if (alone && at1.t === 'id' && AT.includes(at1.v) && name !== at1.v && !/^[eπ∞∅]$/.test(name) && letterAt(name)) return true;
    if (!vectorName(name)) return false;
    const from = this.i;
    this.i++;
    const x = this.expr(), at = (n: Node) => n.k === 'sym' || n.k === 'call';
    const yes = this.isOp(',') || (this.isOp(')') && at(x));
    this.i = from;
    return yes;
  }

  atom(): Node {
    if (LABEL && this.isOp('d:(')) { this.i++; const g = this.expr(); this.eat(')'); return under(letterOf(g, null) ?? 'x', g); }
    const t = this.peek();
    if (!t) throw new ParseError('Unfinished expression.');
    this.i++;
    if (t.t === 'num') return number(t.v);
    if (t.t === 'id') {
      if (t.v.startsWith('leib2:')) { const [, y, x] = t.v.split(':'); return frac(sym('d²' + y), pow(sym('d' + x), num(2))); }
      if (t.v.startsWith('leib:')) { const [, y, x] = t.v.split(':'); return frac(sym('d' + y), sym('d' + x)); }
      if ((isFnName(t.v.replace(/[′″‴]+$/, '')) || this.moving(t.v)) && this.isOp('(')) {
        // f(x, y): several inputs
        this.i++;
        const as = [this.expr()];
        while (this.isOp(',')) { this.i++; as.push(this.expr()); }
        this.eat(')');
        return call(t.v, as.length > 1 ? vec(as) : as[0]);
      }
      // C(n, k) and binom(n, k): n choose k, as the factorials it is, n!/(k!(n − k)!)
      if (t.v === 'C' && this.isOp('(')) {
        const back = this.i;
        this.i++;
        const as = [this.expr()];
        while (this.isOp(',')) { this.i++; as.push(this.expr()); }
        if (as.length === 2 && this.isOp(')')) {
          this.i++;
          const [N, K] = as;
          return frac(fn('fact', N), mul([fn('fact', K), fn('fact', simplify(add([cloneFresh(N), neg(cloneFresh(K))]), newHints()))]));
        }
        this.i = back;
      }
      return sym(t.v);
    }
    if (t.t === 'cmd') {
      if (t.v.startsWith('pderiv')) return partial(t.v.slice(7), this.term());
      if (t.v === 'grad') { const a = this.fnArg(); return grad(a, varOrder(symbols(a))); }
      if (t.v === 'div' || t.v === 'curl') return fieldOp(t.v, this.isOp('(') || this.isOp('⟨') ? this.atom() : this.fnArg());
      if (t.v.startsWith('deriv')) {
        const v = t.v.slice(t.v.indexOf(':') + 1), a = this.term();
        return t.v.startsWith('deriv2') ? deriv(v, deriv(v, a)) : deriv(v, a);
      }
      if (t.v === 'lim') return this.limit();
      if (t.v === 'int') return this.integral();
      if (t.v === 'sum' || t.v === 'prod') return this.series(t.v === 'prod');
      if (t.v === 'frac' || t.v === 'dfrac' || t.v === 'tfrac') {
        const a = this.braced(), b = this.braced();
        return frac(a, b);
      }
      if (t.v === 'sqrt') {
        if (this.isOp('[')) { this.i++; const k = this.expr(); this.eat(']'); return pow(this.fnArg(), frac(num(1), k)); }
        return sqrt(this.fnArg());
      }
      if (t.v === 'cbrt') return pow(this.fnArg(), frac(num(1), num(3)));
      if (t.v === 'exp') return pow(sym('e'), this.fnArg());
      if (t.v.startsWith('arc')) return fn(('a' + t.v.slice(3)) as FnName, this.fnArg());
      // sin^2 x
      const sq = /^(\w+)\^(\d+)$/.exec(t.v);
      if (sq) return pow(this.named(sq[1]), num(Number(sq[2])));
      return this.named(t.v);
    }
    if (t.v === '|') {
      const outer = this.abs;
      this.abs = outer + 1;
      const e = this.expr();
      this.abs = outer;
      this.eat('|');
      // |A| of a matrix is its determinant
      if (e.k === 'mat') return fn('det', e);
      return fn('abs', e);
    }
    if (t.v === '[') { const M = this.matrix(); if (M) return M; }
    if (t.v === '{' || t.v === '⦃') { const S = this.list(t.v); if (S) return S; }
    const close = ({ '(': ')', '⦃': '⦄', '{': '}', '[': ']', '⟨': '⟩' } as Record<string, string>)[t.v];
    if (close) {
      const outer = this.abs; this.abs = 0; const e = this.expr();
      // a comma makes it a vector: ⟨1, 2⟩, (1, 2), [1, 2]
      if (this.isOp(',') || t.v === '⟨') {
        const items = [e];
        while (this.isOp(',')) { this.i++; items.push(this.expr()); }
        this.abs = outer; this.eat(close);
        return vec(items);
      }
      this.abs = outer; this.eat(close);
      // [F]_a^b: what F is worth between two bounds
      if (t.v === '[' && this.isOp('_')) { this.i++; const b = this.bound(); this.eat('^'); const hi = this.bound(); return at(b.v ?? onlyVar(e), e, b.at, hi.at); }
      return e;
    }
    throw new ParseError(`Unexpected “${t.v}”.`);
  }

  /** {1, 2, 3}: a list. One thing in braces is only a set beside ∪, ∩, … (or as \\{ \\} on its own),
   *  since braces also group */
  list(open: string): Node | null {
    const back = this.i, shut = open === '{' ? '}' : '⦄', before = this.toks[back - 2], outer = this.abs;
    const beside = (t: Tok | undefined) => !!t && t.t === 'op' && SET_OPS.includes(t.v);
    if (this.isOp(shut)) { this.i++; return setOf('{}', []); }
    this.abs = 0;
    try {
      const items = [this.expr()];
      let comma = false;
      while (this.isOp(',')) { this.i++; comma = true; if (this.isOp(shut)) break; items.push(this.expr()); }
      this.eat(shut);
      const after = this.peek(), alone = (t: Tok | undefined) => !t || (t.t === 'op' && (RELS.includes(t.v) || t.v === '|'));
      if (comma || beside(before) || beside(after) || (open === '⦃' && alone(before) && alone(after))) return setOf('{}', items);
    } finally { this.abs = outer; }
    this.i = back;
    return null;
  }

  /** a function by name, with its argument: sin x, log_2 8, and the ones written with others */
  named(name: string): Node {
    if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln'].includes(name)) return fn(name as FnName, this.wideArg());
    if (name === 'abs') return fn('abs', this.fnArg());
    if (name === 'det' || name === 'tr') return fn(name, this.fnArg());
    if (name === 'log') {
      // log_b x is ln x / ln b (log_10 is log, log_e is ln)
      if (!this.isOp('_')) return fn('log', this.wideArg());
      this.i++;
      const b = this.bound().at, a = this.wideArg();
      if (b.k === 'num' && b.v === 10) return fn('log', a);
      if (b.k === 'sym' && b.name === 'e') return fn('ln', a);
      return frac(fn('ln', a), fn('ln', b));
    }
    // sec, csc and cot are one over cos, sin and tan; sinh, cosh and the rest are made of eˣ
    if (name === 'sec' || name === 'csc' || name === 'cot') return frac(num(1), fn(({ sec: 'cos', csc: 'sin', cot: 'tan' } as Record<string, FnName>)[name], this.wideArg()));
    if (/^(sin|cos|tan|cot|sec|csc)h$/.test(name)) {
      const a = this.wideArg(), ep = () => pow(sym('e'), a), em = () => pow(sym('e'), negate(a)), s = () => add([ep(), negate(em())]), c = () => add([ep(), em()]);
      const [top, under] = ({ sinh: [s, 2], cosh: [c, 2], tanh: [s, c], coth: [c, s], sech: [2, c], csch: [2, s] } as Record<string, (2 | (() => Node))[]>)[name].map(p => (p === 2 ? num(2) : p()));
      return frac(top, under);
    }
    throw new ParseError(`\\${name} isn't supported yet.`);
  }

  /** just after a [: the matrix it opens, or null when it is a plain bracket or a vector.
   *  [1, 2; 3, 4], [1 2; 3 4] (spaces, as you would read it out), [[1, 2], [3, 4]], and [1 2 | 3; …]
   *  with a line before the last column */
  matrix(): Mat | null {
    const from = this.i, toks = this.toks;
    let depth = 0, to = -1;
    for (let j = from; j < toks.length && to < 0; j++) {
      const t = toks[j];
      if (t.t !== 'op') continue;
      if ('([{⟨'.includes(t.v)) depth++;
      else if (')]}⟩'.includes(t.v)) { if (!depth) to = t.v === ']' ? j : -2; depth--; }
      if (to === -2) return null;
    }
    // [F]_a^b is what F is worth between two bounds
    if (to < 0 || toks[to + 1]?.v === '_') return null;
    const split = (a: number, b: number, at: (j: number) => boolean): [number, number][] => {
      const parts: [number, number][] = [];
      let d = 0, start = a;
      for (let j = a; j < b; j++) {
        const t = toks[j];
        if (t.t === 'op') { if ('([{⟨'.includes(t.v)) d++; else if (')]}⟩'.includes(t.v)) d--; }
        if (!d && at(j)) { parts.push([start, j]); start = j + 1; }
      }
      return [...parts, [start, b]];
    };
    const op = (v: string) => (j: number) => toks[j].t === 'op' && toks[j].v === v;
    let rows = split(from, to, op(';'));
    const semi = rows.length > 1;
    if (semi && rows[rows.length - 1][0] === rows[rows.length - 1][1]) rows.pop();
    if (!semi) {
      // [[1, 2], [3, 4]], as code writes one
      const lists = split(from, to, op(','));
      const inner = lists.every(([a, b]) => b - a > 2 && op('[')(a) && op(']')(b - 1));
      if (inner && lists.length) rows = lists.map(([a, b]) => [a + 1, b - 1]);
      else if (lists.length > 1 || from === to) return null;
    }
    // a space between two whole entries starts the next one: 1 2, x -1, but not x - 1
    const ends = (j: number) => { const t = toks[j]; return t.t === 'num' || t.t === 'id' || (t.t === 'op' && ')]}⟩!|'.includes(t.v)); };
    const gap = (j: number) => {
      const a = toks[j - 1], b = toks[j];
      if (!a?.space || !ends(j - 1)) return false;
      if (b.t !== 'op' || '([{⟨|'.includes(b.v)) return true;
      return '+-'.includes(b.v) && !b.space;
    };
    let bar: number | undefined;
    const out = rows.map(([a, b]) => {
      const lines = split(a, b, op('¦')).length > 1 ? split(a, b, op('¦')) : split(a, b, op('|')).length === 2 ? split(a, b, op('|')) : [[a, b] as [number, number]];
      const row: Node[] = [];
      lines.forEach(([p, q], k) => {
        if (k) { if (bar !== undefined && bar !== row.length) throw new ParseError('The line has to be in the same place in every row.'); bar = row.length; }
        let parts = split(p, q, op(','));
        if (parts.length === 1) {
          const cuts: number[] = [];
          let d = 0;
          for (let j = p; j < q; j++) {
            if (j > p && !d && gap(j)) cuts.push(j);
            const t = toks[j];
            if (t.t === 'op') { if ('([{⟨'.includes(t.v)) d++; else if (')]}⟩'.includes(t.v)) d--; }
          }
          parts = [p, ...cuts].map((c, i) => [c, cuts[i] ?? q]);
        }
        for (const [c, d] of parts) {
          if (c === d) throw new ParseError('Unfinished: an entry of the matrix is empty.');
          const sub = new Parser(toks.slice(c, d), this.greedyBars), e = sub.expr();
          if (sub.peek()) throw new ParseError(`Unexpected “${sub.peek()!.v}”.`);
          row.push(e);
        }
      });
      return row;
    });
    if (!semi && out.length === 1 && out[0].length === 1 && !op('[')(from)) return null;
    const wide = out[0].length, short = out.findIndex(r => r.length !== wide);
    if (short >= 0) throw new ParseError(`Row ${short + 1} has ${out[short].length} ${out[short].length === 1 ? 'entry' : 'entries'} and row 1 has ${wide}.`);
    this.i = to + 1;
    return mat(out, bar && bar < wide ? { bar } : {});
  }

  /** lim x→a f, lim_{x→a} f, lim_(x→0+) f: the variable, where it goes, from which side, then f */
  limit(): Node {
    // (x, y) → (a, b): two letters at once, in or out of braces
    const pair = (j: number) => this.toks[j]?.v === '(' && this.toks[j + 1]?.t === 'id' && this.toks[j + 2]?.v === ',' && this.toks[j + 3]?.t === 'id' && this.toks[j + 4]?.v === ')';
    const brace = this.isOp('{') ? '{' : null;
    if (pair(this.i + (brace ? 1 : 0))) {
      if (brace) this.i++;
      const vs = [this.toks[this.i + 1].v, this.toks[this.i + 3].v];
      this.i += 5;
      this.eat('→');
      const to = this.atom();
      if (to.k !== 'vec' || to.items.length !== 2) throw new ParseError('Write where (x, y) goes as a point, like (0, 0).');
      if (brace) this.eat('}');
      if (!this.peek()) throw new ParseError('Unfinished: what is the limit of?');
      return lim(vs.join(','), to, this.term());
    }
    const open = this.isOp('{') || this.isOp('(') ? this.peek()!.v : null;
    if (open) this.i++;
    const v = this.peek();
    if (!v || v.t !== 'id') throw new ParseError('Write the limit like lim x→0 (…).');
    this.i++;
    this.eat('→');
    const minus = this.isOp('-') ? (this.i++, true) : false;
    let to = open ? this.term() : this.power();
    if (minus) to = negate(to);
    let side: '+' | '-' | undefined;
    if (this.isOp('⁺') || this.isOp('⁻')) { side = this.peek()!.v === '⁺' ? '+' : '-'; this.i++; }
    else if (open && (this.isOp('+') || this.isOp('-'))) { side = this.peek()!.v as '+' | '-'; this.i++; }
    if (open) this.eat(open === '{' ? '}' : ')');
    if (!this.peek()) throw new ParseError('Unfinished: what is the limit of?');
    return lim(v.v, to, this.term(), side);
  }

  /** a bound after _ or ^: a single piece (0, -1, ∞, π) or anything in braces; "n = 1" names the variable */
  bound(): { v?: string; at: Node } {
    const open = this.isOp('{') || this.isOp('(') ? this.peek()!.v : null;
    if (!open) {
      const minus = this.isOp('-') ? (this.i++, true) : false;
      const a = this.atom();
      return { at: minus ? negate(a) : a };
    }
    this.i++;
    let v: string | undefined;
    const t = this.peek(), next = this.toks[this.i + 1];
    if (t?.t === 'id' && next?.t === 'op' && next.v === '=') { v = t.v; this.i += 2; }
    const at = this.expr();
    this.eat(open === '{' ? '}' : ')');
    return { v, at };
  }

  /** ∫ f dx, ∫_a^b f dx */
  integral(): Node {
    let lo: Node | undefined, hi: Node | undefined;
    if (this.isOp('_')) { this.i++; lo = this.bound().at; if (!this.isOp('^')) throw new ParseError(`An integral over ${lo.k === 'sym' ? lo.name : 'a region'} isn’t supported yet: give it a start and an end.`); this.i++; hi = this.bound().at; }
    const isD = (t?: Tok) => !!t && t.t === 'op' && t.v.startsWith('d:');
    let r: Node;
    /** d(g): the integral of f against it */
    const against = (f: Node | null): Node => {
      const g = this.expr(); this.eat(')');
      const v = letterOf(g, f);
      if (!v) throw new ParseError('d(…) needs a letter in it, like d(x²).');
      const D = under(v, g);
      return int(v, f ? mul([...(f.k === 'mul' ? f.factors : [f]), D]) : D, lo, hi);
    };
    if (this.isOp('d:(')) { this.i++; r = against(null); } else if (isD(this.peek())) {
      // ∫ dx is ∫ 1 dx, and ∫ dx/x is ∫ 1/x dx
      const v = this.peek()!.v.slice(2); this.i++;
      r = int(v, this.isOp('/') ? (this.i++, frac(num(1), this.signed())) : num(1), lo, hi);
    } else {
      const f = this.expr();
      const d = this.peek();
      if (!isD(d)) throw new ParseError(this.toks.some(t => t.t === 'op' && /^d\+?:[AVS]$/.test(t.v)) ? 'Write dA as dx dy (and dV as dx dy dz), so each ∫ has its own d.' : 'Finish the integral with dx (or dt, du…).');
      this.i++;
      r = d!.v === 'd:(' ? against(f) : int(d!.v.slice(2), f, lo, hi);
    }
    // ∫_0^x … dx: the bound can't be the variable that runs between the bounds
    if (r.k === 'int' && r.lo && r.hi && symbols(add([r.lo, r.hi])).includes(r.v)) throw new ParseError(`A bound of the ∫ … d${r.v} can't use ${r.v} itself: the inner integral needs another letter, like ∫_0^${r.v} f(t) dt.`);
    // more d's than ∫ signs: each one is an integral around this one
    while (this.peek()?.t === 'op' && this.peek()!.v.startsWith('d+:')) { r = int(this.peek()!.v.slice(3), r); this.i++; }
    return r;
  }

  /** Σ_{n=1}^∞ f, or ∏ */
  series(prod = false): Node {
    if (!this.isOp('_')) throw new ParseError(prod ? 'Write a product like prod_{k=1}^5 k.' : 'Write a sum like sum_{n=1}^∞ 1/n^2.');
    this.i++;
    const b = this.bound();
    this.eat('^');
    const hi = this.bound().at;
    if (!this.peek()) throw new ParseError(prod ? 'Unfinished: what is being multiplied?' : 'Unfinished: what is being added up?');
    return sum(b.v ?? 'n', b.at, hi, this.term(), undefined, prod);
  }

  /** argument of a function: braced/parenthesised, or the next power like "ln x²" */
  fnArg(): Node {
    if (this.isOp('{') || this.isOp('(')) return this.braced();
    return this.power();
  }

  /** the argument of sin, ln and the like, which reaches a little further than √'s */
  wideArg(): Node {
    if (this.isOp('{') || this.isOp('(')) return this.braced();
    const first = this.power();
    // sin 2x is sin(2x): a number takes the letters written straight after it (sin x cos x stays two)
    if (first.k !== 'num' && !(first.k === 'frac' && first.num.k === 'num')) return first;
    const fs: Node[] = [first];
    while (this.peek()?.t === 'id' && !isFnName(this.peek()!.v)) fs.push(this.power());
    return mulOf(fs);
  }

  braced(): Node {
    const open = this.peek();
    if (open?.t === 'op' && (open.v === '{' || open.v === '(')) {
      this.i++;
      const e = this.expr();
      this.eat(open.v === '{' ? '}' : ')');
      return e;
    }
    return this.atom();
  }
}

function number(s: string): Node {
  if (!/^\d*\.?\d*$/.test(s) || s === '.') throw new ParseError(`“${s}” isn't a number.`);
  const [a, b = ''] = s.split('.');
  if (!b) return num(parseInt(a, 10));
  const d = 10 ** b.length, n = parseInt(a + b, 10), g = gcd(n, d);
  return d / g === 1 ? num(n / g) : frac(num(n / g), num(d / g));
}

function onlyVar(e: Node): string {
  const vs = symbols(e);
  return vs.includes('x') ? 'x' : vs[0] ?? 'x';
}

/** 𝐚 × 𝐛 between vectors: the cross product. Of 𝐮·𝐯 × 𝐰 it takes the 𝐯, the only way that has a meaning, and a
 *  minus comes out in front as it does of −xy. Null between numbers, where × is times */
function crossOf(a: Node, b: Node): Node | null {
  const last = a.k === 'mul' ? a.factors.at(-1)! : a;
  if (a.k === 'mul' && a.factors.length > 1 && pointed(last) && a.factors.slice(0, -1).some(f => f.k === 'vec' || aVector(f))) { const x = crossOf(last, b); return x && mulOf([...a.factors.slice(0, -1), x]); }
  const zero = (n: Node) => n.k === 'num' && n.v === 0, [p, q] = [pointed(a) || (zero(a) && pointed(b)), pointed(b) || (zero(b) && pointed(a))];
  if (!p && !q) return null;
  if (p && q) return a.k === 'neg' ? neg(cross(a.arg, b)) : cross(a, b);
  const plain = p ? b : a;
  if (!symbols(plain).length) return null;
  throw new ParseError(`× next to a vector is the cross product, and ${toText(plain)} isn’t written as a vector. Make it bold (Ctrl + B), or take the × away.`);
}

function mulOf(fs: Node[]): Node {
  const flat = opened(fs);
  // −x·y is −(xy), the same as −xy
  if (flat.length > 1 && flat[0].k === 'neg') return negate(mulOf([flat[0].arg, ...flat.slice(1)]));
  return flat.length === 1 ? flat[0] : mul(flat);
}

/** read it the plain way; if that fails, once more letting a bar inside |…| open another (|2|x||) */
function twice<T>(read: (greedyBars: boolean) => T): T {
  try { return read(false); } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    try { return read(true); } catch { throw e; }
  }
}

export function parseExpr(src: string): Node {
  return expandDots(parseExprRaw(src));
}
function parseExprRaw(src: string): Node {
  const toks = tokenize(src);
  return twice(greedy => {
    const p = new Parser(toks, greedy);
    if (!p.peek()) throw new ParseError('Empty.');
    const e = p.expr();
    if (p.peek()) throw new ParseError(`Unexpected “${(p.peek() as Tok).v}”.`);
    return identities(e);
  }) as Node;
}

/** beside a set operation, A^c and A′ are complements, A − B is A ∖ B, and |A| counts */
export function asSets<T extends Node>(n: T): T {
  let any = false;
  walkNode(n, m => { if (m.k === 'set') any = true; });
  if (!any && !SETS.size) return n;
  const letters = new Set<string>(SETS);
  const put = (m: Node): Node => {
    if (m.k === 'set') return m.op === '{}' ? m : setOf(m.op, m.args.map(put), m.id);
    if (m.k === 'pow' && m.exp.k === 'sym' && /^[cC]$/.test(m.exp.name)) return setOf('ᶜ', [put(m.base)]);
    if (m.k === 'sym' && m.name.endsWith('′')) return setOf('ᶜ', [sym(m.name.slice(0, -1))]);
    if (m.k === 'add' && m.terms.length > 1 && m.terms.slice(1).every(t => t.k === 'neg')) return m.terms.slice(1).reduce<Node>((a, t) => setOf('∖', [a, put((t as { arg: Node }).arg)]), put(m.terms[0]));
    if (m.k === 'sym' && m.name !== EMPTY && m.name !== ALL) letters.add(m.name);
    return m;
  };
  const setLike = (m: Node): boolean => isSet(m) || (m.k === 'sym' && SETS.has(m.name)) || (m.k === 'pow' && m.exp.k === 'sym' && /^[cC]$/.test(m.exp.name) && setLike(m.base)) || (m.k === 'add' && m.terms.some(t => setLike(t.k === 'neg' ? t.arg : t)));
  const deep = (m: Node): Node => {
    if (m.k === 'set' || (m.k !== 'sym' && setLike(m))) return put(m);
    if (m.k === 'eq' && ((m as Eq).rel ?? '=') !== 'expr' && (isSet(m.lhs) || isSet(m.rhs))) return { ...m, lhs: put(m.lhs), rhs: put(m.rhs) };
    if (m.k === 'fn' && m.name === 'abs' && setLike(m.arg)) return fn('card', put(m.arg), m.id);
    const ks = childrenOf(m);
    return ks.length ? withKids(m, ks.map(deep)) : m;
  };
  const once = deep(n);
  // |A| beside |A ∪ B|: the same A
  const count = (m: Node): Node => {
    if (m.k === 'fn' && m.name === 'abs' && m.arg.k === 'sym' && letters.has(m.arg.name)) return fn('card', m.arg, m.id);
    const ks = childrenOf(m);
    return ks.length ? withKids(m, ks.map(count)) : m;
  };
  return count(once) as T;
}
/** the letters other equations use as sets: |A| alone then counts A (the app keeps this in sync) */
export const SETS = new Set<string>();

/** I beside a square matrix is the identity of its size: [2 1; 1 2] − λI, and I₃ says its own */
function identities<T extends Node>(n0: T): T {
  const n = asSets(n0);
  let size = 0;
  walkNode(n, m => { if (m.k === 'mat' && !size && m.rows.length === m.rows[0].items.length) size = m.rows.length; });
  const has = (m: Node): boolean => m.k === 'mat' || childrenOf(m).some(has);
  if (!has(n)) return n;
  const put = (m: Node): Node => {
    const s = m.k === 'sym' ? /^I(?:_([2-6]))?$/.exec(m.name) : null, k = s ? Number(s[1] ?? size) : 0;
    if (k > 1) return mat(Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => num(i === j ? 1 : 0))), {}, newId());
    const ks = childrenOf(m);
    return ks.length ? withKids(m, ks.map(put)) : m;
  };
  return put(n) as T;
}

const RELS = ['=', '<', '>', '≤', '≥'];

/** the definition being typed over (i on a definition), which a new one may replace */
let REDEFINING: string | null = null;
export const setRedefining = (name: string | null) => { REDEFINING = name; };
function definesAnew(name: string, param: string, body: Node): boolean {
  const d = DEFS.get(name);
  if (!d || name === REDEFINING) return true;
  // the same definition again (read back from a save, say) is still that definition
  return d.param === param && keyOf(d.body) === keyOf(body);
}

/** does the text use the letter x as a letter of its own, the way the tokenizer reads it
 *  (tan⁻¹(ax) has a; tan has no a); text that doesn't tokenize yet falls back to the plain look */
function usesLetter(text: string, x: string): boolean {
  try { return tokenize(text).some(t => t.t === 'id' && t.v === x); }
  catch { return new RegExp(`(^|[^A-Za-z])${x}([^A-Za-z]|$)`).test(text); }
}

/** An equation, an inequality, or (with `allowExpr`) a lone expression. */
/** a move's name as maths: d(x²) by itself is one thing there (2x dx = d(x²)), not d times x² */
let LABEL = false;
export function parseLabel(src: string): Eq {
  LABEL = true;
  try { return parseEquation(src, true); } finally { LABEL = false; }
}
export function parseEquation(src: string, allowExpr = false): Eq {
  // F(t) = … with t on the right defines F, whatever letter F is (I(t) = ∫₀¹ … dx), not F·t
  const dm = /^\s*([^\s()=_]{1,3}(?:_\{?\w+\}?)?)\s*\(\s*([A-Za-zα-ω](?:\s*,\s*[A-Za-zα-ω])*)\s*\)\s*:?=((?:[^=<>≤≥]|<[^=<>≤≥]*,[^=<>≤≥]*>)*)$/.exec(src), named = dm && letterAt(dm[1]);
  const dps = dm ? dm[2].split(',').map(x => x.trim()) : [];
  if (dm && named && dm[1].replace(/_.*/, '') === named && !DEFINING && !dps.includes(dm[1]) && dm[1] !== 'e' && dps.some(x => usesLetter(dm[3], x))) {
    DEFINING = dm[1].replace(/[{}]/g, '');
    AT = ['t', ...dps];
    try { return parseEquation(src.replace(/:=/, '='), allowExpr); } finally { DEFINING = null; AT = ['t']; }
  }
  const toks = tokenize(src);
  let depth = 0;
  const rels = toks.filter(t => {
    if (t.t === 'op' && '({['.includes(t.v)) depth++;
    if (t.t === 'op' && ')}]'.includes(t.v)) depth--;
    return depth === 0 && t.t === 'op' && RELS.includes(t.v);
  });
  if (rels.length === 0) {
    if (!allowExpr) throw new ParseError('Add an “=” to make it an equation.');
    return eq(parseExpr(src), num(0), 'expr');
  }
  if (rels.length > 1) {
    const ineq = rels.every(r => r.v !== '=');
    throw new ParseError(ineq ? 'One inequality at a time: type 2 < x and x < 5 as two (n adds another).' : 'Only one “=” for now: n adds another equation.', true);
  }
  const rel = rels[0].v as Rel;
  const [lhs, rhs] = twice(greedy => {
    const p = new Parser(toks, greedy);
    if (p.isOp(rel)) throw new ParseError('The left side is empty.');
    const l = p.expr();
    p.eat(rel);
    if (!p.peek()) throw new ParseError('The right side is empty.');
    const r = p.expr();
    if (p.peek()) throw new ParseError(`Unexpected “${(p.peek() as Tok).v}”.`);
    const e = identities(eq(l, r));
    return [e.lhs, e.rhs];
  });
  // f(x) = … defines f, when f is new. Once f means something, f(a) = 10 or f(x) = 7 is an
  // equation about it (to solve), not a second definition
  // I′(t) = … is about the slope of I, not a new function: a primed name never defines
  const ps = lhs.k === 'call' ? (lhs.arg.k === 'vec' ? lhs.arg.items : [lhs.arg]) : [];
  const letters = ps.every(a => a.k === 'sym') && new Set(ps.map(a => (a as { name: string }).name)).size === ps.length;
  if (hasDots(lhs) || hasDots(rhs)) return eq(expandDots(lhs), expandDots(rhs), rel);
  if (rel === '=' && lhs.k === 'call' && ps.length && letters && !/[′″‴]$/.test(lhs.name) && definesAnew(lhs.name, ps.map(a => (a as { name: string }).name).join(','), rhs)) return eq(lhs, rhs, 'def');
  return eq(lhs, rhs, rel);
}

const hasDots = (n: Node) => { let h = false; walkNode(n, m => { if (m.k === 'sym' && m.name === '⋯') h = true; }); return h; };
function walkNode(n: Node, f: (m: Node) => void) { f(n); for (const c of childrenOf(n)) walkNode(c, f); }
/** a sum or product with ⋯ in it, as a Σ or ∏ written out: the terms typed, then the rest */
function expandDots(n: Node): Node {
  if (!hasDots(n)) return n;
  const seq = n.k === 'add' || n.k === 'mul';
  const kids = childrenOf(n).map(c => (seq && c.k === 'sym' && c.name === '⋯' ? c : expandDots(c)));
  const m = kids.length ? withKids(n, kids) : n;
  if (m.k !== 'add' && m.k !== 'mul') {
    if (m.k === 'sym' && m.name === '⋯') throw new ParseError('⋯ goes between terms: 1 + 2 + 3 + … or 1 + 2 + … + n.');
    return m;
  }
  const r = fromDots(m);
  if ('error' in r) throw new ParseError(r.error);
  return r;
}
