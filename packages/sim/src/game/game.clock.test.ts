import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { sims } from '../testkit.js';
import { simulateGame, type GameRecord } from './game.js';

vi.setConfig({ testTimeout: 600000 });
const L = generateLeague(7, 16);
let games: GameRecord[] = [];
const all = async () => (games.length ? games : (games = await sims(8, s => simulateGame({ league: L, homeId: L.teams[2 * (s % 8)].id, awayId: L.teams[2 * (s % 8) + 1].id, seed: 200 + s }))));

test('a leading team never kneels away fourth down with time left', async () => {
  for (const g of await all()) for (const p of g.plays.filter(p => p.offenseCall.id === 'kneel' && p.down === 4)) expect(p.clockAfter).toBe(0);
});
test('the play clock runs before a punt or field goal when the clock was running', async () => {
  let n = 0;
  for (const g of await all()) g.plays.forEach((p, i) => {
    const prev = g.plays[i - 1];
    if ((p.phase !== 'punt' && p.phase !== 'fieldGoal') || !prev || prev.kind !== 'play' || prev.phase !== 'scrimmage' || prev.offense !== p.offense) return;
    if (prev.result !== 'tackle' || prev.flags.some(f => f.accepted) || prev.quarter !== p.quarter || prev.clockAfter === 0) return;
    n++; expect(p.clockBefore).toBeLessThan(prev.clockAfter);
  });
  expect(n).toBeGreaterThan(20);
});
test('a touchdown as the period runs out still gets its try before the period ends (seeds where it happens)', () => {
  for (const k of [5, 9, 11]) {
    const g = simulateGame({ league: L, homeId: L.teams[2 * (k % 8)].id, awayId: L.teams[2 * (k % 8) + 1].id, seed: 300 + k });
    const i = g.plays.findIndex(p => p.kind === 'play' && p.phase === 'scrimmage' && p.clockAfter === 0 && p.score?.kind === 'touchdown');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(g.plays[i + 1]).toMatchObject({ phase: 'try', quarter: g.plays[i].quarter });
  }
});
