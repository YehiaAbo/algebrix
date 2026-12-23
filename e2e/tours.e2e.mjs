// Every tour, played end to end with the keys it asks for. Each step's action runs, then
// the tour must move on to the next step (or finish).
const browse = name => async ({ key, p, wait }) => {
  await key('Tab'); await wait(150);
  const names = await p.evaluate(() => window.algebrix.hub.forms.map(f => f.name));
  if (!names.includes(name)) throw new Error(`no form "${name}" in ${JSON.stringify(names)}`);
  // → through the grid (slim chips come first) until the form is the one browsed
  for (let j = 0; j < 40; j++) {
    await key('ArrowRight');
    if (await p.evaluate(() => window.algebrix.browsedForm()?.name) === name) break;
  }
  await key('Tab');
};
const tab = k => h => h.hold('Tab', k);
const fn = k => h => h.hold('f', k);
const calc = k => h => h.hold('c', k);
const keys = (...ks) => h => h.key(...ks);
const aimThen = (target, ...ks) => async h => { await h.key('Escape'); await h.aim(target); await h.key(...ks); };
const aimTab = (target, k) => async h => { await h.key('Escape'); await h.aim(target); await h.hold('Tab', k); };
const both = (...acts) => async h => { for (const a of acts) { await a(h); await h.wait(250); } };
/** run one action, then wait for a while before the next (for steps that need two equations solved) */
const later = (a, ms = 900) => async h => { await a(h); await h.wait(ms); };

/** aimed at a piece further in */
const pick = piece => async h => {
  await h.p.evaluate(t => { const a = window.algebrix, hits = [], go = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) Array.isArray(v) ? v.forEach(go) : go(v); }; go(a.eq); a.select(hits[0] ?? null); }, piece);
  await h.until(s => s.aim === piece, `aimed at ${piece}`);
};
/** the piece taken with the mouse and let go this far to the right */
const carry = (piece, dx) => async h => {
  await pick(piece)(h);
  const s = await h.p.evaluate(() => { const a = window.algebrix, S = document.querySelector('#stage').getBoundingClientRect(), r = a.stage.box(a.sel); return { x: S.left + r.x + r.w / 2, y: S.top + r.y + r.h / 2 }; });
  await h.p.mouse.move(s.x, s.y); await h.p.mouse.down(); await h.p.mouse.move(s.x + dx, s.y, { steps: 6 }); await h.wait(80); await h.p.mouse.up();
};

