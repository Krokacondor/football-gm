import { describe, expect, test, vi } from 'vitest';
import { makeActor, offenseLineup } from '../actors.js';
import { createRng } from '@fgm/core';
import { generateLeague, type Team } from '@fgm/people';
import { LIBRARY } from '../playbook/library/index.js';
import { frac, range, runOn, sims } from '../testkit.js';
import { chooseAcceptance, deadBallFoul, enforce, kickFoulSpot, preSnapFouls, type Flag, type Foul } from './penalties.js';
import type { DownOutcome } from './score.js';
import { newGame, type GameState } from './state.js';

vi.setConfig({ testTimeout: 300000 });
const L = generateLeague(7, 16);
const scrimmageAt = (spot: number, down: 1 | 2 | 3 | 4, distance: number): GameState =>
  ({ ...newGame({ openingKick: 'away' }), quarter: 2, clock: 480, phase: 'scrimmage', possession: 'home', spot, down, distance });
const gain = (n: number): DownOutcome => ({ gain: n, end: 'tackle', possessionChange: false });
const flag = (foul: Foul, side: 'O' | 'D', spotX?: number): Flag => ({ foul, side, player: `${side}:X`, t: 1, spotX: spotX ?? 0 });
const coach = () => L.coaches.find(c => c.role === 'HC' && c.teamId === L.teams[0].id)!;
const setAll = (t: Team, key: string, v: number): Team => ({ ...t, players: t.players.map(p => ({ ...p, ratings: { ...p.ratings, [key]: v } })) });

