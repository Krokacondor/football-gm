export const POSITIONS = ['QB', 'RB', 'FB', 'WR', 'TE', 'OT', 'OG', 'C', 'EDGE', 'IDL', 'LB', 'CB', 'S', 'K', 'P', 'LS'] as const;
export type Position = typeof POSITIONS[number];

export const RATING_GROUPS = {
  universal: ['speed', 'acceleration', 'agility', 'strength', 'stamina', 'durability', 'awareness', 'composure', 'discipline'],
  passing: ['shortAccuracy', 'mediumAccuracy', 'deepAccuracy', 'armStrength', 'throwRelease', 'fieldVision', 'pocketPresence', 'throwOnRun', 'ballSecurity'],
  carrying: ['vision', 'elusiveness', 'power', 'balance'],
  receiving: ['routeRelease', 'shortRoutes', 'deepRoutes', 'hands', 'contestedCatch', 'afterCatch'],
  blocking: ['passBlockPower', 'passBlockFinesse', 'runBlock', 'leadBlock', 'footwork'],
  front: ['powerRush', 'finesseRush', 'blockShedding', 'runRecognition', 'gapControl'],
  coverage: ['manCoverage', 'zoneCoverage', 'press', 'ballSkills', 'playRecognition'],
  defense: ['tackling', 'hitPower', 'pursuit'],
  kicking: ['kickPower', 'kickAccuracy', 'puntPower', 'puntAccuracy', 'hangTime', 'longSnap'],
  returns: ['returnVision', 'catchSecurity'],
} as const;
/** ballSecurity is listed once (passing) and also serves ball carriers. */
export type RatingKey = (typeof RATING_GROUPS)[keyof typeof RATING_GROUPS][number];
export const RATING_KEYS: readonly RatingKey[] = Object.values(RATING_GROUPS).flat();
export type Ratings = Record<RatingKey, number>;

export type RosterGroup = 'QB' | 'RB+FB' | 'WR' | 'TE' | 'OT' | 'OG' | 'C' | 'EDGE' | 'IDL' | 'LB' | 'CB' | 'S' | 'K' | 'P' | 'LS';
export const ROSTER_MINIMUMS: Record<RosterGroup, number> = {
  QB: 2, 'RB+FB': 2, WR: 4, TE: 2, OT: 3, OG: 3, C: 2, EDGE: 4, IDL: 3, LB: 4, CB: 4, S: 3, K: 1, P: 1, LS: 1,
};
export const ROSTER_SIZE = 53;
