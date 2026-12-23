/// <reference types="node" />
// The brick sounds are pure functions from a sample rate to samples, so they can be checked
// here: they are finite, they end, and they are made the way a snap is made.
import { describe, it, expect } from 'vitest';
import { writeFileSync, mkdirSync } from 'fs';
import { snap, press, unsnap, misfit, tap, studs, rummage } from '../src/packs/sounds/bricks';
import * as Build from '../src/packs/sounds/build';

const SR = 48000;
const peak = (d: Float32Array) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const rms = (d: Float32Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / Math.max(1, b - a)); };
/** where the sound gets suddenly louder: the hits */
function onsets(d: Float32Array) {
  const w = Math.round(SR * 0.002), out: number[] = [];
  let prev = 1e-6;
  for (let i = 0; i + w < d.length; i += w) {
    const e = rms(d, i, i + w);
    if (e > prev * 4 && e > 0.05 && (!out.length || i / SR - out[out.length - 1] > 0.006)) out.push(i / SR);
    prev = Math.max(e, 1e-6);
  }
  return out;
}
/** the spectral centroid of the first 40 ms: the frequency the energy balances on */
export function brightness(d: Float32Array) {
  const n = Math.min(d.length, Math.round(SR * 0.04));
  let num = 0, den = 0;
  for (let f = 100; f <= 12000; f += 100) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * f * i / SR; re += d[i] * Math.cos(a); im += d[i] * Math.sin(a); }
    const e = re * re + im * im; num += f * e; den += e;
  }
  return num / den;
}

const ALL = { snap: snap(1), press: press(1, 1.25), unsnap: unsnap(1), misfit: misfit(1), tap: tap(1, 2), studs: studs(1), rummage: rummage(1) };

describe('brick sounds', () => {
  for (const [name, make] of Object.entries(ALL)) {
    it(`${name}: finite, never clipping, and silent by its end`, () => {
      const d = make(SR);
      expect(d.every(Number.isFinite)).toBe(true);
      expect(peak(d)).toBeLessThanOrEqual(0.951);
      expect(peak(d)).toBeGreaterThan(0.3);
      expect(rms(d, Math.floor(d.length * 0.9), d.length)).toBeLessThan(0.01);
    });
  }

  it('a snap is two hits: the studs catching, then the brick seating 14 to 24 ms later', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const o = onsets(snap(seed)(SR));
      expect(o.length, `seed ${seed}: ${o}`).toBe(2);
      expect(o[1] - o[0]).toBeGreaterThan(0.012);
      expect(o[1] - o[0]).toBeLessThan(0.027);
    }
  });

  it('it is bright plastic, not a beep: most of the sound sits between 1 and 6 kHz', () => {
    const b = brightness(snap(1)(SR));
    expect(b).toBeGreaterThan(1000);
    expect(b).toBeLessThan(6000);
  });

  it('a misfit is duller than a snap, and a hand in the box is many hits', () => {
    expect(brightness(misfit(1)(SR))).toBeLessThan(brightness(snap(1)(SR)));
    expect(onsets(rummage(1)(SR)).length).toBeGreaterThan(8);
  });

  it('variants differ, and the same variant is the same every time', () => {
    expect(Array.from(snap(1)(SR))).toEqual(Array.from(snap(1)(SR)));
    expect(Array.from(snap(1)(SR))).not.toEqual(Array.from(snap(2)(SR)));
  });

  // WAV_OUT=dir npx vitest run tests/bricks.test.ts writes each sound out to listen to
  const dir = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WAV_OUT;
  it.runIf(!!dir)('writes wav files', () => {
    mkdirSync(dir!, { recursive: true });
    const wav = (parts: Float32Array[], gap = 0.35) => {
      const n = parts.reduce((s, p) => s + p.length + Math.round(gap * SR), 0), b = Buffer.alloc(44 + n * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
      let o = 44;
      for (const p of parts) { for (const x of p) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), o); o += 2; } o += Math.round(gap * SR) * 2; }
      return b;
    };
    /** started every `every` seconds, over what still sounds */
    const mixed = (parts: Float32Array[], every: number) => { const out = new Float32Array(Math.round((parts.length * every + 0.6) * SR)); parts.forEach((p, k) => p.forEach((x, i) => { out[Math.round(k * every * SR) + i] += x; })); return wav([out]); };
    writeFileSync(`${dir}/1-moves-snap.wav`, wav([1, 2, 3, 4, 5, 6].map(s => snap(s)(SR))));
    writeFileSync(`${dir}/2-enter-press.wav`, wav([1, 2, 3].map(s => press(s, 1.25)(SR))));
    writeFileSync(`${dir}/3-undo-pull-off.wav`, wav([1, 2, 3].map(s => unsnap(s)(SR))));
    writeFileSync(`${dir}/4-wont-fit.wav`, wav([1, 2].map(s => misfit(s)(SR))));
    writeFileSync(`${dir}/5-aiming-taps.wav`, wav([0, 1, 2, 3, 4].map(d => tap(d + 1, d)(SR)), 0.18));
    writeFileSync(`${dir}/6-solved-rummage.wav`, wav([1, 2].map(s => rummage(s)(SR)), 0.6));
    // the Build pack: moves on their own, moves made fast, and the rest
    writeFileSync(`${dir}/build-1-moves.wav`, mixed([...Array(10)].map((_, k) => Build.handful(k % 4 + 1, k % 4)(SR)), 0.14));
    writeFileSync(`${dir}/build-2-enter.wav`, wav([1, 2].map(k => Build.built(k, 2)(SR))));
    writeFileSync(`${dir}/build-3-undo.wav`, wav([1, 2, 3].map(k => Build.pop(k)(SR))));
    writeFileSync(`${dir}/build-4-wont-fit.wav`, wav([1, 2].map(k => Build.nope(k)(SR))));
    writeFileSync(`${dir}/build-5-aiming.wav`, wav([1, 2, 3, 4, 5].map(d => Build.tick(d, d)(SR)), 0.16));
    writeFileSync(`${dir}/build-6-solved.wav`, wav([1, 2].map(k => Build.built(k, 4)(SR)), 0.5));
  });
});

