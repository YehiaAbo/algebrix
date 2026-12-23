// The building sound of the brick video games: not a brick in a room (that is Bricks, ./bricks.ts) but a run of
// small, very dry plastic clicks, a loud one every 65 to 140 ms with a lighter one just behind it ("t-chk"), then one
// firm click as the model comes together. No room around it, no note in it: a click swells for about a millisecond and is gone
// after five. A finished model bursts into clicks with a puff of air and a low thump, and a sparkle runs up a scale.
//
// Made from scratch from what a recording of it measures as (user, 2026-12-23: "the lego building sound … I remember you
// did it but it quite wasnt the same"): for each click, the pitches it rings at, how strong each is and how fast it
// dies, and how much hiss comes with it; for the run, when each comes and how loud. No recording is in here.
//
// Pure functions from a sample rate to samples, like ./bricks.ts, so they render once and test without a browser.
import { finish, rng } from './bricks';

/** one kind of click: how long it swells (ms), the hiss in it, and what it rings at: [Hz, how strong, ms to die to 1/e] */
interface Click { rise: number; hiss: number; modes: [number, number, number][] }
const CLICKS: Record<string, Click> = {
  a: { rise: 1.13, hiss: 0.06, modes: [[2468, 0.11, 2.5], [3500, 0.26, 0.6], [4060, 0.74, 1.9], [6420, 0.32, 0.6], [8520, 0.38, 0.6]] },
  b: { rise: 1.22, hiss: 0.22, modes: [[2400, 0.15, 0.6], [2680, 0.2, 0.6], [3240, 0.21, 2.6], [3880, 0.68, 0.7], [4460, 0.39, 0.6]] },
  c: { rise: 1.13, hiss: 0.11, modes: [[2821, 0.74, 0.6], [3112, 0.73, 0.8], [3343, 0.51, 0.8], [3865, 0.14, 0.7]] },
  d: { rise: 0.6, hiss: 0.25, modes: [[2487, 0.31, 0.6], [3478, 0.49, 0.7], [3644, 0.95, 0.7], [3828, 0.78, 0.7]] },
  e: { rise: 1.19, hiss: 0.07, modes: [[2200, 0.28, 5.2], [2542, 0.81, 1.2], [2950, 0.19, 1.8], [4280, 0.22, 2.8], [4430, 0.37, 0.6], [5124, 0.16, 0.6], [9100, 0.15, 0.6]] },
  f: { rise: 0.5, hiss: 0.05, modes: [[2210, 0.89, 2.1], [3327, 0.21, 0.6], [3914, 0.36, 0.6], [4300, 0.31, 2], [5600, 0.36, 0.6], [9080, 0.25, 0.6]] },
  g: { rise: 0.5, hiss: 0.09, modes: [[2030, 0.57, 1.3], [2925, 0.35, 0.8], [3895, 0.42, 0.6], [4590, 0.71, 0.6], [8900, 0.23, 0.6]] },
  h: { rise: 1.37, hiss: 0.06, modes: [[2460, 0.12, 4.9], [2584, 0.55, 2.1], [2891, 0.43, 2.7], [4320, 0.33, 0.9], [5752, 0.29, 1.1]] },
  i: { rise: 1.13, hiss: 0.09, modes: [[2379, 0.28, 0.9], [2848, 0.16, 5.8], [3262, 1.21, 0.6]] },
  j: { rise: 1.18, hiss: 0.04, modes: [[2390, 0.13, 6], [2750, 0.87, 0.7], [3290, 0.22, 2.5], [4480, 0.48, 0.6]] },
  /** the firm one, as a piece goes home */
  k: { rise: 1.37, hiss: 0.05, modes: [[2480, 0.47, 1.6], [2700, 0.53, 2], [3788, 0.47, 0.6], [4030, 0.18, 0.6], [7930, 0.14, 0.6]] },
  /** a soft one, in between */
  s: { rise: 1.18, hiss: 0.02, modes: [[2270, 0.07, 1.5], [2440, 0.48, 1.7], [2610, 0.11, 0.8], [2780, 0.26, 0.8], [4190, 0.14, 0.7]] },
};
type Hit = [kind: string, ms: number, loud: number];
/** the run, a handful of clicks at a time, and how long until the next handful (ms) */
export const RUN: { hits: Hit[]; next: number }[] = [
  { hits: [['a', 0, 0.95], ['b', 13, 0.6], ['c', 50, 0.45], ['d', 64, 0.22]], next: 138 },
  { hits: [['e', 0, 1], ['g', 52, 0.18], ['g', 66, 0.26]], next: 132 },
  { hits: [['f', 0, 0.92], ['c', 20, 0.6], ['d', 27, 0.3], ['g', 65, 0.2]], next: 102 },
  { hits: [['h', 0, 0.95], ['b', 9, 0.3], ['d', 16, 0.25], ['s', 24, 0.2]], next: 66 },
  { hits: [['i', 0, 0.65], ['j', 12, 0.65], ['s', 109, 0.05], ['s', 133, 0.12]], next: 180 },
];
/** how much of a stir a click leaves behind it */
const STIR = 0.3;
/** a piece going home: the firm click, and its other side a moment later */
const HOME: Hit[] = [['k', 0, 1], ['h', 8, 0.35]];

