import type { Rng } from '@fgm/core';
import { clampRating } from './overall.js';
import { personName, type Gender } from './player.js';

export type CoachRole = 'HC' | 'OC' | 'DC' | 'ST';
export const DEV_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'ST'] as const;
export type DevPosition = typeof DEV_POSITIONS[number];
const OFFENSE_DEV: readonly DevPosition[] = ['QB', 'RB', 'WR', 'TE', 'OL'];
const DEFENSE_DEV: readonly DevPosition[] = ['DL', 'LB', 'CB', 'S'];

export interface CoachRatings { playcalling: number; adjustments: number; gameManagement: number; discipline: number; morale: number; gamePlanning: number }
export interface CoachPreferences {
  /** Share of passes in neutral situations, 0..1. */
  passRate: number; aggression: number; tempo: number; deepShots: number; playAction: number; motion: number; blitz: number;
  /** Share of man coverage, 0..1. */
  manShare: number; riskNearMidfield: number;
}
export interface Coach {
  id: string; firstName: string; lastName: string; gender: Gender; age: number;
  role: CoachRole | null; teamId: string | null;
  ratings: CoachRatings; development: Record<DevPosition, number> & { offense: number; defense: number };
  preferences: CoachPreferences;
  personality: { flexibility: number; confidence: number; temperament: number; loyalty: number; ambition: number };
  defensiveFront: '4-3' | '3-4';
}

const RATING_AREAS = ['playcalling', 'adjustments', 'gameManagement', 'discipline', 'morale', 'gamePlanning'] as const;
export const COACH_AREAS: readonly string[] = [...RATING_AREAS, ...DEV_POSITIONS, 'offense', 'defense'];
const STRONG = 80;

export function coachArea(c: Coach, area: string): number {
  return (RATING_AREAS as readonly string[]).includes(area) ? c.ratings[area as keyof CoachRatings] : c.development[area as DevPosition | 'offense' | 'defense'];
}
function setArea(c: Coach, area: string, value: number): void {
  if ((RATING_AREAS as readonly string[]).includes(area)) c.ratings[area as keyof CoachRatings] = value;
  else c.development[area as DevPosition | 'offense' | 'defense'] = value;
}
/** Position development weighted 70%, side of the ball 30%. Specialists use their own value. */
export function developmentFor(c: Coach, pos: DevPosition): number {
  if (pos === 'ST') return c.development.ST;
  const side = OFFENSE_DEV.includes(pos) ? c.development.offense : c.development.defense;
  return 0.7 * c.development[pos] + 0.3 * side;
}
const strengthCount = (c: Coach) => COACH_AREAS.filter(a => coachArea(c, a) >= STRONG).length;
const pulled = (rng: Rng, other: number) => clampRating(118 - other + rng.normal(0, 9));

/** Raise one side of the ball and, unless the coach is a rare exception, pull the other side down. */
function raiseSide(rng: Rng, c: Coach, side: 'offense' | 'defense', value: number, exception: boolean): void {
  c.development[side] = value;
  const other = side === 'offense' ? 'defense' : 'offense';
  if (!exception) c.development[other] = Math.min(c.development[other], pulled(rng, value));
}

export function generateCoach(rng: Rng, id: string, role: CoachRole | null): Coach {
  const { firstName, lastName, gender } = personName(rng);
  const n = (mean = 58, sd = 12) => clampRating(rng.normal(mean, sd));
  const exception = rng.chance(0.05);
  let offense = n(60, 14);
  let defense = exception ? n(60, 14) : pulled(rng, offense);
  const strengths = rng.shuffle(COACH_AREAS).slice(0, rng.weighted([{ item: 1, weight: 70 }, { item: 2, weight: 25 }, { item: 3, weight: 5 }]));
  const strongValue = () => rng.int(80, 94);
  if (strengths.includes('offense')) { offense = strongValue(); if (!exception && !strengths.includes('defense')) defense = Math.min(defense, pulled(rng, offense)); }
  if (strengths.includes('defense')) { defense = strongValue(); if (!exception && !strengths.includes('offense')) offense = Math.min(offense, pulled(rng, defense)); }
  const development = { offense, defense } as Coach['development'];
  // Positions follow their side loosely; a high side value alone rarely makes a position elite.
  const positional = (side: number) => clampRating(rng.normal(52 + (side - 60) * 0.45, 9));
  for (const p of OFFENSE_DEV) development[p] = positional(offense);
  for (const p of DEFENSE_DEV) development[p] = positional(defense);
  development.ST = n();
  const passBase = role === 'DC' || role === 'ST' ? 0.42 : 0.45;
  const coach: Coach = {
    id, firstName, lastName, gender, age: role === 'HC' ? rng.int(40, 68) : rng.int(32, 66), role, teamId: null,
    ratings: { playcalling: n(), adjustments: n(), gameManagement: n(), discipline: n(), morale: n(), gamePlanning: n() },
    development,
    preferences: {
      passRate: Math.round((passBase + rng.next() * 0.2) * 1000) / 1000, aggression: n(50, 15), tempo: n(50, 15), deepShots: n(50, 15),
      playAction: n(50, 15), motion: n(50, 15), blitz: n(50, 15), manShare: Math.round((0.2 + rng.next() * 0.6) * 1000) / 1000, riskNearMidfield: n(50, 15),
    },
    personality: { flexibility: n(50, 15), confidence: n(50, 15), temperament: n(50, 15), loyalty: n(50, 15), ambition: n(50, 15) },
    defensiveFront: rng.chance(0.55) ? '4-3' : '3-4',
  };
  for (const a of strengths) if (a !== 'offense' && a !== 'defense') setArea(coach, a, strongValue());
  if (rng.chance(0.75)) {
    const weak = rng.pick(COACH_AREAS.filter(a => !strengths.includes(a) && coachArea(coach, a) < STRONG));
    setArea(coach, weak, rng.int(30, 50));
  }
  return coach;
}

export interface CoachPool { employed: Coach[]; unemployed: Coach[] }

/** Raise `area` on some coach in `group` until at least `need` coaches there are rated 80+ in it. */
function guarantee(rng: Rng, group: Coach[], area: string, need: number): void {
  while (group.filter(c => coachArea(c, area) >= STRONG).length < need) {
    const opposite = area === 'offense' ? 'defense' : area === 'defense' ? 'offense' : null;
    const candidates = group.filter(c => coachArea(c, area) < STRONG && strengthCount(c) < 3 && (!opposite || coachArea(c, opposite) < STRONG));
    const pickFrom = candidates.length > 0 ? candidates : group.filter(c => coachArea(c, area) < STRONG);
    const c = rng.pick(pickFrom);
    if (area === 'offense' || area === 'defense') raiseSide(rng, c, area, rng.int(80, 88), false);
    else setArea(c, area, rng.int(80, 88));
  }
}

export function generateCoachPool(rng: Rng, teamIds: readonly string[], unemployedCount = Math.round(teamIds.length * 1.5)): CoachPool {
  let serial = 0;
  const nextId = () => `C${String(++serial).padStart(3, '0')}`;
  const employed: Coach[] = [];
  for (const teamId of teamIds) for (const role of ['HC', 'OC', 'DC', 'ST'] as const) {
    const c = generateCoach(rng, nextId(), role); c.teamId = teamId; employed.push(c);
  }
  const unemployed = Array.from({ length: unemployedCount }, () => generateCoach(rng, nextId(), null));
  for (const area of COACH_AREAS) { guarantee(rng, employed, area, 3); guarantee(rng, unemployed, area, 1); }
  return { employed, unemployed };
}