const PLAYS = {
  basics: [keys('ArrowRight'), aimThen('7'), keys('m'), keys('Escape', 's'), aimThen('3x', 'ArrowDown', 'm'), keys('Escape', 's'), keys('u'), keys('r'),
    async h => { await h.key('/'); await h.type('0'); await h.key('Enter'); }, keys('e')],
  pick: [aimThen('3'), async h => { await h.p.keyboard.down('Control'); await h.key('ArrowRight'); await h.p.keyboard.up('Control'); }, keys('s'), aimThen('2x', 'Shift+ArrowRight'),
    async ({ p }) => {
      const host = await (await p.$('#stage')).boundingBox();
      const [a, b] = await p.evaluate(() => { const app = window.algebrix; return app.base.lhs.terms.slice(0, 2).map(t => app.stage.box(t.id)); });
      await p.mouse.move(host.x + a.x - 8, host.y + a.y - 10); await p.mouse.down();
      await p.mouse.move(host.x + b.x + b.w + 6, host.y + b.y + b.h + 10, { steps: 5 }); await p.mouse.up();
    }, keys('m')],
  algebra: [keys('Tab'), async h => { const b = browse('factored'); await h.key('Escape'); await b(h); }, tab('a'), keys('e'), both(keys('Alt+ArrowRight'), keys('e')), fn('i'), keys('Escape', 's')],
  systems: [async h => { await h.key('n'); await h.type('x - y = 2'); await h.key('Enter'); }, async h => { await h.key('='); await h.type('#1'); await h.key('Enter'); },
    async h => { for (let i = 0; i < 4; i++) { await h.key('s'); await h.wait(250); } }, keys('e'), both(keys('1'), tab('2')), keys('e')],
  beyond: [keys('e'), keys('e'), browse('expanded'), tab('b'), async h => { await h.key('n'); await h.type('f(4) = y'); await h.key('Enter'); }, tab('u')],
  // the tests run in flash mode already, so z twice: off, then on again
  work: [keys('w'), keys('Escape'), keys(','), keys('Escape'), keys('z', 'z'), keys('e')],
  linear: [aimThen('5(x − 2)', 'd'), aimThen('3x', 'm'), keys('Escape', 's'), keys('e')],
  fractions: [tab('d'), keys('e'), keys('e'), tab('c')],
  factoring: [tab('f'), aimTab('12', 'f'), tab('f'), tab('f'), tab('f'), tab('f')],
  square: [tab('h'), aimThen('−4', 'm'), async h => { await h.key('Escape'); await h.hold('f', 'i'); }, keys('s'), tab('a'), both(later(keys('e')), keys('Alt+ArrowRight'), keys('e'))],
  formula: [tab('g'), tab('s'), both(keys('Alt+ArrowRight'), tab('s')), tab('g'), tab('s')],
  identities: [tab('x'), tab('x'), tab('f'), tab('f')],
  trig: [browse('trig: Pythagorean'), browse('trig: double angle'), tab('z'), tab('f'), browse('trig: angle difference'), browse('trig: even/odd')],
  inequalities: [aimThen('3', 'm'), keys('Escape', 's'), aimThen('−2x', 'ArrowDown', 'm'), keys('Escape', 's'), keys('e')],
  abs: [tab('a'), both(later(keys('e')), keys('Alt+ArrowRight'), keys('e')), tab('a')],
  powers: [fn('i'), keys('e'), async h => { for (let i = 0; i < 4 && !(await h.text()).includes('x'); i++) { await h.key('s'); await h.wait(300); } }, aimTab('x^(−1)', 'r')],
  logs: [fn('i'), keys('e'), fn('l'), tab('l'), keys('e')],
  expressions: [keys('s'), aimThen('−3(x − 1)', 'd'), keys('Escape', 'e'), tab('f')],
  derivatives: [calc('d'), calc('d'), calc('d'), calc('d'), keys('e')],
  limits: [calc('p'), async h => { for (let i = 0; i < 3 && (await h.text()) !== '10'; i++) { await h.key('s'); await h.wait(250); } }, calc('p'), calc('l'), calc('p'), keys('e')],
  implicit: [calc('d'), keys('e')],
  maxmin: [calc('m'), keys('e'), both(keys('1'), calc('d'))],
  definition: [calc('h'), keys('e')],
  integrals: [calc('i'), calc('i'), calc('i'), calc('i'), keys('e')],
  definite: [calc('i'), calc('p'), async h => { for (let i = 0; i < 4 && (await h.text()) !== '8'; i++) { await h.key('s'); await h.wait(250); } }, keys('e')],
  usub: [both(calc('u'), keys('Enter')), calc('i'), keys('e'), keys('e')],
  parts: [both(calc('b'), keys('Enter')), calc('i'), keys('e')],
  partials: [calc('d'), calc('d'), keys('e')],
  surface: [calc('d'), both(keys('1'), calc('p'), h => h.type('1, 1'), keys('Enter')), both(keys('1'), keys('c', 'ArrowLeft', 'a'), h => h.type('0, 1, 0, 1'), keys('Enter')), keys('e')],
  gradient: [calc('n'), keys('e'), keys('e')],
  maxmin2: [calc('m'), keys('e'), both(later(keys('e')), keys('3'), keys('e'))],
  lagrange: [async h => { await h.key('n'); await h.type('x + y = 4'); await h.key('Enter'); }, both(keys('1'), calc('k')), keys('e')],
  double: [calc('i'), calc('p'), keys('e')],
  regions: [calc('y'), keys('e'), calc('p'), keys('e')],
  paths: [both(calc('a'), h => h.type('0, 2pi'), keys('Enter')), keys('e'), both(calc('t'), h => h.type('1'), keys('Enter'))],
  alongpath: [both(calc('a'), h => h.type('cos t, sin t, 0, 2pi'), keys('Enter')), keys('e'), calc('p'), both(calc('p'), h => h.type('cos t, 2 sin t, 0, 2pi'), keys('Enter'))],
  separable: [calc('s'), keys('e')],
  linear1: [calc('f'), keys('e')],
  second: [calc('r'), keys('e'), both(keys('1'), calc('g')), keys('e')],
  fields: [calc('w'), keys('e'), calc('v'), keys('e')],
  write: [carry('6', 170), carry('3', 170), aimThen('x^2 + 6x'), async h => { await h.key('?'); await h.type('(x+3)^2'); await h.wait(300); await h.key('Enter'); },
    async h => { await pick('1/(x^2 − 1)')(h); await h.key('?'); await h.type('?/(x-1)'); await h.key('ArrowRight'); await h.type('+?/(x+1)'); await h.wait(700); await h.key('Enter'); },
    async h => { await h.key('?'); await h.type('x e^x'); await h.wait(700); await h.key('Enter'); }],
  onpage: [aimThen('x^2 − 5x + 6'),
    async h => {
      await pick('x^2 − 5x + 6')(h);
      const s = await h.p.evaluate(() => { const a = window.algebrix, S = document.querySelector('#stage').getBoundingClientRect(), r = a.stage.box(a.sel); return { x: S.left + r.x + r.w / 2, y: S.top + r.y + r.h / 2 }; });
      const t = await h.p.locator('.tx-pages > .tx-page').first().boundingBox();
      await h.p.mouse.move(s.x, s.y); await h.p.mouse.down(); await h.p.mouse.move(t.x + t.width / 2, t.y + 220, { steps: 6 }); await h.wait(80); await h.p.mouse.up();
    }, tab('f'),
    async h => { const r = await h.p.locator('#tree .titem[data-id]').first().boundingBox(); await h.p.mouse.move(r.x + r.width / 2 + 60, r.y + 40); await h.p.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 }); }, keys('y'), keys('Alt+p')],
  under: [pick('x'), keys('Shift+ArrowRight', 'Shift+ArrowRight'), calc('i')],
  swap: [pick('x + 1'), async h => { await h.key('b'); await h.type('u'); await h.key('Enter'); }, calc('k'), calc('k'), keys('Escape', 'e')],
  back: [both(calc('b'), keys('Enter')), both(calc('b'), keys('Enter')), calc('o')],
  biggest: [calc('m'), keys('e'), calc('v'), keys('s')],
  oncurve: [keys('Shift+V'), async h => { for (let i = 0; i < 12 && !(await h.p.evaluate(() => window.algebrix.graph.here?.values.map(v => v[1]).join() === '3,4')); i++) await h.key('ArrowRight'); }, keys('t'), both(keys('1'), keys('Shift+V'), keys('Enter')), both(keys('Shift+V'), keys('ArrowRight', 'Enter'))],
  pdp: [both(calc('v'), keys('e')), calc('w'), keys('e'), both(keys('1'), calc('w'), later(keys('e'), 300)), both(keys('1'), calc('p'))],
  matrices: [keys('ArrowRight', 'ArrowRight', 'ArrowDown'), keys('0'), keys('Escape', 'e'), calc('d'), keys('e'), both(calc('v'), keys('e'))],
  sets: [keys('ArrowRight'), keys('Tab'), keys('Escape', 'e'), keys('e')],
  graph: [async h => { await h.key('Shift+Y'); await h.wait(300); await h.type('y = x + 4'); await h.key('Enter'); },
    async ({ p }) => { await p.locator('#graph-list .gl-row[data-id="slider a"] .gl-play').first().click(); },
    async h => { const at = (x, y) => h.p.evaluate(([x, y]) => { const F = window.algebrix.graph.graph.F, r = document.querySelector('.side canvas').getBoundingClientRect(); return [r.left + F.X(x), r.top + F.Y(y)]; }, [x, y]); await h.wait(700); const a = await at(4, -1), b = await at(4, 1); await h.p.mouse.move(...a); await h.p.mouse.down(); await h.p.mouse.move(...b, { steps: 6 }); await h.p.mouse.up(); }],
  series: [calc('k'), async h => { for (let i = 0; i < 4 && (await h.text()) !== '15/2'; i++) { await h.key('s'); await h.wait(250); } }, calc('r'), calc('t')],
};

export const tests = {};
for (const [id, plays] of Object.entries(PLAYS)) {
  tests[id] = async h => {
    await h.key('g'); await h.wait(150);
    // start with the key the menu shows for it
    const k = await h.p.evaluate(id => document.querySelector(`.tour-pick[data-id="${id}"] kbd`)?.textContent, id);
    if (!k) throw new Error(`no tour "${id}" in the menu`);
    await h.key(k);
    await h.until(s => s.tour === id, `tour ${id} to start`);
    for (let i = 0; i < plays.length; i++) {
      await h.until(s => s.tour === id && s.step === i + 1, `step ${i + 1}`);
      await h.wait(200);
      await plays[i](h);
      await h.until(s => s.tour !== id || s.step > i + 1, `step ${i + 1} of ${id} to be done`, 10000);
    }
    const done = await h.p.evaluate(() => localStorage.getItem('algebrix.tours') ?? '');
    h.assert(done.includes(`"${id}"`), `${id} should be marked finished`);
  };
}

tests['a tour is started with the mouse too'] = async h => {
  await h.key('g'); await h.wait(150);
  await h.p.locator('.tour-pick[data-id="under"]').click({ timeout: 3000 });
  await h.until(s => s.tour === 'under', 'it starts');
};
