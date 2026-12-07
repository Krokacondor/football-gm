import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import type { DefenseExtras } from '../books/call.js';
import type { RatingCtx } from '../ratings.js';
import { fgChance } from '../special/kick.js';
/** Plan E task 9: a kick is in range when the coach's estimate is at least this (fgRange is now the 50% point of a gradual fall-off, not a cliff). */
export const FG_IN_RANGE = 0.55;
/** On the last play of the fourth or overtime, a kick that ties or wins is tried down to this make chance (final review: 55–60-yarders at the gun). */
export const DESPERATION_FLOOR = 0.1;
import { RULES } from './rules.js';
import { other, type GameState, type Side } from './state.js';
import { winProbability } from './wp.js';

// Plan E task 8: refit to the sim's measured 3rd/4th-down conversion by distance (544-game gate; decide.test.ts fixture).
const CONVERT: [number, number][] = [[1, 0.78], [2, 0.7], [3, 0.53], [4, 0.48], [5, 0.42], [6, 0.35], [7, 0.31], [8, 0.26], [10, 0.22]];
/** Chance to convert a fourth (or third) down of `distance` yards: the table, interpolated, plus (offenseRating − 70) × 0.004. */
export function convertChance(distance: number, offenseRating: number): number {
  const d = Math.max(1, distance);
  let base: number;
  if (d >= 10) base = Math.max(0.05, 0.22 - 0.025 * (d - 10));
  else { const k = CONVERT.findIndex(([x]) => x >= d); const [x1, y1] = CONVERT[k], [x0, y0] = CONVERT[Math.max(0, k - 1)]; base = x1 === x0 ? y1 : y0 + (y1 - y0) * (d - x0) / (x1 - x0); }
  return clamp(base + (offenseRating - 70) * 0.004, 0.02, 0.95);
}

const PLAY_SECONDS = 5, PUNT_NET = 40;
/** Fourth-down misjudgement: win-probability noise per option, × (1 − game management/100); and NFL caution, a conventional lean against going
 *  for it that aggression moves (plan E task 8: with no caution and 0.06 noise coaches went for 4th and 7+ deep in their own end). */
export const FOURTH_NOISE = 0.04, FOURTH_CAUTION = 0.02;
/** The state after a fourth-down choice resolves; the game ends when regulation runs out with a winner. */
function after(s: GameState, change: Partial<GameState>, points = 0): GameState {
  const me = s.possession, clock = Math.max(0, s.clock - PLAY_SECONDS);
  const score = points ? { ...s.score, [me]: s.score[me] + points } : s.score;
  const n: GameState = { ...s, clock, score, ...change };
  return n.quarter >= 4 && clock === 0 && score.home !== score.away ? { ...n, phase: 'end' } : n;
}
const theirBall = (s: GameState, spot: number) => ({ phase: 'scrimmage' as const, possession: other(s.possession), spot: Math.max(1, Math.min(99, Math.round(spot))), down: 1 as const, distance: 10 });

/** `ctx`: the conditions and the offense's wind, so the kicker's range and make chance are priced as the kick will fly. */
export interface FourthDownInput { s: GameState; hc: Coach; kicker: Actor; punter: Actor; offenseRating: number; rng: Rng; ctx?: RatingCtx }
export type FourthChoice = 'go' | 'punt' | 'fieldGoal';

/**
 * Fourth down by expected win probability after each choice, as the head coach perceives it (noise σ = 0.06 × (1 − gameManagement/100)),
 * with a lean to go from aggression and temperament, inside guardrails no coach crosses.
 */
