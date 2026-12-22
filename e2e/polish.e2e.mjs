// Round 15: the notation cards, stacked integrals (typed any way), wrong roots that must never look solved,
// the other case in the tree, and the graph's calculus pictures.
export const tests = {
  async 'typing int brings up notation cards: ↓ picks, Tab takes, and the caret lands inside'({ p, key, type, until, assert, wait }) {
    await key('i'); await type('2 + in'); await wait(150);
    const cards = await p.evaluate(() => [...document.querySelectorAll('#notation .nota span')].map(s => s.textContent));
    assert(cards.includes('integral') && cards.includes('definite integral'), `the integral cards: ${cards}`);
    await key('ArrowDown', 'Tab');
    const v = await p.evaluate(() => window.field('input').latex());
    assert(/^2\+\\int_\{0\}\^\{1\}.*dx$/.test(v), `the definite integral went in: ${v}`);
    assert(await p.evaluate(() => document.getElementById('notation').hidden), 'the cards went away');
    await type('x^2'); await key('Enter');
    await until(s => s.eq === '2 + ∫_{0}^{1} x^2 dx', 'typed through the card');
  },

  async 'stacked integrals type and work out, with one + C'({ key, type, until, p, assert }) {
    await key('i');
    await type('int int x y dx');
    // the box hands over what was typed a moment later (MathQuill reads its textarea on a timer)
    let shown = ''; const t0 = Date.now();
    for (let i = 0; i < 20 && shown !== '∫ ∫ xy dx d□'; i++) { shown = await p.evaluate(() => window.toText(window.algebrix.preview)); if (shown !== '∫ ∫ xy dx d□') await new Promise(r => setTimeout(r, 50)); }
    if (process.env.MENU_MS) console.log(`      preview after ${Date.now() - t0} ms`);
    assert(shown === '∫ ∫ xy dx d□', `the outer one waits for its d□: ${shown}`);
    await type(' dy'); await key('Enter');
    await until(s => s.eq === '∫ ∫ xy dx dy', 'typed');
    await key('e'); await until(s => s.eq === 'x^2y^2/4 + C', 'worked out', 12000);
  },

  async 'double and triple integrals type however you write them, and work out'({ key, type, until }) {
    await key('i'); await type('int_0^1int_0^2 x y dxdy'); await key('Enter');
    await until(s => s.eq === '∫_{0}^{1} ∫_{0}^{2} xy dx dy', 'typed run together');
    await key('e'); await until(s => s.eq === '1', 'worked out', 15000);
    await key('i'); await type('iiint x y z dxdydz'); await key('Enter');
    await until(s => s.eq === '∫ ∫ ∫ xyz dx dy dz', 'iiint typed');
    await key('e'); await until(s => s.eq === 'x^2y^2z^2/8 + C', 'worked out', 15000);
  },

  async 'a product and a finite sum are written out and worked out'({ key, type, until }) {
    await key('i'); await type('sum_{i=1}^{2} prod_{j=0}^{3} (i + j)'); await key('Enter');
    await until(s => s.eq.startsWith('Σ'), 'typed');
    await key('e'); await until(s => s.eq === '144', 'worked out', 12000);
  },

  async 'a root that fails the original is marked, never shown as solved'({ load, key, until, p, assert }) {
    await load('sqrt(x + 3) = x - 3');
    await key('e'); await until(s => s.eq === 'x = 6', 'it lands on the case that works', 12000);
    const only = await p.evaluate(() => said(document.getElementById('answer')));
    assert(only.includes('the only answer') && only.includes('x = 1 fails'), `says which one fails: ${only}`);
    await p.keyboard.press('Alt+ArrowRight');
    await until(s => s.eq === 'x = 1', 'x = 1 is the other case');
    const look = await p.evaluate(() => ({ stage: document.getElementById('stage').classList.contains('extraneous'), ans: said(document.getElementById('answer')), vars: document.getElementById('vars').textContent }));
    assert(look.stage && look.ans.includes('not a solution') && look.vars.includes('not a solution'), `marked: ${JSON.stringify(look)}`);
  },

  async 'a trig equation gives every solution, not only the first'({ load, key, until, p, assert }) {
    await load('sin(x) = 1/2');
    await key('e'); await until(s => s.eq === 'x = π/6', 'solved', 12000);
    await p.waitForFunction(() => said(document.getElementById('answer')).includes('every solution'), null, { timeout: 5000 }).catch(() => {});
    const ans = await p.evaluate(() => said(document.getElementById('answer')));
    assert(ans.includes('5π/6 + 2kπ'), `every solution: ${ans}`);
    // and then the reminder that there are more is done
    assert(!/one solution of many/.test(await p.evaluate(() => document.getElementById('conds').textContent)), 'no reminder once every solution is said');
    // a ± is drawn, a long original keeps clear of its key
    await load('sin(x) + sin(3x) + sin(5x) = cos(x) + cos(3x) + cos(5x)');
    await key('e');
    await p.waitForFunction(() => said(document.getElementById('answer')).includes('±π/3 + kπ'), null, { timeout: 8000 });
    assert(await p.locator('#answer .g.sign.either').count() === 1, 'the ± is a drawn sign');
    const [maths, hint] = await p.evaluate(() => ['.mini', '.og-key'].map(q => document.querySelector(`#original ${q}`).getBoundingClientRect()).map(r => [r.left, r.right]));
    assert(maths[1] < hint[0], `the original ends before its key: ${maths[1]} < ${hint[0]}`);
  },

  async 'splitting into cases puts the other one in the tree straight away'({ load, hold, until, p, assert }) {
    await load('(x - 1)(x + 4) = 0');
    await hold('Tab', 'a');
    await until(s => s.slots === 2, 'two cases');
    const cols = await p.evaluate(() => document.querySelectorAll('#tree .thead').length);
    assert(cols === 2, 'x + 4 = 0 is a column of the tree');
  },

  async 'the graph pictures calculus: an area, and a slope field'({ load, graphSays }) {
    await load('int_0^2 x^2 dx'); await graphSays('area 8/3 ≈ 2.667');
    await load("y' = x y"); await graphSays('click a point for the solution through it');
  },
  async 'a pole is not a crossing: the graph frames where the sides really meet'({ load, graphSays }) {
    await load('(2x + 3)/(x - 1) = 5'); await graphSays(/^x = 8\/3$/);
  },
  async "a function's power sits on its name, and brackets stay when more follows"({ load, p, assert, wait }) {
    await load('y = sin(x)^2 + sin(x) x^2'); await wait(400);
    const read = await p.evaluate(() => [...document.querySelectorAll('#stage .g.text')]
      .map(g => ({ t: g.textContent, x: g.getBoundingClientRect().left })).sort((a, b) => a.x - b.x).map(g => g.t).join(''));
    assert(read === 'ysin2xsin(x)x2', `sin² x, then sin(x) x², read left to right: ${read}`);
  },
  async 'a quadratic solved in cases shows both answers together, and a cubic factors'({ load, key, until, p, assert }) {
    await load('x^2 - 5x + 6 = 0');
    await key('e'); await until(s => s.eq === 'x = 2' || s.eq === 'x = 3', 'solved in cases', 12000);
    await p.waitForFunction(() => said(document.getElementById('answer')).includes('both answers'), null, { timeout: 4000 }).catch(() => {});
    const ans = await p.evaluate(() => said(document.getElementById('answer')));
    assert(/both answers: x = 2 or x = 3/.test(ans.replace(/\u2009/g, ' ')), `both answers: ${ans}`);
    await load('x^3 = 4x');
    await key('e'); await until(s => /^x = (0|2|−2)$/.test(s.eq), 'a cubic factors and splits', 12000);
  },
  async 'Tab on a lone fraction factors it, cancels, and keeps what was cancelled'({ load, hold, until, p, assert, key, wait }) {
    await load('(x^2 - 1)/(x - 1)');
    await hold('Tab', 'f'); await until(s => s.eq === '((x − 1)(x + 1))/(x − 1)', 'factored top and bottom');
    await hold('Tab', 's'); await until(s => s.eq === 'x + 1', 'cancelled');
    const conds = await p.evaluate(() => document.getElementById('conds').textContent);
    assert(conds.includes('≠'), `x − 1 ≠ 0 kept: ${conds}`);
    await load('2 = 3'); await key('e'); await wait(300);
    const bar = await p.evaluate(() => document.getElementById('hints').textContent);
    assert(bar.includes('is false'), `2 = 3 is judged: ${bar}`);
  },
  async 'a quotient rule answer multiplies out the top only'({ load, key, until }) {
    await load('d/dx (e^x/(1+e^x))');
    await key('e'); await until(s => s.eq === 'e^x/((1 + e^x)^2)', 'the bottom stays squared', 12000);
  },
  async 'a trig inequality answers once, with + 2kπ'({ load, key, p, assert, wait }) {
    await load('sin(x) > 0');
    await key('e'); await wait(1500);
    const ans = await p.evaluate(() => said(document.getElementById('answer')));
    assert(ans.includes('2kπ') && !ans.includes('∪'), `one period: ${ans}`);
  },
  async 'the both-sides box squares, roots and logs too'({ load, key, type, until }) {
    await load('sqrt(x) = 3');
    await key('='); await type('^2'); await key('Enter');
    await until(s => s.eq === '(sqrt(x))^2 = 3^2', 'squared both sides');
    await load('e^x = 3');
    await key('='); await type('ln'); await key('Enter');
    await until(s => s.eq === 'ln(e^x) = ln(3)', 'ln both sides');
  },

  async 'the graph pops out by its grip, moves, stretches, docks back, and an accent colours it'({ load, p, assert, wait }) {
    await load('x^2 + x = 6');
    const side = () => p.evaluate(() => { const r = document.querySelector('.side').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, at: document.querySelector('.app').dataset.graph }; });
    await p.hover('.side'); await wait(250);
    const g = await p.locator('.gh-grip').boundingBox();
    await p.mouse.move(g.x + 20, g.y + 10); await p.mouse.down(); await p.mouse.move(g.x - 300, g.y - 300, { steps: 8 }); await p.mouse.up();
    const a = await side();
    assert(a.at === 'float', `popped out: ${a.at}`);
    const c = await p.locator('.gh-rs.se').boundingBox();
    await p.mouse.move(c.x + 8, c.y + 8); await p.mouse.down(); await p.mouse.move(c.x + 108, c.y + 58, { steps: 6 }); await p.mouse.up();
    const b = await side();
    assert(Math.abs(b.w - a.w - 100) < 3 && Math.abs(b.h - a.h - 50) < 3 && Math.abs(b.x - a.x) < 1, `stretched from the corner: ${JSON.stringify([a, b])}`);
    // the canvas buffer matches the screen pixel for pixel (no soft lines)
    await wait(100);
    const crisp = await p.evaluate(() => { const c = document.getElementById('graph'); return Math.abs(c.width - c.getBoundingClientRect().width * devicePixelRatio) <= 1; });
    assert(crisp, 'graph buffer matches its size');
    await p.click('.graph-head button[data-at="right"]');
    assert((await side()).at === 'right', 'docked back');
    await p.keyboard.press(','); await wait(150);
    await p.click('.set-swatch[title="Violet"]');
    const sel = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sel').trim());
    assert(sel.includes('124') || sel.toLowerCase().includes('7c5cff') || sel.includes('color-mix'), `the accent took: ${sel}`);
    await p.click('.set-opt:text("Theme")');
    await p.keyboard.press('Escape');
  },

  async 'a letter in the rail opens its details; a function opens its definition and a mini graph'({ load, key, type, p, assert, wait, until }) {
    await load('f(x) = x^3 - 3x');
    await key('n'); await type('x = 3'); await key('Enter');
    await until(s => s.slots === 2, 'two equations');
    await p.click('#vars li.ri .var'); await wait(150);
    const card = await p.evaluate(() => document.querySelector('#vars .ri-card')?.textContent ?? '');
    assert(card.includes('Equals') && card.includes('3') && card.includes('In equations'), `the letter's card: ${card}`);
    await p.click('#vars .ri-dom[data-d="positive"]'); await wait(100);
    const dom = await p.evaluate(() => document.querySelector('#vars li.ri .dom').textContent);
    assert(dom === 'positive', `the card set what x can be: ${dom}`);
    await p.click('#vars .ri-dom[data-d="real"]');
    await p.click('#vars .ri-eq[data-j="0"]');
    await until(s => s.cur === 0, 'a chip goes to that equation');
    await p.click('#fns li.ri'); await wait(200);
    const drawn = await p.evaluate(() => { const c = document.querySelector('#fns .ri-graph'); return !!c && c.width > 0 && !!document.querySelector('#fns .ri-def .mini'); });
    assert(drawn, 'the function opens with its definition and a graph');
    await p.click('#fns li.ri'); await wait(100);
    assert(!(await p.evaluate(() => document.querySelector('#fns .ri-card'))), 'a second click closes it');
  },

  async 'a move\'s animation is never cut short by a redraw (the bottom bar growing resized the stage)'(h) {
    const { load, key, p, assert, wait } = h;
    await load('y = 2x + 3');
    await p.evaluate(() => {
      const a = window.algebrix, was = Object.getPrototypeOf(a).renderMain;
      window.__cut = 0;
      a.renderMain = function (tr) {
        const running = document.getElementById('stage').getAnimations({ subtree: true }).filter(x => x.playState === 'running' && x.effect?.getTiming().iterations !== Infinity);
        if (tr === null && running.length) window.__cut++;
        return was.call(this, tr);
      };
      const hits = []; const v = n => { if (!n || typeof n !== 'object') return; if (n.k && window.toText(n) === '3') hits.push(n.id); for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); };
      v(a.eq); a.select(hits[0]);
    });
    for (const k of ['m', 'm', 'm', 's']) { await key(k); await wait(400); }
    const cut = await p.evaluate(() => window.__cut);
    assert(cut === 0, `an animation was snapped to its end ${cut} times`);
  },

  async 'a group of terms stays aimed after m, m again, and no menu covers the equation'(h) {
    const { load, key, p, assert, wait, until } = h;
    await p.setViewportSize({ width: 1280, height: 650 });
    await load('y = x^2 + 2x + 1');
    await p.evaluate(() => { const a = window.algebrix, t = a.eq.rhs.terms; a.selectRange(t[0].id, t[1].id); });
    await until(s => s.aim === 'x^2 + 2x', 'x² + 2x aimed together');
    await key('m');
    await until(s => s.eq === 'y − x^2 − 2x = 1' && s.aim === '−x^2 − 2x', 'moved, and still just the group');
    await key('m');
    await wait(300);
    const sel = await p.evaluate(() => { const a = window.algebrix, f = (n) => { if (!n || typeof n !== 'object') return null; if (n.id === a.sel) return window.toText(n); for (const x of Object.values(n)) { if (Array.isArray(x)) { for (const y of x) { const r = f(y); if (r) return r; } } else if (x && typeof x === 'object' && x.k) { const r = f(x); if (r) return r; } } return null; }; return f(a.eq); });
    assert(sel === 'x^2 + 2x', `back across, the aim is still the group: ${sel}`);
    await load('f(x) = x^2 + 2x');
    await p.evaluate(() => window.algebrix.select(window.algebrix.eq.rhs.id));
    for (const k of ['f', 'Tab']) {
      await p.keyboard.down(k); await wait(350);
      const hit = await p.evaluate(() => {
        const m = document.getElementById('forms').getBoundingClientRect();
        const gs = [...document.querySelectorAll('#stage .g')].filter(g => !g.closest('#forms')).map(g => g.getBoundingClientRect());
        const o = gs.filter(g => g.left < m.right && g.right > m.left && g.top < m.bottom && g.bottom > m.top);
        return o.length ? JSON.stringify({ m: [m.top, m.bottom, m.left, m.right].map(Math.round), o: o.map(g => [g.top, g.bottom, g.left, g.right].map(Math.round)) }) : null;
      });
      await p.keyboard.up(k); await key('Escape'); await wait(300);
      assert(!hit, `the ${k} menu covers part of the equation ${hit}`);
    }
    await p.setViewportSize({ width: 1280, height: 800 });
  },

  async 'the f and C menus show each choice as math, play it while browsing, and fit beside the equation'(h) {
    const { load, key, p, assert, wait, until } = h;
    await p.setViewportSize({ width: 1280, height: 650 });
    const covered = () => p.evaluate(() => {
      const host = document.getElementById('forms'), m = host.getBoundingClientRect();
      const gs = [...document.querySelectorAll('#stage .g')].filter(g => !g.closest('#forms')).map(g => g.getBoundingClientRect());
      return { hit: gs.some(g => g.left < m.right && g.right > m.left && g.top < m.bottom && g.bottom > m.top), capped: host.scrollHeight > host.clientHeight + 1 };
    });
    await load('f(x) = x^2 + 2x');
    await key('f'); await wait(300);
    await key('ArrowRight'); await key('ArrowRight'); await key('ArrowDown');
    await until(() => p.evaluate(() => document.querySelectorAll('#forms .pal-items .mini').length >= 2), 'the Roots cards hold math');
    const peeked = await p.evaluate(() => window.algebrix.peek && window.toText(window.algebrix.peek));
    assert(peeked && peeked.includes('sqrt'), `browsing √ plays it on the equation: ${peeked}`);
    let c = await covered();
    assert(!c.hit && !c.capped, `the f menu fits beside the equation: ${JSON.stringify(c)}`);
    await key('Escape'); await key('Escape'); await wait(300);
    await until(s => s.eq === 'f(x) = x^2 + 2x', 'Esc puts the equation back');
    await load('int x e^x dx');
    await p.keyboard.down('Shift'); await key('C'); await p.keyboard.up('Shift'); await wait(300);
    await key('ArrowDown');
    await until(() => p.evaluate(() => document.querySelectorAll('#forms .pal-items .mini').length >= 1), 'the C cards hold math');
    c = await covered();
    assert(!c.hit, `the C menu fits beside the equation: ${JSON.stringify(c)}`);
    const before = await p.evaluate(() => window.toText(window.algebrix.eq));
    await key('Escape'); await key('Escape'); await wait(300);
    const after = await p.evaluate(() => window.toText(window.algebrix.eq));
    assert(before === after, 'browsing C changes nothing until Enter');
    await p.setViewportSize({ width: 1280, height: 800 });
  },

  async 'Tab on an integral points to C; a move\'s name never sits on the maths'({ load, key, p, assert, wait }) {
    await load('int_0^pi x sin x dx');
    await key('Tab'); await wait(200);
    assert(/the moves of an integral/.test(await p.locator('#forms .chip').first().textContent()), 'says whose moves they are');
    await key('c'); await wait(200);
    assert(await p.evaluate(() => window.algebrix.hub?.calc === true), 'C is open');
    await key('Escape');
    // the first step brings the line it started from, so the stage gets shorter under the name
    await load('sum_(k=1)^inf 1/k^2');
    await key('e'); await wait(700);
    const gap = await p.evaluate(() => {
      const b = document.querySelector('#stage .bubble'), top = Math.min(...[...document.querySelectorAll('#stage > .g')].map(g => g.getBoundingClientRect().top));
      return b ? top - b.getBoundingClientRect().bottom : null;
    });
    assert(gap === null || gap > 4, `the name stands clear of the maths (${gap})`);
  },
};
