// The calculus hub (C): a rule at a time, limits that resist, and C released closes it.
import { dig } from './helpers.mjs';
export const tests = {
  async 'C shows the rule that fits, and d takes it'({ load, p, key, hold, until, assert, wait }) {
    await load('d/dx x^2 sin(x)');
    await p.keyboard.down('c'); await wait(150);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#forms .pal-items button')].map(b => (b.querySelector('kbd')?.textContent ?? '') + (b.querySelector('.cname')?.textContent ?? '')));
    assert(chips.includes('dproduct rule'), `the chip names the rule: ${chips}`);
    await key('d'); await p.keyboard.up('c');
    await until(s => s.eq === '2x sin(x) + x^2 cos(x)' && s.mode === 'solve', 'the product rule applied');
    await key('u'); await until(s => s.eq.startsWith('d/dx'), 'undo');
    await hold('c', 'Escape');
    await until(s => s.mode === 'solve', 'Escape closes the hub');
  },

  async 'z = f(x, y): ∂ by name, the plane that touches it as you type the point, and the volume under it'({ load, p, key, type, until, assert, wait }) {
    await load('z = 4 - x^2 - y^2');
    await key('c'); await wait(200); await key('d');
    await until(s => s.eq === 'z_x = ∂/∂x(4 − x^2 − y^2)', 'its slope along x, by name');
    await key('e'); await until(s => s.eq === 'z_x = −2x', 'worked out');
    await load('z = 4 - x^2 - y^2');
    await key('c'); await wait(200); await key('p'); await wait(150);
    await type('1'); await wait(80);
    assert(await p.evaluate(() => !document.querySelector('#calc-asked').classList.contains('made')), 'half a point gives no plane yet');
    await key('Enter');
    await until(s => s.mode === 'hub', 'and Enter says what is missing with the menu still open');
    await type(', 1'); await wait(80);
    assert(await p.evaluate(() => document.querySelector('#calc-asked').classList.contains('made')), 'the plane is written out as the point is typed');
    await key('Enter');
    await until(s => s.eq === 'z = 2 − 2(x − 1) − 2(y − 1)', 'the plane that touches it at (1, 1)');
    await load('z = 4 - x^2 - y^2');
    await key('c'); await wait(200); await key('ArrowLeft', 'a'); await wait(150); await type('0, 1, 0, 1'); await key('Enter');
    await until(s => s.eq.startsWith('∫_{0}^{1} ∫_{0}^{1}'), 'the volume over the box');
    await key('e'); await until(s => s.eq === '10/3', 'worked out', 15000);
  },

  async "Newton's method by hand: a guess, the step written out, the next guess from it"({ load, p, key, type, hold, until, assert, wait }) {
    await load('x^2 = 2');
    await key('c'); await wait(200); await key('n'); await wait(150); await type('1');  await key('Enter');
    await until(s => s.eq === 'x_1 = 1 − (1^2 − 2)/(2·1)', 'the step, written out');
    await key('e'); await until(s => s.eq === 'x_1 = 3/2', 'worked out');
    assert(await p.evaluate(() => document.querySelector('#vars .dom').textContent === '= 1.5'), 'its decimal is beside the letter');
    await hold('c', 'n'); await until(s => s.eq.startsWith('x_2 = '), 'the next guess, from 3/2');
    await key('e'); await until(s => s.eq === 'x_2 = 17/12', '17/12');
    await load('x^2 = 4');
    await hold('c', 'd'); await wait(200);
    assert(/only at some x/.test(await p.evaluate(() => window.algebrix.message?.text ?? '')), 'and d/dx of both sides says why it does not follow');
  },

  async 'the mouse resting on a card of C plays its picture'({ load, p, key, wait, assert }) {
    await load('z = x^2 - y^2');
    await key('c'); await wait(700);
    const say = () => p.evaluate(() => document.querySelector('.lens-say').textContent);
    assert(await say() === '', 'nothing plays by itself');
    const at = async k => { const r = await p.evaluate(k => { const b = [...document.querySelectorAll('.pal-items [data-i]')].find(b => b.textContent[0] === k).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, k); await p.mouse.move(r[0] - 6, r[1], { steps: 3 }); await p.mouse.move(...r, { steps: 3 }); await wait(400); };
    await at('n'); assert(/gradient/.test(await say()), 'the gradient');
    await key('ArrowLeft'); await wait(300);
    await at('m'); assert(/level/.test(await say()), 'then where it is level');
  },

  async 'a limit that is 0/0 resists plugging in'({ load, hold, countRefusals, refusals, until, assert, text }) {
    await load('lim x->2 (x^2 - 4)/(x - 2)');
    await countRefusals();
    await hold('c', 'p');
    assert(await refusals() === 1, 'plugging in 0/0 is refused');
    const bar = await text();
    assert(bar.startsWith('lim'), `nothing changed: ${bar}`);
    await hold('c', 'l');
    await until(s => !s.eq.includes('x − 2') , "L'Hôpital takes the derivatives");
  },

  async 'a limit at ∞ by hand: plug in names the form, then conjugate, ÷ the highest power, plug in'({ load, hold, countRefusals, refusals, until, assert, text }) {
    await load('lim x->inf (sqrt(x^2 + x) - x)');
    await countRefusals();
    await hold('c', 'p');
    assert(await refusals() === 1, 'plugging ∞ into ∞ − ∞ is refused');
    const said = await text();
    assert(said.includes('∞ − ∞') || said.startsWith('lim'), `it names the form: ${said}`);
    await hold('c', 'j');
    await until(s => s.eq === 'lim_{x→∞} x/(sqrt(x^2 + x) + x)', 'times the conjugate over itself');
    await hold('c', 'h');
    await until(s => s.eq === 'lim_{x→∞} 1/(sqrt(1 + 1/x) + 1)', 'top and bottom ÷ x');
    await hold('c', 'p');
    await until(s => s.eq === '1/2', 'now it plugs in');
    await load('lim x->inf x e^(-x)');
    await hold('c', 'q');
    await until(s => s.eq === 'lim_{x→∞} x/(e^x)', '0·∞ as a fraction, eˣ underneath');
    await hold('c', 'l');
    await until(s => s.eq.startsWith('lim_{x→∞}') && !s.eq.includes('x/('), "then L'Hôpital");
  },

  async 'e works out a derivative and tidies'({ load, key, expectEq }) {
    await load('d/dx (3x^2 - 4x + 1)');
    await key('e'); await expectEq('6x − 4', 10000);
  },

  async 'u-substitution is a chain: name u, its differentials, sub them in; e puts x back'({ load, hold, key, until, p, assert }) {
    await load('int 2x cos(x^2) dx');
    await hold('c', 'u'); await key('Enter');
    await until(s => s.eq === '∫ cos(u) du' && s.slots === 2, 'the integral in u, u = x² beside it', 6000);
    const side = await p.evaluate(() => window.algebrix.slots[1].steps.map(s => s.eq).length);
    assert(side === 2, `u = x², then du = 2x dx, in equation 2: ${side} steps`);
    const tree = await p.evaluate(() => ({ cols: document.querySelectorAll('#tree .thead').length, arrows: document.querySelectorAll('#tree path.tarrow').length }));
    assert(tree.cols === 2, `u = x² is its own column in the tree: ${JSON.stringify(tree)}`);
    assert(tree.arrows === 2, `an arrow out to u = x² (named), and one back (subbed in): ${JSON.stringify(tree)}`);
    await key('e'); await until(s => s.eq === 'sin(x^2) + C', 'integrated and put back', 10000);
  },

  async 'a definite integral typed in the box works out to a number'({ key, type, until }) {
    await key('i'); await type('int_0^3 x^2 dx'); await key('Enter');
    await until(s => s.eq === '∫_{0}^{3} x^2 dx', 'the integral typed');
    await key('e'); await until(s => s.eq === '9', 'and worked out', 10000);
  },

  async 'typing d/dx and lim in the box'({ key, type, until }) {
    await key('i'); await type('lim x->0 sin(x)/x'); await key('Enter');
    await until(s => s.eq === 'lim_{x→0} sin(x)/x', 'the limit typed');
    await key('e'); await until(s => s.eq === '1', 'and worked out', 10000);
  },

  async 'two letters: C shows ∂, ∇ and Lagrange, and aiming picks the letter'({ load, p, key, hold, until, assert, wait, aim }) {
    await load('x^2 y + y^3');
    await p.keyboard.down('c'); await wait(150);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#forms .pal-items button')].map(b => (b.querySelector('kbd')?.textContent ?? '') + (b.querySelector('.cname')?.textContent ?? '')));
    await p.keyboard.up('c'); await key('Escape');
    assert(chips.some(c => c.startsWith('d∂/∂x')) && chips.some(c => c.startsWith('ngradient')), `partials and the gradient: ${chips}`);
    // only what applies shows: Lagrange waits for a constraint, and its key says so
    assert(!chips.some(c => c.includes('Lagrange')), `Lagrange is not shown without a constraint: ${chips}`);
    await aim('y^3');
    await key('ArrowDown'); await until(s => s.aim === 'y', 'aimed at the y of y³');
    await hold('c', 'd');
    await until(s => s.eq.startsWith('∂/∂y') && s.slots === 2, 'aimed at y: ∂/∂y as a new equation');
    await key('e'); await until(s => s.eq === 'x^2 + 3y^2', 'worked out', 10000);
  },

  async 'a vector equation splits into one equation per entry'({ key, type, until }) {
    await key('i'); await type('nabla(x^2 + y^2 - 2x) = (0, 0)'); await key('Enter');
    await until(s => s.eq.startsWith('∇'), 'typed, with ( , ) as a vector');
    await key('e'); await until(s => s.slots === 2 && s.eq === '2x − 2 = 0', 'gradient worked out, then split', 10000);
  },

  async "a differential equation: C offers the method that fits, and e solves it"({ load, p, key, until, assert, wait }) {
    await load("y' = x y");
    await p.keyboard.down('c'); await wait(150);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#forms .pal-items button')].map(b => (b.querySelector('kbd')?.textContent ?? '') + (b.querySelector('.cname')?.textContent ?? '')));
    await p.keyboard.up('c'); await key('Escape');
    assert(chips.some(c => c.startsWith('sseparate')), `separate is offered: ${chips}`);
    await key('e'); await until(s => s.eq.startsWith('y = ') && !s.eq.includes('∫'), 'separated, integrated and solved', 12000);
  },

  async "y'' typed in the box is an equation, not a proof"({ key, type, until }) {
    await key('i'); await type("y'' + 9y = 0"); await key('Enter');
    await until(s => s.eq === 'y″ + 9y = 0', 'an equation, not ≟');
    await key('e'); await until(s => s.slots === 2 && s.eq === 'y = C_1 cos(3x) + C_2 sin(3x)', 'the general solution beside it', 8000);
  },

  async 'typing int x dx and d/dx: □ marks what is still to come, never stray letters'({ p, key, type, until, assert, countRefusals, refusals }) {
    await key('i');
    const seen = [];
    for (const ch of 'int x dx') { await type(ch); await p.waitForTimeout(40); seen.push(await p.evaluate(() => window.algebrix.preview ? window.toText(window.algebrix.preview) : '-')); }
    assert(!seen.some(t => /^i·?n|^in/.test(t)), `no i·n on the way: ${seen.join(' | ')}`);
    assert(seen[2] === '∫ □ dx', `int waits for its integrand: ${seen[2]}`);
    await key('Enter'); await until(s => s.eq === '∫ x dx', 'the integral typed');
    await key('i'); await type('d/dx');
    await countRefusals(); await key('Enter');
    assert(await refusals() === 1, 'Enter with a □ left is refused');
    await type(' x^2'); await key('Enter');
    await until(s => s.eq === 'd/dx(x^2)', 'd/dx typed as an expression');
    await key('e'); await until(s => s.eq === '2x', 'and worked out', 10000);
  },

  async 'C has the five signs always: ← → between them, ↓ into one; the limit and the area ask for what they need'({ load, p, key, until, assert, wait }) {
    await load('sin(x)/x');
    await key('c'); await wait(150);
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('#forms .pal-tab')].map(t => t.textContent + (t.classList.contains('on') ? '*' : '')));
    const t0 = await tabs();
    assert(t0.join() === 'Derivatives*,Integrals,Sums,Products,Limits,Applications', `the five, Derivatives open, and what they are for: ${t0}`);
    await key('ArrowRight');
    assert((await tabs()).includes('Integrals*'), `→ moves to Integrals: ${await tabs()}`);
    for (let i = 0; i < 3; i++) await key('ArrowRight');
    await key('l');
    const input = await p.evaluate(() => !!document.getElementById('calc-input'));
    assert(input, 'the limit asks where x goes');
    await p.keyboard.type('0'); await key('Enter');
    await until(s => s.eq === 'lim_{x→0} sin(x)/x', 'the limit wrapped');
    await key('e'); await until(s => s.eq === '1', 'worked out', 10000);
    await load('sin(x)');
    await key('c'); await wait(150);
    await key('a'); await wait(100);
    await p.keyboard.type('0, pi'); await key('Enter');
    await until(s => s.eq === '∫_{0}^{π} sin(x) dx', 'the area between the bounds');
    await key('e'); await until(s => s.eq === '2', 'worked out', 10000);
  },
  async 'C puts any sign over the line: a card of a tab, or typed after =, drawn as it is typed'({ load, p, key, type, until, assert, wait, countRefusals, refusals }) {
    const over = async (line, keys, text, want, why) => { await load(line); await key('c'); await wait(80); for (const k of keys) await key(k); if (text) { await wait(40); await type(text); await wait(80); await key('Enter'); } await until(s => s.eq === want, why); };
    await over('x^2', ['ArrowLeft', 'v'], '0, 2', '(1/2) ∫_{0}^{2} x^2 dx', 'the average height, its ends asked for');
    await over('x^2', ['ArrowRight', 'ArrowRight', 's'], '1, n', 'Σ_{k=1}^{n} k^2', 'a sum of it, counted by k');
    await over('x^2', ['ArrowRight', 'ArrowRight', 'ArrowRight', 'w'], '', '∏_{k=1}^{∞} k^2', 'a product of it');
    await over('x^2 + 1', ['='], '2pi int_0^1 x', '2π ∫_{0}^{1} x(x^2 + 1) dx', 'an integral typed around it');
    await over('x^2 + 1', ['='], 'sum', 'Σ_{n=1}^{∞} (n^2 + 1)', 'sum alone counts from 1, without end');
    await over('x^2 + 1', ['='], 'd^2/dx^2', 'd/dx(d/dx(x^2 + 1))', 'd²/dx² typed');
    await over('x^2 + y^2 = 25', ['='], 'd/dt', 'd/dt(x^2 + y^2) = d/dt(25)', 'both sides of an equation');
    // a key of another tab says where it is, and what can't be read says why with the box still open
    await load('x^2'); await key('c'); await wait(80); await countRefusals(); await key('v');
    assert(await refusals() === 1 && await p.evaluate(() => !document.getElementById('forms').hidden), 'v is in Applications: said, and C stays');
    await key('='); await type('lim h->0'); await wait(80);
    assert(await p.evaluate(() => document.getElementById('calc-note').classList.contains('bad')), 'there is no h in x²');
    await key('Escape'); await key('Escape'); await until(s => s.mode === 'solve', 'Esc closes the box, then C');
  },
  async 'on an ∫, C is the tricks for it, filled in: one key takes one, and none asks you to type'({ load, key, type, until, wait, assert, p }) {
    const TRICKS = [['int x cos(x) dx', 'b', 'x sin(x) − ∫ sin(x) dx'], ['int x^3 e^x dx', 'm', 'x^3e^x − 3x^2e^x + 6xe^x − 6e^x + C'], ['int 1/(1+sin(x)) dx', 'j', '∫ (1 − sin(x))/(cos(x)^2) dx'], ['int sqrt(9-x^2) dx', 't', '∫ 9 cos(θ)^2 dθ'],
      ['int_0^1 (x^2-1)/ln(x) dx', 'f', '∫_{0}^{2} ∫_{0}^{1} x^t dx dt'], ['int_-1^1 x^3 cos(x) dx', 'v', '0'], ['int 1/(x^2+4x+13) dx', 'q', '∫ 1/((x + 2)^2 + 9) dx'], ['int x cos(x) dx', '1', 'x^2 cos(x)/2 + ∫ x^2 sin(x)/2 dx'],
      ['lim x->0 (1-cos(x))/x^2', 'j', 'lim_{x→0} sin(x)^2/(x^2(1 + cos(x)))']];
    for (const [line, k, want] of TRICKS) {
      await load(line); await key('c'); await wait(100);
      const tab = await p.evaluate(() => ({ asks: [...document.querySelectorAll('#forms .cname')].filter(c => / …$/.test(c.textContent)).length, off: document.querySelectorAll('#forms .pal-items .off').length, tabs: [...document.querySelectorAll('#forms .pal-tab')].map(t => t.textContent) }));
      assert(tab.asks === 0 && tab.off === 0 && !tab.tabs.includes('Ideas'), `${line}: nothing to fill in, nothing greyed: ${JSON.stringify(tab)}`);
      await key(k); await until(s => s.eq === want, `${line}, C ${k}`, 9000);
    }
    // a piece you have aimed is the u; and your own letter still goes in the box
    await load('int x (x^2+1)^5 dx'); await key('c'); await key('u'); await until(s => s.eq === '∫ u^5/2 du', 'the u a book takes', 6000);
    await load('int_0^1 x (x^2+1)^5 dx'); await key('c'); await key('='); await wait(60); await type('w = x^2+1'); await wait(80); await key('Enter'); await until(s => s.eq === '∫_{1}^{2} w^5/2 dw', 'typed in the box, its ends too');
  },
  async 'the card you are on plays on the line, by arrows and by the mouse, and off it the line is back'({ load, p, key, until, assert, wait }) {
    const line = () => p.evaluate(() => { const a = window.algebrix; return window.toText(a.peek ?? a.eq); }), over = async i => { const b = await p.evaluate(i => { const r = document.querySelectorAll('#forms .pal-items [data-i]')[i].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, i); await p.mouse.move(...b, { steps: 2 }); await wait(260); };
    await p.mouse.move(4, 4);
    await load('int x cos(x) dx'); await key('c'); await wait(100); await key('ArrowDown'); await wait(60);
    assert(await line() === 'x sin(x) − ∫ sin(x) dx', `by the arrows: ${await line()}`);
    await key('Escape'); await key('Escape'); await until(s => s.mode === 'solve', 'out'); assert(await line() === '∫ x cos(x) dx', 'and back');
    await key('c'); await wait(100); await over(0); assert(await line() === 'x sin(x) − ∫ sin(x) dx', `under the mouse: ${await line()}`);
    await p.mouse.move(4, 4, { steps: 2 }); await wait(260); assert(await line() === '∫ x cos(x) dx', `off the cards: ${await line()}`);
    // a sign that goes over the line, and Tab's forms
    await load('x cos(x)'); await key('c'); await wait(100); await over(0); assert(await line() === 'd/dx(x cos(x))', `a sign over it: ${await line()}`); await p.mouse.move(4, 4); await key('Escape'); await key('Escape');
    await load('x^2 + 5x + 6'); await key('Tab'); await wait(100); await over(1); assert(/^\(x \+ [23]\)/.test(await line()), `Tab: ${await line()}`); await p.mouse.move(4, 4); await key('Escape');
  },
  async "aimed at y′, Tab opens it up as dy/dx and into differentials, and it integrates to y = C e^(x²/2)"({ load, key, aim, until, p }) {
    await load("y' = x y");
    await aim('y′');
    await p.keyboard.down('Tab'); await p.waitForTimeout(200); await key('y'); await p.keyboard.up('Tab');
    await until(s => s.eq === 'dy/dx = xy', 'as dy/dx');
    await p.keyboard.down('Tab'); await p.waitForTimeout(200); await key('k'); await p.keyboard.up('Tab');
    await until(s => s.eq === 'dy = xy dx', 'as differentials');
    await key('Slash'); await p.keyboard.type('y'); await key('Enter');
    await until(s => s.eq.startsWith('dy/y = '), 'divided by y');
    await p.keyboard.down('c'); await p.waitForTimeout(200); await key('i'); await p.keyboard.up('c');
    await until(s => s.eq === '∫ 1/y dy = ∫ x dx', 'integrated both sides');
    await key('e');
    await until(s => s.eq === 'y = Ce^(x^2/2)', 'solved as one family', 12000);
  },
  async "d²x/dt² typed is the second derivative: y″ zooms to it, and it solves in t"({ load, key, aim, until, p }) {
    await load("y'' + y = 0");
    await aim('y″');
    await p.keyboard.down('Tab'); await p.waitForTimeout(200); await key('y'); await p.keyboard.up('Tab');
    await until(s => s.eq === 'd²y/dx^2 + y = 0', 'as d²y/dx²');
    await load('d^2x/dt^2 = -4x');
    await key('e');
    await until(s => s.eq === 'x = C_1 cos(2t) + C_2 sin(2t)', 'solved in t', 12000);
  },
  async 'a limit in two letters names two paths that disagree'({ load, key, p, assert, wait }) {
    await load('lim_{(x,y)→(0,0)} xy/(x^2+y^2)');
    await key('e'); await wait(1500);
    const ans = await p.evaluate(() => said(document.getElementById('answer')));
    assert(ans.includes('no limit') && ans.includes('y = x'), `two paths: ${ans}`);
  },
  async 'related rates by hand: C k differentials, / dt, p with several values, e finds dy/dt'(h) {
    const { load, key, type, hold, until } = h;
    await load('x^2 + y^2 = 25');
    await hold('c', 'k');
    await until(s => s.eq === '2x dx + 2y dy = 0', 'differentials of both sides');
    await key('/'); await type('dt'); await key('Enter');
    await until(s => s.eq === '2x dx/dt + 2y dy/dt = 0', 'rates, not (…)/dt');
    await key('p'); await type('x = 3, y = 4, dx/dt = 2'); await key('Enter');
    await until(s => s.slots === 2 && s.eq === '2·3·2 + 2·4 dy/dt = 0', 'values at that instant');
    await key('e');
    await until(s => s.eq === 'dy/dt = −3/2', 'dy/dt found, not y(t)');
  },
  async 'C g reads an integral backwards, C y reads the area along the other axis'({ load, hold, key, until }) {
    await load('int sqrt(1 + sin(x)) dx');
    await hold('c', 'g');
    await until(s => !s.eq.includes('∫') && s.eq.endsWith('+ C'), 'an antiderivative in one step');
    await load('int_0^1 (1 - x^7)^(1/3) dx');
    await hold('c', 'y');
    await until(s => /^∫_\{0\}\^\{1\} \(1 − \w\^3\)\^\(1\/7\) d\w$/.test(s.eq), 'the same area along y');
    await key('u');
    await until(s => s.eq === '∫_{0}^{1} (1 − x^7)^(1/3) dx', 'undone');
  },
  async 'C draws what you work on, and plays what each card does to it'({ load, p, key, until, assert, wait }) {
    // how the picture looks now, as one number per pixel column
    const look = () => p.evaluate(() => { const c = document.querySelector('.lens canvas'); if (!c) return ''; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0, h = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { ink++; h = (h * 31 + d[i] + i) | 0; } return `${ink > 200 ? 'drawn' : 'empty'} ${h}`; });
    const says = () => p.evaluate(() => document.querySelector('.lens-say')?.textContent ?? '');
    await load('int x cos(x) dx');
    await key('c'); await wait(700);
    const still = await look();
    assert(still.startsWith('drawn'), 'the area is there before anything is chosen');
    assert(await says() === '', 'and says nothing yet');
    await key('ArrowDown', 'ArrowRight', 'ArrowRight'); await wait(1500);
    const box = await look();
    assert(box !== still && box.startsWith('drawn'), 'by parts changes the picture');
    assert((await says()).includes('box'), `and says what it does: ${await says()}`);
    await key('Escape'); await key('Escape');
    await until(s => s.mode === 'solve' && s.eq.startsWith('∫'), 'Escape puts the integral back');
    await load('int 2x cos(x^2) dx');
    await key('c'); await wait(200); await key('ArrowDown'); await wait(1300);
    assert((await says()).includes('along u'), `another card plays its own: ${await says()}`);
    await key('Escape'); await key('Escape'); await until(s => s.mode === 'solve', 'and out');
    // a system: its lines, and a row operation turning one of them
    await load('[1 2 | 5; 3 4 | 6]');
    await key('c'); await wait(600);
    assert((await look()).startsWith('drawn'), 'two rows are two lines');
    await key('s');
    await until(s => s.mode === 'solve', 'its key takes the step');
    assert(await p.evaluate(() => document.getElementById('forms').hidden), 'and the menu goes with its picture');
  },
  async 'C shows only what applies, and its key still says why'({ load, p, key, assert, wait, countRefusals, refusals }) {
    await load('int x sqrt(x + 1) dx');
    await key('c'); await wait(200);
    const seen = await p.evaluate(() => { const bs = [...document.querySelectorAll('#forms .pal-items [data-i]')]; return { keys: bs.map(b => b.querySelector('kbd')?.textContent).join(''), off: bs.filter(b => b.classList.contains('off')).length }; });
    assert(seen.off === 0 && !/[ln]/.test(seen.keys), `no card that can't be used: ${JSON.stringify(seen)}`);
    await countRefusals(); await key('n');
    assert(await refusals() === 1 && await p.evaluate(() => /number/.test(window.algebrix.message.text) && !document.getElementById('forms').hidden), 'n says there is no number to take out, and C stays');
  },
  async 'what a step leaves to do stays aimed: by parts, a u, L’Hôpital'({ load, key, wait, p, assert, until }) {
    const aimed = () => p.evaluate(() => { const a = window.algebrix; let k = null; const go = n => { if (n && typeof n === 'object') { if (n.id === a.sel) k = n.k; for (const v of Object.values(n)) Array.isArray(v) ? v.forEach(go) : go(v); } }; go(a.eq); return k; });
    await load('int x cos(x) dx'); await key('c'); await key('b'); await key('Enter'); await until(s => s.eq === 'x sin(x) − ∫ sin(x) dx', 'by parts'); assert(await aimed() === 'int', `the ∫ that is left: ${await aimed()}`);
    await load('int 2x cos(x^2) dx'); await key('c'); await key('u'); await key('Enter'); await until(s => s.eq === '∫ cos(u) du', 'in u', 6000); await wait(200); assert(await aimed() === 'int', `the ∫ in u: ${await aimed()}`);
    await load('lim x->0 (1 - cos(x))/x^2'); await key('c'); await key('l'); await until(s => s.eq === 'lim_{x→0} sin(x)/(2x)', 'once'); assert(await aimed() === 'lim', 'the limit that is left');
    await load('int_0^2 (x^2 + 3x) dx'); await key('e'); await until(s => s.eq === '26/3', 'e to the end', 9000);
  },
  async 'a card with a push in its corner is that push: the same line both ways'(h) {
    const { load, key, wait, p, until, assert, state } = h;
    const PUSH = [['int_0^2 (x^2 + 3x) dx', 'l', 'x^2', 'Shift+ArrowLeft'], ['int_0^2 5x^2 dx', 'n', '5', 'Shift+ArrowLeft'], ['int_0^2 x^2 dx', 'i', '∫_{0}^{2} x^2 dx', 'Shift+ArrowUp'],
      ['sum_(n=1)^9 (n^2 + n)', 's', 'n^2', 'Shift+ArrowLeft'], ['sum_(n=1)^9 n^2', 'f', '1', 'Shift+ArrowUp'], ['sum_(n=1)^9 n^2', 'l', '9', 'Shift+ArrowDown'], ['sum_(n=1)^9 n^2', 'x', 'Σ_{n=1}^{9} n^2', 'Shift+ArrowUp'],
      ['d/dx (x^2 + sin(x))', 's', 'sin(x)', 'Shift+ArrowRight'], ['lim x->2 (x^2 + 3x)', 's', 'x^2', 'Shift+ArrowLeft']];
    for (const [line, card, piece, push] of PUSH) {
      await load(line); await key('c'); await wait(100);
      const arrow = await p.evaluate(k => [...document.querySelectorAll('#forms .pal-items [data-i]')].find(b => b.querySelector('kbd')?.textContent === k)?.querySelector('.by-hand')?.textContent, card);
      assert(arrow === '⇧' + { Left: '←', Right: '←', Up: '↑', Down: '↓' }[push.slice(11)], `${line}: the corner of ${card} says ${arrow}`);
      await key(card); await until(s => s.eq !== '' && s.mode === 'solve', 'taken'); await wait(150); const by = (await state()).eq;
      await load(line); await dig(h, piece); await key(push); await wait(150); const pushed = (await state()).eq;
      assert(by === pushed, `${line}: C ${card} gives ${by}, the push ${pushed}`);
    }
  },
};
