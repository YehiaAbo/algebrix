// A piece in hand: dragged with the real mouse to where it goes. The line shows what it makes there
// while it is held, and letting go takes the step.
const at = (p, text) => p.evaluate(t => {
  const a = window.algebrix, S = document.querySelector('#stage').getBoundingClientRect(), hits = [];
  if (t === '=') { const g = a.stage.layout.glyphs.find(g => g.key === 'eq'); return { x: S.left + a.stage.ox + g.x + g.w / 2, y: S.top + a.stage.oy + g.y + g.h / 2 }; }
  const visit = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && v.k) visit(v); };
  visit(a.eq);
  const r = hits.length && a.stage.box(hits[0]);
  return r && { x: S.left + r.x + r.w / 2, y: S.top + r.y + r.h / 2, id: hits[0] };
}, text);
const shown = p => p.evaluate(() => window.toText(window.algebrix.shown));
/** press on it and take it there; the button stays down */
const take = async ({ p, until, wait }, piece, to) => {
  const from = await at(p, piece);
  await p.evaluate(id => window.algebrix.select(id), from.id);
  await until(s => s.aim === piece, `aimed at ${piece}`);
  const s = await at(p, piece), q = typeof to === 'string' ? await at(p, to) : { x: s.x + to[0], y: s.y + to[1] };
  await p.mouse.move(s.x, s.y);
  await p.mouse.down();
  await p.mouse.move(q.x, q.y, { steps: 6 });
  await wait(60);
};

