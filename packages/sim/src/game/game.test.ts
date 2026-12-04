import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { LIBRARY } from '../playbook/library/index.js';
import { weekOnePlans } from '../scrimmage.js';
import { ST_LIBRARY } from '../special/library.js';
import { sims } from '../testkit.js';
import { simulateGame, type GameOptions, type GameRecord } from './game.js';

vi.setConfig({ testTimeout: 600000 });
const L = generateLeague(7, 16);
const opts = (seed: number): GameOptions => ({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed });
const POINTS = { touchdown: 6, fieldGoal: 3, extraPoint: 1, twoPoint: 2, safety: 2, defensiveTwo: 2 } as const;
/** Points re-added from each play's scoring result (a fixed table, independent of the game loop's arithmetic). */
function scoreFromEvents(g: GameRecord): { home: number; away: number } {
  const s = { home: 0, away: 0 };
  for (const p of g.plays) if (p.score) s[p.score.side] += POINTS[p.score.kind];
  return s;
}
const totalDuration = (g: GameRecord) => { const p = g.plays.at(-1)!; return p.startT + p.duration + p.gap.seconds; };

test('a full game is legal: four quarters, consistent score, clock never negative, timeouts within bounds', () => {
  const g = simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 1 });
  expect(Math.max(...g.plays.map(p => p.quarter))).toBeGreaterThanOrEqual(4);
  for (const p of g.plays) { expect(p.clockAfter).toBeGreaterThanOrEqual(0); expect(p.timeouts.home).toBeGreaterThanOrEqual(0); expect(p.timeouts.home).toBeLessThanOrEqual(3); }
  expect(g.final).toEqual(g.plays.at(-1)!.scoreAfter);
  expect(scoreFromEvents(g)).toEqual(g.final);
});
test('every scrimmage call comes from that week\'s game plan; every kick from the special-teams library', () => {
  const P = { home: weekOnePlans(L, L.teams[0], L.teams[1], LIBRARY), away: weekOnePlans(L, L.teams[1], L.teams[0], LIBRARY) };
  const g = simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 2, plans: P });
  for (const p of g.plays.filter(p => p.kind === 'play' && p.phase === 'scrimmage')) expect(P[p.offense].offense.playIds).toContain(p.offenseCall.id);
  for (const p of g.plays.filter(p => p.kind === 'special')) expect(ST_LIBRARY.map(s => s.id)).toContain(p.offenseCall.id);
});
test('deterministic, and runs in under 10 seconds', () => {
  const t0 = performance.now(), a = simulateGame(opts(3)), ms = performance.now() - t0, b = simulateGame(opts(3));
  expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(ms).toBeLessThan(10000); expect(a.engineVersion).toBe('d1');
});
test('broadcast is short (15–30 minutes), huddles are cuts, and gap kinds follow the clock', () => {
  const g = simulateGame(opts(4)), mins = totalDuration(g) / 60; expect(mins).toBeGreaterThan(15); expect(mins).toBeLessThan(30);
  for (const p of g.plays.filter(p => p.gap.kind === 'huddle')) { expect(p.gap.seconds).toBeGreaterThanOrEqual(1); expect(p.gap.seconds).toBeLessThanOrEqual(2); }
  for (const p of g.plays.filter(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike')) { expect(p.gap.seconds).toBeGreaterThan(1); expect(p.gap.seconds).toBeLessThanOrEqual(10); }
  const late = g.plays.filter(p => p.quarter === 4 && p.clockBefore < 120 && p.phase === 'scrimmage');
  // A trailing offense in the last two minutes snaps in a hurry (it may score on its first snap, so ask only when it ran several).
  const chasing = late.filter(p => p.kind === 'play' && p.scoreBefore[p.offense] < p.scoreBefore[p.offense === 'home' ? 'away' : 'home']);
  if (chasing.length >= 3) expect(chasing.some(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike')).toBe(true);
});
test('across 20 games: kickoffs, punts, field goals, a two-point try or safety, penalties and both teams scoring all appear', async () => {
  const gs = await sims(20, s => simulateGame(opts(100 + s))), phases = new Set(gs.flatMap(g => g.plays.map(p => p.phase)));
  for (const ph of ['kickoff', 'punt', 'fieldGoal', 'try']) expect(phases.has(ph as never)).toBe(true);
  expect(gs.some(g => g.plays.some(p => p.flags.some(f => f.accepted)))).toBe(true);
  expect(gs.some(g => g.plays.some(p => p.score?.kind === 'twoPoint' || p.score?.kind === 'safety'))).toBe(true);
  expect(gs.every(g => g.final.home + g.final.away > 0)).toBe(true);
  expect(gs.some(g => g.final.home > 0 && g.final.away > 0)).toBe(true);
});
