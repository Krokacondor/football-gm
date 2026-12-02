import { expect, test } from 'vitest';
import { createRng } from './rng.js';

test('same seed, same sequence', () => {
  const a = createRng(42), b = createRng(42);
  expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
});
test('fork is deterministic and independent of call order', () => {
  const p1 = createRng(7), p2 = createRng(7);
  p2.next(); // consuming the parent must not change a fork
  expect(p1.fork('players').next()).toBe(p2.fork('players').next());
  expect(p1.fork('players').next()).not.toBe(p1.fork('coaches').next());
});
test('int is inclusive and in range', () => {
  const r = createRng(1), seen = new Set<number>();
  for (let i = 0; i < 2000; i++) seen.add(r.int(1, 3));
  expect([...seen].sort()).toEqual([1, 2, 3]);
});
test('normal has roughly the right mean and sd', () => {
  const r = createRng(3), xs = Array.from({ length: 20000 }, () => r.normal(60, 10));
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
  expect(m).toBeCloseTo(60, 0); expect(sd).toBeGreaterThan(9.5); expect(sd).toBeLessThan(10.5);
});
test('weighted respects zero weight', () => {
  const r = createRng(5);
  for (let i = 0; i < 500; i++) expect(r.weighted([{ item: 'a', weight: 0 }, { item: 'b', weight: 1 }])).toBe('b');
});
