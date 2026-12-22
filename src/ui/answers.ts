// All the answers of an equation that was split into cases, once every case is solved: said under the
// line on the stage ("both answers: x = 1 or x = 3"), and written as one line on the page.
import { Eq, Node, evaluate, isIneq, key, relOf, symbols } from '../engine/ast';
import { substitute } from '../engine/calculus';
import { isProved } from '../engine/goals';
import { impossible } from '../engine/ranges';
import { toLatex } from '../engine/latex';
import { solvedFor } from '../engine/moves';
import { parseEquation, parseExpr } from '../engine/parse';
import { toText } from '../engine/print';
import { newHints, simplify } from '../engine/simplify';
import { everySolution, ruleText } from '../engine/trig';
import { exactly, fmt, say, short } from '../graph/numbers';
import { hue } from '../graph/paint';
import type { App } from './app';
import { mathMark, mathProse, upgradeMath } from './mathlabel';
import { $, escapeHtml } from './shared';
import { familiesOf } from './solving';

interface Answers {
  v: string;
  /** each answer as text (x = 1), in order along the number line; points for a system: (x, y) = (1, 2) */
  all: string[];
  /** angles that repeat: every solution, for any whole number k */
  repeats?: true;
  /** answers that came from a one-way step and fail the original */
  failed: string[];
  /** all of them fail, and there are no others to try (angles go on for ever) */
  none?: boolean;
}
const valueOf = (e: Eq): Node => (e.lhs.k === 'sym' ? e.rhs : e.lhs);

/** the answers of the split equation i is one case of, when every case is solved; null otherwise */
function answersOf(app: App, i: number): Answers | null {
  const me = app.slots[i], v = me && solvedFor(app.eqOf(i));
  if (!me?.origin || !v) return null;
  const at = key(me.origin);
  const kin = app.slots.map((s, j) => ({ s, e: app.eqOf(j) })).filter(({ s }) => s.origin && key(s.origin) === at);
  // a case with no answer (sin x + 2 = 0) has nothing to add
  if (kin.length < 2 || kin.some(({ e }) => solvedFor(e) !== v && !impossible(e, v))) return null;
  const live = kin.filter(({ e }) => solvedFor(e) === v), good = live.filter(({ s }) => !s.bad);
  const failed = live.filter(({ s }) => s.bad).map(({ e }) => `${v} = ${toText(valueOf(e))}`);
  // angles that repeat: the rules of every case, joined
  const turns = live.map(({ s, e }) => familiesOf(s.steps.slice(0, s.at + 1), e, v));
  if (turns.some(t => t)) {
    const every = everySolution(me.origin, v, turns.flatMap(t => t ?? []), live.filter(({ s }, j) => !turns[j] && !s.bad).map(({ e }) => valueOf(e)));
    if (every) return { v, all: every.rules.map(r => ruleText(v, r)), repeats: true, failed };
  }
  // in order along the number line when they are numbers: x = −2, 0 or 2
  const sides = good.map(({ e }) => valueOf(e)), at0 = sides.map(n => evaluate(n, {}));
  const seen = new Set<string>();
  const uniq = sides.map((n, j) => ({ n, x: at0[j] })).sort((a, b) => (at0.every(Number.isFinite) ? a.x - b.x : 0)).filter(({ n }) => { const t = toText(n); return !seen.has(t) && !!seen.add(t); }).map(q => q.n);
  if (!uniq.length) return { v, all: [], failed, none: turns.every(t => !t) };
  // a system: another equation gives y from x (y = x + 1), so each answer is a point
  const partner = uniq.length > 1 && uniq.every(n => !symbols(n).length) ? app.slots.map((_, j) => app.eqOf(j)).find(e => {
    const w = solvedFor(e);
    return !!w && w !== v && !kin.some(k => k.e === e) && symbols(valueOf(e)).every(n => n === v);
  }) : undefined;
  if (partner) {
    const w = solvedFor(partner)!, names = v < w ? `(${v}, ${w})` : `(${w}, ${v})`;
    return { v, failed, all: uniq.map((x, j) => {
      const y = toText(simplify(substitute(valueOf(partner), v, x), newHints()));
      return `${j ? '' : `${names} = `}${v < w ? `(${toText(x)}, ${y})` : `(${y}, ${toText(x)})`}`;
    }) };
  }
  return { v, failed, all: uniq.map(n => `${v} = ${toText(n)}`) };
}

/** every solution: x = π/6 + 2kπ or x = 5π/6 + 2kπ, for any whole number k */
const everyLine = (rules: string[]) => `every solution: ${rules.map(r => `<b>${mathMark(r)}</b>`).join(' or ')}, for any whole number ${mathMark('k')}`;

/** said under the line: each answer in <b>. Null when there is nothing more to say than the line itself */
export function allAnswers(app: App): string | null {
  const A = answersOf(app, app.cur), bad = app.slot?.bad;
  // one equation with no cases says every angle itself
  const alone = /^every solution: (.*), for any whole number k$/.exec(app.step?.answer ?? '');
  if (!A?.all.length) return alone && everyLine(alone[1].split(' or '));
  const b = A.all.map(a => `<b>${mathMark(a)}</b>`);
  if (A.repeats) return everyLine(A.all);
  if (b.length > 1) return `${b.slice(0, -1).join(', ')} or ${b[b.length - 1]}`;
  if (bad) return b[0];
  return A.failed.length ? `the only answer: ${b[0]} (${A.failed.map(mathMark).join(', ')} fails the original)` : null;
}

/** when every case fails the original: which ones, and that there is no answer */
function noneFits(app: App): string | null {
  const A = answersOf(app, app.cur);
  if (!A || A.all.length) return null;
  const xs = [...new Set(A.failed)], said = xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  return `${A.none ? 'no real answer: ' : ''}${said} ${xs.length === 1 ? 'fails' : xs.length === 2 ? 'both fail' : 'all fail'} the original equation`;
}

