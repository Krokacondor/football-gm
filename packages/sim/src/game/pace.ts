/** What fills the broadcast between two snaps (spec §6, §12): the viewer shows these, the game clock is separate. */
export type GapKind = 'huddle' | 'hurry' | 'spike' | 'kneel' | 'timeout' | 'change' | 'score' | 'quarter' | 'half' | 'twoMinute' | 'injury';

/**
 * Broadcast seconds before the next snap. A huddle is a pause on the end of the play, then a cut; hurry-up and the race to spike
 * are shown, so they last as long as the furthest player's run back to the ball (`travel` yards) — at a jog (6 yd/s) or a sprint (8 yd/s), up to 10 s.
 */
/** The matchup card before the opening kickoff (teams, site, weather), in broadcast seconds. */
export const MATCHUP_SECONDS = 4;

/** The longest hurry-up or spike race on the broadcast: the 25-s play clock (plan E task 8: deep routes now run 60 yd, and a receiver
 *  crossing to the far side for the next formation could need more than the old 14 s cap — he then jumped into place at the snap). */
export const HURRY_GAP_MAX = 25;
export function gapSeconds(kind: GapKind, travel: number): number {
  switch (kind) {
    case 'huddle': return 1.5;
    case 'hurry': return Math.min(HURRY_GAP_MAX, Math.max(0, travel) / 6 + 0.5);
    case 'spike': return Math.min(HURRY_GAP_MAX, Math.max(0, travel) / 8 + 0.4);
    case 'kneel': return 0.8;
    case 'timeout': case 'twoMinute': case 'change': return 1.5;
    case 'score': case 'quarter': return 2;
    case 'half': return 3;
    case 'injury': return 2.5;
  }
}
