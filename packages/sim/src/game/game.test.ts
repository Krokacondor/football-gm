import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { ovr } from '../actors.js';
import { LIBRARY } from '../playbook/library/index.js';
import { weekOnePlans } from '../scrimmage.js';
import { ST_LIBRARY } from '../special/library.js';
import { sims } from '../testkit.js';
import { simulateGame, type GameOptions, type GameRecord } from './game.js';
import { d2Stats } from './probe.js';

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
  expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(ms).toBeLessThan(10000); expect(a.engineVersion).toBe('d2');
});
test('broadcast is short (15–30 minutes), huddles are cuts, and gap kinds follow the clock', () => {
  const g = simulateGame(opts(4)), mins = totalDuration(g) / 60; expect(mins).toBeGreaterThan(15); expect(mins).toBeLessThan(30);
  for (const p of g.plays.filter(p => p.gap.kind === 'huddle')) { expect(p.gap.seconds).toBeGreaterThanOrEqual(1); expect(p.gap.seconds).toBeLessThanOrEqual(2); }
  for (const p of g.plays.filter(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike')) { expect(p.gap.seconds).toBeGreaterThan(1); expect(p.gap.seconds).toBeLessThanOrEqual(25); }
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

test('rotation spreads defensive line snaps but not quarterback snaps', async () => {
  // A team whose top tackle has a backup within 12 overall who doesn't start elsewhere.
  const H = L.teams.find(t => { const d = t.depth.defense as Record<string, string[]>, by = new Map(t.players.map(p => [p.id, p])), starters = new Set(Object.values(d).map(x => x[0]));
    return 'DT1' in d && d.DT1.slice(1).some(id => !starters.has(id) && ovr(by.get(id)!, 'IDL') >= ovr(by.get(d.DT1[0])!, 'IDL') - 12); })!, A = L.teams.find(t => t.id !== H.id)!;
  const gs = await sims(3, s => simulateGame({ league: L, homeId: H.id, awayId: A.id, seed: 400 + s }));
  for (const g of gs) {
    if (g.injuries.some(i => i.playerId === H.depth.defense.DT1[0])) continue;   // hurt, he leaves the rotation
    const ran = (side: 'home' | 'away') => g.plays.filter(p => p.phase === 'scrimmage' && p.actors.length > 0 && p.offense === side).length;
    const dt = (g.box.snaps[H.depth.defense.DT1[0]] ?? 0) / ran('away'), qb = (g.box.snaps[H.depth.offense.QB[0]] ?? 0) / ran('home');
    expect(dt).toBeGreaterThanOrEqual(0.5); expect(dt).toBeLessThanOrEqual(0.9); expect(qb).toBe(1);
  }
});

test('injured players do not come back early', async () => {
  const gs = await sims(10, s => simulateGame({ league: L, homeId: L.teams[s].id, awayId: L.teams[s + 5].id, seed: 500 + s }));
  expect(gs.reduce((n, g) => n + g.injuries.length, 0)).toBeGreaterThan(0);
  for (const g of gs) for (const inj of g.injuries) {
    const later = g.plays.slice(inj.playIndex + 1).filter(p => p.actors.length > 0);
    const on = (p: GameRecord['plays'][number]) => p.actors.some(a => a.playerId === inj.playerId);
    if (inj.severity.kind === 'plays') expect(later.filter(p => p.phase === 'scrimmage').slice(0, inj.severity.plays).some(on)).toBe(false);
    else expect(later.some(on)).toBe(false);
    expect(g.plays.some(p => p.gap.kind === 'injury' && p.summary.startsWith(`Injury: ${inj.name}`))).toBe(true);
  }
});
test('every quarterback unavailable still yields a full game', () => {
  const qbs = L.teams.flatMap(t => t.players.filter(p => p.position === 'QB').map(p => p.id));
  const g = simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 9, unavailable: qbs });
  expect(g.plays.at(-1)!.summary).toBe('Final.');
  expect(g.plays.filter(p => p.phase === 'scrimmage' && p.actors.length > 0).length).toBeGreaterThan(80);
  expect(g.plays.some(p => p.actors.some(a => qbs.includes(a.playerId)))).toBe(false);
});
test('preseason games have fewer injuries', async () => {
  const count = async (preseason: boolean) => (await sims(20, s => simulateGame({ league: L, homeId: L.teams[s % 16].id, awayId: L.teams[(s + 7) % 16].id, seed: 600 + s, preseason })))
    .reduce((n, g) => n + g.injuries.length, 0);
  expect(await count(true)).toBeLessThan(await count(false));
});

test('games log adjustments', async () => {
  const gs = await sims(3, s => ({ s, g: simulateGame({ league: L, homeId: L.teams[s].id, awayId: L.teams[s + 8].id, seed: 800 + s }) }));
  expect(gs.flatMap(({ g }) => g.decisions.filter(d => d.kind === 'adjustment')).length).toBeGreaterThan(0);
  for (const { s, g } of gs) {
    const H = L.teams[s], A = L.teams[s + 8], ids = { home: new Set(weekOnePlans(L, H, A, LIBRARY).offense.playIds), away: new Set(weekOnePlans(L, A, H, LIBRARY).offense.playIds) };
    for (const p of g.plays) if (p.phase === 'scrimmage' && p.actors.length) expect(ids[p.offense].has(p.offenseCall.id)).toBe(true);
  }
});

test('D2 probe stays in sane bounds', async () => {
  const gs = await sims(20, s => simulateGame({ league: L, homeId: L.teams[s % 16].id, awayId: L.teams[(s + 5) % 16].id, seed: 1000 + s }));
  const p = d2Stats(gs);
  expect(gs[0].engineVersion).toBe('d2');
  expect(p.injuries).toBeGreaterThanOrEqual(0.5); expect(p.injuries).toBeLessThanOrEqual(8);
  expect(p.motion).toBeGreaterThanOrEqual(0.1); expect(p.motion).toBeLessThanOrEqual(0.6);
  expect(p.audibles).toBeGreaterThanOrEqual(0.005); expect(p.audibles).toBeLessThanOrEqual(0.1);
  expect(p.defChecks).toBeGreaterThanOrEqual(0.01); expect(p.defChecks).toBeLessThanOrEqual(0.15);
  expect(p.disguise).toBeGreaterThanOrEqual(0.05); expect(p.disguise).toBeLessThanOrEqual(0.5);
});
