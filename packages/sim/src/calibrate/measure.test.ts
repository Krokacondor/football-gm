import { expect, test } from 'vitest';
import type { GameRecord, GamePlayRecord } from '../game/game.js';
import { foulRows, grade, measureGame, summarize } from './measure.js';
import { DISTRIBUTIONS, LEADERS, TARGETS } from './targets.js';

// Minimal records: only the fields measureGame reads.
const actors = [
  { id: 'O:QB', playerId: 'q1', name: 'Q', pos: 'QB', side: 'home' }, { id: 'O:X', playerId: 'w1', name: 'W', pos: 'WR', side: 'home' },
  { id: 'O:RB', playerId: 'r1', name: 'R', pos: 'RB', side: 'home' }, { id: 'D:EDGE1', playerId: 'e1', name: 'E', pos: 'EDGE', side: 'away' },
  { id: 'D:CB1', playerId: 'c1', name: 'C', pos: 'CB', side: 'away' },
] as GamePlayRecord['actors'];
let idx = 0;
const play = (o: Partial<GamePlayRecord> & { ev?: string[]; evActor?: number[] }): GamePlayRecord => ({
  index: idx++, kind: 'play', phase: 'scrimmage', offense: 'home', down: 1, distance: 10, losX: 30, firstDownX: 40, drive: 1, quarter: 1,
  actors, events: (o.ev ?? ['snap']).map((k, i) => ({ t: 1 + i, kind: k, actor: o.evActor?.[i] })), flags: [], yards: 0, result: 'tackle', summary: '',
  scoreBefore: { home: 0, away: 0 }, scoreAfter: { home: 0, away: 0 }, clockBefore: 900, clockAfter: 870, timeouts: { home: 3, away: 3 },
  gap: { kind: 'huddle', seconds: 1 }, checks: [], frames: [], hz: 10, startT: 0, duration: 5, t0: 0, offenseCall: { id: 'x', name: 'x' }, defenseCall: { id: 'y', name: 'y' },
  ...o,
} as unknown as GamePlayRecord);
const box = () => ({ plays: 0, yards: 0, passYards: 0, rushYards: 0, firstDowns: 0, turnovers: 0, penalties: 0, penaltyYards: 0 });
const game = (plays: GamePlayRecord[], final = { home: 10, away: 7 }, extra: Partial<GameRecord> = {}): GameRecord => ({
  format: 2, engineVersion: 't', seed: 1, league: { seed: 1, teamCount: 32 }, home: { id: 'H' }, away: { id: 'A' }, plays, final, injuries: [], usage: { home: {}, away: {} },
  box: { home: box(), away: box(), passing: {}, rushing: {}, receiving: {}, snaps: {} }, decisions: [], site: {}, weather: { roof: 'open', tempF: 60, windMph: 5, windAngle: 0, sky: 'clear', intensity: 0 },
  ...extra,
} as unknown as GameRecord);
const home = (g: GameRecord) => measureGame(g).lines.find(l => l.home)!;