test('half the distance near the goal line; defensive pass interference in the end zone is first and goal at the 1', () => {
  const s = scrimmageAt(96, 3, 8);
  expect(enforce(s, gain(0), [flag('falseStart', 'O')]).accept.spot).toBe(91);
  expect(enforce(s, gain(0), [flag('offside', 'D')]).accept).toMatchObject({ spot: 98, down: 3, distance: 6 });
  expect(enforce(scrimmageAt(4, 1, 10), gain(0), [flag('holdingO', 'O')]).accept.spot).toBe(2);
  expect(enforce(s, gain(0), [flag('dpi', 'D', 103)]).accept).toMatchObject({ spot: 99, down: 1 });
});
test('offsetting fouls replay the down; a foul on a big gain is declined', () => {
  expect(enforce(scrimmageAt(40, 2, 6), gain(12), [flag('holdingO', 'O'), flag('holdingD', 'D')]).accept).toMatchObject({ spot: 40, down: 2, distance: 6 });
  const o = enforce(scrimmageAt(40, 3, 6), gain(25), [flag('offside', 'D')]);
  expect(chooseAcceptance(coach(), 'home', o, createRng(1))).toBe('decline');
});
test('fouls are rare checks and rise as discipline falls', async () => {
  const rate = async (d: number, def = 'nickel-425/c1') => frac(await sims(600, s => runOn(LIBRARY, 'gun-dbl/curl-flat', def, s, { tweak: t => setAll(t, 'discipline', d), tweakDefense: t => setAll(t, 'discipline', d) })), r => r.flags.length > 0);
  // Plan E task 7: man coverage beaten at the break draws holding and illegal contact, so cover 1 flags more than zone; the league rates are pinned by the gate.
  expect(await rate(80)).toBeLessThan(await rate(30)); expect(await rate(60)).toBeLessThan(0.25); expect(await rate(60, '43-over/c3')).toBeLessThan(0.12);
});
test('every flag is logged as a penalty check naming the player', () => {
  for (const r of range(300).map(s => runOn(LIBRARY, 'gun-dbl/curl-flat', 'nickel-425/c1', s)).filter(r => r.flags.length))
    for (const f of r.flags) expect(r.checks.some(c => c.kind === 'penalty' && c.actors.includes(f.player))).toBe(true);
});
test('a flag never changes how the play moves: same seed, any discipline, same picture', () => {
  for (const s of range(40)) {
    const a = runOn(LIBRARY, 'gun-dbl/curl-flat', 'nickel-425/c1', s, { tweak: t => setAll(t, 'discipline', 5), tweakDefense: t => setAll(t, 'discipline', 5) });
    const b = runOn(LIBRARY, 'gun-dbl/curl-flat', 'nickel-425/c1', s, { tweak: t => setAll(t, 'discipline', 95), tweakDefense: t => setAll(t, 'discipline', 95) });
    expect(a.deadAt).toBe(b.deadAt); expect(a.outcome).toEqual(b.outcome); expect(Array.from(a.frames.at(-1)!.pos)).toEqual(Array.from(b.frames.at(-1)!.pos));
  }
});
test('a coach never declines a foul whose acceptance is better in every way (spec §11.3: never absurd)', () => {
  const careless = { ...coach(), ratings: { ...coach().ratings, gameManagement: 0 } };
  const inc: DownOutcome = { gain: 0, end: 'incomplete', possessionChange: false };
  const pick: DownOutcome = { gain: 0, end: 'interception', possessionChange: true, returnSpot: 45 };
  const cases = [enforce(scrimmageAt(40, 2, 5), inc, [flag('dpi', 'D', 62)]), enforce(scrimmageAt(40, 3, 6), pick, [flag('offside', 'D')]), enforce(scrimmageAt(40, 2, 8), gain(-4), [flag('offside', 'D')])];
  for (const o of cases) expect(range(300).filter(s => chooseAcceptance(careless, 'home', o, createRng(s)) === 'decline').length).toBe(0);
  // ...and the defense, offended by a hold on a long gain, never lets the gain stand.
  const hold = enforce(scrimmageAt(40, 1, 10), gain(20), [flag('holdingO', 'O')]);
  expect(range(300).filter(s => chooseAcceptance(careless, 'away', hold, createRng(s)) === 'decline').length).toBe(0);
});
test('a false start after the two-minute warning with the clock running: a 10-second runoff the defense takes, or the offense spends a timeout (NFL 4-7-1); on an untimed down the down is still played', () => {
  const late = (margin: number, timeouts: number) => ({ ...scrimmageAt(60, 2, 7), quarter: 4 as const, clock: 60, running: true, score: { home: 20 + margin, away: 20 }, timeouts: { home: timeouts, away: 3 } });
  const fs = flag('falseStart', 'O');
  expect(deadBallFoul(late(-3, 2), fs)).toMatchObject({ runoff: 0, timeoutUsed: true, state: { spot: 55, timeouts: { home: 1 } } });
  expect(deadBallFoul(late(-3, 0), fs)).toMatchObject({ runoff: 10, timeoutUsed: false, state: { spot: 55, running: true } });
  expect(deadBallFoul(late(7, 2), fs)).toMatchObject({ runoff: 0, timeoutUsed: false, state: { spot: 55, running: false } });
  expect(deadBallFoul({ ...late(-3, 0), quarter: 3 }, fs).runoff).toBe(0);
  expect(deadBallFoul({ ...late(-3, 0), clock: 0, running: false }, fs).state).toMatchObject({ spot: 55, untimedDown: true });
});
test("fouls on a kick return: the receivers' block in the back from the foul or the end of the run, whichever is worse; the kickers' face mask added to the end of the run; both: re-kick", () => {
  // Flag spots are in the kickers' yard lines (the kickers' 70 is the receivers' 30); results in the receivers' yard lines.
  expect(kickFoulSpot(40, [flag('blockInBack', 'D', 70)])).toBe(20);
  expect(kickFoulSpot(35, [flag('blockInBack', 'D', 50)])).toBe(25);
  expect(kickFoulSpot(30, [flag('blockInBack', 'D', 92)])).toBe(4);
  expect(kickFoulSpot(100, [flag('blockInBack', 'D', 40)])).toBe(50);   // a return touchdown comes back
  expect(kickFoulSpot(20, [flag('blockInBack', 'D', 102)])).toBe('safety');
  expect(kickFoulSpot(30, [flag('faceMask', 'O', 70)])).toBe(45);
  expect(kickFoulSpot(90, [flag('faceMask', 'O', 10)])).toBe(95);
  expect(kickFoulSpot(30, [flag('faceMask', 'O', 70), flag('blockInBack', 'D', 60)])).toBe('replay');
});
test('illegal motion costs 5 from the previous spot', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 30, down: 2 as const, distance: 6 };
  const o = enforce(s, { gain: 12, end: 'tackle', possessionChange: false }, [{ foul: 'illegalMotion', side: 'O', player: 'O:Z', t: 0, spotX: 28 }]);
  expect(o.accept).toMatchObject({ spot: 25, down: 2, distance: 11 });
  expect(o.decline).toMatchObject({ spot: 42, down: 1 });
});

