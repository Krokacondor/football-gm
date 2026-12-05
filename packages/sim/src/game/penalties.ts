import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import type { World } from '../engine.js';
import { effective, type RatingCtx } from '../ratings.js';
import { RULES } from './rules.js';
import { applyScrimmage, type DownOutcome } from './score.js';
import { other, type GameState, type Side } from './state.js';
import { winProbability } from './wp.js';

export type Foul = 'falseStart' | 'offside' | 'delay' | 'holdingO' | 'holdingD' | 'dpi' | 'opi' | 'illegalContact' | 'roughing' | 'faceMask' | 'blockInBack' | 'illegalMotion' | 'illegalShift'
  | 'unnecessaryRoughness' | 'illegalFormation' | 'neutralZone';
/** A flag: who, when, and where (spotX in the offense's yard lines, the play's line of scrimmage = losX). `player` is the actor id. */
export interface Flag { foul: Foul; side: 'O' | 'D'; player: string; t: number; spotX: number }
export interface PenaltyRule { yards: number; spot: 'previous' | 'foul' | 'succeeding'; autoFirst: boolean; lossOfDown: boolean; deadBall: boolean }

/** Spec §9 penalty table (offensive holding is enforced from the previous spot, a simplification of spot-of-foul). */
export const PENALTIES: Record<Foul, PenaltyRule> = {
  falseStart: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: true },
  offside: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  delay: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: true },
  holdingO: { yards: 10, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  holdingD: { yards: 5, spot: 'previous', autoFirst: true, lossOfDown: false, deadBall: false },
  dpi: { yards: 0, spot: 'foul', autoFirst: true, lossOfDown: false, deadBall: false },
  opi: { yards: 10, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  illegalContact: { yards: 5, spot: 'previous', autoFirst: true, lossOfDown: false, deadBall: false },
  roughing: { yards: 15, spot: 'previous', autoFirst: true, lossOfDown: false, deadBall: false },
  faceMask: { yards: 15, spot: 'succeeding', autoFirst: true, lossOfDown: false, deadBall: false },
  blockInBack: { yards: 10, spot: 'foul', autoFirst: false, lossOfDown: false, deadBall: false },
  illegalMotion: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  illegalShift: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  // NFL 12-2-8: 15 yards, and an automatic first down when by the defense; the usual one is after the whistle, from where the run ended.
  unnecessaryRoughness: { yards: 15, spot: 'succeeding', autoFirst: true, lossOfDown: false, deadBall: false },
  // NFL 7-5-1: 5 yards; the ball is snapped, so the play runs and the defense may decline.
  illegalFormation: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false },
  // NFL 7-4-4: 5 yards from the line of scrimmage, enforced prior to the snap.
  neutralZone: { yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: true },
};
/** Play-by-play names. */
export const FOUL_NAMES: Record<Foul, string> = {
  falseStart: 'False start', offside: 'Offside', delay: 'Delay of game', holdingO: 'Offensive holding', holdingD: 'Defensive holding',
  dpi: 'Defensive pass interference', opi: 'Offensive pass interference', illegalContact: 'Illegal contact', roughing: 'Roughing the passer',
  faceMask: 'Face mask', blockInBack: 'Block in the back', illegalMotion: 'Illegal motion', illegalShift: 'Illegal shift',
  unnecessaryRoughness: 'Unnecessary roughness', illegalFormation: 'Illegal formation', neutralZone: 'Neutral zone infraction',
};

/** How much more often a player fouls than an average one: discipline 60 → 1×, 30 → 1.75×, 80 → 0.5×. */
export const foulScale = (discipline: number) => clamp((100 - discipline) / 40, 0.25, 2.5);

/**
 * A foul check during a play: chance `base` × the player's discipline scale, drawn from a separate seeded stream so a flag never
 * changes how the play moves. Logged as a 'penalty' check; on a hit the flag is added to the play (one per player per foul).
 */
export function foulCheck(w: World, foul: Foul, a: Actor, base: number, inputs: Record<string, number> = {}): boolean {
  const flags = (w.shared.flags ??= []) as Flag[];
  if (flags.some(f => f.player === a.id && f.foul === foul)) return false;
  const rng = (w.shared.flagRng ??= w.rng.fork('flags')) as Rng;
  const p = clamp(base * foulScale(effective(a, 'discipline', { tags: w.tags })), 0, 0.9), hit = rng.chance(p);
  if (!hit) return false;
  const losX = 100 - ((w.shared.goalX as number | undefined) ?? 100);
  const spotX = Math.round(losX + (foul === 'faceMask' ? w.carrier?.x ?? a.x : a.x));
  flags.push({ foul, side: a.side, player: a.id, t: w.t, spotX });
  w.log.add({ kind: 'penalty', actors: [a.id], inputs, chance: p, ok: false, outcome: `flag: ${foul}` });
  w.events.push({ t: w.t, kind: 'flag', actor: a.id });
  return true;
}

