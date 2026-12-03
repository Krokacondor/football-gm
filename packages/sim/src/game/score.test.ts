import { expect, test } from 'vitest';
import { applyScrimmage, applyTry, endOfPlay, otCheck } from './score.js';
import { newGame, nextPeriod } from './state.js';

test('first down, turnover on downs, touchdown into try', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 40, down: 3 as const, distance: 4 };
  expect(applyScrimmage(s, { gain: 5, end: 'tackle', possessionChange: false }).state).toMatchObject({ down: 1, distance: 10, spot: 45 });
  expect(applyScrimmage(s, { gain: 2, end: 'tackle', possessionChange: false }).state).toMatchObject({ down: 4, distance: 2, spot: 42 });
  const fourth = applyScrimmage({ ...s, down: 4 }, { gain: 2, end: 'tackle', possessionChange: false }).state;
  expect(fourth).toMatchObject({ possession: 'away', spot: 58, down: 1 });
  const td = applyScrimmage({ ...s, spot: 95 }, { gain: 5, end: 'touchdown', possessionChange: false, scoredBy: 'offense' });
  expect(td.scored).toBe(6); expect(td.state.phase).toBe('try'); expect(td.state.score.home).toBe(6);
});
test('goal to go near the goal line; turnovers hand the ball over at the return spot; defensive touchdowns score for the defense', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 88, down: 1 as const, distance: 10 };
  expect(applyScrimmage(s, { gain: 4, end: 'tackle', possessionChange: false }).state).toMatchObject({ spot: 92, down: 2, distance: 6 });
  expect(applyScrimmage(s, { gain: 5, end: 'tackle', possessionChange: false }).state).toMatchObject({ spot: 93, down: 2, distance: 5 });
  expect(applyScrimmage({ ...s, spot: 85 }, { gain: 10, end: 'tackle', possessionChange: false }).state).toMatchObject({ spot: 95, down: 1, distance: 5 });
  expect(applyScrimmage(s, { gain: 10, end: 'interception', possessionChange: true, returnSpot: 30 }).state).toMatchObject({ possession: 'away', spot: 30, down: 1, distance: 10, phase: 'scrimmage' });
  const pick6 = applyScrimmage(s, { gain: 0, end: 'interception', possessionChange: true, scoredBy: 'defense' });
  expect(pick6.state.score).toEqual({ home: 0, away: 6 }); expect(pick6.state.possession).toBe('away'); expect(pick6.state.phase).toBe('try');
});
test('safety: 2 points to the defense, scored-on team free-kicks', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 2, down: 1 as const, distance: 10 };
  const r = applyScrimmage(s, { gain: -3, end: 'tackle', possessionChange: false, safety: true });
  expect(r.state.score.away).toBe(2); expect(r.state.phase).toBe('freeKick'); expect(r.state.possession).toBe('home'); expect(r.state.spot).toBe(20);
});
test('a touchdown as time expires still gets its try; a defensive foul at 0:00 gives an untimed down', () => {
  const s = { ...newGame({ openingKick: 'away' }), quarter: 4 as const, clock: 0, phase: 'try' as const };
  expect(endOfPlay(s, true, false).phase).toBe('try');
  expect(endOfPlay({ ...s, phase: 'scrimmage' }, true, true).untimedDown).toBe(true);
  expect(endOfPlay({ ...s, phase: 'scrimmage', score: { home: 7, away: 3 } }, true, false).phase).toBe('end');
  expect(endOfPlay({ ...s, phase: 'scrimmage', quarter: 1 }, true, false).quarter).toBe(2);
});
test('overtime: defensive score ends it; field goal each then next score wins; regular-season tie stands', () => {
  const ot = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 10, away: 10 } });
  expect(otCheck({ ...ot, possession: 'home' }, 'away', true).phase).toBe('end');
  let s = otCheck({ ...ot, possession: 'home', score: { home: 13, away: 10 }, ot: { possessions: { home: 1, away: 0 }, firstScore: null } }, 'home', false);
  expect(s.phase).not.toBe('end');
  s = otCheck({ ...s, score: { home: 13, away: 13 }, ot: { possessions: { home: 1, away: 1 }, firstScore: 'home' } }, 'away', false); expect(s.phase).not.toBe('end');
  expect(otCheck({ ...s, score: { home: 16, away: 13 } }, 'home', false).phase).toBe('end');
  expect(endOfPlay({ ...ot, clock: 0, phase: 'scrimmage' }, true, false).phase).toBe('end');
  expect(endOfPlay({ ...ot, playoff: true, clock: 0, phase: 'scrimmage' }, true, false).phase).not.toBe('end');
});
test('try: kick 1, two-point 2, defensive return 2 to the defense; the scoring team then kicks off', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'try' as const, possession: 'home' as const, score: { home: 6, away: 0 } };
  expect(applyTry(s, { kind: 'kick', good: true }).score).toEqual({ home: 7, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: true }).score).toEqual({ home: 8, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: false, defensiveReturn: true }).score).toEqual({ home: 6, away: 2 });
  expect(applyTry(s, { kind: 'kick', good: false })).toMatchObject({ phase: 'kickoff', possession: 'home', spot: 35 });
});
