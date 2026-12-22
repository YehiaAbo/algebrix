// The graph's section by keys and mouse: the list beside the picture is the same equation as the
// stage, so a row typed over, a slider moved or a line dragged changes it there too, and u undoes it.
const poll = async (p, f, what, ms = 6000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await f(); if (v === true) return; await p.waitForTimeout(60); } throw new Error(`timed out waiting for ${what}: ${JSON.stringify(v)}`); };
/** each row: its id and the words under it */
const facts = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#graph-list .gl-row')].map(r => [r.dataset.id, r.querySelector('.gl-fact')?.textContent ?? ''])));
const fact = (p, id, want) => poll(p, async () => { const f = await facts(p); return f[id] === want || f; }, `${id} to say "${want}"`);
const same = (got, want, what) => { if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
/** the graph under the stage, wide enough for its list */
const wide = async (p, wait) => { await p.locator('.graph-head button[data-at="below"]').click(); await wait(500); };
const typeIn = async (p, text) => { await p.keyboard.press('Control+a'); await p.keyboard.type(text); await p.waitForTimeout(80); };
/** where a point of the plane is on the page */
const at = (p, x, y) => p.evaluate(([x, y]) => { const g = window.algebrix.graph.graph, r = document.querySelector('.side canvas').getBoundingClientRect(), F = g.F; return [r.left + F.X(x), r.top + F.Y(y)]; }, [x, y]);
const drag = async (p, from, to) => { await p.mouse.move(...from); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await p.mouse.up(); await p.waitForTimeout(150); };

export const tests = {
  async 'the picture says its answers exactly: values, a rule that repeats, an interval, an area, a limit'({ p, load }) {
    for (const [s, want] of [['x^2 = 2x + 3', 'x = −1, 3'], ['x^2 = 2', 'x = −√2, √2'], ['sin(x) = 1/2', 'x = π/6 + 2πn, 5π/6 + 2πn'], ['x^2 - 2x < 3', '−1 < x < 3'], ['int_0^2 x^2 dx', 'area 8/3 ≈ 2.667'], ['lim_(x->0) sin(x)/x', 'heads for 1']]) { await load(s); await fact(p, 'main', want); }
  },

  async 'd/dx f shows the slope of f at the pointer, ∫ f dx the area so far, and the answer keeps the picture'({ p, load, key, wait, until }) {
    await load('d/dx (x^3 - 3x)'); await wait(1400);
    await p.mouse.move(...await at(p, 3, 1));
    await fact(p, 'main', 'slope 24 at x = 3');
    await p.mouse.move(...await at(p, -1.03, 1));
    await fact(p, 'main', 'slope 0 at x = −1');
    await key('e');
    await until(s => s.eq === '3x^2 − 3', 'worked out');
    await fact(p, 'main', 'slope 0 at x = −1');
    await load('int x^2 dx'); await wait(1400);
    await p.mouse.move(...await at(p, 1, 1));
    await fact(p, 'main', 'area 1/3 at x = 1');
    await key('e');
    await until(s => s.eq === 'x^3/3 + C', 'worked out');
    await fact(p, 'main', 'area 1/3 at x = 1');
  },

  async 'an end of an area is dragged: the bound on the stage goes with it, and u brings it back'({ p, load, key, wait, until }) {
    await load('int_0^2 x^2 dx'); await wait(500);
    await drag(p, await at(p, 2, 0), await at(p, 3.1, 0));
    await until(s => s.eq === '∫_{0}^{3} x^2 dx', 'the bound is 3');
    await fact(p, 'main', 'area 9');
    await key('u');
    await until(s => s.eq === '∫_{0}^{2} x^2 dx', 'undone');
    await load('int_0^(pi/2) sin(x) dx'); await wait(500);
    await drag(p, await at(p, Math.PI / 2, 0), await at(p, 1.02, 0));
    await until(s => s.eq === '∫_{0}^{π/3} sin(x) dx', 'along an angle it stops at parts of π');
  },

  async 'a slope field stays while its equation is solved, and what solves it is drawn over it'({ p, load, key, until }) {
    const kind = () => p.evaluate(() => { const s = window.algebrix.graph.graph.scene; return `${s.plan.kind}${s.field ? ' over the field' : ''}`; });
    await load("y' = 2x y");
    await poll(p, async () => (await kind()) === 'slopes', 'the field');
    await key('e');
    await until(s => s.eq === 'y = Ce^(x^2)', 'solved', 12000);
    await poll(p, async () => { const k = await kind(); return k === 'plane over the field' || k; }, 'the answer over it');
  },

  async 'a row typed over changes the stage; Esc leaves it; u brings back what it was, with its steps'({ p, load, key, wait, until }) {
    await wide(p, wait);
    await load('x^2 = 2x + 3');
    await key('ArrowRight', 'm');
    const moved = (await until(s => s.eq !== 'x^2 = 2x + 3', 'a step first')).eq;
    await p.locator('#graph-list .gl-row[data-id="main"] .gl-math').click();
    await typeIn(p, 'x^2 = 4');
    await fact(p, 'main', 'x = −2, 2');
    await key('Enter');
    await until(s => s.eq === 'x^2 = 4', 'the stage has the row');
    await key('u');
    await until(s => s.eq === moved, 'undone, with the step it had');
    await key('u');
    await until(s => s.eq === 'x^2 = 2x + 3', 'and before that');
  },

  async 'a row that cannot be read stays open and says why'({ p, load, key, wait, assert, until }) {
    await wide(p, wait);
    await load('[1 2 | 5; 3 4 | 6]');
    await p.locator('#graph-list .gl-row[data-id="row0"] .gl-math').click();
    await typeIn(p, 'x^2 + y = 5');
    await key('Enter');
    assert(await p.locator('#graph-list .gl-row.typing.bad').count() === 1, 'the row is still open');
    assert(/no powers/.test((await facts(p)).row0), 'and says why');
    await typeIn(p, 'x + y = 5');
    await key('Enter');
    await until(s => s.eq === '[1, 1 ¦ 5; 3, 4 ¦ 6]', 'the row went back into the matrix');
  },

  async 'a letter gets a slider: it moves the curve, takes a typed value, and goes into the stage'({ p, load, wait, until, assert }) {
    await wide(p, wait);
    await load('y = a*x^2');
    const row = p.locator('#graph-list .gl-row[data-id="slider a"]'), val = row.locator('.val');
    const box = await row.locator('input[type=range]').boundingBox();
    await p.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2);
    await poll(p, async () => { const v = +(await val.inputValue()); return (v > 3.5 && v < 4.5) || v; }, 'the slider near its end');
    await val.click(); await p.keyboard.press('Control+a'); await p.keyboard.type('12'); await p.keyboard.press('Enter');
    assert(await row.locator('.hi').inputValue() === '12', 'a value past the end moves the end');
    await row.locator('.gl-play').click(); await wait(400);
    assert(await val.inputValue() !== '12', 'play runs it');
    await row.locator('.gl-play').click();
    await val.click(); await p.keyboard.press('Control+a'); await p.keyboard.type('1/2'); await p.keyboard.press('Enter');
    await row.hover();
    await row.locator('[data-act="in"]').click();
    await until(s => /1\/2/.test(s.eq) && !/a/.test(s.eq), 'put in on the stage');
  },

  async 'Shift V stands you on the curve: walk from stop to stop, Enter puts the point in, t writes the line that touches, Esc changes nothing'({ p, load, key, wait, until, assert }) {
    const here = () => p.evaluate(() => window.algebrix.graph.here?.values.map(v => v.join(' = ')).join(', ') ?? null), texts = () => p.evaluate(() => window.algebrix.slots.map((_, i) => window.toText(window.algebrix.eqOf(i))));
    await load('y = x^2 - 5x + 6'); await wait(500);
    await key('Shift+V'); await poll(p, async () => (await here()) === 'x = 2' || here(), 'to stand at a root');
    for (const want of ['x = 5/2', 'x = 3', 'x = 4']) { await key('ArrowRight'); same(await here(), want, 'the next stop'); }
    await key('ArrowLeft'); same(await here(), 'x = 3', 'and back');
    assert(/gives/.test(await p.locator('#answer').innerText()), 'the stage says what x = 3 gives');
    assert((await p.locator('#hints').innerText()).includes('On the graph'), 'the bar says where the keys are');
    await key('Escape'); same(await p.evaluate(() => window.algebrix.mode), 'solve', 'back'); same((await texts()).join(), 'y = x^2 − 5x + 6', 'nothing changed');
    // the point it stands on, put in; the line that touches there
    await key('Shift+V', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter');
    await until(s => s.eq === 'y = 4^2 − 5·4 + 6', 'x = 4 put in');
    await key('1', 'Shift+V', 'ArrowRight', 'ArrowRight', 't');
    await until(s => s.eq === 'y = x − 3', 'the line that touches at 3');
    // the two meet at one point, and it is the point
    await wait(700);
    same((await p.evaluate(() => window.algebrix.graph.graph.drawn.spots.filter(s => s.text === '(3, 0)').length)) > 0, true, 'they touch at (3, 0)');
    // another key goes back and does what it always does
    await key('Shift+V', 'ArrowRight', 'x'); await until(s => s.mode === 'solve' && s.eq === 'x − 3 = y', 'x swapped the sides');
  },

  async 'y on the graph: the picture is a figure on the page, drawn there and written as LaTeX'({ p, load, key, wait, until, assert }) {
    const figures = () => p.evaluate(() => window.algebrix.pagePort.page.doc.blocks.filter(b => b.k === 'img').map(b => b.tex));
    const said = what => poll(p, async () => { const t = await p.evaluate(() => window.algebrix.message?.text ?? ''); return what.test(t) || t; }, `it says ${what}`);
    await load('x^2 = 2x + 3'); await wait(500); await key('Shift+V', 'y');
    await poll(p, async () => (await figures()).length === 1, 'a figure on the page');
    const [tex] = await figures();
    for (const has of ['\\begin{axis}[', '{x^2};', '{2*x + 3};', '{$x=3$};', 'xlabel=$x$']) assert(tex.includes(has), `${has} in\n${tex}`);
    same(await p.evaluate(() => window.algebrix.mode), 'solve', 'back on the stage');
    // it is drawn, not a place held for it, and its words are below it
    await poll(p, () => p.evaluate(() => document.querySelectorAll('.tx-pages .tx-path.cut').length >= 2 && !document.querySelector('.tx-pages .tx-nopic') && [...document.querySelectorAll('.tx-pages .tx-path')].every(e => e.style.visibility !== 'hidden')), 'drawn on the paper once it has landed');
    assert(/Figure 1/.test((await p.locator('.tx-pages').innerText()).replace(/\s+/g, ' ')), 'Figure 1');
    // the same picture again is not a second figure; moved, it is drawn anew in its place
    await key('Shift+V', 'y'); await said(/already/); same((await figures()).length, 1, 'still one');
    await p.evaluate(() => document.querySelector('[data-zoom="in"]').click()); await wait(400); await key('Shift+V', 'y'); await wait(400);
    await poll(p, async () => (await figures())[0] !== tex, 'as it looks now'); same((await figures()).length, 1, 'in its place');
    // another equation is another figure
    await load('[2 1; 1 3]'); await wait(900); await key('Shift+V', 'y'); await poll(p, async () => (await figures()).length === 2, 'a second one');
    // a surface stays on the screen
    await load('z = x^2 + y^2'); await wait(900); await p.locator('[data-paper]').click(); await said(/flat picture/); same((await figures()).length, 2, 'no third');
  },

  async 'on the graph by keys: round a circle, a check where two sides meet, the end of an area, an arrow, a surface'({ p, load, key, wait, until, assert }) {
    const here = () => p.evaluate(() => window.algebrix.graph.here?.values.map(v => v[1]).join(', ') ?? null);
    await load('x^2 + y^2 = 25'); await wait(500); await key('Shift+V');
    const seen = []; for (let i = 0; i < 28; i++) { await key('ArrowRight'); seen.push(await here()); }
    for (const want of ['4, 3', '3, 4', '0, 5', '-3, 4', '-5, 0', '-3, -4', '5, 0']) assert(seen.includes(want), `the circle goes through ${want}: ${seen}`);
    await load('x^2 = 2x + 3'); await wait(500); await key('Shift+V', 'Tab', 'ArrowRight');
    assert(/16\s*≠\s*11/.test(await p.locator('#answer').innerText()), 'and what each side is worth there');
    await key('ArrowLeft', 'ArrowLeft', 'Tab', 'Enter');
    await poll(p, () => p.evaluate(() => /^x = 3: 9 = 9, true/.test(window.algebrix.message?.text ?? '') || window.algebrix.message?.text), 'the crossing to be tried, as p does');
    // an inequality says which way it goes, and a value known to some digits stays a decimal
    const says = async () => (await p.locator('#answer').innerText()).replace(/\s+/g, ' ');
    await load('x^2 < 4'); await wait(500); await key('Shift+V', 'ArrowRight'); assert(/1 < 4/.test(await says()), 'it holds at −1');
    await key('Tab', 'ArrowRight'); assert(/9 > 4/.test(await says()), 'and not at 3'); await key('Escape');
    await load('e^x = 3x'); await wait(500); await key('Shift+V'); assert(/≈ 0\.6191 ?: 1\.857 = 1\.857/.test(await says()), `about 0.6191: ${await says()}`); await key('Escape');
    same(await p.locator('#answer').isHidden(), true, 'gone when you go back');
    await load('int_0^2 x^2 dx'); await wait(500); await key('Shift+V', 'ArrowRight', 'Tab', 'ArrowLeft', 'Enter');
    await until(s => s.eq === '∫_{−1}^{3} x^2 dx', 'both ends moved');
    await key('u'); await until(s => s.eq === '∫_{0}^{2} x^2 dx', 'u brings it back');
    await load('[2 1; 1 2]'); await wait(900); await key('Shift+V', 'ArrowRight', 'Tab', 'ArrowDown', 'Escape');
    await until(s => s.eq === '[2, 1; 1, 2]', 'Esc puts the arrows back');
    await load('z = 4 - x^2 - y^2'); await wait(500);
    const yaw = () => p.evaluate(() => window.algebrix.graph.graph.eye.yaw), was = await yaw();
    await key('Shift+V', 'ArrowRight'); await wait(300); assert(Math.abs(await yaw() - was - 0.22) < 1e-6, 'the surface turned'); await key('Escape');
  },

  async 'a click on a curve stands you there; what snaps into place on the graph clicks'({ p, load, key, wait, assert }) {
    await load('y = x^2'); await wait(600);
    await p.mouse.click(...await at(p, 1.5, 2.25)); await wait(120);
    same(await p.evaluate(() => window.algebrix.mode), 'walk', 'the keys went there');
    await key('ArrowRight'); same(await p.evaluate(() => window.algebrix.graph.here.values[0][1]), '2', 'on to the next whole number');
    await key('Escape');
    assert(await p.locator('[data-walk]').count() === 1, 'a button for it');
  },

  async 'the Graph button in the left panel hides the graph and brings it back where it was'({ p, load, wait, assert }) {
    await load('y = x^2');
    const at = () => p.evaluate(() => document.querySelector('.app').dataset.graph);
    await p.locator('.graph-head button[data-at="below"]').click();
    await p.locator('#graph-btn').click(); await wait(100);
    assert(await at() === 'hidden', 'hidden');
    await p.locator('#graph-btn').click(); await wait(100);
    assert(await at() === 'below', 'back under the work');
    await p.keyboard.press(' '); await wait(150);
    assert(await at() === 'below' && await p.evaluate(() => window.algebrix.mode) === 'labels', 'Space still aims after a click on it');
  },

  async 'Shift Y adds a curve of your own, from a hidden graph too; Backspace on an empty one removes it'({ p, load, key, wait, type, assert }) {
    await load('y = x^2');
    await p.locator('.graph-head button[data-at="hidden"]').click();
    await key('Shift+Y');
    await wait(400);
    await type('y=2x');
    await wait(150);
    await key('Enter');
    const own = () => p.locator('#graph-list .gl-row[data-id^="own"]').count();
    assert(await own() === 2, 'Enter opens the next one');
    await key('Backspace');
    assert(await own() === 1, 'an empty one goes away');
    await p.reload(); await p.waitForFunction(() => !!window.algebrix); await wait(500);
    assert(await own() === 1, 'it is saved with the work');
  },

  async 'a line of a system is dragged, and so is the arrow of a matrix; the stage follows and u undoes'({ p, load, wait, key, until }) {
    await wide(p, wait);
    await load('[1 1 | 3; 1 -1 | 1]');
    await fact(p, 'matrix', 'meet at (2, 1)');
    await wait(700);
    await drag(p, await at(p, 0, 3), await at(p, 0, 5));
    await until(s => s.eq === '[1, 1 ¦ 5; 1, −1 ¦ 1]', 'x + y = 5 now');
    await fact(p, 'matrix', 'meet at (3, 2)');
    await key('u');
    await until(s => s.eq === '[1, 1 ¦ 3; 1, −1 ¦ 1]', 'back');
    await load('[2 1; 1 2]');
    await wait(900);
    await drag(p, await at(p, 1, 2), await at(p, 0, 3));
    await until(s => s.eq === '[2, 0; 1, 3]', 'the second column goes to (0, 3)');
    await fact(p, 'matrix', 'det = 6  ·  λ = 3, 2');
  },

  async 'a system takes one more equation, and other equations share the picture'({ p, load, key, wait, until }) {
    await wide(p, wait);
    await load('[1 1 | 3; 1 -1 | 1]');
    await p.locator('#graph-list .gl-add').click();
    await p.keyboard.type('x = 2'); await wait(80);
    await key('Enter');
    await until(s => s.eq === '[1, 1 ¦ 3; 1, −1 ¦ 1; 1, 0 ¦ 2]', 'a third row');
    await fact(p, 'matrix', 'meet at (2, 1)');
  },

  async 'a 3 by 3 matrix, vectors, a sum and an integral have a picture, and a vector is dragged'({ p, load, wait, until }) {
    await wide(p, wait);
    await load('[2 1 0; 0 2 1; 1 0 3]');
    await fact(p, 'matrix', 'det = 13  ·  its volume');
    await load('sum_{k=1}^6 k^2');
    await fact(p, 'main', 'total 91');
    await load('int x^2 ln x dx');
    await poll(p, async () => { const t = await p.locator('#graph-list .gl-row[data-id="pair"] .gl-math').getAttribute('data-lead'); return t === 'inside ∫' || t; }, 'the curve is named as what is under the ∫');
    await load('<1,2>+<3,1>');
    await fact(p, 'matrix', 'length 5  ·  45° apart');
    await wait(600);
    await drag(p, await at(p, 3, 1), await at(p, 2, -1));
    await until(s => s.eq === '⟨1, 2⟩ + ⟨2, −1⟩', 'the arrow dragged is the vector on the stage');
  },

  async 'an integral along a path: the path in its field, and what is added up so far as the point goes along'({ p, load, key, type, wait, until }) {
    await wide(p, wait);
    await load('F(x, y) = <-y, x>');
    for (const l of ['r(t) = <cos t, 2 sin t>', 'int_C F . dr']) { await key('n'); await type(l); await wait(80); await key('Enter'); }
    await until(s => s.eq === '∫_C F·dr' && s.slots === 3, 'the three lines');
    await poll(p, async () => /velocity/.test((await facts(p)).main) || (await facts(p)).main, 'the path before anything says how far it goes');
    await key('c'); await wait(200); await key('p'); await wait(150); await type('0, 2pi'); await wait(100); await key('Enter');
    await until(s => s.eq.startsWith('∫_{0}^{2π}'), 'the path put in');
    await fact(p, 'main', 'at (1/2, √3)  ·  2π/3 so far');
    const knob = p.locator('#graph-list input[type="range"]').first();
    await knob.focus(); await p.keyboard.press('End');
    await fact(p, 'main', 'at (1, 0)  ·  4π in all');
  },

  async 'narrow, the list waits behind its button, and opens beside the picture'({ p, load, wait, assert }) {
    await p.locator('.graph-head button[data-at="right"]').click();
    await load('x^2 = 4');
    await wait(500);
    const side = p.locator('.side'), shown = () => p.locator('#graph-list').evaluate(e => { const r = e.getBoundingClientRect(), s = document.querySelector('.side').getBoundingClientRect(); return getComputedStyle(e).visibility !== 'hidden' && r.right > s.left + 40; });
    if (!(await side.evaluate(e => e.classList.contains('narrow')))) return;
    assert(!(await shown()), 'closed at first');
    await p.locator('.gl-toggle').click(); await wait(350);
    assert(await shown(), 'opened');
    const over = await p.evaluate(() => document.querySelector('#graph-list').getBoundingClientRect().right - document.querySelector('.side canvas').getBoundingClientRect().left);
    assert(over < 2, `the picture is beside it, not under it: ${over}`);
  },
};
