// Shift + an arrow, and the opposite one right after: the line is what it was, and the same piece is in hand
// (user, 2026-12-23: "you should always be able to go back like that").
import { dig } from './helpers.mjs';

const TWO = '(int_0^inf e^(-x^2) dx)(int_0^inf e^(-y^2) dy)', BACK = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' };
const LINES = ['int_0^1 int_0^2 x y^2 dy dx', 'int_0^1 int_x^1 e^(y^2) dy dx', 'sum_{n=0}^9 int_0^1 x^n dx', 'int (x^2 + 3x) dx', 'int_0^1 sin(x)/x dx', 'y = x/(3z)', 'y = x ln(3x)', 'y = (3x)^2', 'y = 2 sqrt(x)', 'd/dx (x^2 + sin(x))', 'y = e^(2x) e^3'];
/** every piece of the line, from the outside in */
const PIECES = `(e => { const out = [], look = n => { if (n.k !== 'eq') out.push(n); Object.values(n).forEach(v => (Array.isArray(v) ? v : [v]).forEach(c => c && typeof c === 'object' && c.k && look(c))); }; look(e); return out; })(window.algebrix.eq)`;
const now = p => p.evaluate(`({ eq: window.toText(window.algebrix.eq), aim: (n => n && window.toText(n))(${PIECES}.find(n => n.id === window.algebrix.sel)), at: window.algebrix.at })`);
export const tests = {
  async 'an integral goes into another one and comes out again by the opposite key, as far as it went'(h) {
    const { load, key, until, aim } = h;
    await load(TWO);
    await aim('∫_{0}^{∞} e^(−x^2) dx');
    await key('Shift+ArrowRight');
    await until(s => s.eq === '∫_{0}^{∞} (∫_{0}^{∞} e^(−x^2) dx)e^(−y^2) dy', 'in, and it shows where it ends');
    await key('Shift+ArrowLeft');
    await until(s => s.eq === '∫_{0}^{∞} e^(−x^2) dx ∫_{0}^{∞} e^(−y^2) dy', 'and out');
    await key('Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowRight');
    await until(s => s.eq === '∫_{0}^{∞} e^(−y^2) dy ∫_{0}^{∞} e^(−x^2) dx', 'all the way through and out on the right');
    await key('Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    await until(s => s.eq === '∫_{0}^{∞} e^(−x^2) dx ∫_{0}^{∞} e^(−y^2) dy', 'and all the way back');
  },

  async 'later too: one that was not just pushed in still comes out'(h) {
    const { load, key, until } = h;
    await load('I^2 = int_0^inf (int_0^inf e^(-x^2) dx) e^(-y^2) dy');
    await dig(h, '∫_{0}^{∞} e^(−x^2) dx');
    await key('Shift+ArrowLeft');
    await until(s => s.eq === 'I^2 = ∫_{0}^{∞} e^(−x^2) dx ∫_{0}^{∞} e^(−y^2) dy', 'out by itself');
  },

  async 'two that can only change places do, a region is cut the other way, and the bar says how to go back'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('int_0^1 int_x^1 e^(y^2) dy dx');
    await dig(h, '∫_{x}^{1} e^(y^2) dy');
    await key('Shift+ArrowLeft');
    await until(s => s.eq === '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy', 'the other order');
    await wait(200);
    const bar = await p.evaluate(() => document.getElementById('hints').textContent);
    assert(/⇧→\s*back/.test(bar), `the bar: ${bar}`);
    await key('Shift+ArrowRight');
    await until(s => s.eq === '∫_{0}^{1} ∫_{x}^{1} e^(y^2) dy dx', 'and back');
  },

  async 'every piece of a set of lines, pushed each way and back'({ p, load, assert }) {
    let pushes = 0;
    for (const line of LINES) {
      await load(line);
      const many = await p.evaluate(`${PIECES}.length`);
      for (let k = 0; k < many; k++) for (const [way, back] of Object.entries(BACK)) {
        await p.evaluate(`{ const a = window.algebrix; a.loadFresh(${JSON.stringify(line)}); a.select(${PIECES}[${k}].id); }`);
        const was = await now(p);
        await p.keyboard.press(`Shift+${way}`);
        const there = await now(p);
        if (there.at === was.at && there.eq === was.eq) continue;
        pushes++;
        await p.keyboard.press(`Shift+${back}`);
        const again = await now(p);
        assert(again.eq === was.eq && again.aim === was.aim, `${was.eq}, ${was.aim} ${way}: ${there.eq}, and back: ${again.eq}, ${again.aim}`);
      }
    }
    assert(pushes > 60, `${pushes} pushes made`);
  },
};
