import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { catchChance, throwScatter } from './ball.js';
import { checkdownIndex, evaluateThrow, perceivedOpen, readDuration, releaseDelay } from './brains/qb.js';
import { miniWorld, runFor } from './engine.js';
import { setupPlay } from './setup.js';
import { actorWith, alignedWorld } from './testkit.js';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map(x => (x - m) ** 2))); };

function stagedThrow(defY: number) {
  const qb = actorWith({}, [], { slot: 'QB', pos: 'QB', x: -7, y: 0 }), x = actorWith({}, [], { slot: 'X', x: 9, y: -15 }), cb = actorWith({}, [], { side: 'D', slot: 'CB1', pos: 'CB', x: 9.5, y: defY });
  const w = miniWorld({ actors: [qb, x, cb] });
  w.shared.paths = { 'O:X': [{ x: 9, y: -15 }] }; x.mem.wi = 1; w.shared.cover = { CB1: { kind: 'man', target: 'X' } }; cb.mem.react = 0.25;
  return evaluateThrow(w, qb, x);
}
test('a covered receiver reads as less open than a free one', () => { expect(stagedThrow(-15.8).open).toBeLessThan(stagedThrow(-5).open - 2); });
test('perceived openness is noisier for poor field vision', () => {
  const r = createRng(1), e = { target: 'O:X', x: 10, y: 0, flight: 0.8, open: 3 };
  const err = (v: number) => sd(Array.from({ length: 4000 }, () => perceivedOpen(r, e, actorWith({ fieldVision: v }, [], { pos: 'QB' }), { tags: [] }) - 3));
  expect(err(50)).toBeGreaterThan(err(90) * 1.5);
});
test('accuracy: deep throws scatter more and pressure scatters more', () => {
  const r = createRng(2), qb = actorWith({ shortAccuracy: 75, mediumAccuracy: 75, deepAccuracy: 75 }, [], { pos: 'QB' });
  const miss = (d: number, h: number) => mean(Array.from({ length: 4000 }, () => { const s = throwScatter(r, qb, d, h, []); return Math.hypot(s.dx, s.dy); }));
  expect(miss(35, 1)).toBeGreaterThan(miss(10, 1) * 2); expect(miss(15, 1.7)).toBeGreaterThan(miss(15, 1) * 1.4);
});
test('catch is impossible beyond reach and likely when uncontested', () => {
  const rec = actorWith({ hands: 75 }), def = actorWith({ ballSkills: 70 }, [], { side: 'D', pos: 'CB' });
  expect(catchChance(rec, 1.7, def, 5, { tags: [] })).toBe(0);
  expect(catchChance(rec, 0.3, def, 6, { tags: [] })).toBeGreaterThanOrEqual(0.85);
  expect(catchChance(rec, 0.3, def, 0.6, { tags: [] })).toBeLessThan(catchChance(rec, 0.3, def, 6, { tags: [] }) - 0.2);
});
test('QB never throws beyond 48 yd and throws, throws away, runs or is sacked by 5.4 s against blanket coverage', () => {
  for (let s = 1; s <= 40; s++) {
    const w = alignedWorld('verts-2x2', 'c1-man', { seed: s, over: (a) => { if (a.side === 'D' && !['LE', 'RE', 'DT1', 'DT2'].includes(a.slot)) { a.base = { ...a.base, manCoverage: 99, zoneCoverage: 99, speed: 95 }; a.lim.vmax += 0.6; } if (a.side === 'O' && ['X', 'Z', 'H', 'Y', 'RB'].includes(a.slot)) { a.base = { ...a.base, shortRoutes: 30, deepRoutes: 30 }; } } });
    setupPlay(w); runFor(w, 5.4);
    const thr = w.events.filter(e => ['throw', 'throwaway', 'scramble', 'sack'].includes(e.kind));
    expect(thr.length, `seed ${s}`).toBeGreaterThan(0);
    for (const c of w.log.items.filter(c => c.kind === 'throw')) expect(c.inputs.distance).toBeLessThanOrEqual(48);
  }
});
test('hesitant_under_pressure slows reads and release only under pressure', () => {
  const plain = actorWith({ fieldVision: 70, throwRelease: 70 }, [], { pos: 'QB' }), hes = actorWith({ fieldVision: 70, throwRelease: 70 }, ['hesitant_under_pressure'], { pos: 'QB' });
  expect(readDuration(hes, { tags: ['underPressure'] })).toBeGreaterThan(readDuration(plain, { tags: ['underPressure'] }));
  expect(releaseDelay(hes, { tags: ['underPressure'] })).toBeGreaterThan(releaseDelay(plain, { tags: ['underPressure'] }));
  expect(readDuration(hes, { tags: [] })).toBe(readDuration(plain, { tags: [] }));
});
test('a normal pass play produces a throw and a resolved catch or incompletion', () => {
  let resolved = 0;
  for (let s = 1; s <= 30; s++) { const w = alignedWorld('slantflat-2x2', 'c3-sky', { seed: s }); setupPlay(w); runFor(w, 7);
    if (w.events.some(e => ['catch', 'incomplete', 'interception', 'throwaway'].includes(e.kind))) resolved++; }
  expect(resolved).toBeGreaterThanOrEqual(25);
});
test('feeling the rush, the QB looks to his checkdown back next (plan E)', () => {
  expect(checkdownIndex(['H', 'Y', 'X', 'RB'], 0)).toBe(3);
  expect(checkdownIndex(['H', 'Y', 'FB', 'X'], 1)).toBe(2);
  expect(checkdownIndex(['H', 'RB', 'X'], 2)).toBeUndefined();   // already past him
  expect(checkdownIndex(['H', 'Y', 'X'], 0)).toBeUndefined();     // no back in the progression
});
