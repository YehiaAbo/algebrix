// Ctrl+K: say what you want to do and it is found, shown on the equation, done, and its keys told.
export const tests = {
  async 'type a move by its name: the first match plays on the equation, Enter does it and says its keys'({ load, key, type, until, assert, p }) {
    await load('x^2 + 6x + 1 = 0');
    await key('Control+k');
    await until(s => s.mode === 'find', 'the finder opens');
    await type('complete the square');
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

  async 'a move that needs something else says so, and nothing is played'({ load, key, type, assert, p, until }) {
    await load('x + 1 = 2');
    await key('Control+k'); await type('eigenvalues');
    const t = await p.evaluate(() => document.querySelector('.fd-row')?.textContent ?? '');
    assert(/matrix/i.test(t), `where it works: ${t}`);
    await key('Enter');
    await key('Escape');
    await until(s => s.eq === 'x + 1 = 2', 'the equation is as it was');
  },
};
