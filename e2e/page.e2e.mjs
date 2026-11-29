// The page beside the stage (doc/page.ts through doc/port.ts): writing text and maths by keys,
// working on a line of maths in Algebrix and keeping lines, LaTeX out. Also: maths inside words is
// drawn as maths, and light mode sets maths in Computer Modern.
const doc = p => p.evaluate(() => JSON.parse(JSON.stringify(window.algebrix.pagePort.page.doc)));
const write = async (p, s) => { for (const c of s) { await p.keyboard.type(c); await p.waitForTimeout(15); } };

export const tests = {
  async 'the page: keys type there (not moves), # a heading, $ maths in a line, $$ a line of maths, LaTeX out'(h) {
    const { load, p, until, assert, wait } = h;
    await load('2x + 3 = 7');
    await p.click('.page-sheet .pb');
    await write(p, '# ');
    await write(p, 'Notes');
    await p.keyboard.press('Enter');
    // m, s, d and x are moves on the stage; here they are letters
    await write(p, 'mass is ');
    await p.keyboard.type('$');
    await write(p, 'x^2');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await write(p, ' here');
    await p.keyboard.press('Enter');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, 'y=3');
    await wait(300);
    const d = await doc(p);
    assert(d.blocks[0].k === 'h' && d.blocks[0].text === 'Notes', `a heading: ${JSON.stringify(d.blocks[0])}`);
    const runs = d.blocks[1].runs;
    assert(runs.length === 3 && runs[0].s === 'mass is ' && runs[1].latex === 'x^{2}' && runs[2].s === ' here', `text, maths, text: ${JSON.stringify(runs)}`);
    assert(d.blocks[2].k === 'math' && d.blocks[2].latex === 'y=3', `a line of maths: ${JSON.stringify(d.blocks[2])}`);
    const s = await until(s => true, 'state');
    assert(s.eq === '2x + 3 = 7', `the stage did not move: ${s.eq}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\section*{Notes}') && tex.includes('mass is $x^{2}$ here') && tex.includes('\\[\n  y=3\n\\]'), `the LaTeX: ${tex}`);
    // the toolbar above shows the maths choices while typing maths
    const bar = await p.evaluate(() => document.querySelector('.page-ctx').textContent);
    assert(/Work on it/.test(bar), `a line of maths offers Work on it: ${bar}`);
  },

  async 'Ctrl+Enter works on a line of maths on the stage; the page follows each move; y keeps the line'(h) {
    const { p, until, assert, key, wait } = h;
    await p.click('.page-sheet .pb');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, '2x+3=7');
    await p.keyboard.press('Control+Enter');
    await until(s => s.eq === '2x + 3 = 7' && s.mode === 'solve', 'on the stage');
    const work = (await doc(p)).blocks[0].work;
    assert(work, 'the line of maths is tied to its work');
    // a move: the page's moving line follows it
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'num' && n.v === 3) id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); });
    await key('m');
    await until(s => s.eq === '2x = 7 − 3', 'moved 3 across');
    await wait(200);
    const live = await p.evaluate(() => { const l = document.querySelector('.pl.live'); return l && !l.classList.contains('same') ? l.querySelector('.pl-rule').textContent : null; });
    assert(live === 'move 3 across', `the page shows the line you are on, with its move: ${live}`);
    await key('y');
    await wait(200);
    let b = (await doc(p)).blocks[0];
    assert(b.lines.length === 1 && b.lines[0].rule === 'move 3 across', `kept: ${JSON.stringify(b.lines)}`);
    // the same line again is not kept twice
    await key('y');
    b = (await doc(p)).blocks[0];
    assert(b.lines.length === 1, 'not kept twice');
    await key('s');
    await until(s => s.eq === '2x = 4', 'simplified');
    await key('y');
    await wait(200);
    b = (await doc(p)).blocks[0];
    assert(b.lines.length === 2, `two lines kept: ${JSON.stringify(b.lines)}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\begin{align*}') && tex.includes('2x &=4'), `an aligned derivation: ${tex}`);
    // y on an equation that did not start on the page puts it there, first line and all
    await p.evaluate(() => window.algebrix.loadFresh('a + 1 = 2'));
    await wait(150);
    await p.evaluate(() => { const a = window.algebrix; a.select(a.eq.lhs.terms[1].id); });
    await key('m');
    await until(s => s.eq === 'a = 2 − 1', 'moved');
    await key('y');
    await wait(200);
    const d = await doc(p);
    const last = d.blocks.filter(x => x.k === 'math').pop();
    assert(last.latex === 'a+1=2' && last.lines.length === 1, `a new derivation for it: ${JSON.stringify(last)}`);
  },

  async 'Esc on the page gives the keys back to the stage'(h) {
    const { load, p, key, until, assert } = h;
    await load('2x + 3x = 10');
    await p.click('.page-sheet .pb');
    await write(p, 'hi');
    await key('Escape');
    const inPage = await p.evaluate(() => !!document.activeElement?.closest('.page'));
    assert(!inPage, 'the page let go of the keys');
    await key('a', 's');
    await until(s => s.eq === '5x = 10', 's simplifies on the stage again');
  },

  async 'maths inside words is drawn as maths: the bar, conditions, the graph caption'(h) {
    const { load, p, until, wait, assert } = h;
    await load('(int_(-inf)^inf e^(-x^2-y^2) dy)^(1/2)');
    await p.evaluate(() => { const a = window.algebrix; a.step.conditions.push('∫_{−∞}^{∞} e^{−x^2} dx ≥ 0', 'x ≠ 0'); a.renderAll(null); });
    await wait(300);
    const conds = await p.evaluate(() => [...document.querySelectorAll('#conds li')].map(li => li.querySelectorAll('.mlabel .mini').length));
    assert(conds.length === 2 && conds.every(n => n > 0), `each condition is drawn maths: ${conds}`);
    const raw = await p.evaluate(() => document.querySelector('#conds').textContent);
    assert(!raw.includes('_{'), `no typed code left: ${raw}`);
    await load('x^2 + 2x');
    let cap = 0;
    for (let i = 0; i < 30 && !cap; i++) { await wait(100); cap = await p.evaluate(() => document.getElementById('graph-note').querySelectorAll('.mlabel .mini').length); }
    assert(cap > 0, `the graph caption draws its maths: ${await p.evaluate(() => document.getElementById('graph-note').innerHTML)}`);
    await load('(int_(-inf)^inf e^(-x^2-y^2) dy)^(1/2)');
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'add') id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); a.message = null; a.renderHints(); });
    const what = await p.evaluate(() => document.querySelector('#hints .what .mini') !== null);
    assert(what, 'the aimed piece in the bar is drawn maths');
  },

  async 'light mode sets the maths in Computer Modern, dark keeps STIX'(h) {
    const { p, wait, assert } = h;
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await wait(100);
    const light = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--math-font'));
    assert(/Algebrix CM/.test(light), `light: ${light}`);
    const loaded = await p.evaluate(async () => { await document.fonts.load('20px "Algebrix CM"'); return document.fonts.check('20px "Algebrix CM"'); });
    assert(loaded, 'the Computer Modern face is in the app (no network needed)');
    await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    const dark = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--math-font'));
    assert(/^\s*"STIX Two Text"/.test(dark), `dark: ${dark}`);
  },
};