/** x = π/6, or x ≈ 0.6191 when it is only known to some digits */
export function amount(v: string, x: string | number): string {
  const n = typeof x === 'number' ? x : evaluate(parseExpr(x), {});
  return exactly(n) !== null || short(n) ? `${v} = ${typeof x === 'number' ? say(n) : x}` : `${v} ≈ ${fmt(n)}`;
}

/** what the line is worth where you stand on its graph: x = 4: 16 ≠ 11, each number in its curve's colour, and
 *  9 = 9 where the sides meet; x = 4 gives y = 2 on y = f(x). Null anywhere else */
function whereYouStand(app: App): { html: string; meets: boolean } | null {
  const at = app.mode === 'walk' ? app.graph.here : null, eq = app.shown;
  if (!at || !eq || at.slot !== app.cur) return null;
  const env = Object.fromEntries(at.values.map(([v, x]) => [v, evaluate(parseExpr(x), {})])), L = evaluate(eq.lhs, env), R = evaluate(eq.rhs, env), rel = relOf(eq);
  const x = at.values.map(([v, t]) => mathMark(amount(v, t))).join(', '), num = (n: number, k?: number) => `<b${k === undefined ? '' : ` style="color:${hue(k)}"`}>${mathMark(say(n))}</b>`;
  const gives = (what: string) => ({ html: `${x} gives <b>${mathMark(what)}</b>`, meets: false }), up = solvedFor(eq);
  if (rel === 'expr') return Number.isFinite(L) ? gives(say(L)) : null;
  if (rel === 'def') return Number.isFinite(R) ? gives(amount(toText(eq.lhs), R)) : null;
  if (rel === '=' && up && !(up in env)) { const y = eq.lhs.k === 'sym' && eq.lhs.name === up ? R : L; return Number.isFinite(y) ? gives(amount(up, y)) : null; }
  if (!Number.isFinite(L) || !Number.isFinite(R)) return null;
  // how the two sides stand to each other here, green where that is what the line says
  const same = Math.abs(L - R) < 1e-5 * (1 + Math.abs(L)), is = same ? '=' : !isIneq(eq) ? '≠' : L < R ? '<' : '>';
  const meets = same ? '=≟≤≥'.includes(rel) : is === ({ '≤': '<', '≥': '>' } as Record<string, string>)[rel] || is === rel;
  return { html: `${x}: ${meets ? num(L) : num(L, 0)} ${escapeHtml(is)} ${meets ? num(R) : num(R, 1)}`, meets };
}

/** what is said under the line, centred on it at `at`: a final answer that isn't an equation, every
 *  answer of the cases, or that this one fails. Drawn again by itself (at null) when only the cases changed. */
let under = { top: 0, mid: 0 };
export function renderAnswer(app: App, at: typeof under | null, all = allAnswers(app)) {
  const eq = app.shown, ans = $('answer');
  if (!eq) return;
  under = at ?? under;
  ans.style.top = `${under.top}px`;
  const own = !app.preview && !app.peek;
  // an answer that came from a one-way step (squaring) and fails the original: never shown as solved
  const wrong = own && !!app.slot?.bad && !!solvedFor(eq);
  $('stage').classList.toggle('extraneous', wrong);
  const none = wrong ? noneFits(app) : null;
  const here = whereYouStand(app);
  const text = here ? undefined : none ?? (wrong ? `not a solution: it fails the original equation${all ? ` (the answer is ${all.replace(/<sup>([^<]*)<\/sup>/g, '^$1').replace(/<[^>]+>/g, '')})` : ''}` : own && !all?.startsWith('every') ? app.step?.answer : undefined);
  const proved = own && relOf(eq) === '≟' && isProved(eq);
  ans.hidden = !here && !text && !proved && !all;
  ans.classList.toggle('bad', wrong && !here);
  ans.classList.toggle('all', !!here || !text && !proved && !!all);
  ans.classList.toggle('meets', !!here?.meets);
  if (here) {
    ans.innerHTML = here.html;
    upgradeMath(ans, 17);
  } else if (!text && !proved && all) {
    ans.innerHTML = /^(the only|every)/.test(all) ? all : `${(all.match(/<b>/g) ?? []).length > 2 ? 'all the answers' : 'both answers'}: ${all}`;
    upgradeMath(ans, 16);
  } else if (text || proved) {
    if (proved) ans.textContent = '∎ proved';
    else ans.replaceChildren(wrong ? '✗ ' : '', mathProse(text!, wrong ? 15 : 20));
  }
  if (ans.hidden) return;
  // the line is balanced on its =, so its middle isn't the stage's: go with it as far as there is room
  ans.style.left = ans.style.right = '0';
  const said = document.createRange(), W = $('stage').clientWidth;
  said.selectNodeContents(ans);
  const room = Math.max(0, (W - said.getBoundingClientRect().width) / 2 - 16), by = Math.round(Math.max(-room, Math.min(room, under.mid - W / 2)));
  ans.style[by > 0 ? 'left' : 'right'] = `${2 * Math.abs(by)}px`;
}

/** the same as one line of LaTeX for the page, x = 1 \text{ or } x = 3, whichever case you are on */
export function answersTex(app: App, i = app.cur): string | null {
  const A = answersOf(app, i);
  if (!A || A.all.length < 2) return null;
  try {
    const tex = A.all.map(a => (a.startsWith('(') ? a : toLatex(parseEquation(a, true))));
    return `${tex.join(' \\text{ or } ')}${A.repeats ? ',\\ k \\in \\mathbb{Z}' : ''}`;
  } catch { return null; }
}
