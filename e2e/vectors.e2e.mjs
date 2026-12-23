// Vectors by keys: a path and what C makes of it, two arrows, s and d on a whole line, why some don't fit, and an
// arrow dragged in the graph.
const C = async ({ p, key, wait }, k) => { await key('c'); await wait(200); await key(k); };
/** where a point of the plane is on the page */
const at = (p, x, y) => p.evaluate(([x, y]) => { const F = window.algebrix.graph.graph.F, r = document.querySelector('.side canvas').getBoundingClientRect(); return [r.left + F.X(x), r.top + F.Y(y)]; }, [x, y]);
const drag = async (p, from, to) => { await p.mouse.move(...from); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await p.mouse.up(); await p.waitForTimeout(200); };
const said = p => p.evaluate(() => document.querySelector('#hints').textContent);
const LENGTH = [['d', '∫_{0}^{2π} |⟨−sin(t), cos(t), 1/3⟩| dt'], ['i', '∫_{0}^{2π} sqrt(sin(t)^2 + cos(t)^2 + 1/9) dt'], ['i', '∫_{0}^{2π} sqrt(10)/3 dt'], ['i', '[t sqrt(10)/3]_{t=0}^{2π}'], ['p', '2π sqrt(10)/3']];

export const tests = {
  async 'a path: its velocity, and how long it is, a step a key; u takes an equation back and r brings it'(h) {
    const { p, key, type, until, wait, assert } = h;
    await key('i'); await type('<cos t, sin t, t/3>'); await key('Enter');
    await until(s => s.eq === '⟨cos(t), sin(t), t/3⟩', 'the path');
    await C(h, 'd'); await until(s => s.eq === 'd/dt(⟨cos(t), sin(t), t/3⟩)', 'its velocity, to work out');
    await C(h, 'd'); await until(s => s.eq === '⟨−sin(t), cos(t), 1/3⟩', 'entry by entry');
    await key('u'); await until(s => s.eq.startsWith('d/dt'), 'one step back');
    await key('u'); await until(s => s.slots === 1 && s.eq === '⟨cos(t), sin(t), t/3⟩', 'and the equation itself is taken back');
    await key('r'); await until(s => s.slots === 2 && s.eq.startsWith('d/dt'), 'r brings it again');
    await key('u'); await until(s => s.slots === 1, 'taken back');
    await C(h, 'a'); await wait(150); await type('0, 2pi'); await wait(100); await key('Enter');
    await until(s => s.eq === '∫_{0}^{2π} |d/dt(⟨cos(t), sin(t), t/3⟩)| dt', 'how long it is, written out');
    await key('s'); assert(/Shift \+ ↑ goes on/.test(await said(p)), `s says which key goes on with the calculus: ${await said(p)}`);
    for (const [k, want] of LENGTH) { await C(h, k); await until(s => s.eq === want, want); }
  },

  async 'a path with a name: the line that touches it, how much it bends, and r′(t)'(h) {
    const { key, type, load, until, wait } = h;
    await load('r(t) = <t, t^2>'); await C(h, 't'); await wait(150); await type('1'); await wait(100); await key('Enter');
    await until(s => s.eq === '⟨1, 1⟩ + s⟨1, 2⟩', 'the line that touches it at t = 1');
    await load('r(t) = <t, t^2>'); await C(h, 'k');
    await until(s => s.eq === '|⟨1, 2t, 0⟩ × ⟨0, 2, 0⟩|/(|⟨1, 2t⟩|^3)', 'its curvature');
    await load('r(t) = <t, t^2>'); await C(h, 'd'); await until(s => s.eq === 'r′(t) = d/dt(⟨t, t^2⟩)', 'r′ to work out');
    await C(h, 'd'); await until(s => s.eq === 'r′(t) = ⟨1, 2t⟩', 'r′');
  },

  async 'two arrows: C takes the other one from the stage, and s works it out'(h) {
    const { key, type, load, until, wait } = h;
    for (const [k, made, end] of [
      ['a', 'cos(θ) = ⟨2, 0, 1⟩·⟨1, 2, 2⟩/(|⟨2, 0, 1⟩|·|⟨1, 2, 2⟩|)', 'cos(θ) = 4/(3 sqrt(5))'],
      ['o', '⟨2, 0, 1⟩·⟨1, 2, 2⟩', '4'],
      ['p', '(⟨2, 0, 1⟩·⟨1, 2, 2⟩/(⟨1, 2, 2⟩·⟨1, 2, 2⟩))⟨1, 2, 2⟩', '(⟨4, 8, 8⟩)/9'],
      ['x', '⟨2, 0, 1⟩ × ⟨1, 2, 2⟩', '⟨−2, −3, 4⟩'],
    ]) {
      await load('<1, 2, 2>'); await key('n'); await type('<2, 0, 1>'); await key('Enter'); await until(s => s.slots === 2 && s.mode === 'solve', 'both on the stage');
      await C(h, k); await until(s => s.eq === made, made);
      for (let i = 0; i < 4 && (await until(() => true, '')).eq !== end; i++) { await key('s'); await wait(350); }
      await until(s => s.eq === end, end);
    }
    await load('<3, 4>'); await C(h, 'n'); await until(s => s.eq === '|⟨3, 4⟩|', 'its length'); await key('s'); await until(s => s.eq === '5', 'worked out');
    await load('<3, 4>'); await C(h, 'x'); await until(s => s.eq === '⟨3, 4⟩', 'no cross product of flat arrows'); await key('Escape');
  },

  async 's and d take a whole line of vectors, typed as said, and s says why some do not fit'(h) {
    const { p, key, type, load, until, wait, assert } = h;
    await key('i'); await type('<1,2,3> cross <4,5,6>'); await key('Enter');
    await until(s => s.eq === '⟨1, 2, 3⟩ × ⟨4, 5, 6⟩', 'typed as it is said'); await key('s'); await until(s => s.eq === '⟨−3, 6, −3⟩', 'worked out');
    await load('2<3, x>'); await key('d'); await until(s => s.eq === '⟨6, 2x⟩', 'd puts the 2 in');
    await load('<1,2> + <1,2,3>'); await key('s'); await wait(200);
    assert(/2 and 3 entries/.test(await said(p)), `it says what is wrong: ${await said(p)}`);
  },

  async 'a field and a path: the work along it by keys, a wall over the path, and the f a field is the gradient of'(h) {
    const { p, key, type, load, until, wait, assert } = h, giving = async (k, text) => { await C(h, k); await wait(150); await type(text); await wait(100); await key('Enter'); };
    await load('<cos t, 2 sin t>'); await key('n'); await type('<-y, x>'); await key('Enter'); await until(s => s.slots === 2 && s.mode === 'solve', 'both on the stage');
    await giving('a', '0, 2pi'); await until(s => s.eq === '∫_{0}^{2π} ⟨−2 sin(t), cos(t)⟩·d/dt(⟨cos(t), 2 sin(t)⟩) dt', 'the work along equation 1');
    await C(h, 'd'); await until(s => s.eq === '∫_{0}^{2π} ⟨−2 sin(t), cos(t)⟩·⟨−sin(t), 2 cos(t)⟩ dt', 'C opens on the d/dt inside');
    await key('s'); await until(s => s.eq === '∫_{0}^{2π} (2 sin(t)^2 + 2 cos(t)^2) dt', 'the dot product'); await key('s'); await wait(150);
    assert(/Shorter under Tab: trig: Pythagorean/.test(await said(p)), `s names the shorter form: ${await said(p)}`);
    await key('Tab'); await wait(250); await key('ArrowRight'); await wait(100); await key('Tab'); await until(s => s.eq === '∫_{0}^{2π} 2 dt', 'sin² + cos² is 1');
    await load('<-y, x>'); await giving('a', 'cos t, sin t, 0, pi'); await until(s => s.eq === '∫_{0}^{π} ⟨−sin(t), cos(t)⟩·d/dt(⟨cos(t), sin(t)⟩) dt', 'a path typed in the card');
    await load('<t, t^2>'); await giving('w', '-y, x, 0, 1'); await until(s => s.eq === '∫_{0}^{1} ⟨−t^2, t⟩·d/dt(⟨t, t^2⟩) dt', 'a field typed in the card');
    await load('x y'); await giving('w', '4t, 3t, 0, 1'); await until(s => s.eq === '∫_{0}^{1} 12t^2·|d/dt(⟨4t, 3t⟩)| dt', 'a height added up along a path');
    await load('<2x y, x^2 + 1>'); await C(h, 'p'); await until(s => s.eq === 'x^2y + y', 'its potential');
    await load('<-y, x>'); await C(h, 'p'); await wait(150); assert(/turns/.test(await said(p)) || (await until(() => true, '')).eq === '⟨−y, x⟩', 'one that turns has none');
  },

  async 'an integral over C typed by keys: a space goes on past the bound it has not got, and C p asks only what is missing'(h) {
    const { p, key, type, load, until, wait, assert } = h, line = async t => { await key('n'); await wait(100); await type(t); };
    const put = async (text, eq, what) => { await C(h, 'p'); await wait(150); assert(await p.locator('.pal-ask .mf').isVisible(), `${what}: it asks`); await type(text); await wait(100); await key('Enter'); await until(s => s.eq === eq, what); };
    const over = () => p.evaluate(() => { const i = document.querySelector('#input .mq-int'); return i.classList.contains('along') && getComputedStyle(i.querySelector('.mq-sup')).visibility; });
    await load('F(x, y) = <-y, x>'); await line('r(t) = <cos t, 2 sin t>'); await key('Enter');
    await line('int_C F . dr'); await until(s => s.eq === '∫_C F·dr', 'typed'); assert(await over() === 'hidden', 'no empty slot over it');
    await key('Enter'); await until(s => s.mode === 'solve' && s.slots === 3, 'on the stage');
    assert(!/∫/.test(await p.locator('#vars').innerText()), 'it is not listed as a variable');
    await put('0, 2pi', '∫_{0}^{2π} ⟨−2 sin(t), cos(t)⟩·d/dt(⟨cos(t), 2 sin(t)⟩) dt', 'the field and the path from the lines above, and the range asked for');
    await line('int_C_1 (x + y) ds'); await until(s => s.eq === '∫_C_1 x + y ds', 'a curve with an index'); await key('Escape');
    await load('x = 1'); await line('oint_C y dx - x dy'); await until(s => s.eq === '∮_C y dx − x dy', 'one that closes'); await key('Enter'); await until(s => s.slots === 2, 'on the stage');
    await put('cos t, sin t, 0, 2pi', '∫_{0}^{2π} ⟨sin(t), −cos(t)⟩·d/dt(⟨cos(t), sin(t)⟩) dt', 'nothing says the path: it is asked for too');
    for (const [t, eq] of [['int_0^1 x dx', '∫_{0}^{1} x dx'], ['int_a b x dx', '∫_{a}^{b} x dx'], ['int x dx', '∫ x dx'], ['int_C^2 x dx', '∫_{C}^{2} x dx']]) { await line(t); await until(s => s.eq === eq, `${t} is typed as ever`); await key('Escape'); }
  },

  async 'in the graph: an arrow is dragged, on this line or on another, and u takes it back'(h) {
    const { p, key, type, load, until, wait, assert } = h;
    await p.locator('.graph-head button[data-at="below"]').click(); await wait(500);
    await load('a = <1, 2>'); await key('n'); await type('b = <3, 1>'); await key('Enter'); await key('n'); await type('a + b'); await key('Enter');
    await until(s => s.slots === 3 && s.mode === 'solve', 'two arrows by name, and their sum'); await wait(900);
    const line = i => p.evaluate(i => { const s = window.algebrix.slots[i]; return window.toText(s.steps[s.at].eq); }, i);
    await drag(p, await at(p, 3, 1), await at(p, 2, -1));
    assert(await line(1) === 'b = ⟨2, −1⟩', `the line of the arrow that was dragged follows: ${await line(1)}`);
    await key('u'); await wait(200);
    assert(await line(1) === 'b = ⟨3, 1⟩', `u takes it back: ${await line(1)}`);
    await load('<1, 2>'); await wait(900);
    await drag(p, await at(p, 1, 2), await at(p, -2, 1)); await until(s => s.eq === '⟨−2, 1⟩', 'an arrow alone'); await key('u'); await until(s => s.eq === '⟨1, 2⟩', 'back');
  },
};
