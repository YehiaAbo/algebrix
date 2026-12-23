// The building sound of the brick video games: not a brick in a room (that is Bricks, ./bricks.ts) but a run of small,
// very dry plastic clicks, four handfuls of them that follow each other without a gap for as long as something is being
// built. No room around it, no note in it, and nothing after it: when the building stops, so does the sound (user,
// 2026-12-23: "I wanted the actual building sound, make it more accurate, not that end part").
//
// Every click is made from scratch: a few pitches that swell and die, the hiss of two faces meeting and the stir of the
// pieces around it. How much of each is in ./buildclicks.ts.
//
// Pure functions from a sample rate to samples, like ./bricks.ts, so they render once and test without a browser.
import { finish, rng } from './bricks';
import { Click, RUN } from './buildclicks';

export { RUN };

const buffer = (sr: number, seconds: number) => new Float32Array(Math.ceil(sr * seconds));
/** a normal random number, for noise that is noise */
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(r() * 0.9999 + 1e-5)) * Math.cos(6.283 * r());

/** second-order filters, one after the other: each turns a sample into a sample */
type Filter = (x: number) => number;
function biquad(sr: number, hz: number, q: number, high: boolean): Filter {
  const w = (2 * Math.PI * hz) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al, b1 = (high ? -(1 + c) : 1 - c) / a0, b0 = Math.abs(b1) / 2, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

/** one click, its start at `at` seconds. pitch and slow 1 are as measured; no two come out quite the same, as no two bricks do */
function hit(out: Float32Array, sr: number, c: Click, at: number, gain: number, r: () => number, pitch = 1, slow = 1) {
  const start = Math.round(at * sr), up = (c.up * slow) / 1000, room = out.length - start;
  const swell = (t: number, tau: number) => (t < up ? Math.sin((Math.PI / 2) * (t / up)) ** 2 : Math.exp(-(t - up) / tau));
  const lasts = (tau: number) => Math.min(room, Math.ceil((up + 7 * tau) * sr));
  for (const [hz, loud, ms] of c.rings) {
    const w = (2 * Math.PI * hz * pitch * (0.994 + 0.012 * r())) / sr, tau = (ms * slow) / 1000, phase = 6.283 * r(), amp = gain * loud * (0.92 + 0.16 * r());
    if (w > 2.8) continue;
    for (let i = 0, n = lasts(tau); i < n; i++) out[start + i] += amp * swell(i / sr, tau) * Math.sin(w * i + phase);
  }
  let was = 0;
  const hiss = (c.hiss[1] * slow) / 1000, stir = (c.stir[1] * slow) / 1000, low = biquad(sr, 5200 * pitch, 0.707, false), high = biquad(sr, 1500 * pitch, 0.707, true);
  for (let i = 0, n = lasts(hiss); i < n; i++) { const x = normal(r); out[start + i] += 0.5 * gain * c.hiss[0] * swell(i / sr, hiss) * (x - was); was = x; }
  for (let i = 0, n = lasts(stir); i < n; i++) out[start + i] += gain * c.stir[0] * swell(i / sr, stir) * low(high(normal(r)));
}

/** a handful of the run, from `at` seconds on */
const play = (out: Float32Array, sr: number, step: number, at: number, r: () => number, gain = 1, pitch = 1) => {
  for (const c of RUN[step % RUN.length].clicks) hit(out, sr, c, at + (c.at / 1000) * (0.985 + 0.03 * r()), gain, r, pitch);
};

/** the game's sound has nothing above 11 kHz, which is half of why it is a click and not a tick: taken off (two second-order
 *  low passes in a row, a Butterworth of the fourth), and as loud as it should be */
function done(out: Float32Array, sr: number, peak: number) {
  const a = biquad(sr, 10800, 0.5412, false), b = biquad(sr, 10800, 1.3066, false);
  for (let i = 0; i < out.length; i++) out[i] = b(a(out[i]));
  return finish(out, peak);
}

/* ---------- the sounds ---------- */

/** the firm click, the soft one, and the one for a knock */
const FIRM = RUN[1].clicks[0], SOFT = RUN[3].clicks[6], DULL = RUN[2].clicks[0];

/** one handful, the unit of all building: played one after the other they are the run */
export const handful = (seed: number, step: number) => (sr: number) => {
  const out = buffer(sr, RUN[step % RUN.length].next / 1000 + 0.05);
  play(out, sr, step, 0.0005, rng(seed));
  return done(out, sr, 0.92);
};

/** a line typed in and taken (half the run), or solved (all of it): built, and quiet */
export const built = (seed: number, handfuls: number) => (sr: number) => {
  const r = rng(seed), steps = RUN.slice(0, handfuls), out = buffer(sr, steps.reduce((t, s) => t + s.next, 0) / 1000 + 0.1);
  let t = 0.0005;
  steps.forEach(({ next }, k) => { play(out, sr, k, t, r); t += next / 1000; });
  hit(out, sr, FIRM, t, 1.05, r);
  return done(out, sr, 0.94);
};

/** taken back: a handful let go, lower and softer */
export const pop = (seed: number) => (sr: number) => {
  const out = buffer(sr, 0.2);
  play(out, sr, 3, 0.0005, rng(seed), 1, 0.82);
  return done(out, sr, 0.78);
};

/** it doesn't go on: two dull knocks, the studs not catching */
export const nope = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.22);
  for (const [at, gain] of [[0.0005, 1], [0.078, 0.75]] as const) hit(out, sr, DULL, at, gain, r, 0.36, 2.4);
  return done(out, sr, 0.7);
};

/** aiming: one soft click, higher for a smaller (deeper) piece */
export const tick = (seed: number, depth: number) => (sr: number) => {
  const out = buffer(sr, 0.05);
  hit(out, sr, SOFT, 0.0005, 1, rng(seed), 0.92 + 0.055 * Math.min(depth, 8));
  return done(out, sr, 0.4);
};

/** the letters coming up: a few pieces picked over */
export const patter = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.17);
  [SOFT, RUN[0].clicks[2], SOFT, RUN[3].clicks[4], RUN[0].clicks[4]].forEach((c, k) => hit(out, sr, c, 0.0005 + k * 0.021 + 0.005 * r(), 1, r));
  return done(out, sr, 0.35);
};
