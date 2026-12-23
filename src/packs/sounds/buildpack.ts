// The building sound of the brick video games (./build.ts makes it). A move on its own is a handful of clicks and a piece going
// home; moves made fast are the next handful each, so they run together the way the game does. Bricks (./blocks.ts) is
// a real brick at a table, quieter.
import { SoundPack } from '../types';
import { RUN, assemble, complete, handful, nope, patter, pop, snap, tick } from './build';

const VARIANTS = 4;
/** moves closer together than this are one run (ms) */
const FAST = 320;

export const build: SoundPack = {
  id: 'build',
  name: 'Build',
  blurb: 'Building in a brick video game: dry clicks that run together as you go, a burst and a sparkle when it is done.',
  make: ({ sample, prepare }) => {
    for (let k = 0; k < VARIANTS; k++) {
      RUN.forEach((_, s) => { prepare(`build:hand:${s}:${k}`, handful(k + 1, s)); prepare(`build:snap:${s}:${k}`, snap(k + 1, s)); });
      prepare(`build:assemble:${k}`, assemble(k + 1)); prepare(`build:pop:${k}`, pop(k + 1)); prepare(`build:nope:${k}`, nope(k + 1));
      prepare(`build:patter:${k}`, patter(k + 1)); prepare(`build:complete:${k}`, complete(k + 1));
      for (let d = 0; d <= 8; d++) prepare(`build:tick:${d}:${k}`, tick(k + 1, d));
    }
    const turn: Record<string, number> = {};
    const next = (name: string) => { const k = ((turn[name] ?? -1) + 1 + Math.floor(Math.random() * (VARIANTS - 1))) % VARIANTS; turn[name] = k; return k; };
    // where in the run the next move is, and when the last one was
    let step = 0, last = -1e9;
    return {
      tick: depth => { const d = Math.min(depth, 8), k = next('tick' + d); sample(`build:tick:${d}:${k}`, tick(k + 1, d), 0.45); },
      labels: () => { const k = next('patter'); sample(`build:patter:${k}`, patter(k + 1), 0.55); },
      move: () => {
        const now = performance.now(), fast = now - last < FAST, s = step++ % RUN.length, k = next('move');
        last = now;
        if (fast) sample(`build:hand:${s}:${k}`, handful(k + 1, s), 0.9); else sample(`build:snap:${s}:${k}`, snap(k + 1, s), 0.9);
      },
      refuse: () => { const k = next('nope'); sample(`build:nope:${k}`, nope(k + 1), 0.75); },
      undo: () => { const k = next('pop'); sample(`build:pop:${k}`, pop(k + 1), 0.8); },
      commit: () => { step = 0; const k = next('assemble'); sample(`build:assemble:${k}`, assemble(k + 1), 0.95); },
      solved: () => { const k = next('complete'); sample(`build:complete:${k}`, complete(k + 1), 0.95); },
    };
  },
};
