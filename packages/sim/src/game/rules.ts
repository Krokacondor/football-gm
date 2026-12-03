/** Every yardage and time the game rules use, in one place (spec §9). Yard lines are measured from the team's own goal line. */
export const RULES = {
  quarterSeconds: 900, otSeconds: 600, playoffOtSeconds: 900,
  playClock: 40, playClockAfterStop: 25,
  timeoutsPerHalf: 3, otTimeouts: 2, twoMinute: 120,
  oobStopsLastSecondsHalf1: 120, oobStopsLastSecondsHalf2: 300,
  kickoffFrom: 35, coverageSetAt: 40, landingZone: [80, 100] as const,
  kickoffTouchbackTo: 35, kickoffShortTo: 40, puntTouchbackTo: 20, safetyFreeKickFrom: 20,
  patSpot: 15, twoPointSpot: 2, fgHoldDepth: 7, snapDepthPunt: 15,
} as const;
