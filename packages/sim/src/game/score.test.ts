import { expect, test } from 'vitest';
import { applyScrimmage, applyTry, blockedKickKept, endOfPlay, kickingTeamRecovers, otCheck, returnTouchdown, startPossession } from './score.js';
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
test('end of a period (NFL 4-8-2): a try is still played; an accepted defensive foul lets the offense take an untimed down at the end of a half; offsetting fouls always do', () => {
  const s = { ...newGame({ openingKick: 'away' }), quarter: 4 as const, clock: 0, phase: 'try' as const };
  expect(endOfPlay(s, true, 'none').phase).toBe('try');
  expect(endOfPlay(s, true, 'defense').untimedDown).toBe(false);   // a foul on the scoring play: the try is the extra down
  const sc = { ...s, phase: 'scrimmage' as const, possession: 'home' as const };
  expect(endOfPlay(sc, true, 'defense').untimedDown).toBe(true);
  expect(endOfPlay({ ...sc, score: { home: 10, away: 7 } }, true, 'defense').phase).toBe('end');   // leading: the offense declines the extension
  expect(endOfPlay({ ...sc, quarter: 2 }, true, 'offsetting').untimedDown).toBe(true);
  expect(endOfPlay({ ...sc, quarter: 2 }, true, 'offense').quarter).toBe(3);
  expect(endOfPlay({ ...sc, quarter: 1 }, true, 'defense')).toMatchObject({ quarter: 2, untimedDown: false });   // no extension after the 1st or 3rd
  expect(endOfPlay({ ...sc, score: { home: 7, away: 3 } }, true, 'none').phase).toBe('end');
});
test('overtime: defensive score ends it; field goal each then next score wins; regular-season tie stands', () => {
  const ot = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 10, away: 10 } });
  expect(otCheck({ ...ot, possession: 'home' }, 'away', 'defensive').phase).toBe('end');
  let s = otCheck({ ...ot, possession: 'home', score: { home: 13, away: 10 }, ot: { possessions: { home: 1, away: 0 }, firstScore: null } }, 'home', 'fieldGoal');
  expect(s.phase).not.toBe('end');
  s = otCheck({ ...s, score: { home: 13, away: 13 }, ot: { possessions: { home: 1, away: 1 }, firstScore: 'home' } }, 'away', 'fieldGoal'); expect(s.phase).not.toBe('end');
  expect(otCheck({ ...s, score: { home: 16, away: 13 } }, 'home', 'fieldGoal').phase).toBe('end');
  expect(endOfPlay({ ...ot, clock: 0, phase: 'scrimmage' }, true, 'none').phase).toBe('end');
  expect(endOfPlay({ ...ot, playoff: true, clock: 0, phase: 'scrimmage' }, true, 'none').phase).not.toBe('end');
});
test('try: kick 1, two-point 2, defensive return 2 to the defense; the scoring team then kicks off', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'try' as const, possession: 'home' as const, score: { home: 6, away: 0 } };
  expect(applyTry(s, { kind: 'kick', good: true }).score).toEqual({ home: 7, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: true }).score).toEqual({ home: 8, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: false, defensiveReturn: true }).score).toEqual({ home: 6, away: 2 });
  expect(applyTry(s, { kind: 'kick', good: false })).toMatchObject({ phase: 'kickoff', possession: 'home', spot: 35 });
});

