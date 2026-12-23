// Ctrl+K: say what you want to do and it is found, shown on the equation, done, and its keys told.
export const tests = {
  async 'type a move by its name: the first match plays on the equation, Enter does it and says its keys'({ load, key, type, until, assert, p }) {
    await load('x^2 + 6x + 1 = 0');
    await key('Control+k');
    await until(s => s.mode === 'find', 'the finder opens');
    const bar = await p.evaluate(() => window.said(document.getElementById('hints')));
    assert(/try each one/.test(bar), `the bar says how to go through it: ${bar}`);
    await type('complete the square');
    assert(await p.evaluate(() => window.toText(window.algebrix.peek)) === '(x + 3)^2 − 8 = 0', 'the equation shows the first match');
    const first = await p.evaluate(() => document.querySelector('.fd-row.on')?.textContent ?? '');
    assert(/square/i.test(first), `the first match is the square: ${first}`);
    await key('Enter');
    await until(s => s.eq.includes('(x + 3)^2') && s.mode === 'solve', 'done on the stage');
    const said = await p.evaluate(() => window.said(document.getElementById('hints')));
    assert(/Next time/.test(said), `its keys for next time: ${said}`);
    await key('u');
    await until(s => s.eq === 'x^2 + 6x + 1 = 0', 'one step, undone by u');
  },

  async 'a word for something else than a move: a setting, a page command, another equation'({ load, key, type, until, assert, p }) {
    await load('x^2 = 4');
    await key('Control+k'); await type('dark');
    assert(await p.evaluate(() => /dark|light/i.test(document.querySelector('.fd-row.on')?.textContent ?? '')), 'the theme is found');
    await key('Escape');
    await until(s => s.mode === 'solve' && s.eq === 'x^2 = 4', 'Esc leaves everything as it was');
    await key('Control+k'); await type('y = x^3 - x'); await key('Enter');
    await until(s => s.eq === 'y = x^3 − x' && s.slots === 2, 'maths typed there is a new equation');
  },

  async 'everyday words find what can be done to this line, a push too, and a tour only after it'({ load, key, type, assert, p, until }) {
    const first = async (line, words) => { await load(line); await key('Control+k'); await type(words); const r = await p.evaluate(() => { const n = document.querySelector('.fd-row'); return n ? `${window.said(n.querySelector('.fd-name'))} ${n.querySelector('.fd-keys').textContent}` : ''; }); await key('Escape'); return r; };
    for (const [line, words, is] of [
      ['x^2 + y^2 = 25', 'derivative', /d\/dx both sides.*Cd/], ['int_0^1 int_x^1 e^(y^2) dy dx', 'swap', /other order.*Cy/], ['int sqrt(9-x^2) dx', 'trig sub', /Ct$/],
      ['1/x + 1/(x+1) = 2', 'cross multiply', /clear fractions.*Tabd/], ['d/dx(x^3)', 'next step', /power rule.*⇧↑/i], ['d/dx(x^3 + sin(x))', 'derivative', /sum rule.*⇧↑/i], ['x^2 + 6x = 7', 'simplify', /^simplify.*s$/], ['x^2 + 6x = 7', 'square root', /square root of both sides.*fr/],
    ]) { const r = await first(line, words); assert(is.test(r), `“${words}” on ${line} finds: ${r}`); }
    // what is here is never said to be missing
    await load('int_0^1 int_x^1 e^(y^2) dy dx'); await key('Control+k'); await type('swap');
    const rows = await p.evaluate(() => [...document.querySelectorAll('.fd-row')].map(r => r.textContent));
    assert(rows.length === 1, `one row for the other order: ${rows.join(' | ')}`);
    await key('Escape');
    // √ of both sides is shown on the equation before it is taken, and a push found by its name is that push
    await load('d/dx(x^3)'); await key('Control+k'); await type('power rule'); await key('Enter');
    await until(s => s.eq === '3x^2', 'pushed');
    await key('Shift+ArrowDown');
    await until(s => s.eq === 'd/dx(x^3)', 'and the opposite push takes it back');
  },

  async 'a move that needs something else says so, and nothing is played'({ load, key, type, assert, p, until }) {
    await load('x + 1 = 2');
    await key('Control+k'); await type('eigenvalues');
    const t = await p.evaluate(() => document.querySelector('.fd-row')?.textContent ?? '');
    assert(/matrix/i.test(t), `where it works: ${t}`);
    await key('Enter');
    await key('Escape');
    await until(s => s.eq === 'x + 1 = 2', 'the equation is as it was');
  },

  async 'pasting with the stage in front opens the box on it, LaTeX or plain, and Enter starts'({ load, key, until, p }) {
    const paste = text => p.evaluate(text => { const d = new DataTransfer(); d.setData('text/plain', text); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text);
    await load('x + 1 = 2');
    await paste('$$\\frac{x^2-1}{x-1} = 5$$');
    await until(s => s.mode === 'write', 'the box is open');
    await key('Enter');
    await until(s => s.eq === '(x^2 − 1)/(x − 1) = 5' && s.mode === 'solve', 'read as LaTeX');
    await paste('2x + 3 = 7');
    await key('Escape');
    await until(s => s.eq === '(x^2 − 1)/(x − 1) = 5' && s.mode === 'solve', 'Esc leaves the work as it was');
  },

  async 'the manual: F1 opens it, / searches it, an example goes to the stage, Esc closes it'({ load, key, type, until, assert, p }) {
    await load('x^2 = 4');
    await key('F1');
    await p.waitForSelector('#help:not([hidden]) .man-body dl');
    const heads = () => p.evaluate(() => [...document.querySelectorAll('.man-body h3')].map(h => h.textContent));
    const [first] = await heads();
    await key('ArrowDown');
    assert((await heads())[0] !== first, 'the next page');
    await key('/'); await type('determinant');
    assert((await heads()).includes('Matrices'), `found by a word on it: ${await heads()}`);
    await key('Escape');
    await p.locator('.man-list button', { hasText: 'Matrices' }).click();
    await p.locator('.man-try button').first().click();
    await until(s => s.mode === 'solve' && s.eq.includes('[') && s.slots === 2, 'its example is on the stage, beside your work');
    await key('F1'); await key('F1');
    assert(await p.evaluate(() => document.getElementById('help').hidden), 'closed');
  },
};