const buffer = (sr: number, seconds: number) => new Float32Array(Math.ceil(sr * seconds));

/** one click at `at` seconds; pitch 1 is as measured. No two are quite the same, as no two bricks are */
function hit(out: Float32Array, sr: number, kind: string, at: number, gain: number, r: () => number, pitch = 1, slow = 1) {
  const { rise, hiss, modes } = CLICKS[kind], up = (rise * slow * (0.92 + 0.16 * r())) / 1000, start = Math.round(at * sr);
  const swell = (t: number, tau: number) => (t < up ? Math.sin((Math.PI / 2) * (t / up)) ** 2 : Math.exp(-(t - up) / tau));
  for (const [hz, a, ms] of modes) {
    const w = 2 * Math.PI * hz * pitch * (0.992 + 0.016 * r()), tau = (ms * slow) / 1000, phase = r() * 6.283, amp = gain * a * (0.88 + 0.24 * r());
    if (w / 6.283 > sr * 0.45) continue;
    for (let i = 0, n = Math.min(out.length - start, Math.ceil((up + 7 * tau) * sr)); i < n; i++) out[start + i] += amp * swell(i / sr, tau) * Math.sin((w * i) / sr + phase);
  }
  // the hiss of the two faces meeting: noise with the low end taken off
  let was = 0;
  for (let i = 0, n = Math.min(out.length - start, Math.ceil((up + 0.004) * sr)); i < n; i++) { const x = r() * 2 - 1; out[start + i] += gain * hiss * swell(i / sr, 0.0009) * (x - was); was = x; }
}
const play = (out: Float32Array, sr: number, hits: Hit[], at: number, r: () => number, gain = 1, pitch = 1) => {
  for (const [kind, ms, loud] of hits) hit(out, sr, kind, at + (ms / 1000) * (0.97 + 0.06 * r()), gain * loud, r, pitch);
  // the pieces around it stir a little after a loud one, and one or two of them click
  const most = Math.max(...hits.map(h => h[2])) * gain;
  for (let t = 0.02 + 0.02 * r(); t < 0.12; t += 0.02 + 0.035 * r()) hit(out, sr, r() < 0.5 ? 's' : 'g', at + t, most * (0.04 + 0.09 * r()), r, pitch * (0.92 + 0.2 * r()));
  rustle(out, sr, at, 0.07, 1500, 5200, t => STIR * most * Math.min(1, t / 0.002) * Math.exp(-t / 0.017), r);
};

/** noise between two pitches, as loud as `level` says from its start on: the air and the crowd of small pieces */
function rustle(out: Float32Array, sr: number, at: number, seconds: number, lo: number, hi: number, level: (t: number) => number, r: () => number) {
  const start = Math.round(at * sr), up = 1 - Math.exp((-2 * Math.PI * hi) / sr), down = 1 - Math.exp((-2 * Math.PI * lo) / sr);
  let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0, n = Math.min(out.length - start, Math.round(seconds * sr)); i < n; i++) {
    a += up * (r() * 2 - 1 - a); b += up * (a - b); c += down * (b - c); d += down * (b - c - d);
    out[start + i] += level(i / sr) * (b - c - d);
  }
}

/** a low knock or hum */
function low(out: Float32Array, sr: number, at: number, hz: number, gain: number, rise: number, decay: number) {
  const start = Math.round(at * sr), w = (2 * Math.PI * hz) / sr;
  for (let i = 0, n = Math.min(out.length - start, Math.ceil((rise + decay * 6) * sr)); i < n; i++) { const t = i / sr; out[start + i] += gain * (t < rise ? t / rise : Math.exp(-(t - rise) / decay)) * Math.sin(w * i); }
}

/** the game's sound has nothing above 11 kHz, which is half of why it is a click and not a tick: taken off (two
 *  second-order low passes in a row, a Butterworth of the fourth), and as loud as it should be */
function done(out: Float32Array, sr: number, peak: number) {
  const w = (2 * Math.PI * 10800) / sr;
  for (const q of [0.5412, 1.3066]) {
    const al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al, b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < out.length; i++) { const x = out[i], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y; }
  }
  return finish(out, peak);
}

/* ---------- the sounds ---------- */

/** a move while you go fast: the next handful of the run, so quick moves are the run itself */
export const handful = (seed: number, step: number, pitch = 1) => (sr: number) => {
  const out = buffer(sr, 0.17), { hits } = RUN[step % RUN.length];
  play(out, sr, hits, 0.0005, rng(seed), 1, pitch);
  return done(out, sr, 0.9 * Math.min(1, hits[0][2] + 0.1));
};

/** a move on its own: a handful as the pieces lift, a lighter one on the way, and home */
export const snap = (seed: number, step: number, pitch = 1) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.3), here = RUN[step % RUN.length], after = RUN[(step + 1) % RUN.length];
  play(out, sr, here.hits, 0.0005, r, 0.85, pitch);
  play(out, sr, after.hits.slice(0, 2), 0.098, r, 0.6, pitch);
  play(out, sr, HOME, 0.182, r, 1, pitch);
  return done(out, sr, 0.92);
};