export const tests = {
  async 'a term is dragged across the =, a like term onto its like, x under the d: shown while held, one step when let go'(h) {
    const { load, key, until, p, assert } = h;
    await load('2x + 3 = 7');
    await take(h, '3', [130, 0]);
    assert(await shown(p) === '2x = 7 − 3', `the line shows it: ${await shown(p)}`);
    await until(s => s.eq === '2x + 3 = 7', 'but nothing is done yet');
    await p.mouse.up();
    await until(s => s.eq === '2x = 7 − 3' && s.mode === 'solve', 'let go, it is a step');
    await key('u');
    await until(s => s.eq === '2x + 3 = 7', 'one undo');
    await load('2x + 5 + 3x = 10');
    await take(h, '3x', '2x');
    await p.mouse.up();
    await until(s => s.eq === '5x + 5 = 10' && s.aim === '5x', 'the two like terms are one');
    await load('int 2x cos(x^2) dx');
    await take(h, 'x', [260, 0]);
    await p.mouse.up();
    await until(s => /d\(x\^2\)$/.test(s.eq), 'x went under the d');
  },

  async 'Esc, or far off the line, and it is back where it was; the hand is gone and the keys work'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('2(x + 3) = 10');
    await take(h, '2', 'x + 3');
    assert(await shown(p) === '2x + 6 = 10', `over the bracket it goes through it: ${await shown(p)}`);
    await key('Escape');
    await p.mouse.up();
    await until(s => s.eq === '2(x + 3) = 10' && s.mode === 'solve', 'Esc puts it back');
    await take(h, '2', [150, 230]);
    await p.mouse.up();
    await until(s => s.eq === '2(x + 3) = 10' && s.mode === 'solve', 'far off the line it goes home');
    await wait(400);
    assert(await p.locator('.hand, .g.carried, .g.landing').count() === 0, 'nothing is left in the hand');
    await key('m');
    await until(s => s.eq === 'x + 3 = 10/2', 'the 2 is still aimed at, and m moves it');
  },

  async 'a matrix by hand: a number on the one below clears it, past the row the two change places, out in front of a determinant it is a factor'(h) {
    const { load, key, until, p, assert, wait } = h;
    const entry = (i, j) => p.evaluate(([i, j]) => { const a = window.algebrix, S = document.querySelector('#stage').getBoundingClientRect(); let M = null; const go = n => { if (!n || typeof n !== 'object' || M) return; if (n.k === 'mat') { M = n; return; } for (const v of Object.values(n)) Array.isArray(v) ? v.forEach(go) : go(v); }; go(a.eq); const id = M.rows[i].items[j].id, r = a.stage.box(id), R = a.stage.box(M.rows[i].id), B = a.stage.box(M.id); return { id, x: S.left + r.x + r.w / 2, y: S.top + R.y + R.h / 2, h: R.h, left: S.left + B.x }; }, [i, j]);
    const lift = async (i, j) => { const f = await entry(i, j); await p.evaluate(id => window.algebrix.select(id), f.id); await wait(60); await p.mouse.move(f.x, f.y); await p.mouse.down(); return f; };
    await load('[1 2 | 5; 3 4 | 6]');
    await lift(0, 0);
    let q = await entry(1, 0);
    // what is added flies down from the row it comes from, over the matrix (watched frame by frame: it is over in a moment)
    await p.evaluate(() => {
      const seen = window.flew = new Map(), look = () => {
        const S = document.querySelector('#stage').getBoundingClientRect(), all = window.algebrix.stage.box('eq');
        for (const g of document.querySelectorAll('.g.carry')) { const r = g.getBoundingClientRect(); seen.set(g, r.top - S.top > all.y - 70 && r.bottom - S.top < all.y + all.h + 40 && r.left - S.left > all.x - 40 && r.right - S.left < all.x + all.w + 40); }
        if (window.flew === seen) requestAnimationFrame(look);
      };
      look();
    });
    await p.mouse.move(q.x, q.y, { steps: 5 });
    await wait(300);
    const flying = await p.evaluate(() => { const all = [...window.flew.values()]; window.flew = null; return all; });
    assert(flying.length > 0 && flying.length <= 3 && flying.every(Boolean), `the row's numbers on their way, at the matrix: ${flying}`);
    assert(await shown(p) === '[1, 2 ¦ 5; 0, −2 ¦ −9]', `the row is cleared while it is held: ${await shown(p)}`);
    await p.mouse.up();
    await until(s => s.eq === '[1, 2 ¦ 5; 0, −2 ¦ −9]' && s.mode === 'solve', 'one step');
    await lift(1, 1);
    q = await entry(0, 1);
    await p.mouse.move(q.x, q.y - q.h * 0.6, { steps: 5 });
    await p.mouse.up();
    await until(s => s.eq === '[0, −2 ¦ −9; 1, 2 ¦ 5]', 'above the other row: they change places');
    await load('det([2 4; 1 5])');
    q = await lift(0, 0);
    await p.mouse.move(q.left - 60, q.y, { steps: 5 });
    await p.mouse.up();
    await until(s => s.eq === '2 det[1, 2; 1, 5]', 'the 2 is out in front');
  },

  async 'another equation is taken from the tree: onto its letter it goes in, onto the = the two are added and the letter is gone'(h) {
    const { load, key, until, p, wait } = h;
    const line = async to => {
      const r = await p.locator('#tree .titem[data-col="1"]').first().boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await p.mouse.down();
      const q = await at(p, to);
      await p.mouse.move(q.x, q.y, { steps: 6 });
      await wait(60);
      await p.mouse.up();
    };
    const two = async (a, b) => { await load(a); await key('n'); await p.keyboard.type(b); await key('Enter'); await p.waitForFunction(() => window.algebrix.slots.length === 2 && window.algebrix.cur === 1); await key('1'); await p.waitForFunction(() => window.algebrix.cur === 0); await wait(300); };
    await two('x^2 + y = 7', 'y = 3x + 1');
    await line('y');
    await until(s => s.eq === 'x^2 + 3x + 1 = 7' && s.aim === '3x + 1', 'what y is, where y was');
    await two('x + y = 7', '2x - y = 5');
    await line('=');
    await until(s => s.eq === '3x = 12', 'the two together');
  },

  async 'a piece, or a line of the tree, goes onto the page: it opens for it where you point, and shows it there until you let go'(h) {
    const { load, key, until, p, assert, wait } = h;
    const page = () => p.evaluate(() => window.algebrix.pagePort.page.doc.blocks.map(b => (b.k === 'p' ? b.runs.map(r => (r.t === 'math' ? `[${r.latex}]` : r.s)).join('') : `<${b.latex}>`)));
    const held = () => p.evaluate(() => document.querySelectorAll('.tx-held').length);
    /** where a word of the page is */
    const word = w => p.evaluate(w => { for (const e of document.querySelectorAll('.tx-page *')) for (const n of e.childNodes) if (n.nodeType === 3 && n.data.includes(w)) { const g = document.createRange(), i = n.data.indexOf(w); g.setStart(n, i); g.setEnd(n, i + w.length); const r = g.getBoundingClientRect(); return { l: r.left, r: r.right, y: r.top + r.height / 2 }; } }, w);
    const sheet = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height * 0.6);
    await wait(100);
    await p.keyboard.type('The area under the curve is what we want.');
    await key('Enter');
    await p.keyboard.type('It is not hard.');
    await key('Escape');
    const was = await page();
    await load('x^2 + 1 = y');
    await take(h, 'x^2 + 1', [30, -30]);
    // over the page: it leans in, and the words open for it
    let w = await word('curve');
    await p.mouse.move(w.r, w.y, { steps: 8 });
    await wait(700);
    w = await word('curve');
    await p.mouse.move(w.r + 1, w.y, { steps: 3 });
    await wait(80);
    assert(await held() === 1, 'the page shows it in the words');
    assert(JSON.stringify(await page()) === JSON.stringify(was), 'but nothing is written yet');
    await until(s => s.eq === 'x^2 + 1 = y' && s.mode === 'carry', 'and the line is as it was');
    await key('Escape');
    await until(s => s.mode === 'solve' && s.eq === 'x^2 + 1 = y', 'Esc: back to its place');
    assert(await held() === 0 && JSON.stringify(await page()) === JSON.stringify(was), 'and the page closes again');
    await p.mouse.up();
    await wait(900);
    await take(h, 'x^2 + 1', [30, -30]);
    w = await word('curve');
    await p.mouse.move(w.r, w.y, { steps: 8 });
    await wait(700);
    w = await word('curve');
    await p.mouse.move(w.r + 1, w.y, { steps: 3 });
    await p.mouse.up();
    let now = await page();
    assert(now[0] === 'The area under the curve [x^{2}+1] is what we want.', `in the sentence: ${now[0]}`);
    await until(s => s.eq === 'x^2 + 1 = y' && s.mode === 'solve', 'the stage keeps its line');
    await wait(1400);
    // the line you are on, from the tree, past the end of a paragraph: a line of its own
    const r = await p.locator('#tree .titem.here').boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    w = await word('want.');
    await p.mouse.move(w.r + 40, w.y, { steps: 8 });
    await wait(700);
    w = await word('want.');
    await p.mouse.move(w.r + 40, w.y, { steps: 3 });
    await p.mouse.up();
    now = await page();
    assert(now[1] === '<x^{2}+1=y>' && now[2] === 'It is not hard.', `between the two: ${JSON.stringify(now)}`);
    assert(await held() === 0, 'and it is ink');
  },
};
