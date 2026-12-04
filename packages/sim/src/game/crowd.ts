import type { Team } from '@fgm/people';
import type { Side } from './state.js';
import type { GameState } from './state.js';

/**
 * How loud it is for the offense, 0..1: nothing for the home offense; for the visitors, the home fans (fan support), louder under a
 * dome, in a close fourth quarter and in the playoffs.
 */
export function crowdNoise(home: Team, s: GameState, offense: Side): number {
  if (offense === 'home') return 0;
  let n = (0.3 + (0.5 * home.fanSupport) / 100) * (home.home.dome ? 1.25 : 1);
  if (s.quarter >= 4 && Math.abs(s.score.home - s.score.away) <= 8) n += 0.2;
  if (s.playoff) n += 0.1;
  return Math.min(1, n);
}
