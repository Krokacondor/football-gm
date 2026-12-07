import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { conditionTags, fgChance, makeActor, measureGame, NFL_FOULS_PER_TEAM, simulateGame, summarize, windFor, type GradeRow, type Weather } from '@fgm/sim';
import { formatReport, gradeRun } from './report.js';
import { gamesToRun, planUnits, runCalibration, weeksPerUnit, type CalResult } from './runner.js';
import { backupQbCheck, sensitivitySection, traitSection } from './sensitivity.js';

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
/** A kicker with just these kicking ratings, for the make model. */
const actorWith = (r: { kickPower: number; kickAccuracy: number }, pos: 'K') => {
  const p = generateLeague(1, 16).teams[0].players.find(x => x.position === pos)!;
  return makeActor({ ...p, traits: [], morale: 50, ratings: { ...p.ratings, ...r } }, 'O', 'K', 0, 0, 0);
};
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
  // Plan E task 11: a +10 rating moves its own area the right way (≥ 2 SE, ≤ 50%); a trait moves its starter's production ≤ 10%.
  const tweakRun = (tweak: string) => runCalibration({ units: planUnits(gamesToRun(), weeksPerUnit()), seed: 1, tweak });
  describe('sensitivity', () => {
    test('every +10 rating check passes', async () => {
      const x = await sensitivitySection(base!, tweakRun); console.log(x.text);
      expect(x.rows.filter(r => !r.pass).map(r => `${r.label}: ${(100 * r.relChange).toFixed(1)}%`)).toEqual([]);
    }, 14_400_000);
  });
  describe('traits', () => {
    test('every trait moves its starter within 10%', async () => {
      const x = await traitSection(base!, tweakRun); console.log(x.text);
      expect(x.rows.filter(r => !r.pass).map(r => `${r.traitId} (${r.cls}): ${(100 * r.change).toFixed(1)}%`)).toEqual([]);
    }, 3_600_000);
  });
  describe('kicking', () => { test('field goals by distance and kick-return security in band', () => checkArea('kicking')); });
  describe('spread', () => {
    test('home field, totals, margins, overtime, strength terciles and season leaders in band', () => checkArea('spread'));
    // Review Focus (plan E task 10).
    // Paired: the same matchups and seeds in a dome, in snow and in a 22 mph wind, so weather is the only difference (a season's
    // few dozen bad-weather games, played by other teams, cannot resolve a 10% effect). FG % from the make model itself.
    test('bad weather lowers scoring without breaking it', () => {
      const L = generateLeague(9, 16), N = Number(process.env.FGM_CAL_WEATHER_N ?? 120);
      const W: Record<string, Weather> = {
        dome: { roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 },
        snow: { roof: 'open', tempF: 28, windMph: 8, windAngle: 0.7, sky: 'snow', intensity: 0.6 },
        wind: { roof: 'open', tempF: 50, windMph: 22, windAngle: 0.7, sky: 'cloudy', intensity: 0 },
      };
      const pts = (w: Weather) => summarize(Array.from({ length: N }, (_, i) => measureGame(simulateGame({ league: L, homeId: L.teams[i % 16].id, awayId: L.teams[(i % 16 + 1 + (i >> 4) % 15) % 16].id, seed: 1000 + i, weather: w })))).perTeam.points;
      const dome = pts(W.dome), bad = (pts(W.snow) + pts(W.wind)) / 2;
      const k = actorWith({ kickPower: 69, kickAccuracy: 72 }, 'K'), fg = (w: Weather) => [30, 40, 50].reduce((a, y) => a + fgChance(k, y, { tags: conditionTags(w), wind: windFor(w, 1) }), 0) / 3;
      console.log(`bad weather (paired, ${N} games each): points ${bad.toFixed(1)} vs dome ${dome.toFixed(1)} (${(100 * bad / dome).toFixed(0)}%); FG 30/40/50 avg: dome ${(100 * fg(W.dome)).toFixed(1)}, snow ${(100 * fg(W.snow)).toFixed(1)}, wind ${(100 * fg(W.wind)).toFixed(1)}`);
      expect(bad / dome).toBeGreaterThanOrEqual(0.7); expect(bad / dome).toBeLessThanOrEqual(0.97);
      expect(fg(W.snow)).toBeLessThan(fg(W.dome)); expect(fg(W.wind)).toBeLessThan(fg(W.dome));
    }, 3_600_000);
    test('mismatched teams: the better team usually wins, upsets still happen', () => {
      const s = rows.filter(r => r.id.startsWith('strength.'));
      expect(s.filter(r => !r.pass).map(show)).toEqual([]);
    });
    test('overtime is rare and ties are rarer', () => {
      const ms = base!.measures, ties = ms.filter(m => m.lines[0].points === m.lines[1].points).length;
      const ot = rows.find(r => r.id === 'overtime')!;
      console.log(`overtime ${ot.value.toFixed(2)}%, ties ${(100 * ties / ms.length).toFixed(2)}%`);
      expect(ot.pass, show(ot)).toBe(true); expect(100 * ties / ms.length).toBeLessThanOrEqual(1);
    });
  });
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
