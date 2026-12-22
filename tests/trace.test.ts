import { describe, expect, it } from 'vitest';
import { Eq, find, walk } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { MoveName, applyMove, isErr } from '../src/engine/moves';
import { ungroup } from '../src/engine/select';
import { Line, cameFrom } from '../src/engine/trace';

const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (!id && toText(n) === t) id = n.id; }); if (!id) throw new Error(`no ${t} in ${toText(e)}`); return id; };
/** the line worked by moves, then where the piece t of the last one came from */
function trail(src: string, moves: [MoveName, string | null][], t: string) {
  const lines: Line[] = [{ eq: parseEquation(src) }];
  for (const [m, sel] of moves) {
    const e = lines[lines.length - 1].eq, r = applyMove(m, e, sel && at(e, sel));
    if (isErr(r)) throw new Error(r.error);
    lines.push({ eq: ungroup(r.eq), fx: { absorbs: [...r.hints.absorbs], flights: r.hints.flights } });
  }
  return cameFrom(lines, at(lines[lines.length - 1].eq, t)).map((ids, i) => ids.map(id => toText(find(lines[lines.length - 2 - i].eq, id)!)).join(' '));
}

describe('where a piece came from', () => {
  it('a piece that only moved', () => expect(trail('2x + 3 = 7', [['move', '3']], '−3')).toEqual(['3']));
  it('a number made of two, through two lines', () => expect(trail('2x + 3 = 7', [['move', '3'], ['simplify', null]], '4').map(s => s.split(' ').sort().join(' '))).toEqual(['7 −3', '3 7']));
  it('like terms', () => { const [line] = trail('2x + 5 + 3x = 10', [['simplify', null]], '5x'); expect(line).toContain('3'); expect(line).toContain('2'); expect(line).not.toContain('5'); });
  it('what a bracket was opened with', () => expect(trail('2(x + 3) = 10', [['distribute', '2(x + 3)']], '2x')[0].split(' ').sort().join(' ')).toBe('2 x'));
  it('nothing before the first line', () => expect(cameFrom([{ eq: parseEquation('x = 2') }], 'none')).toEqual([]));
});
