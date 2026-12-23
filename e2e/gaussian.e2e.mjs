// ∫ e^(−x²) dx by the real keys, every way a person tries (playtest/FRICTION.md): nothing is refused, nothing hangs.
import { dig } from './helpers.mjs';

const ONE = 'I = int_-inf^inf e^(-x^2) dx', PLANE = 'int_-inf^inf int_-inf^inf e^(-(x^2+y^2)) dx dy';
/** what stands on the line where b or ? is written, and what the bar beside it says */
const writing = p => p.evaluate(() => ({ text: window.field('writein-field').value, note: document.querySelector('#writein-note').textContent }));
export const tests = {
  async 'the Gaussian by hand: square, one x a y, one ∫∫, polar, u, the limit, and √π'(h) {
    const { load, key, hold, until, p, assert } = h;
    await load(ONE);
    await key('f', 'q');
    await until(s => s.eq === 'I^2 = (∫_{−∞}^{∞} e^(−x^2) dx)^2', 'both sides squared');
    assert(!(await p.evaluate(() => window.algebrix.step.conditions?.length ?? 0)), 'and nothing to look out for: I is more than 0');
    await dig(h, '(∫_{−∞}^{∞} e^(−x^2) dx)^2');
    await key('d');
    await until(s => s.eq === 'I^2 = ∫_{−∞}^{∞} e^(−x^2) dx ∫_{−∞}^{∞} e^(−x^2) dx', 'one ∫ apart, and the other is aimed');
    await key('Shift+ArrowLeft');
    await until(s => /dy/.test(s.eq) && /dx/.test(s.eq) && /∫.*∫/.test(s.eq), 'pushed into the first, it runs over y');
    await key('ArrowLeft', 'Shift+ArrowRight');
    await until(s => /^I\^2 = ∫_\{−∞\}\^\{∞\} ∫_\{−∞\}\^\{∞\} e\^\(−x\^2\)e\^\(−y\^2\) d[xy] d[xy]$/.test(s.eq), 'and the e in with it');
    await dig(h, 'e^(−x^2)e^(−y^2)');
    await hold('Tab', 'p');
    await until(s => s.eq === 'I^2 = ∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−x^2 − y^2) dy dx', 'one e');
    await dig(h, '−x^2 − y^2');
    await key('b');
    const offered = await writing(p);
    assert(/^[-−]r\^2$/.test(offered.text), `b on −x² − y² has −r² in it already: ${offered.text}`);
    await key('Enter');
    await until(s => s.eq === 'I^2 = ∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−r^2) dy dx', 'r² for x² + y²');
    await key('c', 'p');
    await until(s => s.eq === 'I^2 = ∫_{0}^{2π} ∫_{0}^{∞} re^(−r^2) dr dθ', 'polar goes on from your own r');
    await key('c', 'u');
    await until(s => /du/.test(s.eq) && !/−∞\^2|∞\^2/.test(s.eq), 'u = −r², and its ends are written as they are');
    for (let i = 0; i < 9 && /∫|lim|\[/.test((await until(() => true, '')).eq); i++) await key('Shift+ArrowUp');
    await until(s => !/∫|lim|\[/.test(s.eq), '⇧↑ opens what is left, a sign at a time');
    await key('s');
    await until(s => s.eq === 'I^2 = π', 'π');
    await key('f', 'r');
    await until(s => s.eq === 'sqrt(I^2) = sqrt(π)', 'the root of both sides');
    await key('s');
    await until(s => s.eq === 'I = sqrt(π)', 'and with √π aimed, s goes on to √(I²)');
  },

  async 'the same with nothing but keys: no piece picked by the test, 26 presses in all'({ load, key, until }) {
    await load(ONE);
    await key('f', 'q', 'ArrowRight', 'ArrowRight', 'd');
    await until(s => /∫.*dx ∫.*dx$/.test(s.eq), 'one ∫ apart');
    await key('Shift+ArrowLeft', 'ArrowLeft', 'Shift+ArrowRight');
    await until(s => /e\^\(−x\^2\)e\^\(−y\^2\) dy dx$/.test(s.eq) && s.aim === 'e^(−x^2)', 'both e side by side, the one pushed in aimed');
    await key('Tab', 'p');
    await until(s => s.aim === 'e^(−x^2 − y^2)', 'put together from there');
    await key('ArrowDown', 'b', 'Enter');
    await until(s => /e\^\(−r\^2\) dy dx$/.test(s.eq), 'r²');
    await key('c', 'p');
    await until(s => /dr dθ$/.test(s.eq), 'round');
    await key('c', 'u');
    await until(s => /du|re\^u/.test(s.eq), 'u');
    for (let i = 0; i < 5; i++) await key('Shift+ArrowUp');
    await until(s => !/∫|lim|\[/.test(s.eq), 'opened, a sign at a time');
    await key('s', 'f', 'r', 's');
    await until(s => s.eq === 'I = sqrt(π)', '√π');
  },

  async 'the same by its tricks: C p, C p, C u'({ load, key, until }) {
    await load(ONE);
    await key('c', 'p');
    await until(s => s.eq === 'I = sqrt(∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−(x^2 + y^2)) dx dy)', '√ of its square, as one ∫∫');
    await key('c', 'p');
    await until(s => s.eq === 'I = sqrt(∫_{0}^{2π} ∫_{0}^{∞} re^(−r^2) dr dθ)', 'in r and θ');
    await key('c', 'u');
    await until(s => /du/.test(s.eq), 'and a u');
  },

  async 'two equations side by side: I times I, with a y in one'({ load, key, type, until }) {
    await load(ONE);
    await key('n'); await type('I = int_-inf^inf e^(-y^2) dy'); await key('Enter');
    await until(s => s.slots === 2, 'the same with a y');
    await key('1', '.'); await type('#2'); await key('Enter');
    await until(s => s.eq === 'I^2 = ∫_{−∞}^{∞} e^(−x^2) dx ∫_{−∞}^{∞} e^(−y^2) dy', 'multiplied');
    await key('c', 'p');
    await until(s => s.eq === 'I^2 = ∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−(x^2 + y^2)) dx dy', 'as one');
  },

  async 'b is written where the piece stands: ↓ other names, your own, and why not'(h) {
    const { load, key, type, until, p, assert } = h;
    await load('2^x + 4^x = 6');
    await dig(h, '2^x');
    await key('b');
    assert((await writing(p)).text === 'u', 'u to start with');
    await key('ArrowDown');
    assert((await writing(p)).text !== 'u', '↓: another name');
    await p.keyboard.press('Control+a'); await type('e^u');
    assert(/2\^x|2/.test((await writing(p)).note), 'what it says is beside it');
    await key('Enter');
    await until(s => s.eq === 'e^u + (e^u)^2 = 6', 'everywhere it is written, squared too');
    await load('int_0^inf e^(-x) dx');
    await dig(h, '∞');
    await key('b');
    await until(s => /not a number/.test(s.msg ?? '') || s.mode === 'solve', '∞ takes no name');
    await load('int_0^1 x^2 dx');
    await dig(h, 'x');
    await key('b', 'Enter');
    await until(s => s.eq === '∫_{0}^{1} y^2 dy', 'the letter an ∫ runs over is only a name');
  },

  async 'x + 1/x = 3, find x³ + 1/x³: cubed, multiplied out, and the first line put to use where it hides'(h) {
    const { load, key, hold, type, until, p, assert } = h;
    await load('x + 1/x = 3');
    await key('f', 'u');
    await until(s => s.eq === '(x + 1/x)^3 = 3^3', 'cubed');
    await key('ArrowRight');
    await hold('Tab', 'x');
    await until(s => s.eq === 'x^3 + 3x + 3/x + 1/(x^3) = 3^3', 'multiplied out, no fraction left over a sum');
    await dig(h, '3x');
    await key('Control+ArrowRight');
    await until(s => s.aim === '3x + 3/x', 'both of them');
    await key('?'); await type('9'); await h.wait(300);
    assert(/x \+ 1\/x = 3/.test(await p.evaluate(() => [...document.querySelectorAll('#writein-note .mlabel')].map(m => m.dataset.text).join(' '))), 'and why it is 9 stands beside it');
    await key('Enter');
    await until(s => s.eq === 'x^3 + 9 + 1/(x^3) = 3^3', '9 for 3(x + 1/x)');
  },

  async '↓ goes to what is under the ∫, and C, Tab and b answer at once on the heavy ones'({ load, key, until, p, assert }) {
    await load(PLANE);
    await key('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown');
    const at = await p.evaluate(() => document.querySelector('#hints .what')?.dataset.text ?? '');
    assert(/x\^2 \+ y\^2/.test(at), `five presses to x² + y², not by way of −∞: ${at}`);
    for (const line of [PLANE, 'int_0^inf sin(x)/x dx', 'int_0^inf int_0^inf e^(-x y) sin(x) dx dy', 'lim n->inf sum_{k=1}^n n/(n^2 + k^2)']) {
      await load(line);
      const ms = await p.evaluate(() => { const t = performance.now(); window.algebrix.openHub(true, true); return performance.now() - t; });
      assert(ms < 4000, `C on ${line} took ${Math.round(ms)} ms`);
      await key('Escape', 'Escape');
      await until(s => s.mode === 'solve', 'closed again');
    }
  },
};
