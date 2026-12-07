import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { makeActor } from '../actors.js';
import { chasePassShift, convertChance, fourthDown, garbageTime, protectLead } from './decide.js';
import { newGame, type GameState } from './state.js';
import { winProbability } from './wp.js';

const L = generateLeague(7, 16), T = L.teams[0];
const HCS = L.coaches.filter(c => c.role === 'HC');
const actorOf = (pos: 'K' | 'P') => { const p = T.players.find(p => p.position === pos)!; return makeActor(p, 'O', pos, 0, 0, 0); };
const kicker = actorOf('K'), punter = actorOf('P');
/** A home-possession fourth down; margin is home minus away. */
const at = (o: { q: 1 | 2 | 3 | 4; clock: number; spot: number; distance: number; margin?: number }): GameState =>
  ({ ...newGame({ openingKick: 'away' }), quarter: o.q, clock: o.clock, phase: 'scrimmage', possession: 'home', spot: o.spot, down: 4, distance: o.distance, score: { home: 20 + (o.margin ?? 0), away: 20 } });
const gs = (o: { q: 1 | 2 | 3 | 4; clock: number; margin: number }): GameState =>
  ({ ...newGame({ openingKick: 'away' }), quarter: o.q, clock: o.clock, phase: 'scrimmage', possession: 'home', spot: 25, down: 1, distance: 10, score: { home: 20 + o.margin, away: 20 } });
type Override = { aggression?: number; gameManagement?: number; temperament?: number };
const tweak = (c: Coach, o: Override): Coach => ({ ...c,
  preferences: { ...c.preferences, ...(o.aggression !== undefined ? { aggression: o.aggression } : {}) },
  ratings: { ...c.ratings, ...(o.gameManagement !== undefined ? { gameManagement: o.gameManagement } : {}) },
  personality: { ...c.personality, ...(o.temperament !== undefined ? { temperament: o.temperament } : {}) } });
const rateFor = (s: GameState, choice: string, o: Override = {}) =>
  Array.from({ length: 200 }, (_, i) => fourthDown({ s, hc: tweak(HCS[i % HCS.length], o), kicker, punter, offenseRating: 70, rng: createRng(i + 1) }).choice).filter(c => c === choice).length / 200;
const rate = (s: GameState, choice: string) => rateFor(s, choice);

test('fourth and 15 at your own 20 in the first quarter is a punt for everyone', () => { expect(rate(at({ q: 1, clock: 600, spot: 20, distance: 15 }), 'punt')).toBe(1); });
test('down 2, fourth and 5 at the opponent 20 with 0:04 left: field goal', () => { expect(rate(at({ q: 4, clock: 4, spot: 80, distance: 5, margin: -2 }), 'fieldGoal')).toBe(1); });
// Final review (plan E): a long kick that wins at the gun is worth trying even when it is below the ordinary in-range floor.
test('down 2 with 0:03 left: a 58-yard try (about 1 in 3) rather than a hopeless fourth and 10; never a 75-yarder', () => {
  const p = T.players.find(x => x.position === 'K')!, k60 = makeActor({ ...p, traits: [], ratings: { ...p.ratings, kickPower: 60, kickAccuracy: 60 } }, 'O', 'K', 0, 0, 0);
  const choose = (spot: number) => Array.from({ length: 100 }, (_, i) => fourthDown({ s: at({ q: 4, clock: 3, spot, distance: 10, margin: -2 }), hc: HCS[i % HCS.length], kicker: k60, punter, offenseRating: 70, rng: createRng(i + 1) }).choice);
  expect(choose(59).filter(c => c === 'fieldGoal').length).toBeGreaterThanOrEqual(95);
  expect(choose(42).filter(c => c === 'fieldGoal').length).toBe(0);
});
test('down 4 on the last play: never a punt and never a field goal', () => { expect(rate(at({ q: 4, clock: 3, spot: 60, distance: 8, margin: -4 }), 'go')).toBe(1); });
test('fourth and 1 at midfield splits coaches, and aggressive coaches go more', () => {
  const s = at({ q: 2, clock: 500, spot: 50, distance: 1 }); expect(rate(s, 'go')).toBeGreaterThan(0.2); expect(rate(s, 'go')).toBeLessThan(0.95);
  expect(rateFor(s, 'go', { aggression: 85 })).toBeGreaterThan(rateFor(s, 'go', { aggression: 15 }));
});
test('a poor game manager makes believable mistakes, never absurd ones', () => {
  const s = at({ q: 3, clock: 400, spot: 62, distance: 3 }), poor = rateFor(s, 'fieldGoal', { gameManagement: 30 }), good = rateFor(s, 'fieldGoal', { gameManagement: 90 });
  expect(Math.abs(poor - good)).toBeGreaterThan(0.05);
  expect(rateFor(at({ q: 4, clock: 3, spot: 60, distance: 8, margin: -4 }), 'punt', { gameManagement: 1 })).toBe(0);
});
test('win probability: leading late is near 1, ties at kickoff near 0.5, monotonic in margin', () => {
  expect(winProbability(gs({ q: 4, clock: 30, margin: 10 }), 'home')).toBeGreaterThan(0.97); expect(Math.abs(winProbability(gs({ q: 1, clock: 900, margin: 0 }), 'home') - 0.5)).toBeLessThan(0.08);
  const ws = [-14, -7, -3, 0, 3, 7, 14].map(m => winProbability(gs({ q: 3, clock: 300, margin: m }), 'home'));
  for (let k = 1; k < ws.length; k++) expect(ws[k]).toBeGreaterThan(ws[k - 1]);
  expect(winProbability(gs({ q: 3, clock: 300, margin: 3 }), 'home') + winProbability(gs({ q: 3, clock: 300, margin: 3 }), 'away')).toBeCloseTo(1, 6);
});
test('garbage time only when the game is truly decided, and only for the leading team', () => {
  const at = (q: 3 | 4, clock: number, home: number, away: number) => ({ ...newGame({ openingKick: 'away' }), quarter: q, clock, phase: 'scrimmage' as const, possession: 'home' as const, score: { home, away } });
  expect(garbageTime(at(4, 90, 24, 7), 'home')).toBe(true);
  expect(garbageTime(at(4, 90, 24, 7), 'away')).toBe(false);
  expect(garbageTime(at(4, 90, 23, 7), 'home')).toBe(false);
  expect(garbageTime(at(4, 300, 31, 7), 'home')).toBe(false);
  expect(garbageTime(at(4, 300, 32, 7), 'home')).toBe(true);
  expect(garbageTime(at(3, 60, 45, 0), 'home')).toBe(false);
});

