import type { PlayEnd } from '../play.js';
import { situationOf } from '../playbook/situations.js';
import { RULES } from './rules.js';
import { nextPeriod, other, type GameState, type Side } from './state.js';

/** What a scrimmage down produced, in the offense's terms. */
export interface DownOutcome {
  gain: number; end: PlayEnd; possessionChange: boolean;
  /** The new offense's yard line after a change of possession (return, recovery, touchback). */
  returnSpot?: number;
  scoredBy?: 'offense' | 'defense'; safety?: boolean; touchback?: boolean;
}

const add = (s: GameState, side: Side, pts: number) => ({ ...s.score, [side]: s.score[side] + pts });
const firstDown = (spot: number) => ({ down: 1 as const, distance: Math.min(10, 100 - spot) });

/** A team gains the ball at `spot`: first and ten (or goal), and in overtime the possession is counted. */
export function startPossession(s: GameState, side: Side, spot: number): GameState {
  const at = Math.max(1, Math.min(99, Math.round(spot)));
  const ot = s.ot ? { ...s.ot, possessions: { ...s.ot.possessions, [side]: s.ot.possessions[side] + 1 } } : null;
  return { ...s, possession: side, spot: at, ...firstDown(at), phase: 'scrimmage', ot };
}

/** Apply one scrimmage down: gain, first downs, turnover on downs, touchdowns (either side), safeties, turnovers. */
export function applyScrimmage(s: GameState, o: DownOutcome): { state: GameState; scored: number; note: string } {
  const off = s.possession, def = other(off);
  if (o.safety) return { state: { ...s, score: add(s, def, 2), phase: 'freeKick', possession: off, spot: RULES.safetyFreeKickFrom, down: 1, distance: 10 }, scored: 2, note: 'safety' };
  if (o.scoredBy === 'defense') return { state: otCheck({ ...s, score: add(s, def, 6), phase: 'try', possession: def }, def, true), scored: 6, note: 'defensive touchdown' };
  if (o.scoredBy === 'offense' || o.end === 'touchdown') return { state: otCheck({ ...s, score: add(s, off, 6), phase: 'try' }, off, false), scored: 6, note: 'touchdown' };
  if (o.possessionChange) return { state: startPossession(s, def, o.returnSpot ?? 100 - (s.spot + o.gain)), scored: 0, note: 'turnover' };
  const spot = Math.max(1, Math.min(99, s.spot + Math.round(o.gain)));
  if (o.gain >= s.distance) return { state: { ...s, spot, ...firstDown(spot) }, scored: 0, note: 'first down' };
  if (s.down === 4) return { state: startPossession(s, def, 100 - spot), scored: 0, note: 'turnover on downs' };
  return { state: { ...s, spot, down: (s.down + 1) as 2 | 3 | 4, distance: s.distance - Math.round(o.gain) }, scored: 0, note: '' };
}

/** A two-point try is a scrimmage down from the 2: both sides call from their game plans as on fourth and 2 at the 2. */
export const twoPointSituation = () => situationOf({ down: 4, distance: RULES.twoPointSpot, losX: 100 - RULES.twoPointSpot });

/** Apply a try (extra point or two-point): then the scoring team kicks off. A defensive return scores 2 for the defense. */
export function applyTry(s: GameState, o: { kind: 'kick' | 'twoPoint'; good: boolean; defensiveReturn?: boolean }): GameState {
  const off = s.possession;
  let score = s.score;
  if (o.good) score = add(s, off, o.kind === 'kick' ? 1 : 2);
  else if (o.defensiveReturn) score = add(s, other(off), 2);
  return { ...s, score, phase: 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10, running: false };
}

/** After each play: if the period's clock ran out, an accepted defensive foul gives an untimed down, a pending try is still played, otherwise the period ends. */
export function endOfPlay(s: GameState, clockExpired: boolean, acceptedDefensivePenalty: boolean): GameState {
  if (!clockExpired || s.phase === 'end') return s;
  if (acceptedDefensivePenalty) return { ...s, untimedDown: true };
  if (s.phase === 'try') return s;
  return nextPeriod(s);
}

/** Overtime (spec §9): a defensive score ends it; otherwise it ends once both teams have had the ball and the score differs. */
export function otCheck(s: GameState, scoringSide: Side, defensive: boolean): GameState {
  if (!s.ot) return s;
  if (defensive) return { ...s, phase: 'end' };
  const ot = { ...s.ot, firstScore: s.ot.firstScore ?? scoringSide };
  const both = ot.possessions.home >= 1 && ot.possessions.away >= 1;
  return both && s.score.home !== s.score.away ? { ...s, ot, phase: 'end' } : { ...s, ot };
}
