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
// Plan E (found by the test above): a trailing team snapped with 0:01 left on a running clock, even at the end of the 1st quarter.
// The fastest snap on a running clock (the race to spike) takes 6 s; with less the period ends, and quarters 1 and 3 have no race at all.
test('nobody snaps on a running clock faster than a 6-second race, and nobody races the end of the 1st or 3rd quarter', async () => {
  let n = 0;
  for (const g of await all()) g.plays.forEach((p, i) => {
    const prev = g.plays[i - 1];
    if (p.kind !== 'play' || !prev || prev.kind !== 'play' || prev.phase !== 'scrimmage' || prev.result !== 'tackle' || prev.flags.some(f => f.accepted)) return;
    if (prev.quarter !== p.quarter || prev.clockAfter === 0 || p.phase === 'try' || p.offense !== prev.offense) return;   // a change of possession stops the clock
    n++; expect(prev.clockAfter! - p.clockBefore!, `${prev.summary} -> ${p.summary}`).toBeGreaterThanOrEqual(6);
    if (p.quarter === 1 || p.quarter === 3) expect(prev.clockAfter! - p.clockBefore!).toBeGreaterThanOrEqual(8);   // hurry-up minimum (decide.ts snapSeconds)
  });
  expect(n).toBeGreaterThan(100);
});
test('a touchdown as the period runs out still gets its try before the period ends', async () => {
  let found = 0;
  for (let k = 0; k < 150 && found < 1; k++) {   // rare: a few per hundred games
    await new Promise<void>(r => setImmediate(r));   // final review: up to 150 games in one synchronous stretch timed out vitest's worker RPC
    const g = simulateGame({ league: L, homeId: L.teams[2 * (k % 8)].id, awayId: L.teams[2 * (k % 8) + 1].id, seed: 300 + k });
    g.plays.forEach((p, i) => {
      if (p.kind !== 'play' || p.phase !== 'scrimmage' || p.clockAfter !== 0 || p.score?.kind !== 'touchdown') return;
      found++; expect(g.plays[i + 1]).toMatchObject({ phase: 'try', quarter: p.quarter });
    });
  }
  expect(found).toBeGreaterThan(0);
}, 600000);
test('teams change goals after the 1st and 3rd quarters: each team attacks opposite ways in Q1 and Q2, and in Q3 and Q4', async () => {
  for (const g of await all()) {
    const dirs = (q: number) => new Set(g.plays.filter(p => p.kind === 'play' && p.quarter === q && p.offense === 'home' && p.frames.length).map(p => p.attack));
    for (const [a, b] of [[1, 2], [3, 4]]) { const da = dirs(a), db = dirs(b); expect(da.size).toBe(1); expect(db.size).toBe(1); expect([...da][0]).toBe(-[...db][0]!); }
    // The ball is snapped at the line of scrimmage, whichever way the offense attacks.
    for (const p of g.plays.filter(p => p.kind === 'play' && p.phase === 'scrimmage' && p.frames.length)) expect(Math.abs(p.frames[0][44] / 20 - p.losX)).toBeLessThan(1.5);
  }
});
test('flags on kick returns are enforced: an accepted one moves the ball, and the next snap is where the flag put it', async () => {
  // Search games (the 8 shared ones first, then more seeds) until accepted kick-return flags turn up.
  let n = 0;
  const pool = [...await all()];
  for (let seed = 300; n < 2 && seed < 360; seed++) {
    const g = pool.shift() ?? simulateGame({ league: L, homeId: L.teams[2 * (seed % 8)].id, awayId: L.teams[2 * (seed % 8) + 1].id, seed });
    if (!pool.length) await new Promise<void>(r => setImmediate(r));
    g.plays.forEach((p, i) => {
    if (p.kind !== 'special' || !p.flags.some(f => f.accepted) || !/then the flag/.test(p.summary)) return;
    n++;
    const next = g.plays.slice(i + 1).find(q => q.kind === 'play' || q.kind === 'marker'), at = Number(/at their own (\d+)/.exec(p.summary)![1]);
    const own = next!.attack! > 0 ? next!.losX : 100 - next!.losX;
    expect(next!.offense).not.toBe(p.offense); expect(own).toBe(at);
    });
  }
  expect(n).toBeGreaterThan(0);
});
