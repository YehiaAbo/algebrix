// What every browser test gets: a fresh app (flash speed, no first-run tour, the graph shown under
// the page as it was before it went off by default) and small
// helpers to press keys, aim, read the state, and wait for something to become true.
export async function helpers(p, url) {
  // what an element says, with drawn maths read as the text it was drawn from (its data-text)
  await p.addInitScript(() => { window.said = el => { if (!el) return ''; const c = el.cloneNode(true); c.querySelectorAll('.mlabel').forEach(m => m.replaceWith(m.dataset.text ?? '')); return c.textContent; }; });
  await p.goto(url);
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('algebrix.toured', '1'); localStorage.setItem('algebrix.prefs', JSON.stringify({ speed: 'flash', muted: true, graphAt: 'right', layoutV: 2 })); });
  await p.reload();
  await p.waitForFunction(() => !!window.algebrix);

  const wait = ms => p.waitForTimeout(ms);
  const key = async (...keys) => { for (const k of keys) { await p.keyboard.press(k); await wait(60); } };
  /** hold a key (Tab, f) and press another while it is down */
  const hold = async (mod, k) => { await p.keyboard.down(mod); await key(k); await p.keyboard.up(mod); await wait(150); };
  const type = s => p.keyboard.type(s);
  const state = () => p.evaluate(() => {
    const a = window.algebrix, t = a.tour;
    return {
      eq: window.toText(a.eq), mode: a.mode, cur: a.cur, slots: a.slots.length,
      // the readout shows √ and ²; tests name pieces as typed text, kept beside it
      aim: (e => e ? (e.dataset.text || e.textContent) : null)(document.querySelector('#hints .what')),
      tour: t.active ? t.tour.id : null, step: t.i + 1,
    };
  });
  const text = async () => (await state()).eq;
  /** poll until check(state) is true, or fail with what the state was */
  const until = async (check, what, ms = 8000) => {
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < ms) { s = await state(); if (check(s)) return s; await wait(80); }
    throw new Error(`timed out waiting for ${what}; state: ${JSON.stringify(s)}`);
  };
  const expectEq = (want, ms) => until(s => s.eq === want, `"${want}"`, ms);
  const load = async src => { await p.evaluate(s => window.algebrix.loadFresh(s), src); await wait(150); };
  /** walk right until the bar says this piece is aimed */
  const aim = async target => {
    for (let i = 0; i < 30; i++) { if ((await state()).aim === target) return; await key('ArrowRight'); }
    throw new Error(`could not aim at ${target}; aim is ${(await state()).aim}`);
  };
  /** count refusals (the shake) from now on */
  const countRefusals = () => p.evaluate(() => { const a = window.algebrix; a.__refused = 0; const was = Object.getPrototypeOf(a).refuse; a.refuse = function (t) { a.__refused++; return was.call(this, t); }; });
  const refusals = () => p.evaluate(() => window.algebrix.__refused);
  /** what the graph's list says under its rows, once it says what is wanted */
  const graphSays = async want => {
    const now = () => p.evaluate(() => [...document.querySelectorAll('#graph-list .gl-fact')].map(e => e.textContent).filter(Boolean).join(' | '));
    let t = '';
    for (let i = 0; i < 60; i++) { t = await now(); if (typeof want === 'string' ? t.includes(want) : want.test(t)) return t; await wait(100); }
    throw new Error(`the graph should say ${want}; it says "${t}"`);
  };
  const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
  // a locator's box once it has stopped moving (the page lays out again when fonts arrive, which
  // takes longer on a slow machine): measure before clicking at a spot inside something
  const steady = async (loc, ms = 5000) => {
    const t0 = Date.now();
    let was = await loc.boundingBox();
    for (;;) {
      await wait(120);
      const now = await loc.boundingBox();
      if (now && was && ['x', 'y', 'width', 'height'].every(k => Math.abs(now[k] - was[k]) < 0.5)) return now;
      if (Date.now() - t0 > ms) throw new Error(`still moving after ${ms} ms: ${JSON.stringify(now)}`);
      was = now;
    }
  };
  return { p, wait, key, hold, type, state, text, until, expectEq, load, aim, countRefusals, refusals, graphSays, assert, steady };
}

/** aimed at the piece written so, however deep it is (the arrows have tests of their own; this
 *  picks it the way a click does). nth: the one after that many others like it */
export const dig = async ({ p, until }, target, nth = 0) => {
  await p.evaluate(([t, nth]) => {
    const a = window.algebrix, hits = [];
    const visit = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && v.k) visit(v); };
    visit(a.eq);
    a.select(hits[nth] ?? null);
  }, [target, nth]);
  await until(s => s.aim === target, `aimed at ${target}`);
};
