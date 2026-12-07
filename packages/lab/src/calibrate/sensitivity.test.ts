import { beforeAll, describe, expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { runCalibration, type CalResult } from './runner.js';
import { SENSITIVITY_MEASURES, sensitivityRow, traitRows, traitStats } from './sensitivity.js';
import { applyTweak, isTweaked, SENSITIVITY_SPECS, starterIds, traitAssignments, TRAIT_IDS } from './tweaks.js';

const L = generateLeague(1, 32);
test('a tweak touches only the odd-numbered teams and only the listed ratings', () => {
  const T = applyTweak(L, 'ol-passblock');
  L.teams.forEach((t, i) => {
    if (!isTweaked(t.id)) { expect(T.teams[i]).toEqual(t); return; }
    const ot = t.players.find(p => p.position === 'OT')!, ot2 = T.teams[i].players.find(p => p.id === ot.id)!;
    expect(ot2.ratings.passBlockPower).toBe(Math.min(99, ot.ratings.passBlockPower + 10));
    expect(ot2.ratings.speed).toBe(ot.ratings.speed);
    const qb = t.players.find(p => p.position === 'QB')!;
    expect(T.teams[i].players.find(p => p.id === qb.id)).toEqual(qb);
  });
  expect(L.teams.filter(t => isTweaked(t.id)).length).toBe(16);
});
test('every sensitivity spec has a measure, and every tweak name resolves', () => {
  for (const s of SENSITIVITY_SPECS) { expect(SENSITIVITY_MEASURES[s.id]).toBeDefined(); expect(() => applyTweak(L, s.id)).not.toThrow(); }
  expect(() => applyTweak(L, 'qb1-out')).not.toThrow();
  expect(() => applyTweak(L, 'nope')).toThrow();
});
test('trait rotation gives each tweaked team one trait for eligible starters only, and covers every trait across 8 leagues', () => {
  const T = applyTweak(L, 'trait-rotation'), a = traitAssignments(L);
  for (const t of L.teams) {
    const id = a.get(t.id), after = T.teams.find(x => x.id === t.id)!;
    if (!id) { expect(after).toEqual(t); continue; }
    const starters = starterIds(t);
    for (const p of after.players) { const before = t.players.find(x => x.id === p.id)!; if (p.traits.length > before.traits.length) { expect(starters.has(p.id)).toBe(true); expect(p.traits.at(-1)).toBe(id); } }
  }
  const covered = new Set([1, 2, 3, 4, 5, 6, 7, 8].flatMap(s => [...traitAssignments({ ...L, seed: s }).values()]));
  expect([...TRAIT_IDS].every(id => covered.has(id))).toBe(true);
});
test('the backup quarterback starts when QB1 is out', () => {
  const T = applyTweak(L, 'qb1-out'), t = L.teams[0], u = T.teams[0];
  expect(u.depth.offense.QB[0]).toBe(t.depth.offense.QB[1]);
});

test('the kicker check counts kicking points per game, so a longer-range kicker trying longer kicks still shows up', () => {
  const v = SENSITIVITY_MEASURES['k-kicking'].value({ fgm: 2, fga: 3, patsMade: 3 } as never);
  expect(v).toEqual({ num: 9, den: 1 });
});
test('a trait check fails only when its change is beyond 10% by more than 2 standard errors', () => {
  // Paired receivers (base, with trait): the change is the aggregate; the SE comes from the receivers' paired differences.
  const noisy = traitStats([[17, 29], [2, 1], [30, 25], [5, 12]]), steady = traitStats([[100, 130], [100, 131], [100, 129], [100, 130]]);
  expect(noisy.change).toBeGreaterThan(0.1); expect(noisy.pass).toBe(true);
  expect(steady.change).toBeCloseTo(0.3, 2); expect(steady.se).toBeLessThan(0.01); expect(steady.pass).toBe(false);
  expect(traitStats([[100, 105], [100, 104], [100, 106]]).pass).toBe(true);
});

let base: CalResult, tw: CalResult, tr: CalResult;
const units = [{ leagueSeed: 1, weeks: 1, teams: 16 as const }];
describe.runIf(!!process.env.FGM_CAL)('runs', () => {
beforeAll(async () => {
  [base, tw, tr] = await Promise.all([runCalibration({ units, seed: 1, workers: 1 }), runCalibration({ units, seed: 1, workers: 1, tweak: 'ol-passblock' }), runCalibration({ units, seed: 1, workers: 1, tweak: 'trait-rotation' })]);
}, 600_000);
test('sensitivityRow reports base, boosted, standard error and a verdict', () => {
  const r = sensitivityRow('ol-passblock', base, tw);
  for (const v of [r.base, r.boosted, r.se, r.relChange]) expect(Number.isFinite(v)).toBe(true);
  expect(typeof r.pass).toBe('boolean');
});
test('traitRows compares receivers with and without their trait', () => {
  const rows = traitRows(base, tr, 16);
  for (const r of rows) { expect(r.receivers).toBeGreaterThanOrEqual(3); expect(Number.isFinite(r.change)).toBe(true); }
});
});
