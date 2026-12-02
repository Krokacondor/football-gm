import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { CheckLog, logistic, opposed } from './checks.js';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
test('opposed margin centres on the rating difference', () => {
  const r = createRng(1); expect(mean(Array.from({ length: 4000 }, () => opposed(r, 80, 60, 10)))).toBeCloseTo(20, 0);
});
test('logistic is 0.5 at zero and monotonic', () => { expect(logistic(0, 5)).toBe(0.5); expect(logistic(5, 5)).toBeGreaterThan(logistic(1, 5)); });
test('CheckLog stamps time', () => {
  let t = 1.5; const log = new CheckLog(() => t);
  expect(log.add({ kind: 'read', actors: [], inputs: {}, outcome: 'x', ok: true }).t).toBe(1.5);
  t = 2; log.add({ kind: 'catch', actors: [], inputs: {}, outcome: 'y', ok: false }); expect(log.items.map(c => c.t)).toEqual([1.5, 2]);
});
