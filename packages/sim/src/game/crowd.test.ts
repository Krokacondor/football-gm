import { generateLeague, type Team } from '@fgm/people';
import { expect, test } from 'vitest';
import { crowdNoise } from './crowd.js';
import { newGame, type GameState } from './state.js';

const t = generateLeague(7, 16).teams[0];
const team = (fanSupport: number, dome: boolean): Team => ({ ...t, fanSupport, home: { ...t.home, dome } });
const s: GameState = { ...newGame({ openingKick: 'away' }), quarter: 2, phase: 'scrimmage' };

test('more fans, more noise', () => {
  expect(crowdNoise(team(90, false), s, 'away')).toBeGreaterThan(crowdNoise(team(30, false), s, 'away'));
  expect(crowdNoise(team(50, false), s, 'away')).toBeCloseTo(0.55, 5);
});
test('the home offense hears its own cadence', () => {
  expect(crowdNoise(team(99, true), s, 'home')).toBe(0);
});
test('a dome is louder', () => {
  expect(crowdNoise(team(50, true), s, 'away')).toBeCloseTo(0.55 * 1.25, 5);
});
test('a close fourth quarter adds 0.2, capped at 1', () => {
  const q4 = { ...s, quarter: 4 as const, score: { home: 20, away: 14 } };
  expect(crowdNoise(team(50, false), q4, 'away')).toBeCloseTo(0.75, 5);
  expect(crowdNoise(team(50, false), { ...q4, score: { home: 30, away: 14 } }, 'away')).toBeCloseTo(0.55, 5);
  expect(crowdNoise(team(99, true), q4, 'away')).toBe(1);
  expect(crowdNoise(team(50, false), { ...s, playoff: true }, 'away')).toBeCloseTo(0.65, 5);
});