/** a line typed in and taken: a quick run of it, and home */
export const assemble = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.56);
  let t = 0.0005;
  RUN.slice(0, 4).forEach(({ hits, next }, k) => { play(out, sr, hits, t, r, 0.7 + 0.07 * k); t += (next / 1000) * (0.95 - 0.08 * k); });
  play(out, sr, HOME, t + 0.02, r, 1.1);
  return done(out, sr, 0.94);
};

/** taken back: the piece lets go, and what it held clicks off after it, lower and softer */
export const pop = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.2);
  play(out, sr, [['f', 0, 0.35], ['k', 9, 0.9], ['i', 52, 0.45], ['c', 88, 0.28], ['s', 124, 0.3]], 0.0005, r, 1, 0.84);
  return done(out, sr, 0.78);
};

/** it doesn't go on: two dull knocks, the studs not catching */
export const nope = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.22);
  for (const [at, gain] of [[0.0005, 1], [0.078, 0.75]] as const) {
    hit(out, sr, 'k', at, gain, r, 0.36, 2.4);
    hit(out, sr, 'c', at + 0.004, 0.3 * gain, r, 0.5, 1.8);
    low(out, sr, at, 168, 0.4 * gain, 0.002, 0.016);
  }
  return done(out, sr, 0.7);
};

/** aiming: one soft click, higher for a smaller (deeper) piece */
export const tick = (seed: number, depth: number) => (sr: number) => {
  const out = buffer(sr, 0.03);
  hit(out, sr, 's', 0.0005, 1, rng(seed), 0.92 + 0.055 * Math.min(depth, 8));
  return done(out, sr, 0.4);
};

/** the letters coming up: a few pieces picked over */
export const patter = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 0.15);
  (['s', 'd', 's', 'g', 'c'] as const).forEach((kind, k) => hit(out, sr, kind, 0.0005 + k * 0.021 + 0.005 * r(), 0.4 + 0.12 * k, r));
  return done(out, sr, 0.35);
};

/** the sparkle's notes: up a major scale and past it, each a few hundredths of a second (Hz, how loud) */
export const SPARKLE: [number, number][] = [[4544, 0.1], [5125, 0.14], [5728, 0.2], [6072, 0.2], [6804, 0.26], [7644, 0.28], [8570, 0.28], [9087, 0.34], [10207, 0.24]];

/** solved: the model whole. A burst of clicks over a low thump and a puff of air, then the small pieces settling
 *  while the sparkle goes up */
export const complete = (seed: number) => (sr: number) => {
  const r = rng(seed), out = buffer(sr, 1.1), kinds = Object.keys(CLICKS), any = () => kinds[Math.floor(r() * kinds.length)];
  for (const [at, gain] of [[0, 1], [0.1, 0.8]] as const) for (const [hz, a] of [[145, 0.2], [345, 0.17], [436, 0.17]] as const) low(out, sr, at, hz, a * gain, 0.004, 0.055);
  // thick at first, then only a few still finding their place
  for (let t = 0.001; t < 0.33; t += 0.007 + 0.013 * r()) hit(out, sr, any(), t, (0.5 + 0.5 * r()) * (1 - 1.4 * t), r, 0.9 + 0.25 * r());
  for (let t = 0.33; t < 0.98; t += 0.012 + 0.026 * r()) hit(out, sr, any(), t, 0.12 + 0.16 * r(), r, 0.85 + 0.2 * r());
  // the air of the burst, bright and short; the weight under it; and the crowd of pieces, which stays to the end
  const end = (t: number) => Math.min(1, t / 0.012) * Math.min(1, Math.max(0, (1.03 - t) / 0.05));
  rustle(out, sr, 0, 0.36, 900, 10500, t => 0.62 * end(t) * (t < 0.3 ? 1 : Math.exp(-(t - 0.3) / 0.014)), r);
  rustle(out, sr, 0, 1.04, 60, 420, t => 1.3 * end(t) * (0.45 + 0.55 * Math.exp(-t / 0.2)), r);
  rustle(out, sr, 0, 1.04, 350, 2600, t => 1.15 * end(t) * (0.5 + 0.5 * Math.exp(-t / 0.16)), r);
  low(out, sr, 0.3, 178, 0.12, 0.24, 0.3);
  SPARKLE.forEach(([hz, a], k) => {
    const start = Math.round((0.58 + 0.0435 * k) * sr), last = k === SPARKLE.length - 1 ? 1.6 : 1, w = (2 * Math.PI * hz) / sr;
    for (let i = 0, n = Math.min(out.length - start, Math.round(0.12 * last * sr)); i < n; i++) { const t = i / sr; out[start + i] += 1.5 * a * Math.min(1, t / 0.004) * Math.exp(-Math.max(0, t - 0.004) / (0.016 * last)) * Math.sin(w * i); }
  });
  return done(out, sr, 0.93);
};
