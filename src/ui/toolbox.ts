// The place of each card of C in its tab, by its key: what comes next first, then the tricks in the order a book has them,
// always the same, so a hand learns where they are; and how the same move is done by hand, without the menu.
import type { Tech } from './shared';

/** after the ones that have a place, before the ones with a number */
export const LAST = 40;
const OVER = 'bo[]{}xktsnflhHaymjg';
const ORDER: Record<string, string> = { Derivatives: 'dgsnh', Integrals: 'okpiuwdbmaqjthsfvrxzygln', Sums: OVER, Products: OVER, Limits: 'pljhqtgusn' };
/** the same move by hand, without the menu: [the keys, what to aim at]. Pushing it is the first way (user, 2026-11-23);
 *  its card says so in its corner, and the bar in words while you are on it */
const [OUT, UP, DOWN] = ['⇧←', '⇧↑', '⇧↓'], TERM = 'a term at the edge', NUMBER = 'the number';
const PUSH: Record<string, Record<string, [string, string]>> = {
  Derivatives: { d: [UP, 'the d/dx'], s: [OUT, TERM], n: [OUT, NUMBER] },
  Integrals: { i: [UP, 'the ∫'], l: [OUT, TERM], n: [OUT, NUMBER], y: ['⇧→', 'the outer ∫'] },
  Sums: { x: [UP, 'the Σ'], s: [OUT, TERM], n: [OUT, NUMBER], f: [UP, 'the start'], l: [DOWN, 'the top end'] },
  Products: { x: [UP, 'the ∏'], s: [OUT, 'a factor at the edge'], f: [UP, 'the start'], l: [DOWN, 'the top end'] },
  Limits: { p: [UP, 'the limit'], s: [OUT, TERM], n: [OUT, NUMBER] },
};

/** every card of this tab in its place. there: the sign is in the line (else the cards that put one over it stand in front) */
export function inOrder(techs: Tech[], tab: string, there: boolean) {
  // (pushed over a sum, an ∫ or a d/dx only splits, which is the card beside it)
  const splits = techs.some(t => t.group === tab && t.ok && t.key === (tab === 'Integrals' ? 'l' : 's') && (tab === 'Integrals' || tab === 'Derivatives'));
  for (const t of techs) {
    if (t.group !== tab || (!there && !t.over)) continue;
    const at = ORDER[tab].indexOf(t.key || '?');
    t.at ??= at < 0 ? LAST + 1 : at;
    if (there && !(splits && 'id'.includes(t.key))) t.push ??= PUSH[tab][t.key];
  }
}