// Plan E task 8: the coach's conversion estimate is the sim's own measured third/fourth-down conversion by distance (544-game gate,
// commit 9b724a0 + snap window, ledger 'Task 8: fixture'), as fgChance is the kicker's measured make rate.
const MEASURED_CONVERSION: Record<number, number> = { 1: 0.782, 3: 0.514, 6: 0.336, 10: 0.218 };
test('convertChance matches measured conversion within 6 points at 1, 3, 6 and 10 yards', () => {
  for (const [d, m] of Object.entries(MEASURED_CONVERSION)) expect(Math.abs(convertChance(Number(d), 70) - m), `${d} yd`).toBeLessThanOrEqual(0.06);
});

// Plan E task 10: games were decided by 9+ too often (one-score 42–46%, NFL 53%): a defense with a late lead kept blitzing and
// playing man. It now protects the lead — zone, no blitz, calls built to stop the deep ball — and gives up the underneath.
test('a defense protecting a late lead plays soft: zone, no blitz, take away the deep ball', () => {
  const at = (q: 3 | 4, clock: number, home: number, away: number) => ({ ...newGame({ openingKick: 'away' }), quarter: q, clock, phase: 'scrimmage' as const, possession: 'away' as const, score: { home, away } });
  const soft = protectLead(at(4, 300, 24, 14), 'home');
  expect(soft.blitzShift).toBeLessThanOrEqual(-0.5); expect(soft.manShift).toBeLessThanOrEqual(-0.5); expect(soft.stopsBias?.deep).toBeGreaterThan(0);
  expect(protectLead(at(4, 300, 24, 14), 'away')).toEqual({});   // the trailing defense does not
  expect(protectLead(at(4, 300, 21, 14), 'home')).toEqual({});   // a one-score lead is still played straight (protecting it gave away wins)
  expect(protectLead(at(4, 600, 24, 14), 'home')).toEqual({});   // ten minutes is too early
  expect(protectLead(at(3, 300, 24, 14), 'home')).toEqual({});
});

// Plan E task 10: the four-minute offense — a team ahead late runs the ball and the clock instead of stretching the lead (one-score 43%).
test('a team leading in the last 5:00 runs the ball; one trailing late throws', () => {
  const at = (q: 3 | 4, clock: number, home: number, away: number) => ({ ...newGame({ openingKick: 'away' }), quarter: q, clock, phase: 'scrimmage' as const, possession: 'home' as const, score: { home, away } });
  expect(chasePassShift(at(4, 280, 20, 14), 'home')).toBeLessThanOrEqual(-20);
  expect(chasePassShift(at(4, 280, 20, 14), 'away')).toBeGreaterThanOrEqual(0);
  expect(chasePassShift(at(4, 400, 20, 14), 'home')).toBe(0);
  expect(chasePassShift(at(3, 280, 20, 14), 'home')).toBe(0);
  expect(chasePassShift(at(4, 280, 14, 14), 'home')).toBe(0);
});
