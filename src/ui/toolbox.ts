// The toolbox of C: for each sign of calculus the few general moves there are with it, always in the same order under
// the same keys, each card drawn as the move itself (u = □, u v − ∫ v du) and never as its result: what it makes of
// your line plays on the line while you are on it. The choice in it is yours: the piece you have selected, or what you
// type. Whatever else applies (a trick, a test, a fact) is an idea, in a tab of its own that you open if you want one.
import { Eq, Node, add as plus, call, deriv, eq as mkEq, fn, frac, int, lim, mul, neg, num, sum, sym } from '../engine/ast';
import type { Tech } from './shared';

export const IDEAS = 'Ideas';
type Draw = Node | Eq | null;
const [box, f, g, a, b, c, m, n, h] = ['□', 'f', 'g', 'a', 'b', 'c', 'm', 'n', 'h'].map(s => sym(s));
const less = (p: Node, q: Node) => plus([p, neg(q)]), up = (p: Node, k = 1) => plus([p, num(k)]), f1 = (s: string) => call('f', sym(s));
const TIMES = mul([f, frac(box, box)]), PLUS = plus([f, box, neg(box)]);

/** [key, how it is drawn] in their order. null: drawn as what it gives, for a step that is only there on the way */
const TOOLS: Record<string, (x: string, ends: boolean) => [string, Draw][]> = {
  Derivatives: x => [['d', sym('f′')], ['s', plus([sym('f′'), sym('g′')])], ['n', mul([c, sym('f′')])], ['g', mul([f, deriv(x, fn('ln', f))])],
    ['h', lim('h', num(0), frac(less(call('f', plus([sym(x), h])), f1(x)), h))], ['?', deriv(x, box)]],
  Integrals: (x, ends) => [['o', null], ['k', null], ['p', null],
    ['u', mkEq(sym('u'), box)], ['s', mkEq(sym(x), box)], ['b', less(mul([sym('u'), sym('v')]), int('u', sym('v')))],
    ['i', ends ? less(call('F', b), call('F', a)) : plus([call('F', sym(x)), sym('C')])], ['l', plus([int(x, f), int(x, g)])], ['n', mul([c, int(x, f)])],
    ['.', TIMES], ['+', PLUS], ['?', int(x, box)],
    ['m', plus([int(x, f, a, c), int(x, f, c, b)])], ['r', int(x, call('f', plus([a, b, neg(sym(x))])), a, b)], ['j', neg(int(x, f, b, a))], ['y', null], ['d', null]],
  Sums: k => over(k, false),
  Products: k => over(k, true),
  Limits: x => [['p', call('f', a)], ['l', lim(x, a, frac(sym('f′'), sym('g′')))], ['u', mkEq(sym('u'), box)], ['s', plus([lim(x, a, f), lim(x, a, g)])], ['n', mul([c, lim(x, a, f)])],
    ['.', TIMES], ['+', PLUS], ['?', lim(x, a, box)]],
};
/** Σ and ∏ have the same moves, with + or · between */
function over(k: string, prod: boolean): [string, Draw][] {
  const S = (lo: Node, hi: Node, of: Node = f1(k)) => sum(k, lo, hi, of, undefined, prod), join = (...ns: Node[]) => (prod ? mul(ns) : plus(ns)), all = (of: Node = f1(k)) => S(num(1), n, of);
  return [['b', null], ['o', null], ['[', null], [']', null], ['{', null], ['}', null],
    ['x', join(call('f', num(1)), call('f', num(2)), sym('⋯'))], ['s', join(all(f), all(g))], ...(prod ? [] : [['n', mul([c, all(f)])] as [string, Draw]]),
    ['f', join(call('f', num(1)), S(num(2), n))], ['l', join(S(num(1), less(n, num(1))), f1('n'))], ['a', S(box, n)],
    ['q', join(S(num(1), m), S(up(m), n))], ['y', all(call('f', plus([n, num(1), neg(sym(k))])))], ['j', null], ['.', TIMES], ['+', PLUS], ['?', all(box)]];
}
/** the same move by hand, without the menu: [the keys, what to aim at]. Pushing it is the first way (user, 2026-11-23);
 *  its card says so in its corner, and the bar in words while you are on it */
const [OUT, UP, DOWN] = ['⇧←', '⇧↑', '⇧↓'], TERM = 'a term at the edge', NUMBER = 'the number';
const PUSH: Record<string, Record<string, [string, string]>> = {
  Derivatives: { d: [UP, 'the d/dx'], s: [OUT, TERM], n: [OUT, NUMBER] },
  Integrals: { i: [UP, 'the ∫'], l: [OUT, TERM], n: [OUT, NUMBER], j: [UP, 'the bottom end'] },
  Sums: { x: [UP, 'the Σ'], s: [OUT, TERM], n: [OUT, NUMBER], f: [UP, 'the start'], l: [DOWN, 'the top end'] },
  Products: { x: [UP, 'the ∏'], s: [OUT, 'a factor at the edge'], f: [UP, 'the start'], l: [DOWN, 'the top end'] },
  Limits: { p: [UP, 'the limit'], s: [OUT, TERM], n: [OUT, NUMBER] },
};
export function toolsOf(tab: string, x: string, ends: boolean): [string, Eq | null][] {
  return (TOOLS[tab]?.(x, ends) ?? []).map(([k, d]) => [k, !d || d.k === 'eq' ? d : mkEq(d, num(0), 'expr')]);
}

/** every card of this tab put in its place in the box, and the rest with the ideas. there: the sign is in the line (else
 *  the cards that put one over it stand in front, as they are) */
export function intoBox(techs: Tech[], tab: string, x: string, ends: boolean, there: boolean) {
  const tools = toolsOf(tab, x, ends), splits = techs.some(t => t.group === tab && t.ok && t.key === (tab === 'Integrals' ? 'l' : 's') && (tab === 'Integrals' || tab === 'Derivatives'));
  for (const t of techs) {
    if (t.group !== tab || (!there && !t.over)) continue;
    const at = tools.findIndex(([k]) => k === t.key);
    if (at < 0) { if (t.ok) t.group = IDEAS; continue; }
    t.at = at;
    t.shape ??= tools[at][1] ?? undefined;
    // (pushed over a sum, an ∫ or a d/dx only splits, which is the card beside it)
    if (there && !(splits && 'id'.includes(t.key))) t.push = PUSH[tab]?.[t.key];
  }
}
