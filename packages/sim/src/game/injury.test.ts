import { createRng } from '@fgm/core';
import { expect, test } from 'vitest';
import { actorWith } from '../testkit.js';
import { injuryChance, injuryTimeout, PRESEASON_INJURY, rollSeverity } from './injury.js';
import { newGame, type GameState } from './state.js';

const ctx = { tags: [] };
test('fragile and tired players get hurt more', () => {
  const sturdy = actorWith({ durability: 80 }), fragile = actorWith({ durability: 30 }, [], { fatigue: 1 });
  expect(injuryChance(fragile, 1, ctx) / injuryChance(sturdy, 1, ctx)).toBeGreaterThanOrEqual(3);
  expect(injuryChance(sturdy, 0.6, ctx)).toBeCloseTo(0.6 * injuryChance(sturdy, 1, ctx), 10);
});
test('preseason games injure less', () => {
  const a = actorWith({ durability: 60 });
  expect(PRESEASON_INJURY).toBe(0.4);
  expect(injuryChance(a, 1, ctx, { preseason: true })).toBeCloseTo(0.4 * injuryChance(a, 1, ctx), 12);
});
test('severity shares', () => {
  const rng = createRng(3), n = 20000, k: Record<string, number> = {};
  for (let i = 0; i < n; i++) { const r = rollSeverity(rng); k[r.severity.kind] = (k[r.severity.kind] ?? 0) + 1;
    if (r.severity.kind === 'plays') { expect(r.severity.plays).toBeGreaterThanOrEqual(2); expect(r.severity.plays).toBeLessThanOrEqual(8); }
    if (r.severity.kind === 'weeks') { expect(r.severity.weeks).toBeGreaterThanOrEqual(1); expect(r.severity.weeks).toBeLessThanOrEqual(6); }
    expect(r.part.length).toBeGreaterThan(0); }
  const share = (s: string) => (k[s] ?? 0) / n;
  expect(Math.abs(share('plays') - 0.4)).toBeLessThanOrEqual(0.025); expect(Math.abs(share('game') - 0.25)).toBeLessThanOrEqual(0.025);
  expect(Math.abs(share('weeks') - 0.3)).toBeLessThanOrEqual(0.025); expect(Math.abs(share('season') - 0.05)).toBeLessThanOrEqual(0.025);
});

const at = (quarter: 1 | 2 | 3 | 4, clock: number, timeouts = 3, running = true): GameState =>
  ({ ...newGame({ openingKick: 'away' }), quarter, clock, running, phase: 'scrimmage', possession: 'home', spot: 50, down: 2, distance: 6, timeouts: { home: timeouts, away: timeouts }, score: { home: 10, away: 14 } });
test('before the two-minute warning an injury costs nothing', () => {
  const s = at(2, 300), r = injuryTimeout(s, 'home', { exempt: false, excessUsed: 0 });
  expect(r.charged).toBe('none'); expect(r.state).toEqual(s);
});
test('after the warning a team with a timeout is charged one', () => {
  const r = injuryTimeout(at(4, 90), 'away', { exempt: false, excessUsed: 0 });
  expect(r.charged).toBe('timeout'); expect(r.state.timeouts.away).toBe(2); expect(r.state.running).toBe(false);
});
test('no timeout charged on a scoring or turnover down', () => {
  const s = at(4, 90), r = injuryTimeout(s, 'home', { exempt: true, excessUsed: 0 });
  expect(r.charged).toBe('none'); expect(r.state.timeouts).toEqual(s.timeouts);
});
test('an offense out of timeouts takes the 10-second runoff', () => {
  // Home has the ball, trails 10–14: the defense (away) leads and takes the runoff.
  const first = injuryTimeout({ ...at(4, 90, 0), score: { home: 14, away: 10 } }, 'home', { exempt: false, excessUsed: 0 });
  expect(first.charged).toBe('excess'); expect(first.runoff).toBe(0); expect(first.penaltyYards).toBe(0);   // the away defense trails: no runoff
  const r = injuryTimeout(at(4, 90, 0), 'home', { exempt: false, excessUsed: 0 });
  expect(r.charged).toBe('excess'); expect(r.runoff).toBe(10); expect(r.state.clock).toBe(80); expect(r.penaltyYards).toBe(0);
  const second = injuryTimeout(at(4, 90, 0), 'home', { exempt: false, excessUsed: 1 });
  expect(second.penaltyYards).toBe(5); expect(second.state.spot).toBe(45); expect(second.state.distance).toBe(11);
  expect(injuryTimeout(at(4, 90, 0), 'away', { exempt: false, excessUsed: 0 }).runoff).toBe(0);   // never a runoff against the defense
  expect(injuryTimeout(at(4, 90, 0, false), 'home', { exempt: false, excessUsed: 0 }).runoff).toBe(0);   // the clock was already stopped
  expect(injuryTimeout(at(4, 5, 0), 'home', { exempt: false, excessUsed: 0 }).state.clock).toBe(0);
});
