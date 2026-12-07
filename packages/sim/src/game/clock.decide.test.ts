import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { makeActor } from '../actors.js';
import { actorWith } from '../testkit.js';
import { chasePassShift, garbageTime, lastSecondFieldGoal, intentionalSafety, kickoffChoice, snapSeconds, spikeOrKneel, tempo, timeoutCall, tryChoice, type DecideInput } from './decide.js';
import { newGame } from './state.js';

const L = generateLeague(7, 16), T = L.teams[0];
const HC = L.coaches.find(c => c.role === 'HC' && c.teamId === T.id)!;
const kicker = makeActor(T.players.find(p => p.position === 'K')!, 'O', 'K', 0, 0, 0);
type D = { q: 1 | 2 | 3 | 4; clock: number; margin?: number; spot?: number; timeouts?: number; oppTimeouts?: number; running?: boolean; defending?: boolean };
/** The home head coach deciding; margin is home minus away; `defending` gives the away team the ball. */
const d = (o: D, hc: Coach = HC, seed = 1): DecideInput => ({
  s: { ...newGame({ openingKick: 'away' }), quarter: o.q, clock: o.clock, running: o.running ?? false, phase: 'scrimmage', possession: o.defending ? 'away' : 'home',
    spot: o.spot ?? 25, down: 1, distance: 10, score: { home: 20 + (o.margin ?? 0), away: 20 }, timeouts: { home: o.timeouts ?? 3, away: o.oppTimeouts ?? 3 } },
  hc, rng: createRng(seed), side: 'home', kicker, offenseRating: 70,
});
type Override = { tempo?: number; aggression?: number };
const tweak = (o: Override): Coach => ({ ...HC, preferences: { ...HC.preferences, ...o } });
const share = <T>(f: (i: DecideInput) => T, x: D, want: T, hc = HC) => Array.from({ length: 200 }, (_, k) => f(d(x, hc, k + 1))).filter(v => v === want).length / 200;
const tempoRate = (x: D, want: string) => share(tempo, x, want), tempoRateFor = (x: D, want: string, o: Override) => share(tempo, x, want, tweak(o));
const tryRate = (x: D, want: string) => share(tryChoice, x, want), kickRate = (x: D, want: string) => share(kickoffChoice, x, want);
// The brief's helper takes the built input directly.
const unwrap = <T>(f: (i: DecideInput) => T) => (x: D | DecideInput) => f('s' in x ? x : d(x));

