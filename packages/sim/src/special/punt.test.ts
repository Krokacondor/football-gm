import { expect, test, vi } from 'vitest';
import { generateLeague, type Team } from '@fgm/people';
import { frac, mean, range } from '../testkit.js';
import { ST_LIBRARY } from './library.js';
import { simulateSpecial, type SpecialResult } from './play.js';

vi.setConfig({ testTimeout: 300000 });
const L = generateLeague(7, 16), sp = (id: string) => ST_LIBRARY.find(p => p.id === id)!;
const setPos = (t: Team, pos: string, over: Record<string, number>): Team => ({ ...t, players: t.players.map(p => (p.position === pos ? { ...p, ratings: { ...p.ratings, ...over } } : p)) });
function punt(play: string, ret: string, seed: number, o: { punter?: number; snapper?: number; losX?: number } = {}): SpecialResult {
  let kicking = L.teams[0];
  if (o.punter !== undefined) kicking = setPos(kicking, 'P', { puntPower: o.punter, puntAccuracy: o.punter, hangTime: o.punter });
  if (o.snapper !== undefined) kicking = setPos(kicking, 'LS', { longSnap: o.snapper });
  return simulateSpecial({ kicking, receiving: L.teams[1], play: sp(play), ret: sp(ret), losX: o.losX ?? 30, losY: 0, seed, fatigue: new Map() });
}

test('gross punt distance and hang follow the punter', () => {
  const good = mean(range(150).map(s => punt('p-standard', 'pr-middle', s, { punter: 85 }).kick.distance)), weak = mean(range(150).map(s => punt('p-standard', 'pr-middle', s, { punter: 50 }).kick.distance));
  expect(good).toBeGreaterThan(weak + 4);
});
test('fair catches, returns and touchbacks all happen; pooch punts from midfield land inside the 20 more often', () => {
  const rs = range(300).map(s => punt('p-standard', 'pr-middle', s));
  expect(frac(rs, r => r.kick.fairCatch)).toBeGreaterThan(0.1); expect(frac(rs, r => !r.kick.fairCatch && !r.kick.touchback)).toBeGreaterThan(0.3);
  const inside = (id: string) => frac(range(200).map(s => punt(id, 'pr-safe', s, { losX: 55 })), r => r.outcome.returnSpot! <= 20 && !r.kick.touchback);
  expect(inside('p-pooch')).toBeGreaterThan(inside('p-standard'));
});
test('blocks happen against an all-out rush and are rare otherwise', () => {
  expect(frac(range(300).map(s => punt('p-standard', 'pr-block', s)), r => r.kick.blocked)).toBeGreaterThan(frac(range(300).map(s => punt('p-standard', 'pr-safe', s)), r => r.kick.blocked));
});
test('a downed or fair-caught punt gives the receiving team the ball; every punt ends with a whistle', () => {
  for (const r of range(120).map(s => punt('p-standard', 'pr-middle', s))) {
    expect(r.outcome.end).not.toBe('timeout');
    if (!r.kick.muffed && !r.kick.blocked) { expect(r.outcome.possessionChange).toBe(true); expect(r.outcome.returnSpot ?? 0).toBeGreaterThanOrEqual(1); }
  }
});
test('a snap over the punter\'s head out of the end zone is a safety', () => {
  let found = false;
  for (let s = 0; s < 4000 && !found; s++) found = !!punt('p-standard', 'pr-middle', s, { losX: 3, snapper: 20 }).outcome.safety;
  expect(found).toBe(true);
});
