import type { Position, RatingKey } from '@fgm/core';

export interface RatingDist { mean: number; sd: number }
/** Unlisted ratings for a position use DEFAULT_DIST: every player has every rating, off-position ones are low. */
export const DEFAULT_DIST: RatingDist = { mean: 28, sd: 10 };
type Profile = Partial<Record<RatingKey, RatingDist>>;
const d = (mean: number, sd = 11): RatingDist => ({ mean, sd });
const universal = (speed: number, acc: number, agi: number, str: number, ssd = 9): Profile => ({
  speed: d(speed, ssd), acceleration: d(acc, ssd), agility: d(agi, ssd), strength: d(str, 9),
  stamina: d(65, 10), durability: d(65, 12), awareness: d(58), composure: d(58, 12), discipline: d(60, 12),
});
const specialist = (speed: number, str: number): Profile => ({
  speed: d(speed, 9), acceleration: d(speed + 2, 9), agility: d(speed, 9), strength: d(str, 9),
  stamina: d(60, 10), durability: d(70, 10), awareness: d(55), composure: d(60, 12), discipline: d(62, 12),
});

export const POSITION_PROFILES: Record<Position, Profile> = {
  QB: { ...universal(55, 58, 58, 50, 12), shortAccuracy: d(64), mediumAccuracy: d(62), deepAccuracy: d(58), armStrength: d(64), throwRelease: d(62),
    fieldVision: d(60), pocketPresence: d(60), throwOnRun: d(55), ballSecurity: d(60), vision: d(45, 12), elusiveness: d(45, 12), balance: d(45, 12) },
  RB: { ...universal(74, 76, 74, 60, 8), vision: d(62), elusiveness: d(62), power: d(60), balance: d(62), ballSecurity: d(62), hands: d(55),
    shortRoutes: d(50), routeRelease: d(48), afterCatch: d(58), passBlockPower: d(45), passBlockFinesse: d(45), returnVision: d(50), catchSecurity: d(50) },
  FB: { ...universal(60, 62, 55, 70), leadBlock: d(64), runBlock: d(58), power: d(62), hands: d(50), ballSecurity: d(58), passBlockPower: d(55), vision: d(45) },
  WR: { ...universal(78, 78, 76, 50, 7), routeRelease: d(62), shortRoutes: d(62), deepRoutes: d(60), hands: d(64), contestedCatch: d(58), afterCatch: d(60),
    elusiveness: d(55), vision: d(50), ballSecurity: d(58), returnVision: d(48), catchSecurity: d(50) },
  TE: { ...universal(66, 66, 60, 68), hands: d(62), shortRoutes: d(58), deepRoutes: d(50), routeRelease: d(55), contestedCatch: d(60), afterCatch: d(55),
    runBlock: d(60), passBlockPower: d(56), passBlockFinesse: d(52), footwork: d(52), ballSecurity: d(58) },
  OT: { ...universal(45, 50, 50, 76, 7), passBlockPower: d(62), passBlockFinesse: d(62), runBlock: d(60), footwork: d(62), leadBlock: d(40) },
  OG: { ...universal(44, 48, 47, 78, 7), passBlockPower: d(62), passBlockFinesse: d(58), runBlock: d(63), footwork: d(58), leadBlock: d(45) },
  C: { ...universal(44, 48, 47, 76, 7), passBlockPower: d(61), passBlockFinesse: d(58), runBlock: d(62), footwork: d(58), leadBlock: d(45), awareness: d(62) },
  EDGE: { ...universal(68, 70, 64, 70, 8), powerRush: d(62), finesseRush: d(62), blockShedding: d(60), runRecognition: d(58), gapControl: d(56),
    tackling: d(60), pursuit: d(62), hitPower: d(58) },
  IDL: { ...universal(52, 58, 52, 80, 7), powerRush: d(62), finesseRush: d(54), blockShedding: d(62), runRecognition: d(58), gapControl: d(62),
    tackling: d(60), pursuit: d(54), hitPower: d(60) },
  LB: { ...universal(66, 68, 64, 66, 8), tackling: d(63), pursuit: d(63), hitPower: d(60), runRecognition: d(61), playRecognition: d(60), zoneCoverage: d(56),
    manCoverage: d(50), blockShedding: d(58), gapControl: d(58), powerRush: d(48), finesseRush: d(46) },
  CB: { ...universal(79, 79, 78, 50, 6), manCoverage: d(62), zoneCoverage: d(60), press: d(58), ballSkills: d(58), playRecognition: d(58), tackling: d(52),
    pursuit: d(60), hitPower: d(45), hands: d(45), returnVision: d(46), catchSecurity: d(48) },
  S: { ...universal(74, 74, 70, 58, 7), zoneCoverage: d(62), manCoverage: d(56), ballSkills: d(58), playRecognition: d(60), tackling: d(61), pursuit: d(63),
    hitPower: d(60), runRecognition: d(56), press: d(50) },
  K: { ...specialist(45, 45), kickPower: d(64), kickAccuracy: d(64), puntPower: d(40), puntAccuracy: d(40) },
  P: { ...specialist(45, 45), puntPower: d(64), puntAccuracy: d(62), hangTime: d(62), kickPower: d(45), kickAccuracy: d(40), hands: d(50) },
  LS: { ...specialist(48, 62), longSnap: d(66), runBlock: d(42), passBlockPower: d(42), tackling: d(40) },
};