/** Pre-snap base rates per player per snap (× foulScale): illegal formation (offense, awareness) and neutral zone (defense, discipline). */
export const FORMATION_BASE = 0.0003, NEUTRAL_ZONE_BASE = 0.0002;
/** Fouls before the snap (false start, illegal formation, neutral zone, offside, delay of game), at most one; the play is not run after a dead-ball foul. */
export function preSnapFouls(rng: Rng, offense: Actor[], defense: Actor[], ctx: RatingCtx & { crowd?: number; tempo?: boolean; losX: number }): Flag | null {
  const flag = (foul: Foul, a: Actor): Flag => ({ foul, side: a.side, player: a.id, t: 0, spotX: ctx.losX });
  for (const a of offense) {
    const calm = (effective(a, 'discipline', ctx) + effective(a, 'composure', ctx)) / 2;
    if (rng.chance(0.0012 * foulScale(calm) * (1 + 0.8 * (ctx.crowd ?? 0)))) return flag('falseStart', a);
  }
  for (const a of offense) if (rng.chance(FORMATION_BASE * foulScale(effective(a, 'awareness', ctx)))) return flag('illegalFormation', a);
  for (const a of defense) if (rng.chance(NEUTRAL_ZONE_BASE * foulScale(effective(a, 'discipline', ctx)))) return flag('neutralZone', a);
  for (const a of defense) if (rng.chance(0.00045 * foulScale(effective(a, 'discipline', ctx)))) return flag('offside', a);
  const qb = offense.find(a => a.slot === 'QB');
  if (qb && rng.chance(0.003 * foulScale(effective(qb, 'awareness', ctx)) * (1 + (ctx.crowd ?? 0)) * (ctx.tempo ? 2 : 1))) return flag('delay', qb);
  return null;
}

const firstAndTen = (spot: number) => ({ down: 1 as const, distance: Math.min(10, 100 - spot) });

/** Enforcement against the offense (it moves back, half the distance to its own goal) or the defense (forward, half the distance to the goal). */
function enforceOne(s: GameState, o: DownOutcome, f: Flag): GameState {
  const r = PENALTIES[f.foul], after = s.spot + Math.round(o.gain);
  const base = r.spot === 'previous' ? s.spot : r.spot === 'succeeding' ? after : f.spotX;
  if (f.side === 'O') {
    const spot = Math.max(1, Math.round(base - Math.min(r.yards, base / 2)));
    const distance = s.distance + (s.spot - spot);
    if (distance <= 0) return { ...s, spot, ...firstAndTen(spot) };   // a spot foul behind a first-down gain still leaves a first down
    return { ...s, phase: 'scrimmage', spot, down: r.lossOfDown ? Math.min(4, s.down + 1) as 1 | 2 | 3 | 4 : s.down, distance };
  }
  // Defensive pass interference: first down at the spot of the foul; in the end zone, at the 1.
  const spot = f.foul === 'dpi' ? (f.spotX >= 100 ? 99 : Math.max(s.spot + 1, Math.min(99, f.spotX))) : Math.min(99, Math.round(base + Math.min(r.yards, (100 - base) / 2)));
  const gained = spot - s.spot;
  if (r.autoFirst || gained >= s.distance) return { ...s, phase: 'scrimmage', spot, ...firstAndTen(spot) };
  return { ...s, phase: 'scrimmage', spot, distance: s.distance - gained };
}

/** The two results of a down with flags: accept (enforce the foul) or decline (the play stands). Fouls by both teams offset: replay the down. */
export function enforce(s: GameState, outcome: DownOutcome, flags: Flag[]): { accept: GameState; decline: GameState } {
  const played = applyScrimmage(s, outcome).state;
  if (!flags.length) return { accept: played, decline: played };
  if (flags.some(f => f.side === 'O') && flags.some(f => f.side === 'D')) return { accept: { ...s }, decline: { ...s } };
  // Several fouls by one team: the offended team takes the costliest.
  const worst = [...flags].sort((a, b) => (PENALTIES[b.foul].yards + (PENALTIES[b.foul].autoFirst ? 10 : 0) + (b.foul === 'dpi' ? 20 : 0)) - (PENALTIES[a.foul].yards + (PENALTIES[a.foul].autoFirst ? 10 : 0) + (a.foul === 'dpi' ? 20 : 0)))[0];
  const accept = enforceOne(s, outcome, worst);
  return { accept, decline: PENALTIES[worst.foul].deadBall ? accept : played };
}

