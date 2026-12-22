// The first minutes: what someone who has never seen the app does with it.
const eqs = p => p.evaluate(() => window.algebrix.slots.map(s => window.toText(s.steps[s.at].eq)));

export const tests = {
  async 'an equation typed straight onto the stage is typed, not played as keys'({ p, key, assert, wait }) {
    await p.evaluate(() => { window.algebrix.loadFresh('7y + 3x = 20'); });
    await p.keyboard.type('3x + 5 = 20', { delay: 15 }); await key('Enter'); await wait(150);
    let got = await eqs(p);
    assert(got.join('; ') === '3x + 5 = 20', `it takes the sample's place: ${got}`);
    await p.keyboard.type('12 = y + x', { delay: 15 }); await key('Enter'); await wait(150);
    got = await eqs(p);
    assert(got.join('; ') === '3x + 5 = 20; 12 = y + x', `the next one is added, nothing typed is lost: ${got}`);
    await key('1'); await wait(100);
    assert(await p.evaluate(() => window.algebrix.cur) === 0, 'with two equations, 1 goes to the first');
    await key('3'); await wait(100); await key('Escape'); await wait(100);
    assert((await eqs(p)).length === 2, 'Esc leaves the box with nothing changed');
  },

  async 'a wrong turn in a tour: the step can start over, and one made while aiming is taken back'({ p, key, assert, wait, until, aim }) {
    await key('g'); await key('1');
    await until(s => s.tour === 'basics', 'the tour');
    const over = () => p.locator('.tour-again').isVisible();
    assert(!await over(), 'nothing to start over yet');
    await key('x');
    await until(over, 'a move the step did not ask for offers a way back');
    await key('ArrowRight');
    await until(s => s.step === 2, 'step 2');
    assert((await eqs(p))[0] === '3x + 7 = 22', `the swap is taken back: ${await eqs(p)}`);
    assert(await p.evaluate(() => !!window.algebrix.sel), 'and the piece stays aimed');
    await key('Escape'); await aim('7'); await until(s => s.step === 3, 'step 3'); await wait(200);
    await key('/'); await p.keyboard.type('2'); await key('Enter');
    await until(over, 'offered again');
    await key('Backspace'); await wait(200);
    assert((await eqs(p))[0] === '3x + 7 = 22' && !await over(), `back to where the step began: ${await eqs(p)}`);
    await key('Escape'); await key('Escape');
    assert(await p.evaluate(() => document.querySelector('.tour-quit').getAnimations().length > 0), 'Esc points at the way out');
    await key('q');
  },

  async 'a menu keeps clear of the answers said under the line'({ p, load, key, assert, wait, until }) {
    await p.setViewportSize({ width: 1250, height: 850 });
    await load('x + 1/x = 5/2'); await key('e');
    await until(() => p.evaluate(() => /both answers/.test(document.getElementById('answer').textContent)), 'both answers', 12000);
    const clear = sel => p.evaluate(sel => {
      const a = document.getElementById('answer').getBoundingClientRect(), m = document.querySelector(sel).getBoundingClientRect(), o = document.getElementById('original').getBoundingClientRect();
      return (m.bottom <= a.top || m.top >= a.bottom) && a.bottom <= o.top;
    }, sel);
    await key('Tab'); await wait(400);
    assert(await clear('#forms'), 'Tab');
    assert(!/solve for x/.test(await p.locator('#forms').textContent()), 'x is found: no card to solve for it');
    await key('Escape'); await key('Control+k'); await wait(400);
    assert(await clear('#forms'), 'Ctrl+K');
    await key('Escape');
  },

  async 'a small window cuts nothing in half: the page\'s menus, the menu\'s top row'({ p, load, key, assert, wait }) {
    await p.setViewportSize({ width: 1024, height: 700 });
    await load('x^2 - 5x + 6 = 0'); await key('Tab'); await wait(400);
    // each one is all inside its row, or not there at all
    const cut = await p.evaluate(() => [['.page-menus', 'button'], ['.hub-eg', '.pal-eg']].flatMap(([row, one]) => {
      const R = document.querySelector(row).getBoundingClientRect();
      return [...document.querySelectorAll(`${row} ${one}`)].map(b => [b.textContent, b.getBoundingClientRect()])
        .filter(([, r]) => r.top < R.bottom - 1 && (r.right > R.right + 1 || r.bottom > R.bottom + 2)).map(([t]) => t);
    }));
    assert(!cut.length, `cut: ${cut.join(', ')}`);
    await key('Escape'); await p.setViewportSize({ width: 1280, height: 800 });
  },
};
