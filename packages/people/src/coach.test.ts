import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { COACH_AREAS, coachArea, developmentFor, generateCoach, generateCoachPool } from './coach.js';

const pearson = (xs: number[], ys: number[]) => {
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};
const teamIds = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);

test('there are 18 rated areas', () => { expect(COACH_AREAS).toHaveLength(18); });
test('every coach has a real strength', () => {
  const r = createRng(2);
  for (let i = 0; i < 2000; i++) { const c = generateCoach(r, `c${i}`, null); expect(Math.max(...COACH_AREAS.map(a => coachArea(c, a)))).toBeGreaterThanOrEqual(80); }
});
test('most coaches also have a clear weakness', () => {
  const r = createRng(6), cs = Array.from({ length: 2000 }, (_, i) => generateCoach(r, `c${i}`, null));
  expect(cs.filter(c => Math.min(...COACH_AREAS.map(a => coachArea(c, a))) <= 50).length / cs.length).toBeGreaterThan(0.6);
});
test('offense and defense development pull against each other', () => {
  const r = createRng(4), cs = Array.from({ length: 4000 }, (_, i) => generateCoach(r, `c${i}`, null));
  expect(cs.filter(c => c.development.offense >= 75 && c.development.defense >= 75).length / cs.length).toBeLessThan(0.06);
  expect(pearson(cs.map(c => c.development.offense), cs.map(c => c.development.defense))).toBeLessThan(-0.4);
});
test('position development matters more than side', () => {
  const c = generateCoach(createRng(1), 'c', 'OC');
  c.development.QB = 90; c.development.offense = 50; const a = developmentFor(c, 'QB');
  c.development.QB = 50; c.development.offense = 90; const b = developmentFor(c, 'QB');
  expect(a).toBeGreaterThan(b);
  expect(developmentFor(c, 'QB')).toBeCloseTo(0.7 * 50 + 0.3 * 90, 5);
});
test('all coach values are integers 1..99 and preferences are in range', () => {
  const r = createRng(8);
  for (let i = 0; i < 500; i++) {
    const c = generateCoach(r, `c${i}`, 'OC');
    for (const a of COACH_AREAS) { const v = coachArea(c, a); expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(99); }
    expect(c.preferences.passRate).toBeGreaterThanOrEqual(0.4); expect(c.preferences.passRate).toBeLessThanOrEqual(0.7);
    expect(c.preferences.manShare).toBeGreaterThanOrEqual(0); expect(c.preferences.manShare).toBeLessThanOrEqual(1);
  }
});
test.each([16, 32])('pool guarantee at %i teams', (n) => {
  for (let seed = 1; seed <= 25; seed++) {
    const pool = generateCoachPool(createRng(seed), teamIds(n));
    expect(pool.employed).toHaveLength(n * 4);
    expect(pool.unemployed).toHaveLength(Math.round(n * 1.5));
    for (const t of teamIds(n)) expect(pool.employed.filter(c => c.teamId === t).map(c => c.role).sort()).toEqual(['DC', 'HC', 'OC', 'ST']);
    expect(pool.unemployed.every(c => c.role === null && c.teamId === null)).toBe(true);
    for (const area of COACH_AREAS) {
      expect(pool.employed.filter(c => coachArea(c, area) >= 80).length).toBeGreaterThanOrEqual(3);
      expect(pool.unemployed.filter(c => coachArea(c, area) >= 80).length).toBeGreaterThanOrEqual(1);
    }
  }
});
test('repairs keep the offense/defense pull', () => {
  const all = [1, 2, 3, 4, 5].flatMap(s => { const p = generateCoachPool(createRng(s), teamIds(32)); return [...p.employed, ...p.unemployed]; });
  expect(all.filter(c => c.development.offense >= 80 && c.development.defense >= 80).length / all.length).toBeLessThan(0.06);
});
test('no labels anywhere', () => {
  const json = JSON.stringify(generateCoachPool(createRng(3), ['a', 'b']));
  expect(json).not.toMatch(/archetype|label|"type"|tactician|teacher|motivator|guru/i);
});

test('all-rounders are rare', () => {
  const r = createRng(12), cs = Array.from({ length: 3000 }, (_, i) => generateCoach(r, `c${i}`, null));
  const strong = (c: ReturnType<typeof generateCoach>) => COACH_AREAS.filter(a => coachArea(c, a) >= 80).length;
  expect(cs.filter(c => strong(c) > 3).length / cs.length).toBeLessThan(0.05);
  expect(cs.filter(c => strong(c) >= 2).length / cs.length).toBeGreaterThan(0.2);
});
test.each([16, 32])('all-rounders stay rare after pool repair at %i teams', (n) => {
  const pool = generateCoachPool(createRng(4), teamIds(n)), all = [...pool.employed, ...pool.unemployed];
  expect(all.filter(c => COACH_AREAS.filter(a => coachArea(c, a) >= 80).length > 3).length / all.length).toBeLessThan(0.06);
});
