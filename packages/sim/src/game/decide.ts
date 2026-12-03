import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import { fgChance, fgRange } from '../special/kick.js';
import { RULES } from './rules.js';
import { other, type GameState, type Side } from './state.js';
import { winProbability } from './wp.js';

const CONVERT: [number, number][] = [[1, 0.68], [2, 0.6], [3, 0.54], [5, 0.45], [10, 0.27]];
/** Chance to convert a fourth (or third) down of `distance` yards: the table, interpolated, plus (offenseRating − 70) × 0.004. */
export function convertChance(distance: number, offenseRating: number): number {
  const d = Math.max(1, distance);
  let base: number;
  if (d >= 10) base = Math.max(0.05, 0.27 - 0.02 * (d - 10));
  else { const k = CONVERT.findIndex(([x]) => x >= d); const [x1, y1] = CONVERT[k], [x0, y0] = CONVERT[Math.max(0, k - 1)]; base = x1 === x0 ? y1 : y0 + (y1 - y0) * (d - x0) / (x1 - x0); }
  return clamp(base + (offenseRating - 70) * 0.004, 0.02, 0.95);
}

const PLAY_SECONDS = 5, PUNT_NET = 40;
/** The state after a fourth-down choice resolves; the game ends when regulation runs out with a winner. */
function after(s: GameState, change: Partial<GameState>, points = 0): GameState {
  const me = s.possession, clock = Math.max(0, s.clock - PLAY_SECONDS);
  const score = points ? { ...s.score, [me]: s.score[me] + points } : s.score;
  const n: GameState = { ...s, clock, score, ...change };
  return n.quarter >= 4 && clock === 0 && score.home !== score.away ? { ...n, phase: 'end' } : n;
}
const theirBall = (s: GameState, spot: number) => ({ phase: 'scrimmage' as const, possession: other(s.possession), spot: Math.max(1, Math.min(99, Math.round(spot))), down: 1 as const, distance: 10 });

export interface FourthDownInput { s: GameState; hc: Coach; kicker: Actor; punter: Actor; offenseRating: number; rng: Rng }
export type FourthChoice = 'go' | 'punt' | 'fieldGoal';

/**
 * Fourth down by expected win probability after each choice, as the head coach perceives it (noise σ = 0.06 × (1 − gameManagement/100)),
 * with a lean to go from aggression and temperament, inside guardrails no coach crosses.
 */
export function fourthDown(i: FourthDownInput): { choice: FourthChoice; values: Record<FourthChoice, number> } {
  const { s, hc } = i, me: Side = s.possession, ctx = { tags: [] };
  const wp = (x: GameState) => winProbability(x, me);
  // Go: convert (first down at the marker, or a touchdown) or turn it over on downs.
  const p = convertChance(s.distance, i.offenseRating), to = s.spot + s.distance;
  const made = to >= 100 ? after(s, { phase: 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10 }, 7) : after(s, { spot: to, down: 1, distance: Math.min(10, 100 - to) });
  const go = p * wp(made) + (1 - p) * wp(after(s, theirBall(s, 100 - s.spot)));
  // Punt: net 40, a touchback at the 20 at worst for them.
  const punt = wp(after(s, theirBall(s, Math.max(RULES.puntTouchbackTo, 100 - (s.spot + PUNT_NET)))));
  // Field goal: from the hold, 17 yards behind the goal-line distance; a miss is their ball at the spot of the kick or the 20.
  const yards = 100 - s.spot + 17, inRange = yards <= fgRange(i.kicker, ctx) + 2, q = inRange ? fgChance(i.kicker, yards, ctx) : 0;
  const fieldGoal = q * wp(after(s, { phase: 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10 }, 3)) + (1 - q) * wp(after(s, theirBall(s, Math.max(20, 100 - (s.spot - RULES.fgHoldDepth)))));
  const values = { go, punt, fieldGoal };

  // Guardrails.
  const margin = s.score[me] - s.score[other(me)], allowed = new Set<FourthChoice>(['go', 'punt', 'fieldGoal']);
  const lastPlay = s.quarter >= 4 && s.clock <= PLAY_SECONDS;
  if (!inRange) allowed.delete('fieldGoal');
  if (lastPlay && margin < 0) { allowed.delete('punt'); if (margin < -3) allowed.delete('fieldGoal'); }
  if (s.quarter >= 4 && s.clock < 120 && margin < -3 && s.timeouts[me] === 0 && s.clock < 30) allowed.delete('fieldGoal');
  if (s.quarter < 4 && s.distance >= 10 && s.spot <= 20) allowed.delete('go');

  const sd = 0.06 * (1 - hc.ratings.gameManagement / 100);
  const lean = 0.01 * (hc.preferences.aggression - 50) / 50 + 0.005 * (hc.personality.temperament - 50) / 50;
  const seen: Record<FourthChoice, number> = { go: go + lean + i.rng.normal(0, sd), punt: punt + i.rng.normal(0, sd), fieldGoal: fieldGoal + i.rng.normal(0, sd) };
  const choice = [...allowed].sort((a, b) => seen[b] - seen[a])[0] ?? 'go';
  return { choice, values };
}
