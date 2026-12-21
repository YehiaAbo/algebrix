// Matrices by hand: typed as [1 2; 3 4], walked like a grid, row operations by the same keys that work
// on both sides of an equation, e reads the answer off, and the graph shows the lines turning.
const poll = async (p, f, what, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return; await p.waitForTimeout(60); } throw new Error('timed out waiting for ' + what); };
const said = p => p.evaluate(() => window.algebrix.message?.text ?? '');
const beside = p => p.evaluate(() => window.said(document.getElementById('rowtags')));

export const tests = {
  async 'typed in the box: space is the next entry, ; the next row, | the bar, Enter puts it on the stage'({ p, key, type, until }) {
    await key('i');
    await p.keyboard.press('Control+a');
    await type('[1 2 | 5; 3 4 | 6]');
    await key('Enter');
    await until(s => s.eq === '[1, 2 ¦ 5; 3, 4 ¦ 6]', 'the matrix on the stage');
  },

  async 'arrows walk the grid; 0 clears an entry, and the row says what was done to it'({ p, load, key, until, assert }) {
    await load('[1 2 | 5; 3 4 | 6]');
    await key('ArrowDown', 'ArrowDown');
    await until(s => s.aim === '1', 'the first entry');
    await key('ArrowDown');
    await until(s => s.aim === '3', 'the entry under it');
    await key('0');
    await until(s => s.eq === '[1, 2 ¦ 5; 0, −2 ¦ −9]', 'a 0 under the 1');
    assert(/R/.test(await beside(p)), `the operation is written beside its row: ${await beside(p)}`);
    await key('ArrowRight');
    await until(s => s.aim === '−2', 'one to the right');
    await key('/', 'Enter');
    await until(s => s.eq === '[1, 2 ¦ 5; 0, 1 ¦ 9/2]', 'the row divided by what is aimed');
    await key('u', 'u');
    await until(s => s.eq === '[1, 2 ¦ 5; 3, 4 ¦ 6]', 'two undos go back');
  },

  async 'Shift ↓ swaps rows and the aim rides along; + adds a multiple typed as 2R1'({ load, key, type, until }) {
    await load('[0 1 | 2; 1 1 | 3]');
    await key('ArrowDown', 'ArrowDown', 'Shift+ArrowDown');
    await until(s => s.eq === '[1, 1 ¦ 3; 0, 1 ¦ 2]' && s.aim === '0', 'the rows changed places, still on the 0');
    await key('=');
    await until(s => s.mode === 'op', 'the box for what to add');
    await type('2R1');
    await key('Enter');
    await until(s => s.eq === '[1, 1 ¦ 3; 2, 3 ¦ 8]', 'twice the first row was added');
  },

  async 'e solves a system in matrix form, one row operation at a time'({ load, key, until }) {
    await load('[2 1 -1; -3 -1 2; -2 1 2]*[x; y; z] = [8; -11; -3]');
    await key('e');
    await until(s => /[xyz]/.test(s.eq) && /2; 3; −1|2, 3, −1/.test(s.eq), 'x, y, z = 2, 3, −1', 20000);
  },

  async 'e says there is no solution, and finds a determinant and an inverse'({ p, load, key, until }) {
    await load('[1 2 | 5; 2 4 | 6]');
    await key('e');
    await poll(p, async () => /no solution/i.test(await said(p) + await p.evaluate(() => document.getElementById('answer').textContent)), 'no solution');
    await load('det([2 1; 7 4])');
    await key('e');
    await until(s => s.eq === '1', 'the determinant', 12000);
    await load('[2 1; 7 4]^(-1)');
    await key('e');
    await until(s => s.eq === '[4, −1; −7, 2]', 'the inverse', 20000);
  },

  async 'C has the matrix techniques, with previews, and r reduces'({ p, load, key, until, assert }) {
    await load('[1 2 | 5; 3 4 | 6]');
    await p.keyboard.down('c');
    await p.waitForTimeout(250);
    const words = await p.evaluate(() => window.said(document.getElementById('forms')));
    await p.keyboard.up('c');
    assert(/reduce/i.test(words) && /rank/i.test(words), `the menu shows them: ${words.slice(0, 200)}`);
    await key('Escape');
    await p.keyboard.down('c'); await p.waitForTimeout(150); await p.keyboard.press('r'); await p.keyboard.up('c');
    await until(s => s.eq === '[1, 0 ¦ −4; 0, 1 ¦ 9/2]', 'reduced', 12000);
  },

  async 'the graph draws the rows as lines and says where they meet'({ p, load, until }) {
    await load('[1 2 | 5; 3 4 | 6]');
    await poll(p, () => p.evaluate(() => /meet at \(.4, 4\.5\)/.test(document.body.textContent)), 'the caption under the graph');
    await load('[2 1; 1 2]');
    await poll(p, () => p.evaluate(() => /det\| = 3/.test(document.body.textContent)), 'the area for a 2×2');
    await until(s => s.eq === '[2, 1; 1, 2]', 'nothing changed on the stage');
  },
};
