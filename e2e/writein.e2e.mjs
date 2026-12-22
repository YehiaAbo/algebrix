// Writing a piece another way where it stands (Shift + I): typed into the line itself, checked as you
// go, a ? filled in, and on the whole line the next line by hand. Real keys, real focus.
const dig = async ({ p, until }, target) => {
  await p.evaluate(t => {
    const a = window.algebrix, hits = [];
    const visit = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && v.k) visit(v); };
    visit(a.eq);
    a.select(hits[0] ?? null);
  }, target);
  await until(s => s.aim === target, `aimed at ${target}`);
};
const type = (p, s) => p.keyboard.type(s, { delay: 15 });
const note = p => p.evaluate(() => { const n = document.querySelector('#writein-note'); return n.hidden ? '' : n.textContent; });

export const tests = {
  async 'a piece is written another way where it stands, and each ? is filled in'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('y = x^2 + 6x');
    await dig(h, 'x^2 + 6x');
    await key('I');
    await type(p, '(x+?)^2-?');
    await wait(260);
    assert(/3.*9/.test(await note(p)), `what the ? are is said while you type: ${await note(p)}`);
    await key('Enter');
    await until(s => s.eq === 'y = (x + 3)^2 − 9' && s.aim === '(x + 3)^2 − 9', 'it lands, still aimed at');
    await key('u');
    await until(s => s.eq === 'y = x^2 + 6x', 'one undo');
  },

  async 'the letters stay where they were typed: same line, same size, no gap'(h) {
    const { load, key, p, assert, wait } = h;
    await load('y = x^2 + 6x + 1');
    await dig(h, 'x^2 + 6x + 1');
    const at = await p.evaluate(() => { const a = window.algebrix; return { base: a.stage.baseline, x: a.stage.box(a.sel).x }; });
    await key('I');
    await type(p, '(x+?)^2-?');
    await wait(400);
    const got = await p.evaluate(() => {
      const top = document.querySelector('#stage').getBoundingClientRect(), hole = window.algebrix.stage.hole(), f = document.querySelector('#writein .mq-root-block').getBoundingClientRect(), b = document.querySelector('#writein .base').getBoundingClientRect();
      return { base: window.algebrix.stage.baseline, hole: hole.x, field: f.left - top.left, line: b.top - top.top, size: hole.s, font: parseFloat(getComputedStyle(document.querySelector('#writein-field')).fontSize), wide: f.width, room: hole.w };
    });
    assert(Math.abs(got.base - at.base) < 1.5, `the line stays at its height: ${got.base} for ${at.base}`);
    assert(Math.abs(got.hole - at.x) < 2, `and the piece starts where it did: ${got.hole} for ${at.x}`);
    assert(Math.abs(got.field - got.hole) < 1 && Math.abs(got.line - got.base) < 1.5, `the field is on the line: ${JSON.stringify(got)}`);
    assert(Math.abs(got.size - got.font) < 0.1 && Math.abs(got.wide - got.room) < 1.5, `at its size, in the room made for it: ${JSON.stringify(got)}`);
    await key('Escape');
  },

  async 'what is not equal stays open and says where it parts; Esc puts it back'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('2(x^2 - 9) = 10');
    await dig(h, 'x^2 − 9');
    await key('I');
    await type(p, '(x-3)^2');
    await key('Enter');
    await wait(80);
    assert(/yours is/.test(await note(p)), `a value where they differ: ${await note(p)}`);
    await key('Backspace', 'Backspace');
    await type(p, '(x+3)');
    await key('Enter');
    await until(s => s.eq === '2(x − 3)(x + 3) = 10', 'put right in place');
    await dig(h, 'x − 3');
    await key('I');
    await type(p, 'x+7');
    await key('Escape');
    await until(s => s.eq === '2(x − 3)(x + 3) = 10' && s.aim === 'x − 3' && s.mode === 'solve', 'as it was');
  },

  async 'part of a sum, the inside of a power, and the whole line as the next line'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('x^2 + 6x + 2 = 0');
    await dig(h, 'x^2');
    await key('Control+ArrowRight', 'I');
    await type(p, '(x+?)^2-?');
    await wait(260);
    await key('Enter');
    await until(s => s.eq === '(x + 3)^2 − 9 + 2 = 0', 'only the two terms');
    await load('e^(x^2 + 2x) = 7');
    await dig(h, 'x^2 + 2x');
    await key('I');
    await type(p, '(x+1)^2-1');
    await key('Enter');
    await until(s => s.eq === 'e^((x + 1)^2 − 1) = 7', 'up in the power');
    await load('2x + 6 = 10');
    await key('I');
    await type(p, 'x+3=6');
    await key('Enter');
    await wait(80);
    assert(/loses an answer/.test(await note(p)), `a line that says something else is held back: ${await note(p)}`);
    await key('Backspace', '5', 'Enter');
    await until(s => s.eq === 'x + 3 = 5', 'the next line');
  },
};
