// The general moves by keyboard: b names a piece, p puts in a value, hold Tab + n subs in, and
// C does calculus to both sides. Techniques done by hand with them, no shortcut.
/** aim at a piece deep inside (the arrows have tests of their own; this picks it the way a click does) */
const dig = async ({ p, until }, target, nth = 0) => {
  await p.evaluate(([t, nth]) => {
    const a = window.algebrix, hits = [];
    const visit = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && v.k) visit(v); };
    visit(a.eq);
    a.select(hits[nth] ?? null);
  }, [target, nth]);
  await until(s => s.aim === target, `aimed at ${target}`);
};

export const tests = {
  async 'Alt ↑ ↓ on a number of the problem changes it and every step after it follows; undo has the old problem, redo the new one'(h) {
    const { load, key, until, p, assert, wait } = h, aim = t => dig(h, t);
    await load('3x + 5 = 20');
    await aim('5'); await key('m'); await until(s => s.eq === '3x = 20 − 5', 'moved');
    await key('s'); await until(s => s.eq === '3x = 15', 'simplified');
    await key('u', 'u'); await until(s => s.eq === '3x + 5 = 20', 'at the start');
    await aim('20');
    await key('Alt+ArrowUp', 'Alt+ArrowUp', 'Alt+ArrowUp');
    const all = () => p.evaluate(() => window.algebrix.steps.map(s => window.toText(s.eq)).join(' | '));
    await until(s => s.eq === '3x + 5 = 23', 'three more');
    assert(await all() === '3x + 5 = 23 | 3x = 23 − 5 | 3x = 18', `the steps follow: ${await all()}`);
    await key('Alt+ArrowDown'); await until(s => s.eq === '3x + 5 = 22', 'one less');
    // one change, whatever the number of presses
    await key('u'); await until(s => s.eq === '3x + 5 = 20', 'undone in one');
    assert(await all() === '3x + 5 = 20 | 3x = 20 − 5 | 3x = 15', `with its steps: ${await all()}`);
    await key('r'); await until(s => s.eq === '3x + 5 = 22', 'and forward again');
    // a number that came out of a step is not one of the problem's
    await key('r'); await key('r'); await until(s => s.eq === '3x = 17', 'down at the answer');
    await aim('17'); await key('Alt+ArrowUp'); await wait(150);
    assert(await all() === '3x + 5 = 22 | 3x = 22 − 5 | 3x = 17', 'a number of a later step stays');
  },
  async 'u-substitution by hand: b names x², C k takes differentials, Tab + 2 subs in'(h) {
    const { load, key, hold, until, p, assert } = h;
    await load('int 2x cos(x^2) dx');
    await dig(h, 'x^2');
    await key('b');
    const offered = await p.evaluate(() => window.field('op-input').value);
    assert(offered === 'u', `b offers u for a piece: ${offered}`);
    await key('Enter');
    await until(s => s.slots === 2 && s.eq === '∫ 2x cos(u) dx', 'x² named u here, u = x² as equation 2');
    await key('2');
    await until(s => s.cur === 1 && s.eq === 'u = x^2', 'on u = x²');
    await hold('c', 'k');
    await until(s => s.eq === 'du = 2x dx', 'the differentials of both sides');
    await key('1');
    await until(s => s.cur === 0, 'back on the integral');
    await hold('Tab', '2');
    await until(s => s.eq === '∫ cos(u) du', 'du subbed in for 2x dx');
    await key('e');
    await until(s => s.eq === 'sin(x^2) + C', 'integrated in u, and x² put back', 10000);
  },

  async 'b on a piece of algebra keeps the name on the side, and Tab u puts it back'(h) {
    const { load, key, hold, until, p, assert } = h;
    await load('(x^2+1)^2 + 3(x^2+1) = 10');
    await dig(h, 'x^2 + 1');
    await key('b', 'Enter');
    await until(s => s.slots === 1 && s.eq === 'u^2 + 3u = 10', 'both x² + 1 are u, no second equation');
    const rail = await p.evaluate(() => document.querySelector('.vars .dom.side')?.textContent ?? '');
    assert(rail.includes('x'), `the left panel shows what u stands for: ${rail}`);
    await hold('Tab', 'f');
    await until(s => s.eq === 'u(u + 3) = 10', 'work in u');
    await hold('Tab', 'u');
    await until(s => s.eq.includes('x^2 + 1') && !/u/.test(s.eq), 'u put back after the work');
    await key('u');
    await until(s => s.eq === 'u(u + 3) = 10', 'undo takes it out again');
  },
  async 'Tab: work on a piece on the side, then put it back'(h) {
    const { load, key, hold, until, p, assert } = h;
    await load('y = (x^2 - 1)/(x - 1) + 3');
    await dig(h, '(x^2 − 1)/(x − 1)');
    await key('Tab');
    for (let j = 0; j < 20 && !(await p.evaluate(() => document.querySelector('.tabmenu .on')?.textContent ?? '')).includes('on the side'); j++) await key('ArrowRight');
    await key('Tab');
    await until(s => s.slots === 2 && s.cur === 1 && s.eq === '(x^2 − 1)/(x − 1)', 'the piece on its own, as equation 2');
    await hold('Tab', 'f');
    await until(s => s.eq === '((x − 1)(x + 1))/(x − 1)', 'factored on the side');
    await key('s');
    await until(s => s.eq === 'x + 1', 'cancelled on the side');
    await key('1');
    await until(s => s.cur === 0, 'back on equation 1');
    await hold('Tab', 'u');
    await until(s => s.eq === 'y = x + 1 + 3', 'the worked piece goes back in');
  },
  async 'Shift ↑ opens Σ, ∫ and d/dx one pure step at a time; Shift ↓ folds a written-out Σ back'(h) {
    const { load, key, until } = h;
    await load('y = int_0^1 (3x^2 + 2) dx');
    await dig(h, '∫_{0}^{1} (3x^2 + 2) dx');
    await key('Shift+ArrowUp');
    await until(s => s.eq === 'y = ∫_{0}^{1} 3x^2 dx + ∫_{0}^{1} 2 dx', 'split over +');
    await key('Shift+ArrowUp');
    await until(s => s.eq === 'y = [x^3]_{x=0}^{1} + ∫_{0}^{1} 2 dx', 'power rule, aim kept');
    await load('S = sum_(n=1)^N n^2');
    await dig(h, 'Σ_{n=1}^{N} n^2');
    await key('Shift+ArrowUp');
    await until(s => s.eq.startsWith('S = 1 + 4 + 9 +'), 'written out');
    await key('Shift+ArrowDown');
    await until(s => s.eq === 'S = Σ_{n=1}^{N} n^2', 'folded back');
    await load('y = d/dx(x^3 + sin(x))');
    await dig(h, 'd/dx(x^3 + sin(x))');
    for (const want of ['y = d/dx(x^3) + d/dx(sin(x))', 'y = 3x^2 + d/dx(sin(x))', 'y = 3x^2 + cos(x)']) {
      await key('Shift+ArrowUp');
      await until(s => s.eq === want, want);
    }
  },
  async 'b on a number makes a parameter, and on a whole side a function I(t)'(h) {
    const { load, key, type, until, p, assert } = h;
    await load('int_0^1 (x^2 - 1)/ln(x) dx');
    await dig(h, '2');
    await key('b');
    const offered = await p.evaluate(() => window.field('op-input').value);
    assert(offered === 't', `b offers t for a number: ${offered}`);
    await key('Enter');
    await until(s => s.slots === 2 && s.eq === '∫_{0}^{1} (x^t − 1)/ln(x) dx', 'the 2 is t now, t = 2 beside it');
    // climb out to the whole integral
    await dig(h, '∫_{0}^{1} (x^t − 1)/ln(x) dx');
    await key('b');
    await p.keyboard.press('Control+a');
    await type('I(t)');
    await key('Enter');
    await until(s => s.slots === 3 && s.eq === 'I(t)', 'the integral is I(t), defined in equation 3');
  },

  async 'the Feynman technique by keyboard: d/dt under the integral, ∫ back, t = 0 finds C'(h) {
    const { load, key, type, hold, until, p } = h;
    await load('int_0^1 (x^2 - 1)/ln(x) dx');
    await dig(h, '2');
    await key('b', 'Enter');
    await until(s => s.slots === 2, 't = 2 named');
    await dig(h, '∫_{0}^{1} (x^t − 1)/ln(x) dx');
    await key('b');
    await p.keyboard.press('Control+a');
    await type('I(t)');
    await key('Enter');
    await until(s => s.slots === 3, 'I(t) named');
    await key('3');
    await until(s => s.cur === 2 && s.eq.startsWith('I(t) ='), 'on the definition of I(t)');
    await hold('c', 'd');
    await until(s => s.eq.startsWith('d/dt'), 'd/dt both sides');
    await key('e');
    await until(s => s.eq === 'I′(t) = 1/(t + 1)', 'Leibniz, then the easy integral', 12000);
    await hold('c', 'i');
    await until(s => s.eq.startsWith('∫ I′(t) dt'), '∫ both sides dt');
    await key('e');
    await until(s => s.eq.includes('ln|t + 1| + C'), 'I(t) = ln|t + 1| + C', 12000);
    // put in t = 0: a new equation
    await dig(h, 't');
    await key('p');
    await key('Enter');
    await until(s => s.eq.startsWith('I(0)'), 'at t = 0, as an equation of its own');
    // the constant: unfold I(0) by its definition, and e works the integral out and solves for C
    await dig(h, 'I(0)');
    await hold('Tab', 'u');
    await until(s => s.eq.startsWith('∫_{0}^{1}'), 'I(0) unfolded into its integral');
    await key('e');
    await until(s => s.eq === 'C = 0', 'C = 0', 12000);
  },

  async 'Feynman from the definition: type I(t) = ∫ …, or b on I = ∫ …, then d/dt, ∫ back, I(0) finds C'(h) {
    const { load, key, type, hold, until, p } = h;
    await load('I = int_0^1 (x^t - 1)/ln x dx');
    await dig(h, '∫_{0}^{1} (x^t − 1)/ln(x) dx');
    await key('b');
    await p.keyboard.press('Control+a');
    await type('I(t)');
    await key('Enter');
    await until(s => s.eq === 'I(t) = ∫_{0}^{1} (x^t − 1)/ln(x) dx' && s.slots === 1, 'I = … became the definition of I(t), in place');
    await load('y = 1');
    await key('i'); await p.keyboard.press('Control+a'); await key('Backspace');
    await type('I(t) = int_0^1 (x^t - 1)/ln x dx'); await key('Enter');
    await until(s => s.eq === 'I(t) = ∫_{0}^{1} (x^t − 1)/ln(x) dx', 'typed as a definition, not I·t');
    await hold('c', 'd');
    await until(s => s.eq.startsWith('d/dt'), 'd/dt both sides');
    await key('e');
    await until(s => s.eq === 'I′(t) = 1/(t + 1)', 'Leibniz, then the easy integral', 12000);
    await hold('c', 'i');
    await key('e');
    await until(s => s.eq.includes('ln|t + 1| + C'), 'I(t) = ln|t + 1| + C', 12000);
    await dig(h, 't');
    await key('p', 'Enter');
    await until(s => s.eq.startsWith('I(0)'), 'at t = 0');
    await dig(h, 'I(0)');
    await hold('Tab', 'u');
    await key('e');
    await until(s => s.eq === 'C = 0', 'C = 0', 12000);
  },

  async 'a value you found, I(0) = 0, subs in; u folds back from inside the integral'(h) {
    const { load, key, type, hold, until, p } = h;
    await load('I(t) = int_0^1 (x^t - 1)/ln x dx');
    for (const line of ['I(0) = ln|0 + 1| + C', 'I(0) = 0']) {
      await key('n'); await type(line); await key('Enter');
    }
    await until(s => s.slots === 3, 'three equations');
    await key('2');
    await dig(h, 'I(0)');
    await hold('Tab', '3');
    await until(s => s.eq === '0 = ln|0 + 1| + C', 'I(0) = 0 subbed in');
    await key('u');
    await until(s => s.eq === 'I(0) = ln|0 + 1| + C', 'undone');
    await dig(h, 'I(0)');
    await hold('Tab', 'u');
    await until(s => s.eq.startsWith('∫_{0}^{1}'), 'unfolded');
    await dig(h, 'x^0');
    await hold('Tab', 'u');
    await until(s => s.eq === 'I(0) = ln|0 + 1| + C', 'folded back from an aim inside it');
  },

  async 'typing I(a) = ∫ … with a inside ax defines I at once (not I·a)'(h) {
    const { load, key, type, until, p } = h;
    await load('y = 1');
    await key('i'); await p.keyboard.press('Control+a'); await key('Backspace');
    await type('I(a) = int_{0}^{∞} (tan^-1(ax) - tan^-1(x))/x dx');
    const shown = await p.evaluate(() => window.toText(window.algebrix.preview));
    if (!shown.startsWith('I(a) =')) throw new Error(`the live preview reads a call: ${shown}`);
    await key('Enter');
    await until(s => s.eq.startsWith('I(a) = ∫_{0}^{∞}'), 'defined as I(a)');
    const said = await p.evaluate(() => document.getElementById('hints').textContent);
    if (!said.includes('Defined I')) throw new Error(`says it defined I: ${said}`);
  },

  async 'Frullani by Feynman: I(a) = ∫ (tan⁻¹(ax) − tan⁻¹ x)/x dx; the sign of a is asked for, then I′(a) = π/(2a)'(h) {
    const { load, key, type, hold, until, p, wait } = h;
    await load('y = 1');
    await key('i'); await p.keyboard.press('Control+a'); await key('Backspace');
    await type('I(a) = int_0^oo (tan^-1(ax) - tan^-1(x))/x dx'); await key('Enter');
    await until(s => s.eq.startsWith('I(a) ='), 'defined');
    await hold('c', 'd');
    await key('e');
    await p.waitForFunction(() => document.getElementById('hints').textContent.includes('depending on the sign of a'), null, { timeout: 12000 });
    await p.click('#vars li.ri .var'); await wait(150);
    await p.click('#vars .ri-dom[data-d="positive"]'); await wait(150);
    await key('e');
    await until(s => s.eq === 'I′(a) = π/(2a)', 'I′(a) = π/(2a)', 15000);
    await hold('c', 'i');
    await key('e');
    await until(s => s.eq === 'I(a) = π ln(a)/2 + C', 'integrated back in a', 12000);
  },

  async 'p on an equation to solve tries the value and says whether it works'(h) {
    const { load, key, type, p, assert, wait } = h;
    await load('x^2 = 4');
    await dig(h, 'x');
    await key('p');
    await type('3');
    await key('Enter');
    await wait(200);
    const said = await p.evaluate(() => { const c = document.getElementById('hints').cloneNode(true); c.querySelectorAll('.mlabel').forEach(m => m.replaceWith(m.dataset.text)); return c.textContent; });
    assert(said.includes('9 = 4, false'), `x = 3 is tried, not put in: ${said}`);
    assert((await h.text()) === 'x^2 = 4', 'the equation is left as it was');
  },

  async 'C hub marks the shortcuts as chains'({ load, p, key, assert, wait }) {
    await load('int 2x cos(x^2) dx');
    await p.keyboard.down('c'); await wait(150);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#forms .pal-items button')].map(b => ({ t: b.querySelector('.cname')?.textContent ?? '', chain: !!b.querySelector('.short') })));
    await p.keyboard.up('c'); await key('Escape');
    const u = chips.find(c => c.t.includes('u-substitution'));
    assert(u && u.chain, `u-substitution is tagged as a chain: ${JSON.stringify(chips)}`);
    assert(chips.filter(c => c.chain).length < chips.length, 'the single rules are not tagged');
  },

  async 'C on a sum shows the general moves of a sum (they live in C, not Tab)'({ load, p, key, assert, wait }) {
    await load('sum_{k=1}^{n} (k^2 + 3k)');
    await key('c'); await wait(150);
    const forms = await p.evaluate(() => [...document.querySelectorAll('#forms .pal-items button')].map(b => (b.querySelector('kbd')?.textContent ?? '') + (b.querySelector('.cname')?.textContent ?? '')));
    await key('Escape');
    assert(forms.some(f => f.includes('split the sum')), `split the sum is offered: ${forms}`);
  },

  async 'e on an equation no move frees: one answer with why, decimals under it, or that no case fits'({ load, key, p, assert, until, wait }) {
    const answer = () => p.evaluate(() => { const a = document.getElementById('answer'); return a.hidden ? '' : window.said(a); });
    await load('3^x + 4^x = 5^x');
    await key('e');
    await until(s => s.eq === 'x = 2', 'counted: 2 and nothing else', 8000);
    await load('cos(x) = x');
    await key('e'); await wait(900);
    assert((await answer()) === 'x ≈ 0.739085', `the decimal stays under the equation: ${await answer()}`);
    await key('e'); await wait(200);
    assert(/Already solved/.test(await p.evaluate(() => window.said(document.getElementById('hints')))), 'and e again says it is solved');
    assert(await p.evaluate(() => /solved/.test(document.getElementById('vars').textContent)), 'and the letter is solved');
    await load('x^5 - 5x + 2 = 0');
    await key('e'); await wait(900);
    assert((await answer()) === 'x ≈ −1.58204 or x ≈ 0.402102 or x ≈ 1.37188', `a fifth power: every root as a decimal: ${await answer()}`);
    await load('x^2 + 4x cos(x) + 4 = 0');
    await key('e'); await wait(6000);
    assert(/x = 0 and x = π both fail the original equation/.test(await answer()), `no case fits: ${await answer()}`);
  },

  async 'e works every case to its end: lands on one that fits, says them all, and crosses out the ones that fail'({ load, key, p, assert, until, wait }) {
    const answer = () => p.evaluate(() => { const a = document.getElementById('answer'); return a.hidden ? '' : window.said(a); });
    const crossed = () => p.locator('.eq-row.no').count();
    // squaring gives (x² + 18x + 36)(x² + 18x + 20) = 0, and only the second one is true of the original
    await load('x^2 + 18x + 30 = 2 sqrt(x^2 + 18x + 45)');
    await key('e');
    await until(s => s.eq === 'x = −9 + sqrt(61)', 'on a case that fits', 8000);
    await wait(500);
    assert((await answer()) === 'both answers: x = −9 − √(61) or x = −9 + √(61)', `every case is solved: ${await answer()}`);
    assert((await crossed()) === 2, `the two that fail are crossed out: ${await crossed()}`);
    // a case solved the moment it is split, next to one with no answer
    await load('(x^2 - 2)(x^2 + 1) = 0');
    await key('e'); await wait(2500);
    assert((await answer()) === 'both answers: x = −√(2) or x = √(2)', `said at once: ${await answer()}`);
    assert((await crossed()) === 0, 'nothing is crossed out there');
  },
};