describe('build sounds (the brick-game pack)', () => {
  const ALL_B = { ...Object.fromEntries(Build.RUN.map((_, k) => [`handful ${k}`, Build.handful(1, k)])), 'a line': Build.built(1, 2), solved: Build.built(1, 4), pop: Build.pop(1), nope: Build.nope(1), tick: Build.tick(1, 2), patter: Build.patter(1) };
  for (const [name, render] of Object.entries(ALL_B)) {
    it(`${name}: finite, never clipping, and silent by its end`, () => {
      const d = render(SR);
      expect(d.every(Number.isFinite)).toBe(true);
      expect(peak(d)).toBeLessThanOrEqual(0.951);
      expect(rms(d, d.length - 200, d.length)).toBeLessThan(0.01);
    });
  }
  it('a click is dry: loud for a few milliseconds, then nothing, as in the game', () => {
    // the firm one: 95 of 100 parts of it within 12 ms
    const d = Build.tick(1, 2)(SR), all = d.reduce((t, x) => t + x * x, 0), head = d.subarray(0, Math.round(0.012 * SR)).reduce((t, x) => t + x * x, 0);
    expect(head / all).toBeGreaterThan(0.95);
  });
  it('it is plastic, not a bell: bright, and no two of the same kind alike', () => {
    expect(brightness(Build.handful(1, 0)(SR))).toBeGreaterThan(2000);
    const [a, b] = [1, 2].map(k => Build.handful(k, 0)(SR));
    expect(a.some((x, i) => Math.abs(x - b[i]) > 0.05)).toBe(true);
  });
  it('a refusal is dull beside a move', () => expect(brightness(Build.nope(1)(SR))).toBeLessThan(brightness(Build.handful(1, 0)(SR)) * 0.75));
  it('each handful is loud at once, at the key, and its clicks come when they come in the game', () => {
    Build.RUN.forEach(({ clicks }, k) => {
      const d = Build.handful(1, k)(SR), heard = onsets(d).map(t => t * 1000);
      expect(peak(d.subarray(0, Math.round(0.004 * SR)))).toBeGreaterThan(0.4);
      const loud = clicks.filter(c => c.at > 9 && Math.max(...c.rings.map(r => r[1])) > 0.25);
      for (const c of loud) expect(Math.min(...heard.map(t => Math.abs(t - c.at))), `${k}, at ${c.at} ms: ${heard}`).toBeLessThan(5);
    });
  });
  it('solved is the whole run and one firm click, and nothing after it', () => {
    const d = Build.built(1, 4)(SR), end = Build.RUN.reduce((t, h) => t + h.next, 0) / 1000;
    expect(rms(d, Math.round(end * SR), Math.round((end + 0.004) * SR))).toBeGreaterThan(0.1);
    expect(rms(d, Math.round((end + 0.06) * SR), d.length)).toBeLessThan(0.02);
  });
});
