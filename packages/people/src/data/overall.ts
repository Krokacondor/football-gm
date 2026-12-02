import type { Position, RatingKey } from '@fgm/core';

/** Weighted summary for display only; game checks use individual ratings. Each set sums to 1. */
export const OVERALL_WEIGHTS: Record<Position, Partial<Record<RatingKey, number>>> = {
  QB: { shortAccuracy: .16, mediumAccuracy: .16, deepAccuracy: .12, armStrength: .10, fieldVision: .14, pocketPresence: .10, throwRelease: .08, awareness: .08, speed: .03, throwOnRun: .03 },
  RB: { speed: .16, acceleration: .12, vision: .16, elusiveness: .14, power: .10, balance: .10, ballSecurity: .08, hands: .06, awareness: .08 },
  FB: { leadBlock: .30, runBlock: .15, strength: .15, power: .10, hands: .08, ballSecurity: .06, awareness: .08, speed: .08 },
  WR: { speed: .16, routeRelease: .10, shortRoutes: .14, deepRoutes: .12, hands: .16, contestedCatch: .08, afterCatch: .08, acceleration: .08, awareness: .08 },
  TE: { hands: .14, shortRoutes: .12, routeRelease: .06, contestedCatch: .08, afterCatch: .06, runBlock: .16, passBlockPower: .10, speed: .10, strength: .10, awareness: .08 },
  OT: { passBlockPower: .20, passBlockFinesse: .20, runBlock: .18, footwork: .14, strength: .12, awareness: .08, agility: .08 },
  OG: { passBlockPower: .20, passBlockFinesse: .14, runBlock: .24, footwork: .10, strength: .16, awareness: .08, agility: .08 },
  C: { passBlockPower: .20, passBlockFinesse: .14, runBlock: .20, footwork: .10, strength: .16, awareness: .12, agility: .08 },
  EDGE: { powerRush: .16, finesseRush: .18, blockShedding: .14, speed: .12, acceleration: .10, strength: .08, tackling: .08, pursuit: .06, awareness: .08 },
  IDL: { powerRush: .18, finesseRush: .10, blockShedding: .18, strength: .16, gapControl: .10, runRecognition: .08, tackling: .08, awareness: .08, acceleration: .04 },
  LB: { tackling: .16, pursuit: .12, runRecognition: .12, playRecognition: .10, zoneCoverage: .10, blockShedding: .08, speed: .12, awareness: .10, manCoverage: .05, hitPower: .05 },
  CB: { manCoverage: .20, zoneCoverage: .14, press: .08, ballSkills: .10, speed: .16, acceleration: .08, agility: .08, playRecognition: .06, awareness: .06, tackling: .04 },
  S: { zoneCoverage: .16, manCoverage: .08, ballSkills: .10, playRecognition: .12, tackling: .12, pursuit: .08, speed: .14, awareness: .10, hitPower: .04, runRecognition: .06 },
  K: { kickPower: .45, kickAccuracy: .45, composure: .10 },
  P: { puntPower: .45, puntAccuracy: .30, hangTime: .20, composure: .05 },
  LS: { longSnap: .70, strength: .10, runBlock: .10, awareness: .10 },
};