test('a sack is a dropback, not an attempt', () => {
  const l = home(game([play({ ev: ['snap', 'sack'], evActor: [0, 3], result: 'sack', yards: -7 }), play({ ev: ['snap', 'throw', 'catch'], evActor: [0, 1, 1], yards: 25 })]));
  expect(l).toMatchObject({ dropbacks: 2, attempts: 1, completions: 1, sacks: 1, passes20: 1, plays: 2 });
});
test('a scramble is a carry and a dropback', () => {
  const l = home(game([play({ ev: ['snap', 'scramble'], yards: 6 })]));
  expect(l).toMatchObject({ carries: 1, dropbacks: 1, scrambles: 1, attempts: 0 });
});
test('kneels and spikes are not plays, and neither is a snap wiped out by an accepted foul', () => {
  const l = home(game([play({ phase: 'kneel' }), play({ phase: 'spike' }), play({ ev: ['snap', 'handoff'], yards: 3 }),
    play({ ev: ['snap', 'handoff'], yards: 9, flags: [{ foul: 'holdingO', side: 'home', player: 'O:LT', accepted: true }] })]));
  expect(l.plays).toBe(1);
  expect(l.penalties).toBe(1);
});
test('third down converts at the marker or by touchdown; a fouled snap is not a third-down play', () => {
  const l = home(game([
    play({ down: 3, distance: 4, ev: ['snap', 'handoff'], yards: 4 }),
    play({ down: 3, distance: 8, ev: ['snap', 'handoff'], yards: 8, result: 'touchdown', score: { side: 'home', kind: 'touchdown' } }),
    play({ down: 3, distance: 6, ev: ['snap', 'handoff'], yards: 2, flags: [{ foul: 'holdingD', side: 'away', player: 'D:CB1', accepted: true }] }),
    play({ down: 3, distance: 5, ev: ['snap', 'handoff'], yards: 2 }),
  ]));
  expect(l).toMatchObject({ thirdDowns: 3, thirdConverted: 2 });
  expect(l.thirdDistances.sort()).toEqual([4, 5, 8]);
});
test('field goals are banded by distance', () => {
  const l = home(game([play({ kind: 'special', phase: 'fieldGoal', losX: 70, ev: ['snap', 'kick'], score: { side: 'home', kind: 'fieldGoal' } })]));
  expect(l).toMatchObject({ fga: 1, fgm: 1 });
  expect(l.fgByBand['40-49']).toEqual({ att: 1, made: 1 });
});
// Records keep the line of scrimmage on the absolute field (attack gives the direction): a team going −x at absolute 30 is at the opponent 30.
test('field goal distance and punt net read the line of scrimmage from the offense’s side of the field', () => {
  const fg = home(game([play({ kind: 'special', phase: 'fieldGoal', losX: 30, attack: -1, ev: ['snap', 'kick'], score: { side: 'home', kind: 'fieldGoal' } })]));
  expect(fg.fgByBand['40-49']).toEqual({ att: 1, made: 1 });
  // Home punts from its own 30 attacking −x (absolute 70); away starts at its own 25 attacking +x (absolute 25): net 45.
  const pn = home(game([play({ kind: 'special', phase: 'punt', losX: 70, attack: -1, ev: ['snap', 'kick'] }), play({ offense: 'away', losX: 25, attack: 1 })]));
  expect(pn.puntNetSum / pn.puntNets).toBe(45);
});
test('targets are credited by position, sacks and interceptions to the defender', () => {
  const m = measureGame(game([play({ ev: ['snap', 'throw', 'interception'], evActor: [0, 1, 4], result: 'interception' }), play({ ev: ['snap', 'sack'], evActor: [0, 3], result: 'sack' })]));
  const l = m.lines.find(x => x.home)!;
  expect(l.targetsByPosition).toEqual({ WR: 1 });
  expect(l.interceptions).toBe(1);
  expect(m.players.find(p => p.playerId === 'e1')!.sacks).toBe(1);
  expect(m.players.find(p => p.playerId === 'c1')!.interceptions).toBe(1);
});
test('summarize gives per-team means and home win share over decided games', () => {
  const won = measureGame(game([play({ ev: ['snap', 'handoff'], yards: 4 })], { home: 21, away: 14 }));
  const tie = measureGame(game([play({ quarter: 5, ev: ['snap', 'handoff'], yards: 4 })], { home: 17, away: 17 }));
  const s = summarize([won, tie]);
  expect(s.perTeam.homeWin).toBe(100);
  expect(s.perTeam.points).toBeCloseTo((21 + 14 + 17 + 17) / 4);
  expect(s.distributions.overtime).toBe(50);
});
test('grade flags values outside the band', () => {
  const s = summarize([measureGame(game([play({ ev: ['snap', 'handoff'], yards: 4 })]))]);
  s.perTeam.sacks = 7.2; s.perTeam.points = 23;
  const g = grade(s);
  expect(g.find(r => r.id === 'sacks')!.pass).toBe(false);
  expect(g.find(r => r.id === 'points')!.pass).toBe(true);
});
test('every target carries its NFL value inside its band', () => {
  for (const t of [...TARGETS, ...DISTRIBUTIONS, ...LEADERS]) {
    expect(t.nfl.y2025, t.id).toBeGreaterThanOrEqual(t.band[0]);
    expect(t.nfl.y2025, t.id).toBeLessThanOrEqual(t.band[1]);
  }
});

test('each foul is graded within half of its NFL rate, scaled by the share of flags accepted', () => {
  const rows = foulRows({ penaltiesByFoul: { holdingO: 1.0, dpi: 0.1 }, acceptanceShare: 80 }, { holdingO: 1.24, dpi: 0.51, neutralZone: 0.14 });
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  expect(by['foul.holdingO'].band[0]).toBeCloseTo(0.496, 3); expect(by['foul.holdingO'].band[1]).toBeCloseTo(1.488, 3);
  expect(by['foul.holdingO'].pass).toBe(true);
  expect(by['foul.dpi'].pass).toBe(false);
  expect(by['foul.neutralZone'].value).toBe(0); expect(by['foul.neutralZone'].pass).toBe(false);
});
