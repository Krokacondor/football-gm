import { expect, test } from 'vitest';
import type { PlayEnd } from '../play.js';
import { callTimeout, newGame, nextPeriod, runoff, stopReason, type GameState } from './state.js';

test('runoff ticks, warns once at 2:00 and stops at zero', () => {
  const s = { ...newGame({ openingKick: 'home' }), quarter: 2 as const, clock: 130 };
  const a = runoff(s, 20); expect(a.state.clock).toBe(110); expect(a.events).toEqual(['twoMinuteWarning']);
  expect(runoff(a.state, 30).events).toEqual([]);
  const z = runoff({ ...s, clock: 5 }, 30); expect(z.state.clock).toBe(0); expect(z.events).toContain('endOfPeriod');
});
test('out of bounds stops only late in a half; incompletions always stop', () => {
  const st = (quarter: 1 | 2 | 3 | 4, clock: number, end: PlayEnd) => stopReason({ end, quarter, clock, firstDown: false, possessionChange: false, scored: false, penalty: false });
  expect(st(1, 400, 'outOfBounds')).toBe('runningAfterSpot'); expect(st(2, 100, 'outOfBounds')).toBe('stopped');
  expect(st(4, 290, 'outOfBounds')).toBe('stopped'); expect(st(3, 290, 'outOfBounds')).toBe('runningAfterSpot');
  expect(st(1, 800, 'incomplete')).toBe('stopped'); expect(st(1, 800, 'tackle')).toBe('running');
});
test('a first down stops the clock until the chains move only late in a half', () => {
  const fd = (quarter: 1 | 2 | 3 | 4, clock: number) => stopReason({ end: 'tackle', quarter, clock, firstDown: true, possessionChange: false, scored: false, penalty: false });
  expect(fd(2, 90)).toBe('runningAfterSpot'); expect(fd(1, 600)).toBe('running');
});
test('timeouts: three per half, none below zero, restored at the half', () => {
  let s: GameState | null = newGame({ openingKick: 'home' });
  for (let i = 0; i < 3; i++) s = callTimeout(s!, 'home'); expect(s!.timeouts.home).toBe(0); expect(callTimeout(s!, 'home')).toBeNull();
  const h2 = nextPeriod({ ...s!, quarter: 2, clock: 0 }); expect(h2.timeouts).toEqual({ home: 3, away: 3 }); expect(h2.phase).toBe('kickoff');
});
test('the second half opens with the other team kicking', () => {
  const s = newGame({ openingKick: 'home' }), h2 = nextPeriod({ ...s, quarter: 2, clock: 0 });
  expect(h2.quarter).toBe(3); expect(h2.clock).toBe(900); expect(h2.possession).toBe('away');   // during a kickoff, possession = the kicking team; home kicked first, so away kicks now
});
test('a tie after four quarters goes to a 10-minute overtime with two timeouts each', () => {
  const s = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 17, away: 17 } });
  expect(s.quarter).toBe(5); expect(s.clock).toBe(600); expect(s.timeouts).toEqual({ home: 2, away: 2 }); expect(s.ot).not.toBeNull();
  expect(nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 20, away: 17 } }).phase).toBe('end');
});
test('overtime starts with its own coin toss: the winner receives', () => {
  const tied = { ...newGame({ openingKick: 'home' }), quarter: 4 as const, clock: 0, score: { home: 17, away: 17 } };
  expect(nextPeriod(tied, { otReceiver: 'away' })).toMatchObject({ quarter: 5, phase: 'kickoff', possession: 'home' });
  expect(nextPeriod(tied, { otReceiver: 'home' })).toMatchObject({ quarter: 5, phase: 'kickoff', possession: 'away' });
});
