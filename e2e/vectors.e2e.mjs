// Vectors by keys: a path and what C makes of it, two arrows, s and d on a whole line, why some don't fit, and an
// arrow dragged in the graph.
const C = async ({ p, key, wait }, k) => { await key('c'); await wait(200); await key(k); };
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
    await key('s'); assert(/hold C/.test(await said(p)), `s says what is left is calculus: ${await said(p)}`);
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
};