export function fourthDown(i: FourthDownInput): { choice: FourthChoice; values: Record<FourthChoice, number> } {
  const { s, hc } = i, me: Side = s.possession, ctx = i.ctx ?? { tags: [] };
  const wp = (x: GameState) => winProbability(x, me);
  // Go: convert (first down at the marker, or a touchdown) or turn it over on downs.
  const p = convertChance(s.distance, i.offenseRating), to = s.spot + s.distance;
  const made = to >= 100 ? after(s, { phase: 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10 }, 7) : after(s, { spot: to, down: 1, distance: Math.min(10, 100 - to) });
  const go = p * wp(made) + (1 - p) * wp(after(s, theirBall(s, 100 - s.spot)));
  // Punt: net 40, a touchback at the 20 at worst for them.
  const punt = wp(after(s, theirBall(s, Math.max(RULES.puntTouchbackTo, 100 - (s.spot + PUNT_NET)))));
  // Field goal: from the hold, 17 yards behind the goal-line distance; a miss is their ball at the spot of the kick or the 20.
  const margin = s.score[me] - s.score[other(me)], lastPlay = s.quarter >= 4 && s.clock <= PLAY_SECONDS, atTheGun = lastPlay && margin >= -3 && margin <= 0;
  const yards = 100 - s.spot + 17, make = fgChance(i.kicker, yards, ctx), inRange = make >= (atTheGun ? DESPERATION_FLOOR : FG_IN_RANGE), q = inRange ? make : 0;
  const fieldGoal = q * wp(after(s, { phase: 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10 }, 3)) + (1 - q) * wp(after(s, theirBall(s, Math.max(20, 100 - (s.spot - RULES.fgHoldDepth)))));
  const values = { go, punt, fieldGoal };

  // Guardrails.
  const allowed = new Set<FourthChoice>(['go', 'punt', 'fieldGoal']);
  if (!inRange) allowed.delete('fieldGoal');
  if (lastPlay && margin < 0) { allowed.delete('punt'); if (margin < -3) allowed.delete('fieldGoal'); }
  if (s.quarter >= 4 && s.clock < 120 && margin < -3 && s.timeouts[me] === 0 && s.clock < 30) allowed.delete('fieldGoal');
  if (s.quarter < 4 && s.distance >= 10 && s.spot <= 20) allowed.delete('go');

  const sd = FOURTH_NOISE * (1 - hc.ratings.gameManagement / 100);
  const lean = -FOURTH_CAUTION + 0.015 * (hc.preferences.aggression - 50) / 50 + 0.005 * (hc.personality.temperament - 50) / 50;
  const seen: Record<FourthChoice, number> = { go: go + lean + i.rng.normal(0, sd), punt: punt + i.rng.normal(0, sd), fieldGoal: fieldGoal + i.rng.normal(0, sd) };
  const choice = [...allowed].sort((a, b) => seen[b] - seen[a])[0] ?? 'go';
  return { choice, values };
}

// ---- Clock management and the other game decisions (spec §9) ----------------------------------------------------------

/** One coach deciding for `side` (the offense on its own decisions, the defense on a defensive timeout, the kicking team on a kickoff). */
export interface DecideInput { s: GameState; hc: Coach; rng: Rng; side: Side; kicker?: Actor; offenseRating?: number; ctx?: RatingCtx }
export type Tempo = 'huddle' | 'hurry' | 'milk';

const marginOf = (s: GameState, side: Side) => s.score[side] - s.score[other(side)];
/** Seconds left in the half (overtime counts as its own half). */
export const halfLeft = (s: GameState) => (s.quarter === 1 || s.quarter === 3 ? s.clock + RULES.quarterSeconds : s.clock);
const lateHalf = (s: GameState) => s.quarter !== 1 && s.quarter !== 3;
/** In field-goal range: the kicker's range, or the opponent 40 (a 57-yarder) without one. */
const inRange = (i: DecideInput, floor = FG_IN_RANGE) => i.kicker ? fgChance(i.kicker, 100 - i.s.spot + 17, i.ctx ?? { tags: [] }) >= floor : 100 - i.s.spot + 17 <= 57;

/** Spike when trailing or tied with the clock running under 0:40 in range and no timeout to spare; kneel when the opponent cannot stop the clock enough. */
export function spikeOrKneel(i: DecideInput): 'spike' | 'kneel' | 'none' {
  const { s } = i, m = marginOf(s, i.side), left = halfLeft(s), mine = s.timeouts[i.side], theirs = s.timeouts[other(i.side)];
  if (m > 0 && s.quarter >= 4 && s.phase === 'scrimmage') {
    // Victory formation: n snaps left, each ~2 s; the clock runs ~40 s before each unless they stop it with a timeout.
    const n = 5 - s.down, gaps = s.running ? n : n - 1, burn = n * 2 + Math.max(0, gaps - theirs) * RULES.playClock;
    if (burn >= left) return 'kneel';
  }
  if (m <= 0 && s.running && lateHalf(s) && left < 40 && s.down < 4 && inRange(i) && (mine === 0 || (mine === 1 && left >= 15))) return 'spike';
  return 'none';
}

