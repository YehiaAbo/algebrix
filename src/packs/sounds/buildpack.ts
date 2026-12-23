// The building sound of the brick video games (./build.ts makes it). A move is two handfuls of the run, the first at the
// key itself; another move while it sounds goes on from there, so working quickly is the run without a gap, and it stops
// when you do. Bricks (./blocks.ts) is a real brick at a table, quieter.
import { SoundPack } from '../types';
import { RUN, built, handful, nope, patter, pop, tick } from './build';

const VARIANTS = 4;

export const build: SoundPack = {
  id: 'build',
  name: 'Build',
  blurb: 'Building in a brick video game: a run of dry plastic clicks that goes on for as long as you do.',
  make: ({ sample, prepare }) => {
    for (let k = 0; k < VARIANTS; k++) {
      RUN.forEach((_, s) => prepare(`build:hand:${s}:${k}`, handful(k + 1, s)));
      prepare(`build:pop:${k}`, pop(k + 1)); prepare(`build:nope:${k}`, nope(k + 1)); prepare(`build:patter:${k}`, patter(k + 1));
      prepare(`build:line:${k}`, built(k + 1, 2)); prepare(`build:solved:${k}`, built(k + 1, RUN.length));
      for (let d = 0; d <= 8; d++) prepare(`build:tick:${d}:${k}`, tick(k + 1, d));
    }
    const turn: Record<string, number> = {};
    const next = (name: string) => { const k = ((turn[name] ?? -1) + 1 + Math.floor(Math.random() * (VARIANTS - 1))) % VARIANTS; turn[name] = k; return k; };
    // where in the run the next handful is, and the one still to come
    let step = 0, more: ReturnType<typeof setTimeout> | undefined;
    const hand = () => { const s = step++ % RUN.length, k = next('move'); sample(`build:hand:${s}:${k}`, handful(k + 1, s), 0.9); return RUN[s].next; };
    const alone = () => clearTimeout(more);
    return {
      tick: depth => { const d = Math.min(depth, 8), k = next('tick' + d); sample(`build:tick:${d}:${k}`, tick(k + 1, d), 0.45); },
      labels: () => { const k = next('patter'); sample(`build:patter:${k}`, patter(k + 1), 0.55); },
      move: () => { alone(); more = setTimeout(hand, hand()); },
      refuse: () => { alone(); const k = next('nope'); sample(`build:nope:${k}`, nope(k + 1), 0.75); },
      undo: () => { alone(); const k = next('pop'); sample(`build:pop:${k}`, pop(k + 1), 0.8); },
      commit: () => { alone(); step = 0; const k = next('line'); sample(`build:line:${k}`, built(k + 1, 2), 0.95); },
      solved: () => { alone(); const k = next('solved'); sample(`build:solved:${k}`, built(k + 1, RUN.length), 0.95); },
    };
  },
};