const otState = (score: { home: number; away: number }, possessions: { home: number; away: number }, possession: 'home' | 'away' = 'home') => {
  const ot = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 0, away: 0 } });
  return { ...ot, phase: 'scrimmage' as const, possession, spot: 50, score, ot: { possessions, firstScore: null } };
};
test('overtime: a safety ends it', () => {
  const s = applyScrimmage({ ...otState({ home: 3, away: 3 }, { home: 1, away: 1 }), spot: 2 }, { gain: -3, end: 'tackle', possessionChange: false, safety: true }).state;
  expect(s.score.away).toBe(5); expect(s.phase).toBe('end');
});
test("overtime: the second team's touchdown goes to its try when it still trails, and ends it when it leads", () => {
  const td = { gain: 10, end: 'touchdown' as const, possessionChange: false, scoredBy: 'offense' as const };
  expect(applyScrimmage(otState({ home: 7, away: 0 }, { home: 1, away: 1 }, 'away'), td).state).toMatchObject({ phase: 'try', score: { home: 7, away: 6 } });
  expect(applyScrimmage(otState({ home: 3, away: 0 }, { home: 1, away: 1 }, 'away'), td).state.phase).toBe('end');
  expect(applyScrimmage(otState({ home: 0, away: 0 }, { home: 1, away: 0 }), td).state.phase).toBe('try');
});
test('overtime: a try that leaves the score different once both teams have had the ball ends it', () => {
  const t = { ...otState({ home: 6, away: 6 }, { home: 1, away: 1 }, 'away'), phase: 'try' as const };
  expect(applyTry(t, { kind: 'kick', good: true }).phase).toBe('end');
  expect(applyTry({ ...t, score: { home: 7, away: 6 } }, { kind: 'kick', good: true }).phase).toBe('kickoff');
  expect(applyTry({ ...t, ot: { possessions: { home: 0, away: 1 }, firstScore: null } }, { kind: 'kick', good: true }).phase).toBe('kickoff');
});
test("overtime: when the second team's possession ends behind, the game ends", () => {
  expect(startPossession(otState({ home: 7, away: 0 }, { home: 1, away: 1 }, 'away'), 'home', 30).phase).toBe('end');
  expect(startPossession(otState({ home: 7, away: 7 }, { home: 1, away: 1 }, 'away'), 'home', 30).phase).toBe('scrimmage');
  expect(startPossession(otState({ home: 7, away: 0 }, { home: 1, away: 0 }), 'away', 25).phase).toBe('scrimmage');
});
test("overtime: an opening-kickoff return touchdown is the receivers' possession and goes to the try; a punt return touchdown ends it", () => {
  const ko = { ...otState({ home: 10, away: 10 }, { home: 0, away: 0 }), phase: 'kickoff' as const };
  const k = returnTouchdown(ko, 'away', true);
  expect(k).toMatchObject({ phase: 'try', possession: 'away', score: { home: 10, away: 16 } }); expect(k.ot!.possessions.away).toBe(1);
  expect(returnTouchdown(otState({ home: 10, away: 10 }, { home: 1, away: 0 }), 'away', false).phase).toBe('end');
  expect(returnTouchdown({ ...newGame({ openingKick: 'home' }), phase: 'scrimmage' }, 'away', false)).toMatchObject({ phase: 'try', possession: 'away', spot: 85 });
});
test("overtime: a kickoff the kicking team recovers counts as the receivers' chance to possess (NFL 16-1-5c)", () => {
  const ko = (score: { home: number; away: number }) => ({ ...otState(score, { home: 1, away: 0 }), phase: 'kickoff' as const, possession: 'home' as const });
  expect(kickingTeamRecovers(ko({ home: 3, away: 0 }), 'home', 46, true).phase).toBe('end');
  expect(kickingTeamRecovers(ko({ home: 0, away: 0 }), 'home', 46, true)).toMatchObject({ phase: 'scrimmage', possession: 'home', spot: 46 });
  expect(kickingTeamRecovers({ ...newGame({ openingKick: 'home' }), phase: 'kickoff' }, 'home', 46, true)).toMatchObject({ phase: 'scrimmage', possession: 'home', down: 1 });
});
test('a blocked kick the kicking team recovers behind the line: same series (NFL 9-3-1); on 4th down a turnover on downs unless it reached the line to gain', () => {
  const at = (down: 1 | 2 | 3 | 4, distance: number) => ({ ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 70, down, distance });
  expect(blockedKickKept(at(2, 8), 62)).toMatchObject({ possession: 'home', spot: 62, down: 3, distance: 16 });
  expect(blockedKickKept(at(4, 3), 62)).toMatchObject({ possession: 'away', spot: 38, down: 1 });
  expect(blockedKickKept(at(4, 3), 74)).toMatchObject({ possession: 'home', spot: 74, down: 1, distance: 10 });
});
