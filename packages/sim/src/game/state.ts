import type { PlayEnd } from '../play.js';
import { RULES } from './rules.js';

export type Phase = 'kickoff' | 'scrimmage' | 'try' | 'freeKick' | 'end';
export type Side = 'home' | 'away';
export type ClockEvent = 'twoMinuteWarning' | 'endOfPeriod';
/**
 * The whole game situation between snaps. `possession` is the team with the ball; during a kickoff or free kick it is the kicking team.
 * `spot` is that team's yard line (1..99). `clock` is seconds left in the period; `running` says whether it runs into the next snap.
 */
export interface GameState {
  quarter: 1 | 2 | 3 | 4 | 5; clock: number; running: boolean;
  possession: Side; spot: number; down: 1 | 2 | 3 | 4; distance: number;
  score: { home: number; away: number }; timeouts: { home: number; away: number };
  phase: Phase;
  /** The team that receives the second-half kickoff (it kicked off the first half). */
  kickoffTo: Side;
  ot: { possessions: { home: number; away: number }; firstScore: Side | null } | null;
  playoff: boolean; twoMinuteWarned: { 1: boolean; 2: boolean }; untimedDown: boolean;
}
export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const half = (q: number): 1 | 2 => (q <= 2 ? 1 : 2);

export function newGame(o: { playoff?: boolean; openingKick: Side }): GameState {
  return { quarter: 1, clock: RULES.quarterSeconds, running: false, possession: o.openingKick, spot: RULES.kickoffFrom, down: 1, distance: 10,
    score: { home: 0, away: 0 }, timeouts: { home: RULES.timeoutsPerHalf, away: RULES.timeoutsPerHalf }, phase: 'kickoff', kickoffTo: o.openingKick,
    ot: null, playoff: o.playoff ?? false, twoMinuteWarned: { 1: false, 2: false }, untimedDown: false };
}

/** Tick the game clock. Emits the two-minute warning (Q2, Q4) and the end of the period, each at most once. */
export function runoff(s: GameState, seconds: number): { state: GameState; events: ClockEvent[] } {
  const events: ClockEvent[] = [];
  const clock = Math.max(0, s.clock - Math.max(0, seconds));
  let warned = s.twoMinuteWarned;
  if ((s.quarter === 2 || s.quarter === 4) && s.clock > RULES.twoMinute && clock <= RULES.twoMinute && !warned[half(s.quarter)]) {
    events.push('twoMinuteWarning'); warned = { ...warned, [half(s.quarter)]: true };
  }
  if (s.clock > 0 && clock === 0) events.push('endOfPeriod');
  return { state: { ...s, clock, twoMinuteWarned: warned }, events };
}

/** Whether the clock runs into the next snap after a play (simplified pro timing). */
export function stopReason(o: { end: PlayEnd; quarter: number; clock: number; firstDown: boolean; possessionChange: boolean; scored: boolean; penalty: boolean }): 'stopped' | 'running' | 'runningAfterSpot' {
  if (o.end === 'incomplete' || o.end === 'throwaway' || o.scored || o.possessionChange || o.penalty) return 'stopped';
  if (o.end === 'outOfBounds') {
    const late = half(o.quarter) === 1 ? RULES.oobStopsLastSecondsHalf1 : RULES.oobStopsLastSecondsHalf2;
    return (o.quarter === 2 || o.quarter >= 4) && o.clock <= late ? 'stopped' : 'runningAfterSpot';
  }
  if (o.firstDown && (o.quarter === 2 || o.quarter >= 4) && o.clock <= RULES.twoMinute) return 'runningAfterSpot';
  return 'running';
}

/** Charge a timeout; null when the team has none left. A timeout stops the clock. */
export function callTimeout(s: GameState, side: Side): GameState | null {
  if (s.timeouts[side] <= 0) return null;
  return { ...s, running: false, timeouts: { ...s.timeouts, [side]: s.timeouts[side] - 1 } };
}

/**
 * Move to the next period: Q2→Q3 restores timeouts and sets up the second-half kickoff; a tie after Q4 goes to overtime (a new coin toss:
 * `otReceiver` won it and receives); otherwise the game ends.
 */
export function nextPeriod(s: GameState, o: { otReceiver?: Side } = {}): GameState {
  const base = { ...s, running: false, untimedDown: false };
  if (s.quarter === 1 || s.quarter === 3) return { ...base, quarter: (s.quarter + 1) as 2 | 4, clock: RULES.quarterSeconds };
  if (s.quarter === 2) return { ...base, quarter: 3, clock: RULES.quarterSeconds, timeouts: { home: RULES.timeoutsPerHalf, away: RULES.timeoutsPerHalf },
    phase: 'kickoff', possession: other(s.kickoffTo), spot: RULES.kickoffFrom, down: 1, distance: 10 };
  const tied = s.score.home === s.score.away;
  if (s.quarter === 4 && tied) return { ...base, quarter: 5, clock: s.playoff ? RULES.playoffOtSeconds : RULES.otSeconds, timeouts: { home: RULES.otTimeouts, away: RULES.otTimeouts },
    phase: 'kickoff', possession: o.otReceiver ? other(o.otReceiver) : s.kickoffTo, spot: RULES.kickoffFrom, down: 1, distance: 10, ot: { possessions: { home: 0, away: 0 }, firstScore: null } };
  if (s.quarter === 5 && tied && s.playoff) return { ...base, clock: RULES.playoffOtSeconds, timeouts: { home: RULES.otTimeouts, away: RULES.otTimeouts } };
  return { ...base, phase: 'end' };
}
