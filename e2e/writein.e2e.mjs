// Writing a piece another way where it stands (?): typed into the line itself, checked as you go, a ?
// filled in, what is missing worked out, and on the whole line the next line by hand. Real keys, real focus.
import { dig } from './helpers.mjs';
const type = (p, s) => p.keyboard.type(s, { delay: 15 });
const note = p => p.evaluate(() => { const n = document.querySelector('#writein-note'); return n.hidden ? '' : n.textContent; });

/** what stands in the line in colour: in place of each ?, and after the end */
const found = p => p.evaluate(() => { const t = x => x.textContent.replace(/[\u200b\s]/g, ''); return { holes: [...document.querySelectorAll('#writein .mf-q')].map(t).join(' '), tail: [...document.querySelectorAll('#writein .mf-tail')].map(t).join('') }; });

export const tests = {
  async 'the part you know is enough: what is missing comes after it, and Enter puts in what you see'(h) {
    const { load, key, until, p, assert, wait } = h;
    const write = async (line, aim, text, tail, want, why) => {
      await load(line); if (aim) await dig(h, aim);
      await key('?'); await type(p, text); await wait(220);
      const got = await found(p);
      assert(got.tail === tail, `${why}: ${JSON.stringify(got)} for ${tail}`);
      await key('Enter'); await until(s => s.eq === want, `${why}, put in`);
    };
    await write('y = x^2 + 6x + 2', 'x^2 + 6x + 2', '(x+3)^2', '−7', 'y = (x + 3)^2 − 7', 'a square and what is left');
    await write('y = x^3 - 1', 'x^3 − 1', '(x-1)', 'x2+x+1', 'y = (x − 1)(x^2 + x + 1)', 'a factor and the other one');
    await write('int x e^x dx', '', 'x e^x', '−∫exdx', 'xe^x − ∫ e^x dx', 'by parts, by writing u v');
    await write('P V = n R T', '', 'V/T', '=nRP', 'V/T = nR/P', 'one side of a line');
    await write('x^2 + 6x + 2 = 0', '', '(x+?)^2', '=7', '(x + 3)^2 = 7', 'a ? and the other side at once');
    // a new letter alone may be the start of anything: 25 stays as it is under a d
    await load('x^2 + y^2 = 25'); await dig(h, '25'); await key('?'); await type(p, 'd'); await wait(700);
    { const got = await found(p); assert(!got.tail && !got.holes, `nothing is made up for it: ${JSON.stringify(got)}`); }
    await key('Escape');
  },

  async 'a value takes its sign with it, Tab makes what was found yours to type on, and ↓ goes through the usual forms'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('y = x^2 - 6x + 2');
    await dig(h, 'x^2 − 6x + 2');
    await key('?'); await type(p, '(x+?)^2'); await wait(220);
    assert((await found(p)).holes === '−3' && await p.evaluate(() => [...document.querySelectorAll('#writein .mq-binary-operator')].filter(x => x.offsetWidth && !x.closest('.mf-found, .mf-tail')).length) === 0, `x − 3, not x + −3: ${JSON.stringify(await found(p))}`);
    await key('Tab'); await wait(120);
    assert((await found(p)).tail === '', 'typed in now');
    await key('Backspace'); await type(p, '9+2'); await wait(120);
    assert((await found(p)).tail === '', `(x − 3)² − 9 + 2 is equal: ${JSON.stringify(await found(p))}`);
    await key('Enter');
    await until(s => s.eq === 'y = (x − 3)^2 − 9 + 2', 'typed on from it');
    await load('y = x^2 + 6x + 2');
    await dig(h, 'x^2 + 6x + 2');
    await key('?', 'ArrowDown'); await wait(200);
    assert(/3.*−7/.test((await found(p)).holes), `the first usual form, filled in: ${JSON.stringify(await found(p))}`);
    await key('ArrowUp'); await wait(100);
    assert((await found(p)).holes === '', '↑ back to what it was');
    await key('ArrowDown', 'Enter');
    await until(s => s.eq === 'y = (x + 3)^2 − 7', 'and Enter takes it');
  },

  async 'brackets stand round what is written only when it needs them'(h) {
    const { load, key, p, assert, wait } = h;
    const rounds = () => p.evaluate(() => window.algebrix.stage.layout.glyphs.filter(g => g.kind === 'paren' || /[()]/.test(g.text ?? '')).length);
    for (const [line, aim, text, want] of [['y = 3(x + 1)', 'x + 1', 'x', 0], ['y = 3(x + 1)', 'x + 1', '1+x', 2], ['y = 2x', 'x', 'x+1', 2], ['int e^(-(x^2+1)) dx', 'x^2 + 1', 'x^2', 0]]) {
      await load(line); await dig(h, aim);
      await key('?', 'Control+a'); await type(p, text); await wait(260);
      assert(await rounds() === want, `${line}, ${text} for ${aim}: ${await rounds()} brackets, not ${want}`);
      await key('Escape');
    }
  },

  async 'a new letter is found too, and named under the line'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('y = 1/(x^2 - 1)');
    await dig(h, '1/(x^2 − 1)');
    await key('?'); await type(p, 'A/(x-1)'); await key('ArrowRight'); await type(p, '+B/(x+1)'); await wait(700);
    assert(/A.*1.*2.*B.*1.*2/.test(await note(p)), `A and B: ${await note(p)}`);
    await key('Enter');
    await until(s => s.eq === 'y = (1/2)/(x − 1) − (1/2)/(x + 1)', 'put in for the letters');
  },

  async 'a piece is written another way where it stands, and each ? is filled in'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('y = x^2 + 6x');
    await dig(h, 'x^2 + 6x');
    await key('?');
    await type(p, '(x+?)^2-?');
    await wait(260);
    assert((await found(p)).holes === '3 9', `what the ? are stands in their place while you type: ${JSON.stringify(await found(p))}`);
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
    await key('?');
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
    await key('?');
    await type(p, 'x-7');
    await key('Enter');
    await wait(80);
    assert(/yours is/.test(await note(p)), `a value where they differ: ${await note(p)}`);
    await key('Backspace', 'Backspace', 'Backspace');
    await type(p, '(x-3)(x+3)');
    await key('Enter');
    await until(s => s.eq === '2(x − 3)(x + 3) = 10', 'put right in place');
    await dig(h, 'x − 3');
    await key('?');
    await type(p, 'x+7');
    await key('Escape');
    await until(s => s.eq === '2(x − 3)(x + 3) = 10' && s.aim === 'x − 3' && s.mode === 'solve', 'as it was');
  },

  async 'part of a sum, the inside of a power, and the whole line as the next line'(h) {
    const { load, key, until, p, assert, wait } = h;
    await load('x^2 + 6x + 2 = 0');
    await dig(h, 'x^2');
    await key('Control+ArrowRight', '?');
    await type(p, '(x+?)^2-?');
    await wait(260);
    await key('Enter');
    await until(s => s.eq === '(x + 3)^2 − 9 + 2 = 0', 'only the two terms');
    await load('e^(x^2 + 2x) = 7');
    await dig(h, 'x^2 + 2x');
    await key('?');
    await type(p, '(x+1)^2-1');
    await key('Enter');
    await until(s => s.eq === 'e^((x + 1)^2 − 1) = 7', 'up in the power');
    await load('2x + 6 = 10');
    await key('?');
    await type(p, 'x+3=6');
    await key('Enter');
    await wait(80);
    assert(/loses an answer/.test(await note(p)), `a line that says something else is held back: ${await note(p)}`);
    await key('Backspace', '5', 'Enter');
    await until(s => s.eq === 'x + 3 = 5', 'the next line');
  },
};
