import { beforeAll, describe, expect, test } from 'vitest';
import { summarize, TARGETS } from '@fgm/sim';
import { formatReport } from './report.js';
import { planUnits, runCalibration, type CalResult } from './runner.js';

// Small 16-team units keep this in the normal suite; the gate and the lab command run 32-team seasons.
const units = [{ leagueSeed: 1, weeks: 1, teams: 16 as const }, { leagueSeed: 2, weeks: 1, teams: 16 as const }];
let one: CalResult, two: CalResult;
// Runs that play games start worker threads; they run with the gate (FGM_CAL=1) to keep `npm test` uncontended.
describe.runIf(!!process.env.FGM_CAL)('runs', () => {
  beforeAll(async () => { one = await runCalibration({ units, seed: 1, workers: 1 }); two = await runCalibration({ units, seed: 1, workers: 2 }); }, 600_000);
  test('the same run gives the same numbers on 1 or 2 workers', () => {
    expect(summarize(two.measures)).toEqual(summarize(one.measures));
  });
  test('a unit is weeks of one league: 8 games a week for 16 teams; timing and strengths are reported', () => {
    expect(one.measures.length).toBe(16);
    expect(one.timing.p95).toBeGreaterThan(0);
    expect(Object.keys(one.units[0].strengths).length).toBe(16);
    expect(one.units[0].complete).toBe(false);
  });
  test('the report lists every target with PASS or FAIL', () => {
    const text = formatReport(one, { title: 'test', commit: 'abc', wallSeconds: 1 });
    for (const t of TARGETS) expect(text).toContain(t.label);
    expect(text).toMatch(/PASS|FAIL/);
  });
});
test('planUnits covers the games with units of 272 for whole seasons, or shorter units, cutting the last one short', () => {
  expect(planUnits(2176)).toEqual(Array.from({ length: 8 }, (_, i) => ({ leagueSeed: i + 1, weeks: 17 })));
  expect(planUnits(300)).toEqual([{ leagueSeed: 1, weeks: 17 }, { leagueSeed: 2, weeks: 2 }]);
  expect(planUnits(130, 4)).toEqual([{ leagueSeed: 1, weeks: 4 }, { leagueSeed: 2, weeks: 4 }, { leagueSeed: 3, weeks: 1 }]);
});
test('the report formats an empty run with every target', () => {
  const text = formatReport({ units: [], measures: [], timing: { p50: 0, p95: 0, max: 0, games: 0 } }, { title: 'empty', commit: 'abc', wallSeconds: 0 });
  for (const t of TARGETS) expect(text).toContain(t.label);
  expect(text).toMatch(/PASS|FAIL/);
});
