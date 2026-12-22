// ∫∫ in C: the region itself, cut the way the integral cuts it. The inner integral runs along a strip and the outer one
// takes the strips side by side; the other order closes those cuts and cuts across, and polar cuts rings and wedges,
// whose cells get wider further out: that is the r in r dr dθ.
import { Node, evaluate, walk } from '../engine/ast';
import { compile } from '../engine/compile';
import type { Region } from '../engine/regions';
import type { Pt } from '../graph/frame';
import { css, hue } from '../graph/paint';
import { isInf } from '../engine/small';
import { given } from './given';
import { roomFor } from './room';
import { Scene, dot, mix, name, part, stroke } from './scene';

export type Cut = 'still' | 'along' | 'across' | 'polar';
const LASTS: Record<Cut, number> = { still: 0, along: 2400, across: 2100, polar: 2900 };
/** ∞ in a picture */
const FAR = 2.4;

export function regionScene(R: Region, cut: Cut, say: string): Scene | null {
  const { u, w } = R, letters = Object.assign({}, ...[R.a, R.b, R.g, R.h].map(n => given(n, [u, w]))) as Record<string, number>;
  /** its bounds with ∞ this far out */
  const within = (far: number) => {
    const end = (n: Node, other: number) => { const x = evaluate(n, letters); return Number.isFinite(x) ? x : Math.sign(x) * far + (Number.isFinite(other) ? other : 0); };
    const side = (n: Node) => { const f = compile(n, [u], letters); return (x: number) => { const y = f(x); return Math.abs(y) === Infinity ? Math.sign(y) * far : y; }; }, g = side(R.g), top = side(R.h);
    return { a: end(R.a, evaluate(R.b, letters)), b: end(R.b, evaluate(R.a, letters)), g, h: isInf(R.h) ? (x: number) => Math.max(top(x), g(x) + far) : top };
  };
  // an endless region goes on past the picture, which shows what is near
  const near = within(FAR), { a, b, g, h } = within(4 * FAR), endless = [R.a, R.b, R.g, R.h].map(n => !Number.isFinite(evaluate(n, { ...letters, [u]: (near.a + near.b) / 2 })));
  // r and θ are drawn where they are in the plane, not as if they were x and y
  const angle = [u, w].findIndex(l => l === 'θ' || l === 'φ'), round = angle >= 0 && ['r', 'ρ', 's'].includes([u, w][1 - angle]);
  const plain = (x: number, y: number): Pt => { if (!round) return down ? [y, x] : [x, y]; const [t, r] = angle ? [y, x] : [x, y]; return [r * Math.cos(t), r * Math.sin(t)]; };
  // y goes up, whichever of the two is written outside
  const down = !round && (u === 'y' || (w === 'x' && u !== 'x')), N = 72;
  const around = ({ a, b, g, h }: typeof near): Pt[] => { const at = (k: number) => mix(a, b, k / N) + (k === 0 ? 1e-9 : k === N ? -1e-9 : 0) * (b - a), ks = Array.from({ length: N + 1 }, (_, k) => at(k)); return [...ks.map((x): Pt => [x, g(x)]), ...ks.reverse().map((x): Pt => [x, h(x)])].filter(p => p.every(Number.isFinite)); };
  const edge = around({ a, b, g, h }), shown = around(near);
  if (edge.length < N || !(a < b)) return null;
  const flat = shown.map(p => plain(...p)), span = (k: 0 | 1) => (Math.max(...flat.map(p => p[k])) - Math.min(...flat.map(p => p[k]))) || 1, long = span(0) / span(1);
  // a circle stays one; any other region is let out to the shape of the picture
  const stays = round || cut === 'polar' || [R.g, R.h].some(n => { let f = false; walk(n, m => { if (m.k === 'sqrt' && m.arg.k !== 'sym') f = true; }); return f; });
  const letOut = (W: number, H: number): Pt => { const want = Math.max(0.8, Math.min(2.6, (0.62 * W) / H)); return stays ? [1, 1] : long < want ? [Math.min(5, want / long), 1] : long > 2.6 ? [1, long / 2.6] : [1, 1]; };
  const low = Math.min(...edge.map(p => p[1])), high = Math.max(...edge.map(p => p[1])), inside = (x: number, y: number) => x >= a && x <= b && y >= g(x) - 1e-9 && y <= h(x) + 1e-9;
  // the strip shown: where there is most of it to see, a little off the middle
  const at0 = [0.62, 0.4, 0.75, 0.25, 0.5].map(k => mix(near.a, near.b, k)).reduce((p, q) => (h(q) - g(q) > 1.35 * (h(p) - g(p)) ? q : p)), y0 = mix(near.g(at0), near.h(at0), 0.62);
  const reach = (way: 1 | -1) => { let x = at0; while (inside(x + (way * (b - a)) / 200, y0)) x += (way * (b - a)) / 200; return x; }, [left, right] = [reach(-1), reach(1)];
  const names = round ? ['x', 'y'] : down ? [w, u] : [u, w];

  return {
    base: `region ${cut === 'polar' ? 'round' : ''} ${a} ${b} ${low} ${high}`, say, ms: LASTS[cut],
    draw(c, W, H, t, i) {
      const [kx, ky] = letOut(W, H), at = (x: number, y: number) => { const [p, q] = plain(x, y); return [p * kx, q * ky]; };
      const points = shown.map(p => at(...p)), O = [0, 0], big = Math.max(...points.map(p => Math.hypot(p[0] - points[0][0], p[1] - points[0][1]))), home = points.some(p => Math.hypot(...p) < 0.6 * big);
      const room = roomFor(home || cut === 'polar' ? [...points, O] : points, W, H), spot = (x: number, y: number) => room.spot(at(x, y)), body = hue(0), strip = hue(1), ground = css('--bg'), ink = css('--ink');
      const along = (x: number, from: number, to: number, n = 24): Pt[] => Array.from({ length: n + 1 }, (_, k) => spot(x, mix(from, to, k / n))), over = (y: number, from: number, to: number, n = 24): Pt[] => Array.from({ length: n + 1 }, (_, k) => spot(mix(from, to, k / n), y));
      const trace = (ps: Pt[]) => { c.beginPath(); ps.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      const outline = edge.map(p => spot(...p)), size = (ps: Pt[]) => ps.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - ps[k][0], p[1] - ps[k][1]), 0);
      // about a strip every 13 pixels
      const many = (px: number) => Math.max(4, Math.min(endless.some(Boolean) ? 64 : 16, Math.round(px / 13))), K = many(size(over(mix(low, high, 0.5), a, b))), J = many(size(along(at0, g(at0), h(at0))) * ((high - low) / (h(at0) - g(at0) || 1)));
      const come = part(i, 0.1, 0.7), dx = (b - a) / K, dy = (high - low) / J, k0 = a + dx * (Math.floor((at0 - a) / dx) + 0.5), j0 = low + dy * (Math.floor((y0 - low) / dy) + 0.5);
      c.save(); trace(outline); c.clip();
      c.globalAlpha = 0.3 * come; c.fillStyle = body; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      const fill = (ps: Pt[], alpha: number, color = strip) => { if (alpha <= 0) return; c.save(); c.globalAlpha = alpha; c.fillStyle = color; trace(ps); c.fill(); c.restore(); };
      const sides = round ? 48 : 12, box = (x: number, y: number, p: number, q: number): Pt[] => [...over(y, x, p, sides), ...along(p, y, q, sides), ...over(q, p, x, sides), ...along(x, q, y, sides)];
      const turned = cut === 'across' || cut === 'polar';
      let cell: Pt[] = [], ringed = 0, labels: [Pt, string][] = [];
      if (cut === 'along') {
        // up the first strip, then the strips side by side
        const up = part(t, 0.04, 0.36), to = mix(a + dx, b, part(t, 0.4, 0.96));
        fill(box(a, low, to, high), 0.34 * part(t, 0.36, 0.44)); const x = t > 0 ? to - dx : k0 - dx / 2, grown = t > 0 ? up : 1;
        fill(box(x, low, x + dx, mix(g(x + dx / 2), h(x + dx / 2), grown)), 0.8);
      } else if (turned) {
        const shrink = part(t, 0.04, 0.34), wide = part(t, 0.5, 0.92), p = cut === 'across' ? wide : 0;
        cell = box(mix(k0 - dx / 2, left, p), mix(low, j0 - dy / 2, shrink), mix(k0 + dx / 2, right, p), mix(high, j0 + dy / 2, shrink));
      } else fill(box(k0 - dx / 2, low, k0 + dx / 2, high), 0.8);
      // the cuts: a line of the ground where two strips meet
      const heal = (k: number) => (turned ? part(t, 0.1 + (0.25 * k) / K, 0.4 + (0.25 * k) / K) : 0);
      for (let k = 1; k < K; k++) stroke(c, along(a + k * dx, mix(low, high, heal(k)), high), ground, 1.8, come * (heal(k) < 1 ? 1 : 0));
      if (cut === 'across') for (let j = 1; j < J; j++) { const s = part(t, 0.36 + (0.25 * j) / J, 0.68 + (0.25 * j) / J); if (s > 0) stroke(c, over(low + j * dy, a, mix(a, b, s)), ground, 1.8); }
      if (cut === 'polar') {
        const o = room.spot(O), from0 = (ps: Pt[]) => Math.max(...ps.map(p => Math.hypot(p[0] - o[0], p[1] - o[1]))), far = from0(outline), seen = from0(points.map(room.spot)), some = Math.max(3, Math.min(9, Math.round(seen / 15))), dr = seen / some, rings = Math.ceil(far / dr - 1e-6), wedges = 24, dt = (2 * Math.PI) / wedges;
        const ring = (r: number, from: number, to: number, n = 60): Pt[] => Array.from({ length: n + 1 }, (_, k) => { const s = mix(from, to, k / n); return [o[0] + r * Math.cos(s), o[1] - r * Math.sin(s)]; });
        for (let j = 1; j < rings; j++) { const late = 0.2 * Math.min(1, j / some), s = part(t, 0.36 + late, 0.62 + late); if (s > 0) stroke(c, ring(j * dr, 0, 2 * Math.PI * s, Math.ceil(80 * s) + 1), ground, 1.8); }
        const out = far * 1.02 * part(t, 0.4, 0.78);
        if (out > 0) for (let k = 0; k < wedges; k++) stroke(c, [[o[0] + Math.min(out, dr) * Math.cos(k * dt), o[1] - Math.min(out, dr) * Math.sin(k * dt)], [o[0] + out * Math.cos(k * dt), o[1] - out * Math.sin(k * dt)]], ground, 1.6);
        // the cell it was becomes one of these, further and further out
        const [px, py] = spot(k0, j0), [T0, S0] = [Math.atan2(o[1] - py, px - o[0]), Math.hypot(px - o[0], py - o[1])], tk = Math.floor(T0 / dt), outMost = Math.max(0, ...Array.from({ length: rings }, (_, j) => j).filter(j => { const r = ((j + 0.9) * dr) / room.unit, s = (tk + 0.5) * dt, [x, y] = [r * Math.cos(s), r * Math.sin(s)]; const [px, py] = room.spot([x, y]); return px > 20 && px < W - 34 && py > 16 && py < H - 14 && (down ? inside(y, x) : inside(x, y)); }));
        const j1 = Math.min(outMost, Math.floor(S0 / dr)), r1 = mix(j1, outMost, part(t, 0.72, 0.96)) * dr, turn = part(t, 0.36, 0.62);
        const own = [...ring(r1, tk * dt, (tk + 1) * dt, 12), ...ring(r1 + dr, (tk + 1) * dt, (tk + 1) * dt, 12).map((_, k): Pt => { const r = mix(r1, r1 + dr, k / 12); return [o[0] + r * Math.cos((tk + 1) * dt), o[1] - r * Math.sin((tk + 1) * dt)]; }), ...ring(r1 + dr, (tk + 1) * dt, tk * dt, 12), ...Array.from({ length: 13 }, (_, k): Pt => { const r = mix(r1 + dr, r1, k / 12); return [o[0] + r * Math.cos(tk * dt), o[1] - r * Math.sin(tk * dt)]; })];
        // (corner to nearest corner, so it turns as little as it can)
        const n = own.length, shift = Array.from({ length: n }, (_, s) => s).reduce((p, s) => (Math.hypot(own[s][0] - cell[0][0], own[s][1] - cell[0][1]) < Math.hypot(own[p][0] - cell[0][0], own[p][1] - cell[0][1]) ? s : p)), way = signed(own) * signed(cell) >= 0 ? 1 : -1;
        cell = cell.map(([x, y], k) => { const [p, q] = own[(((shift + way * k) % n) + n) % n]; return [mix(x, p, turn), mix(y, q, turn)]; });
        ringed = part(t, 0.86, 1);
        if (ringed > 0) { const mid = (tk + 0.5) * dt, tag = (r: number, s: number, x: number, y: number): Pt => [o[0] + r * Math.cos(s) + x, o[1] - r * Math.sin(s) + y]; labels = [[tag(r1 + dr, mid, 15 * Math.cos(mid) + 6, -13 * Math.sin(mid)), 'r dθ'], [tag(r1 + dr / 2, tk * dt, 13 * Math.sin(tk * dt) + 3, 13 * Math.cos(tk * dt)), 'dr']]; }
      }
      if (cell.length) fill(cell, 0.85);
      c.restore();
      room.axes(c, i, names);
      // its sides, but not one it doesn't have
      const [no1, no2, no3, no4] = endless, half = N + 1;
      if (!endless.some(Boolean)) stroke(c, [...outline, outline[0]], body, 2, come);
      else { if (!no3) stroke(c, outline.slice(0, half), body, 2, come); if (!no4) stroke(c, outline.slice(half), body, 2, come); if (!no1) stroke(c, along(a, g(a), h(a)), body, 2, come); if (!no2) stroke(c, along(b, g(b), h(b)), body, 2, come); }
      // where the strip starts and stops: the bounds of the inner integral
      const o = part(i, 0.6, 1) * (cut === 'polar' ? 1 - part(t, 0, 0.12) : 1), tips = cut === 'across' ? 1 - part(t, 0, 0.12) : cut === 'along' ? 1 - part(t, 0, 0.1) : 1;
      if (o * tips > 0.02) for (const y of [g(k0), h(k0)]) dot(c, ...spot(k0, y), strip, 3.4 * o * tips + 0.01);
      const landed = cut === 'across' ? part(t, 0.88, 1) : 0;
      if (landed > 0) for (const x of [left, right]) dot(c, ...spot(x, j0), strip, 3.4 * landed + 0.01);
      if (ringed > 0) for (const [[x, y], s] of labels) name(c, s, Math.max(14, Math.min(W - 20, x)), Math.max(10, Math.min(H - 9, y)), ink, 13, ringed);
      c.restore();
    },
  };
}
/** which way round it goes */
const signed = (ps: Pt[]) => ps.reduce((s, p, k) => { const q = ps[(k + 1) % ps.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