/**
 * The kick to end a half (any margin in the 2nd quarter; tying or winning, down 0–3, in the 4th and overtime), from field-goal range.
 * Clock running with a timeout: let it run to 0:02–0:04 and call the timeout ('timeout'; from 0:45 in the 4th, rather than snap another
 * play, and from 0:08 before the half). Running with none: the kicking unit's fire drill (FIRE_DRILL: it takes 9–12 s, so from 0:25 down
 * to 0:13; under that the half runs out). Clock stopped under 0:08: kick now.
 */
export const FIRE_DRILL = { from: 25, to: 13, min: 9, max: 12 };
export function lastSecondFieldGoal(i: DecideInput): 'none' | 'now' | 'timeout' | 'fireDrill' {
  const { s } = i, m = marginOf(s, i.side), late = s.quarter >= 4;
  // In the fourth, once no other play fits (0:08 or less), the kick to tie or win is tried from long range (DESPERATION_FLOOR).
  if (!lateHalf(s) || s.phase !== 'scrimmage' || !inRange(i, late && s.clock <= 8 ? DESPERATION_FLOOR : FG_IN_RANGE) || (late && (m < -3 || m > 0))) return 'none';
  if (!s.running) return s.clock <= 8 ? 'now' : 'none';
  if (s.timeouts[i.side] > 0) return s.clock <= (late ? 45 : 8) ? 'timeout' : 'none';
  return s.clock <= FIRE_DRILL.from && s.clock >= FIRE_DRILL.to ? 'fireDrill' : 'none';
}

/** Tempo: hurry when trailing in the last 2:00 of a half, milk when leading in the fourth, otherwise the coach's tempo preference. */
export function tempo(i: DecideInput): Tempo {
  const { s } = i, m = marginOf(s, i.side), left = halfLeft(s);
  if (lateHalf(s) && left <= 120 && m < 0) return 'hurry';
  if (s.quarter >= 4 && m > 0) return i.rng.chance(0.92) ? 'milk' : 'huddle';
  if (s.quarter >= 4 && m < -8 && left < 420) return 'hurry';
  const pref = i.hc.preferences.tempo / 100, r = i.rng.next();
  return r < HURRY_BASE + HURRY_PREF * pref * pref ? 'hurry' : r > 0.98 ? 'milk' : 'huddle';
}
/** Hurry-up outside the late-game rules: base + pref² × slope (plan E task 8: 0.02 + 0.3 p² gave 18% of snaps). */
export const HURRY_BASE = 0.01, HURRY_PREF = 0.12;
/**
 * Protecting a two-score lead (plan E task 10): in the fourth quarter with PROTECT_SECONDS or less left and a lead of PROTECT_LEAD..16, the
 * defense plays zone, sends no pressure and favours calls built to stop the deep ball, giving up the underneath to burn the clock.
 */
export const PROTECT_SECONDS = 360, PROTECT_LEAD = 9;
export function protectLead(s: GameState, defense: Side): DefenseExtras {
  const m = marginOf(s, defense);
  if (s.quarter < 4 || halfLeft(s) > PROTECT_SECONDS || m < PROTECT_LEAD || m > 16) return {};
  return { blitzShift: -1, manShift: -1, stopsBias: { deep: 2 } };
}
/** Pass-rate shift (percentage points) when chasing: trailing in the last 2:00 of the fourth, or by 9+ with under 7:00 left. */
/** The four-minute offense (plan E task 10): leading by 1–16 with this many seconds or less in the fourth, the pass rate drops this much. */
export const FOUR_MINUTE = 300, FOUR_MINUTE_SHIFT = -25;
export function chasePassShift(s: GameState, side: Side): number {
  if (s.quarter < 4) return 0;
  const m = marginOf(s, side), left = halfLeft(s);
  if (m < 0 && left <= 120) return 35;
  if (m < -8 && left < 420) return 15;
  if (m > 0 && m <= 16 && left <= FOUR_MINUTE) return FOUR_MINUTE_SHIFT;   // the four-minute offense: run the ball and the clock
  return 0;
}
/** Game seconds from the end of the last play to the snap: off the 40-second play clock, or the 25-second clock after a stop. */
export function snapSeconds(t: Tempo, afterStop: boolean, rng: Rng): number {
  const [lo, hi] = afterStop ? (t === 'hurry' ? [6, 10] : t === 'milk' ? [22, 25] : [15, 22]) : (t === 'hurry' ? [8, 14] : t === 'milk' ? [38, 40] : [32, 39]);
  return Math.round(lo + (hi - lo) * rng.next());
}