/**
 * A dead-ball foul before the snap (false start, delay of game): enforced at once. By the offense after the two-minute warning with the
 * clock running, the defense may add a 10-second runoff (NFL 4-7-1) and takes it unless it trails; the offense spends a timeout instead
 * when it is not ahead and has one. The game clock then starts on the ready signal. On an untimed down (clock at 0:00) the down is
 * still to be played.
 */
export function deadBallFoul(s: GameState, flag: Flag): { state: GameState; runoff: number; timeoutUsed: boolean } {
  const off = s.possession, def = other(off);
  const state: GameState = { ...enforce(s, { gain: 0, end: 'tackle', possessionChange: false }, [flag]).accept, running: false, untimedDown: s.clock === 0 };
  const late = (s.quarter === 2 || s.quarter >= 4) && s.clock <= RULES.twoMinute && s.clock > 0;
  if (flag.side !== 'O' || !s.running || !late || s.score[def] < s.score[off]) return { state, runoff: 0, timeoutUsed: false };
  if (s.timeouts[off] > 0 && s.score[off] <= s.score[def]) return { state: { ...state, timeouts: { ...state.timeouts, [off]: state.timeouts[off] - 1 } }, runoff: 0, timeoutUsed: true };
  return { state: { ...state, running: true }, runoff: 10, timeoutUsed: false };
}

/**
 * Fouls on a kick the receivers end up with (NFL-simplified). `endRecv` is where the run ended in the receivers' yard lines (100 for a
 * return touchdown); flag spots are in the kickers' yard lines. A receiving-team foul is enforced from the spot of the foul or the end
 * of the run, whichever is worse for them (half the distance; in their own end zone, a safety). A kicking-team foul is added to the end
 * of the run. Fouls by both teams: the kick is replayed. Returns the receivers' new yard line.
 */
export function kickFoulSpot(endRecv: number, flags: Flag[]): number | 'replay' | 'safety' {
  const worst = (side: 'O' | 'D') => flags.filter(f => f.side === side).sort((a, b) => PENALTIES[b.foul].yards - PENALTIES[a.foul].yards)[0];
  const k = worst('O'), r = worst('D');
  if (k && r) return 'replay';
  if (r) {
    const base = Math.min(100 - r.spotX, endRecv);
    if (base <= 0) return 'safety';
    return Math.max(1, Math.round(base - Math.min(PENALTIES[r.foul].yards, base / 2)));
  }
  return Math.min(99, Math.round(endRecv + Math.min(PENALTIES[k.foul].yards, (100 - endRecv) / 2)));
}

/** Whether `x` is at least as good as `y` for `side` on every count: score, possession, field position, then down and distance. */
function atLeastAsGood(x: GameState, y: GameState, side: Side): boolean {
  const margin = (st: GameState) => st.score[side] - st.score[other(side)];
  if (margin(x) !== margin(y)) return margin(x) > margin(y);
  const has = (st: GameState) => st.phase === 'scrimmage' && st.possession === side;
  if (has(x) !== has(y)) return has(x);
  if (x.phase !== y.phase || x.possession !== y.possession) return false;
  const downs = (a: GameState, b: GameState) => a.down < b.down || (a.down === b.down && a.distance <= b.distance);
  return x.possession === side ? x.spot >= y.spot && downs(x, y) : x.spot <= y.spot && downs(y, x);
}

/**
 * The offended team's coach takes the option that is at least as good in every way; otherwise he chooses by win probability as he
 * perceives it (noise σ = 0.015 × (1 − gameManagement/100) on the difference): a believable mistake, never an absurd one (spec §11.3).
 */
export function chooseAcceptance(coach: Coach, side: Side, options: { accept: GameState; decline: GameState }, rng: Rng): 'accept' | 'decline' {
  if (atLeastAsGood(options.accept, options.decline, side)) return 'accept';
  if (atLeastAsGood(options.decline, options.accept, side)) return 'decline';
  const sd = 0.015 * (1 - coach.ratings.gameManagement / 100);
  return winProbability(options.accept, side) - winProbability(options.decline, side) + rng.normal(0, sd) >= 0 ? 'accept' : 'decline';
}
