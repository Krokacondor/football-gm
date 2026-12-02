import { POSITIONS, RATING_KEYS, type Position, type Ratings, type Rng } from '@fgm/core';
import { COLLEGES, FIRST_NAMES, LAST_NAMES } from './data/names.js';
import { DEFAULT_DIST, POSITION_PROFILES } from './data/ratings.js';
import { TRAIT_CONFLICTS, TRAITS } from './data/traits.js';
import { clampRating, overall } from './overall.js';

export type Gender = 'woman' | 'man';
export interface Personality { ambition: number; loyalty: number; greed: number; workEthic: number; temperament: number; leadership: number; adaptability: number; confidence: number }
export interface Player {
  id: string; firstName: string; lastName: string; gender: Gender;
  age: number; heightIn: number; weightLb: number; college: string; experience: number; throwsLeft: boolean;
  position: Position; secondary: Position[];
  ratings: Ratings; potential: number; morale: number; condition: number;
  personality: Personality; traits: string[];
}
export interface PlayerOptions { position: Position; talent?: number; age?: number }

/** [height mean, height sd, weight mean, weight sd] */
const BODY: Record<Position, [number, number, number, number]> = {
  QB: [75, 1.5, 220, 12], RB: [70.5, 1.6, 212, 12], FB: [73, 1.3, 245, 10], WR: [73, 2.2, 200, 14], TE: [76.5, 1.2, 252, 10],
  OT: [78, 1, 315, 10], OG: [76.5, 1, 315, 10], C: [75.5, 1, 305, 9], EDGE: [76, 1.3, 260, 12], IDL: [75.5, 1.3, 305, 14],
  LB: [74, 1.2, 238, 8], CB: [71.5, 1.5, 192, 8], S: [72.5, 1.4, 205, 8], K: [72, 2, 190, 12], P: [74, 2, 210, 12], LS: [74, 1.5, 240, 8],
};
const TRAIT_COUNT_WEIGHTS = [30, 35, 22, 10, 3];
const bounded = (rng: Rng, mean: number, sd: number) => Math.round(Math.max(mean - 2.4 * sd, Math.min(mean + 2.4 * sd, rng.normal(mean, sd))));
const trait1to99 = (rng: Rng) => clampRating(rng.normal(50, 15));

export function personName(rng: Rng): { firstName: string; lastName: string; gender: Gender } {
  const gender: Gender = rng.chance(0.5) ? 'woman' : 'man';
  const firstName = rng.pick(FIRST_NAMES[gender]);
  let lastName = rng.pick(LAST_NAMES);
  if (rng.chance(0.04)) { const second = rng.pick(LAST_NAMES); if (second !== lastName) lastName = `${lastName}-${second}`; }
  return { firstName, lastName, gender };
}

function pickTraits(rng: Rng, position: Position): string[] {
  const count = rng.weighted(TRAIT_COUNT_WEIGHTS.map((weight, item) => ({ item, weight })));
  const chosen: string[] = [];
  for (let i = 0; i < count; i++) {
    const options = TRAITS.filter(t => (t.positions === 'any' || t.positions.includes(position)) && !chosen.includes(t.id)
      && !TRAIT_CONFLICTS.some(([a, b]) => (a === t.id && chosen.includes(b)) || (b === t.id && chosen.includes(a))));
    if (options.length === 0) break;
    chosen.push(rng.weighted(options.map(t => ({ item: t.id, weight: t.rarity }))));
  }
  return chosen;
}

export function generatePlayer(rng: Rng, id: string, opts: PlayerOptions): Player {
  const { position } = opts;
  const talent = opts.talent ?? rng.normal(0, 1);
  const { firstName, lastName, gender } = personName(rng);
  const age = opts.age ?? rng.weighted([21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34].map((item, i) => ({ item, weight: i < 6 ? 10 : 10 - (i - 5) * 1.1 })));
  const profile = POSITION_PROFILES[position];
  const ratings = {} as Ratings;
  for (const key of RATING_KEYS) {
    const dist = profile[key];
    ratings[key] = dist ? clampRating(rng.normal(dist.mean, dist.sd) + talent * dist.sd * 0.9) : clampRating(rng.normal(DEFAULT_DIST.mean, DEFAULT_DIST.sd));
  }
  const [hm, hs, wm, ws] = BODY[position];
  const ovr = overall(ratings, position);
  const potential = Math.max(ovr, clampRating(ovr + Math.max(0, rng.normal(4, 4)) * (age < 26 ? 1 : 0.3)));
  const secondary = POSITIONS.filter(p => p !== position && overall(ratings, p) >= ovr - 6 && overall(ratings, p) >= 50);
  return {
    id, firstName, lastName, gender, age,
    heightIn: bounded(rng, hm, hs), weightLb: bounded(rng, wm, ws), college: rng.pick(COLLEGES),
    experience: Math.max(0, age - 22), throwsLeft: rng.chance(0.1),
    position, secondary, ratings, potential, morale: 50, condition: 100,
    personality: {
      ambition: trait1to99(rng), loyalty: trait1to99(rng), greed: trait1to99(rng), workEthic: trait1to99(rng),
      temperament: trait1to99(rng), leadership: trait1to99(rng), adaptability: trait1to99(rng), confidence: trait1to99(rng),
    },
    traits: pickTraits(rng, position),
  };
}
