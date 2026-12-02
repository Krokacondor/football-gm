import { expect, test } from 'vitest';
import { POSITIONS, RATING_KEYS, type Ratings } from '@fgm/core';
import { OVERALL_WEIGHTS } from './data/overall.js';
import { POSITION_PROFILES } from './data/ratings.js';
import { overall } from './overall.js';

test('every position weight set sums to 1 and uses known keys', () => {
  for (const pos of POSITIONS) {
    const w = OVERALL_WEIGHTS[pos];
    expect(Object.keys(w).every(k => (RATING_KEYS as readonly string[]).includes(k))).toBe(true);
    expect(Object.values(w).reduce((s, x) => s + x!, 0)).toBeCloseTo(1, 6);
  }
});
test('QB overall is driven by passing, not tackling', () => {
  const base = Object.fromEntries(RATING_KEYS.map(k => [k, 40])) as Ratings;
  const qb = { ...base, shortAccuracy: 90, mediumAccuracy: 90, deepAccuracy: 85, armStrength: 88, fieldVision: 88, pocketPresence: 85, throwRelease: 85, awareness: 85 };
  expect(overall(qb, 'QB')).toBeGreaterThanOrEqual(80);
  expect(overall(qb, 'LB')).toBeLessThan(50);
});
test('universal ratings matter everywhere', () => {
  const base = Object.fromEntries(RATING_KEYS.map(k => [k, 60])) as Ratings;
  for (const pos of POSITIONS.filter(p => !['K', 'P', 'LS'].includes(p)))
    expect(overall({ ...base, speed: 90, awareness: 90 }, pos)).toBeGreaterThan(overall(base, pos));
});
test('profiles only reference real ratings and sane values', () => {
  for (const pos of POSITIONS) for (const [k, v] of Object.entries(POSITION_PROFILES[pos])) {
    expect((RATING_KEYS as readonly string[]).includes(k)).toBe(true);
    expect(v!.mean).toBeGreaterThan(10); expect(v!.mean).toBeLessThan(90); expect(v!.sd).toBeGreaterThan(0);
  }
});