/** Extra point or two: compare win probability after +1 and +2 (and none), with a conventional lean to the kick that aggression moves. */
export function tryChoice(i: DecideInput): 'kick' | 'twoPoint' {
  const { s } = i, side = i.side, wp = (pts: number) => winProbability({ ...s, score: { ...s.score, [side]: s.score[side] + pts }, phase: 'kickoff', possession: side }, side);
  const pk = i.kicker ? fgChance(i.kicker, 33, i.ctx ?? { tags: [] }) : 0.95, p2 = clamp(0.48 + ((i.offenseRating ?? 70) - 70) * 0.004, 0.2, 0.75);
  const none = wp(0), kick = pk * wp(1) + (1 - pk) * none, two = p2 * wp(2) + (1 - p2) * none;
  const threshold = 0.002 - 0.004 * (i.hc.preferences.aggression - 50) / 50, sd = 0.003 * (1 - i.hc.ratings.gameManagement / 100);
  return two - kick + i.rng.normal(0, sd) > threshold ? 'twoPoint' : 'kick';
}

/** Kickoffs: onside when trailing late and it is worth more than kicking deep; a squib to run out a half; a rare surprise onside. */
export function kickoffChoice(i: DecideInput): 'deep' | 'squib' | 'onside' {
  const { s } = i, side = i.side, opp = other(side), m = marginOf(s, side), left = halfLeft(s);
  const wp = (x: Partial<GameState>) => winProbability({ ...s, phase: 'scrimmage', down: 1, distance: 10, ...x }, side);
  const deep = wp({ possession: opp, spot: 25 }), RECOVER = 0.1;
  const onside = RECOVER * wp({ possession: side, spot: 46 }) + (1 - RECOVER) * wp({ possession: opp, spot: 54 });
  if (s.quarter >= 4 && m < 0 && onside > deep) return 'onside';
  if (lateHalf(s) && left < 20 && m >= 0) return 'squib';
  return i.rng.chance(0.003 * (1 + (i.hc.preferences.aggression - 50) / 50)) ? 'onside' : 'deep';
}

/** Timeouts: the defense stops a running clock when trailing in the last 2:00; the offense when trailing under 0:40 with no spike, and to set up a last-second field goal. */
export function timeoutCall(i: DecideInput): 'none' | 'offense' | 'defense' {
  const { s } = i, side = i.side, m = marginOf(s, side), left = halfLeft(s);
  if (s.timeouts[side] <= 0 || !lateHalf(s)) return 'none';
  const offense = s.possession === side;
  if (!offense) return m < 0 && s.running && left <= 120 && s.quarter >= 4 ? 'defense' : 'none';
  if (m < 0 && s.running && left < 40 && spikeOrKneel(i) !== 'spike') return 'offense';
  return 'none';
}

/** Intentional safety: leading by 3+ with under 0:20, punting from inside your own 5. */
export function intentionalSafety(i: DecideInput): boolean {
  const { s } = i;
  return s.quarter >= 4 && marginOf(s, i.side) >= 3 && halfLeft(s) < 20 && s.down === 4 && s.spot <= 5;
}

/**
 * Garbage time: the fourth quarter (or overtime) with the game truly decided — the trailing team could not catch up even scoring 8 on
 * every drive it has time for (one per 3:00 left) plus one more for an onside kick. Only the leading team leans to runs and safe plays.
 */
export function garbageTime(s: GameState, side: Side): boolean {
  if (s.quarter < 4) return false;
  const drives = Math.max(1, Math.ceil(halfLeft(s) / 180));
  return marginOf(s, side) > 8 * (drives + 1);
}
