import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { NFL_FOULS_PER_TEAM, summarize, type GradeRow } from '@fgm/sim';
import { formatReport, gradeRun } from './report.js';
import { gamesToRun, planUnits, runCalibration, weeksPerUnit, type CalResult } from './runner.js';
import { backupQbCheck } from './sensitivity.js';

/**
 * The calibration gate (plan E). Opt-in: FGM_CAL=1 [FGM_CAL_GAMES=544] [FGM_CAL_WEEKS=4] [FGM_CAL_REPORT=path] npx vitest run packages/lab/src/calibrate/gate.test.ts [-t area]
 * One shared run; each tuning task adds a describe for its area. Skipped in `npm test`.
 */
export const AREAS: Record<string, string[]> = {
  protection: ['sackPerDropback', 'scramblePerDropback'],
  run: ['ypc', 'stuffRate', 'runs20', 'fumblesLost'],
  pass: ['compPct', 'ypa', 'intPct', 'passes20', 'shareWR', 'shareTE', 'shareRB'],
  penalties: ['penalties', ...Object.keys(NFL_FOULS_PER_TEAM).map(k => `foul.${k}`)],
  flow: ['sacks', 'plays', 'drives', 'thirdDown', 'thirdDistance', 'fourthTries', 'fourthLong', 'points'],
  kicking: ['fgPct', 'fga', 'fg40', 'fg50', 'krFumble'],
  spread: ['homeWin', 'totalMedian', 'totalsUnder30', 'totals60', 'marginMedian', 'blowouts', 'oneScore', 'overtime',
    'strength.low', 'strength.top', 'strength.upsetsTop', 'strength.rising',
    'leader.passYards', 'leader.passTds', 'leader.rushYards', 'leader.recYards', 'leader.receptions', 'leader.sacks', 'leader.interceptions'],
};
let rows: GradeRow[] = [], base: CalResult | undefined;
const show = (r: GradeRow) => `${r.label}: ${Number.isFinite(r.value) ? r.value.toFixed(2) : '–'} (band ${r.band[0]}–${r.band[1]})`;
/** Every check of the area passes; the message lists the failing ones. */
export function checkArea(area: string): void {
  const ids = AREAS[area], mine = rows.filter(r => ids.includes(r.id));
  expect(mine.length, `rows for ${area}`).toBe(ids.length);
  expect(mine.filter(r => !r.pass).map(show), area).toEqual([]);
}

describe.runIf(!!process.env.FGM_CAL)('calibration gate', () => {
  beforeAll(async () => {
    const t0 = Date.now(), r = await runCalibration({ units: planUnits(gamesToRun(), weeksPerUnit()), seed: 1 });
    rows = gradeRun(r); base = r;
    console.log(rows.map(x => `${x.pass ? 'PASS' : 'FAIL'}  ${show(x)}`).join('\n'));
    if (process.env.FGM_CAL_REPORT) writeFileSync(process.env.FGM_CAL_REPORT, formatReport(r, { title: 'gate', commit: 'working tree', wallSeconds: (Date.now() - t0) / 1000 }));
  }, 3_600_000);
  test('the run completes', () => { expect(rows.length).toBeGreaterThan(0); });
  describe('protection', () => { test('sacks, sack rate and scrambles in band', () => checkArea('protection')); });
  describe('run', () => { test('yards per carry, stuffs, 20+ runs and fumbles lost in band', () => checkArea('run')); });
  describe('pass', () => {
    test('completion, yards per attempt, interceptions, 20+ passes and target shares in band', () => checkArea('pass'));
    test('a backup quarterback still runs an offense', async () => {
      const tw = await runCalibration({ units: planUnits(gamesToRun(), weeksPerUnit()), seed: 1, tweak: 'qb1-out' }), c = backupQbCheck(base!, tw);
      console.log(`backup QB: completion ${c.compBase.toFixed(1)} → ${c.compBackup.toFixed(1)} (drop ${c.drop.toFixed(1)}), points ${c.points.toFixed(1)}`);
      expect(c.drop).toBeGreaterThanOrEqual(2); expect(c.drop).toBeLessThanOrEqual(10); expect(c.points).toBeGreaterThanOrEqual(13);
    }, 3_600_000);
  });
  describe('kicking', () => { test('field goals by distance and kick-return security in band', () => checkArea('kicking')); });
  describe('penalties', () => { test('accepted penalties per team, and each foul against its NFL rate, in band', () => checkArea('penalties')); });
  describe('flow', () => {
    test('plays, drives, third downs, fourth-down tries and points in band', () => checkArea('flow'));
    // Review Focus (plan E task 8): a team trailing by 1–16 in the last 2:00 of the fourth throws and hurries.
    test('a team trailing late throws and hurries', () => {
      const d = summarize(base!.measures).diagnostics as Record<string, number>;
      console.log(`late trailing: pass ${d.lateTrailPassPct.toFixed(1)}%, hurry ${d.lateTrailHurryPct.toFixed(1)}%`);
      expect(d.lateTrailPassPct).toBeGreaterThanOrEqual(75); expect(d.lateTrailHurryPct).toBeGreaterThanOrEqual(70);
    });
  });
});
