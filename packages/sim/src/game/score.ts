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
  // Overtime: both teams have had the ball and the second possession ended with the score different.
  const over = !!s.ot && s.ot.possessions.home >= 1 && s.ot.possessions.away >= 1 && s.score.home !== s.score.away;
  return { ...s, possession: side, spot: at, ...firstDown(at), phase: over ? 'end' : 'scrimmage', ot };
}

/**
 * The kicking team comes up with its own kick (an onside recovery, a muff): its ball. In overtime a kickoff recovered this way
 * counts as the receivers' chance to possess (NFL 16-1-5c), so the game can end on it.
 */
export function kickingTeamRecovers(s: GameState, kicking: Side, spot: number, onKickoff: boolean): GameState {
  const recv = other(kicking), ot = s.ot && onKickoff ? { ...s.ot, possessions: { ...s.ot.possessions, [recv]: s.ot.possessions[recv] + 1 } } : s.ot;
  return startPossession({ ...s, ot }, kicking, spot);
}

/**
 * A blocked scrimmage kick the kicking team recovers behind the line (NFL 9-3-1 Item 1): the series continues from the recovery spot;
 * reaching the line to gain is a first down, and on fourth down short of it the ball goes over on downs. `spot` is in the kickers' yard lines.
 */
export function blockedKickKept(s: GameState, spot: number): GameState {
  const at = Math.max(1, Math.min(99, Math.round(spot))), gained = at - s.spot;
  if (gained >= s.distance) return { ...s, spot: at, ...firstDown(at), phase: 'scrimmage' };
  if (s.down === 4) return startPossession(s, other(s.possession), 100 - at);
  return { ...s, spot: at, down: (s.down + 1) as 2 | 3 | 4, distance: s.distance - gained, phase: 'scrimmage' };
}

/** A safety: 2 points to `scorer`, the other team free-kicks from its 20. In overtime it ends the game. */
export function safetyScored(s: GameState, scorer: Side): GameState {
  return otCheck({ ...s, score: add(s, scorer, 2), phase: 'freeKick', possession: other(scorer), spot: RULES.safetyFreeKickFrom, down: 1, distance: 10 }, scorer, 'defensive');
}

/**
 * A kick returned for a touchdown by the receiving team: its try. A kickoff return is the receivers' own possession (in overtime the
 * kicking team still gets the ball if it has not had it); a punt or field-goal return is a score by the defense.
 */
export function returnTouchdown(s: GameState, receiving: Side, onKickoff: boolean): GameState {
  const ot = s.ot && onKickoff ? { ...s.ot, possessions: { ...s.ot.possessions, [receiving]: s.ot.possessions[receiving] + 1 } } : s.ot;
  return otCheck({ ...s, ot, score: add(s, receiving, 6), phase: 'try', possession: receiving, spot: 100 - RULES.patSpot, down: 1, distance: RULES.patSpot }, receiving, onKickoff ? 'touchdown' : 'defensive');
}

/** Apply one scrimmage down: gain, first downs, turnover on downs, touchdowns (either side), safeties, turnovers. */
export function applyScrimmage(s: GameState, o: DownOutcome): { state: GameState; scored: number; note: string } {
  const off = s.possession, def = other(off);
  if (o.safety) return { state: safetyScored(s, def), scored: 2, note: 'safety' };
  if (o.scoredBy === 'defense') return { state: otCheck({ ...s, score: add(s, def, 6), phase: 'try', possession: def }, def, 'defensive'), scored: 6, note: 'defensive touchdown' };
  if (o.scoredBy === 'offense' || o.end === 'touchdown') return { state: otCheck({ ...s, score: add(s, off, 6), phase: 'try' }, off, 'touchdown'), scored: 6, note: 'touchdown' };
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
  // Overtime: once both teams have had the ball, a try that leaves the score different ends it.
  const over = !!s.ot && s.ot.possessions.home >= 1 && s.ot.possessions.away >= 1 && score.home !== score.away;
  return { ...s, score, phase: over ? 'end' : 'kickoff', spot: RULES.kickoffFrom, down: 1, distance: 10, running: false };
}

/** Which team's accepted fouls a down carried: none, the defense's, the offense's, or both (offsetting). */
export type DownFouls = 'none' | 'defense' | 'offense' | 'offsetting';

/**
 * After a down on which the period's clock ran out (NFL 4-8-2): a pending try is still played. At the end of a half, offsetting fouls
 * give an untimed down, and an accepted defensive foul lets the offense take one (it declines when it already leads at the end of the
 * game); an offensive foul never extends a period, and after the 1st or 3rd quarter the enforced foul simply carries into the next.
 */
export function endOfPlay(s: GameState, clockExpired: boolean, fouls: DownFouls): GameState {
  if (!clockExpired || s.phase === 'end') return s;
  const halfEnd = s.quarter === 2 || s.quarter >= 4, off = s.possession;
  if (s.phase === 'scrimmage' && halfEnd) {
    if (fouls === 'offsetting') return { ...s, untimedDown: true };
    if (fouls === 'defense' && !(s.quarter >= 4 && s.score[off] > s.score[other(off)])) return { ...s, untimedDown: true };
  }
  if (s.phase === 'try') return s;
  return nextPeriod(s);
}

/**
 * Overtime after a score (spec §9, pro rules). A defensive score (or safety) ends it. Once both teams have had the ball, a field goal
 * that leaves the score different ends it, and a touchdown that puts the scorers ahead ends it (one that still trails goes to its try).
 */
export function otCheck(s: GameState, scoringSide: Side, kind: 'touchdown' | 'fieldGoal' | 'defensive'): GameState {
  if (!s.ot) return s;
  const ot = { ...s.ot, firstScore: s.ot.firstScore ?? scoringSide };
  if (kind === 'defensive') return { ...s, ot, phase: 'end' };
  const both = ot.possessions.home >= 1 && ot.possessions.away >= 1;
  const done = kind === 'touchdown' ? s.score[scoringSide] > s.score[other(scoringSide)] : s.score.home !== s.score.away;
  return both && done ? { ...s, ot, phase: 'end' } : { ...s, ot };
}
