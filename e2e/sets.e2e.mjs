// Sets by hand: typed with cup, cap and setminus; aiming shades the piece in the Venn diagram; Tab has the
// laws that fit; e proves an identity by named laws, or says when a line is true.
const poll = async (p, f, what, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return; await p.waitForTimeout(60); } throw new Error('timed out waiting for ' + what); };
const said = p => p.evaluate(() => window.algebrix.message?.text ?? '');
/** how many regions of the diagram are shaded */
const shaded = p => p.evaluate(() => { let n = window.algebrix.graph.graph.scene?.venn?.shade ?? 0, k = 0; for (; n; n >>= 1) k += n & 1; return k; });

export const tests = {
  async 'typed as words, a set identity becomes a proof, and e proves it by De Morgan'({ p, key, type, until }) {
    await key('i');
    await p.keyboard.press('Control+a');
    await type('(A cup B)^c');
    await key('ArrowRight');
    await type('=A^c');
    await key('ArrowRight');
    await type('cap B^c');
    await key('Enter');
    await until(s => s.eq === '(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ', 'the identity on the stage');
    await poll(p, async () => /True for every choice/.test(await said(p)), 'it says it is always true');
    await key('e');
    await until(s => s.eq === 'Aᶜ ∩ Bᶜ = Aᶜ ∩ Bᶜ', 'both sides the same');
    await poll(p, async () => /Proved/.test(await said(p)), 'proved');
  },

  async 'the aim shades its piece in the diagram, and Tab x distributes'({ p, load, key, hold, until, graphSays }) {
    await load('A cap (B cup C)');
    await poll(p, async () => await shaded(p) === 3, 'the whole set shaded');
    await key('ArrowDown', 'ArrowDown', 'ArrowRight');
    await until(s => s.aim === 'B ∪ C', 'the union aimed');
    await graphSays('shaded: B ∪ C');
    await poll(p, async () => await shaded(p) === 6, 'the piece shaded');
    await key('ArrowUp');
    await hold('Tab', 'x');
    await until(s => s.eq === '(A ∩ B) ∪ (A ∩ C)', 'distributed');
    await hold('Tab', 'f');
    await until(s => s.eq === 'A ∩ (B ∪ C)', 'taken out again');
  },

  async 'a line that is not always true says where it fails, and e says when it holds'({ p, load, key, until, assert, graphSays }) {
    await load('A cup B = A');
    await graphSays('true unless there is an element in B but not in A');
    await key('e');
    await until(s => s.eq === 'B ∖ A = ∅', 'what must be empty');
    await poll(p, async () => /everything in B is in A/.test(await said(p)), 'in words');
    await load('A \\ B = B \\ A');
    await key('e');
    await until(s => s.eq === 'A = B', 'the same set');
    assert(!/Solved/.test(await said(p)), `not called solved: ${await said(p)}`);
  },

  async 's tidies, lists are worked out, and |A ∪ B| opens into inclusion and exclusion'({ load, key, hold, until }) {
    await load('A cup (A cap B) cup {}');
    await key('s');
    await until(s => s.eq === 'A', 'absorbed');
    await load('{1, 2, 3} cap {2, 3, 4}');
    await key('s');
    await until(s => s.eq === '{2, 3}', 'the shared elements');
    await load('N = |A cup B|');
    await key('ArrowDown', 'ArrowRight');
    await until(s => s.aim === '|A ∪ B|', 'the count aimed');
    await hold('Tab', 'x');
    await until(s => s.eq === 'N = |A| + |B| − |A ∩ B|', 'inclusion and exclusion');
  },

  async 'a line loaded while a proof is still playing is left alone'({ load, key, wait, text, assert }) {
    await load('(A cap B) cup (A cap B^c) cup (A^c cap B)');
    await key('e');
    await load('x + 1 = 3');
    await wait(1800);
    assert(await text() === 'x + 1 = 3', `the new line is untouched: ${await text()}`);
  },
};
