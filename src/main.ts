// Starts Algebrix: fonts, the App, and a warm-up while nothing else happens.

import { field } from './ui/mathfield';
import './style.css';
import { App } from './ui/app';
import { toText } from './engine/print';
import { parseEquation } from './engine/parse';
import { menusOn } from './ui/again';
import { cardMath } from './ui/mathlabel';
import { clearMeasureCache } from './render/layout';
import { resetMetrics } from './render/stage';

import { applyAll } from './ui/appearance';
import { prefs } from './ui/prefs';
import { look } from './packs';

applyAll();

async function start() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('64px "STIX Two Text"'),
        document.fonts.load('italic 64px "STIX Two Text"'),
        document.fonts.load('64px "Algebrix CM"'),
        document.fonts.load('italic 64px "Algebrix CM"'),
        document.fonts.load('14px "Instrument Sans"'),
        ...(look(prefs.look).fonts ? [document.fonts.load(`64px ${getComputedStyle(document.documentElement).getPropertyValue('--math-font')}`)] : []),
      ]),
      new Promise(r => setTimeout(r, 1500)),
    ]);
  } catch { /* fonts unavailable: fall back to system serif */ }
  clearMeasureCache();
  resetMetrics();
  const app = new App();
  Object.assign(window, { algebrix: app, toText, field });
  // the first time a menu works out an integral or a sum costs 100 to 200 ms (the engine's code warming up): one of
  // each is done while nothing else is happening, a line at a time, so the first Tab or C opens at once
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300)), on = menusOn(app);
  const warm = ([line, ...more]: string[]) => idle(() => {
    try { for (const m of on(parseEquation(line), null).slice(0, 12)) { const r = m.make(); if (!('error' in r)) cardMath(r.eq); } } catch { /* a warm-up only */ }
    if (more.length) warm(more);
  });
  warm(['x^2 - 5x + 6 = 0', 'I(t) = int_0^1 x*e^(t*x) dx', 'S = sum_(n=1)^inf 1/(n(n+1))', 'y = d/dx (x^2 sin(x))']);
  // a font arriving (a maths label in a new size) re-measures everything, but never cuts a move's
  // animation short: it waits for it to end
  // the system switching light and dark (theme set to follow it) swaps the maths font: measure again
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { clearMeasureCache(); resetMetrics(); app.renderAll(null); });
  document.fonts.addEventListener('loadingdone', () => {
    clearMeasureCache(); resetMetrics();
    const when = () => {
      const running = document.getElementById('stage')!.getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
      if (!running.length) return app.renderAll(null);
      Promise.all(running.map(a => a.finished.catch(() => undefined))).then(when);
    };
    when();
  });
}
start();