test('the leader kneels out the clock and the trailer spikes to save it', () => {
  expect(spikeOrKneel(d({ q: 4, clock: 70, margin: 4, oppTimeouts: 0, running: true }))).toBe('kneel');
  expect(spikeOrKneel(d({ q: 4, clock: 70, margin: 4, oppTimeouts: 3, running: true }))).toBe('none');
  expect(spikeOrKneel(d({ q: 4, clock: 25, margin: -3, spot: 65, timeouts: 0, running: true }))).toBe('spike');
});
test('tempo: hurry when trailing late, milk when leading late, coach preference in neutral time', () => {
  expect(tempoRate({ q: 4, clock: 100, margin: -6 }, 'hurry')).toBeGreaterThan(0.95); expect(tempoRate({ q: 4, clock: 400, margin: 10 }, 'milk')).toBeGreaterThan(0.8);
  expect(tempoRateFor({ q: 1, clock: 700 }, 'hurry', { tempo: 90 })).toBeGreaterThan(tempoRateFor({ q: 1, clock: 700 }, 'hurry', { tempo: 10 }));
});
test('two-point tries: down 2 late goes for two; otherwise mostly kick', () => {
  expect(tryRate({ q: 4, clock: 200, margin: -2 }, 'twoPoint')).toBeGreaterThan(0.9); expect(tryRate({ q: 1, clock: 600, margin: 6 }, 'kick')).toBeGreaterThan(0.85);
});
test('defensive timeouts when trailing with the clock running in the last 2:00; never with none left', () => {
  expect(unwrap(timeoutCall)({ q: 4, clock: 100, margin: -5, defending: true, running: true, timeouts: 2 })).toBe('defense');
  expect(unwrap(timeoutCall)({ q: 4, clock: 100, margin: -5, defending: true, running: true, timeouts: 0 })).toBe('none');
});
test('onside kicks: trailing late yes, early almost never', () => {
  expect(kickRate({ q: 4, clock: 90, margin: -7 }, 'onside')).toBeGreaterThan(0.8); expect(kickRate({ q: 1, clock: 900, margin: 0 }, 'onside')).toBeLessThan(0.02);
});
test('intentional safety only when a 3+ point lead survives it, punting from inside the 5 with under 0:20', () => {
  const at = (margin: number, clock: number, spot: number) => { const i = d({ q: 4, clock, margin, spot }); return intentionalSafety({ ...i, s: { ...i.s, down: 4 } }); };
  expect(at(5, 12, 3)).toBe(true); expect(at(2, 12, 3)).toBe(false); expect(at(5, 40, 3)).toBe(false); expect(at(5, 12, 9)).toBe(false);
});
// Plan E task 8: huddle teams snap with a few seconds left on the 40-second clock (was 25–34; the game ran 24 s of clock per play, NFL 29.7).
test('snap timing: huddle 32–39 s, hurry 8–14 s, milk 38–40 s of the play clock; less after a stop', () => {
  const r = createRng(3), xs = (t: 'huddle' | 'hurry' | 'milk', stop = false) => Array.from({ length: 200 }, () => snapSeconds(t, stop, r));
  for (const [t, lo, hi] of [['huddle', 32, 39], ['hurry', 8, 14], ['milk', 38, 40]] as const) { const v = xs(t); expect(Math.min(...v)).toBeGreaterThanOrEqual(lo); expect(Math.max(...v)).toBeLessThanOrEqual(hi); }
  expect(Math.max(...xs('milk', true))).toBeLessThanOrEqual(25);
});
test('garbage time is a decided fourth quarter only', () => {
  expect(garbageTime(d({ q: 4, clock: 300, margin: 28 }).s, 'home')).toBe(true); expect(garbageTime(d({ q: 3, clock: 300, margin: 28 }).s, 'home')).toBe(false);
  expect(garbageTime(d({ q: 4, clock: 300, margin: 3 }).s, 'home')).toBe(false);
});
// Plan E: a fire drill (field-goal unit rushing on, no timeout) takes 9–12 s, so it runs from 0:25 down to 0:13; under that the half runs out.
test('last-second field goal: run the clock to 0:02–0:04 and use a timeout; with none, fire drill from 0:25 to 0:13; kick at once when the clock is stopped', () => {
  const at = (clock: number, running: boolean, timeouts: number, margin = -1, quarter: 2 | 4 = 4) => ({ ...newGame({ openingKick: 'away' }), quarter, clock, running, phase: 'scrimmage' as const, possession: 'home' as const, spot: 80, down: 2 as const, distance: 6,
    score: { home: 20 + margin, away: 20 }, timeouts: { home: timeouts, away: 3 } });
  const lsfg = (s: ReturnType<typeof at>) => lastSecondFieldGoal({ s, hc: L.coaches[0], rng: createRng(1), side: 'home' });
  expect(lsfg(at(30, true, 1))).toBe('timeout');
  expect(lsfg(at(30, true, 0))).toBe('none');
  expect(lsfg(at(20, true, 0))).toBe('fireDrill'); expect(lsfg(at(13, true, 0))).toBe('fireDrill');
  expect(lsfg(at(7, true, 0))).toBe('none'); expect(lsfg(at(26, true, 0))).toBe('none');
  expect(lsfg(at(7, false, 0))).toBe('now');
  expect(lsfg(at(30, true, 1, -7))).toBe('none');
  expect(lsfg(at(30, true, 1, 0, 2))).toBe('none');
  expect(lsfg(at(6, true, 1, 0, 2))).toBe('timeout');
});
test('at the gun in the fourth, down 1–3 or tied, the kick to win is tried from long range (a 58-yarder at about 1 in 3)', () => {
  const kicker = actorWith({ kickPower: 60, kickAccuracy: 60 }, [], { pos: 'K' });
  const s = (margin: number, quarter: 2 | 4 = 4) => ({ ...newGame({ openingKick: 'away' }), quarter, clock: 3, running: false, phase: 'scrimmage' as const, possession: 'home' as const, spot: 59, down: 2 as const, distance: 5, score: { home: 20 + margin, away: 20 } });
  const k = (st: ReturnType<typeof s>) => lastSecondFieldGoal({ s: st, hc: L.coaches[0], rng: createRng(1), side: 'home', kicker });
  expect(k(s(-2))).toBe('now'); expect(k(s(0))).toBe('now');
  expect(k(s(-2, 2))).toBe('none');   // end of the first half: the ordinary range
});
test('no 59-yarder into a 30 mph wind', () => {
  const s = { ...newGame({ openingKick: 'away' }), quarter: 2 as const, clock: 3, running: false, phase: 'scrimmage' as const, possession: 'home' as const, spot: 58, down: 2 as const, distance: 5, score: { home: 10, away: 10 } };
  const kicker = actorWith({ kickPower: 95, kickAccuracy: 80 }, [], { pos: 'K' });
  const base = { s, hc: L.coaches[0], rng: createRng(1), side: 'home' as const, kicker };
  expect(lastSecondFieldGoal({ ...base, ctx: { tags: ['wind'], wind: { along: -30, across: 0 } } })).toBe('none');
  expect(lastSecondFieldGoal({ ...base, ctx: { tags: [] } })).toBe('now');
});

// Plan E task 8 (Review Focus): a team trailing in the last 2:00 of the fourth throws; trailing big late in the fourth, it leans to the pass.
test('a team trailing late leans hard to the pass; leading, tied or early it does not', () => {
  expect(chasePassShift(d({ q: 4, clock: 90, margin: -7 }).s, 'home')).toBeGreaterThanOrEqual(30);
  expect(chasePassShift(d({ q: 4, clock: 300, margin: -14 }).s, 'home')).toBeGreaterThan(0);
  expect(chasePassShift(d({ q: 4, clock: 90, margin: 7 }).s, 'home')).toBeLessThanOrEqual(0);   // leading: the four-minute offense runs (task 10)
  expect(chasePassShift(d({ q: 4, clock: 90, margin: 0 }).s, 'home')).toBe(0);
  expect(chasePassShift(d({ q: 1, clock: 90, margin: -7 }).s, 'home')).toBe(0);
});