describe('crowd noise', () => {
  const T = L.teams[0], off = [...offenseLineup(T, '11', new Map()).entries()].map(([slot, p]) => makeActor(p, 'O', slot, 0, 0, 0));
  const rate = (crowd: number, foul: Foul) => { const rng = createRng(5); let k = 0;
    for (let n = 0; n < 200000; n++) if (preSnapFouls(rng, off, [], { tags: [], crowd, losX: 30 })?.foul === foul) k++; return k; };
  test('crowd noise raises false starts', () => { const r = rate(1, 'falseStart') / rate(0, 'falseStart'); expect(r).toBeGreaterThanOrEqual(1.5); expect(r).toBeLessThanOrEqual(2.1); });
  test('crowd noise raises delay of game', () => { const r = rate(1, 'delay') / rate(0, 'delay'); expect(r).toBeGreaterThanOrEqual(1.7); expect(r).toBeLessThanOrEqual(2.3); });
});

// Plan E Task 7: three new fouls (NFL 12-2-8, 7-5-1, 7-4-4).
test('unnecessary roughness by the defense: 15 yards and a first down', () => {
  // 12-2-8: loss of 15 yards; by the defense also an automatic first down. After the play: enforced from where the run ended.
  expect(enforce(scrimmageAt(30, 3, 8), gain(4), [flag('unnecessaryRoughness', 'D')]).accept).toMatchObject({ spot: 49, down: 1, distance: 10 });
  expect(enforce(scrimmageAt(30, 2, 8), gain(4), [flag('unnecessaryRoughness', 'O')]).accept).toMatchObject({ spot: 19, down: 2, distance: 19 });
});
test('illegal formation is a 5-yard pre-snap foul on the offense', () => {
  // 7-5-1: loss of five yards; the ball is snapped, so the play runs and the defense may decline.
  const o = enforce(scrimmageAt(40, 2, 6), gain(12), [flag('illegalFormation', 'O')]);
  expect(o.accept).toMatchObject({ spot: 35, down: 2, distance: 11 }); expect(o.decline).toMatchObject({ spot: 52, down: 1 });
  const T = L.teams[0], off = [...offenseLineup(T, '11', new Map()).entries()].map(([slot, p]) => makeActor(p, 'O', slot, 0, 0, 0));
  const rng = createRng(3); let k = 0;
  for (let n = 0; n < 50000; n++) { const f = preSnapFouls(rng, off, [], { tags: [], losX: 30 }); if (f?.foul === 'illegalFormation') { k++; expect(f.side).toBe('O'); } }
  expect(k).toBeGreaterThan(20);
});
test('neutral zone infraction is a 5-yard dead-ball foul on the defense', () => {
  // 7-4-4: loss of five yards from the line of scrimmage, enforced prior to the snap.
  expect(deadBallFoul(scrimmageAt(40, 2, 6), flag('neutralZone', 'D')).state).toMatchObject({ spot: 45, down: 2, distance: 1 });
  expect(enforce(scrimmageAt(40, 3, 4), gain(0), [flag('neutralZone', 'D')]).accept).toMatchObject({ spot: 45, down: 1, distance: 10 });
  const T = L.teams[1], def = T.players.filter(p => Object.values(T.depth.defense).some(ids => ids[0] === p.id)).map(p => makeActor(p, 'D', p.position, 0, 0, 0));
  const rng = createRng(4); let k = 0;
  for (let n = 0; n < 50000; n++) { const f = preSnapFouls(rng, [], def, { tags: [], losX: 30 }); if (f?.foul === 'neutralZone') { k++; expect(f.side).toBe('D'); } }
  expect(k).toBeGreaterThan(20);
});
test('hits after the whistle draw unnecessary roughness, flagged at the whistle', async () => {
  const rs = await sims(1500, s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s, { tweakDefense: t => setAll(t, 'discipline', 20) }));
  const ur = rs.flatMap(r => r.flags.filter(f => f.foul === 'unnecessaryRoughness').map(f => ({ f, r })));
  expect(ur.length).toBeGreaterThan(3);
  for (const { f, r } of ur) expect(f.t).toBeGreaterThanOrEqual(r.deadAt - 0.05);
});
