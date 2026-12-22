// ∫∫ in C by keys: the region cut the other way with y, and in polar with p; the picture is there before you choose.
const C = async ({ key, wait }, k) => { await key('c'); await wait(250); await key(k); };
export const tests = {
  async 'e^(y²) has no antiderivative: y turns the order round, and then it goes through'(h) {
    const { p, key, type, until, wait, assert } = h;
    await key('i'); await type('int_0^1 int_x^1 e^(y^2) dy dx'); await key('Enter');
    await until(s => s.eq === '∫_{0}^{1} ∫_{x}^{1} e^(y^2) dy dx', 'typed');
    await key('c'); await wait(400);
    assert(await p.evaluate(() => !document.querySelector('#forms .lens').hidden && document.querySelector('#forms .lens canvas').width > 100), 'C shows the region');
    await key('y'); await until(s => s.eq === '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy', 'x first, then y');
    await C(h, 'i'); await until(s => s.eq.includes('[xe^(y^2)]') || s.eq.includes('[x e^(y^2)]'), 'the strip');
    await C(h, 'p'); await wait(200); await key('s'); await until(s => s.eq === '∫_{0}^{1} ye^(y^2) dy', 'the bounds in');
    for (let i = 0; i < 4 && (await until(() => true, '')).eq !== '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy'; i++) await key('u');
    await until(s => s.eq === '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy', 'u goes back through it');
    await key('u'); await until(s => s.eq === '∫_{0}^{1} ∫_{x}^{1} e^(y^2) dy dx', 'and to where it began');
    await key('e'); await until(s => s.eq === '(e − 1)/2', 'e takes the same way', 12000);
  },
  async 'a disc in polar: p, then the area rule by rule'(h) {
    const { load, until, key } = h;
    await load('int_{-1}^1 int_{-sqrt(1-x^2)}^{sqrt(1-x^2)} e^(-x^2-y^2) dy dx');
    await C(h, 'p'); await until(s => s.eq === '∫_{0}^{2π} ∫_{0}^{1} re^(−r^2) dr dθ', 'rings and wedges');
    await C(h, 'y'); await until(s => s.eq === '∫_{0}^{1} ∫_{0}^{2π} re^(−r^2) dθ dr', 'θ first');
    await key('u'); await key('e'); await until(s => s.eq === 'π(1 − e^(−1))', 'worked out', 12000);
  },
};
