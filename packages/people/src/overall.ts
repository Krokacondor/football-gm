import type { Position, RatingKey, Ratings } from '@fgm/core';
import type { SituationTag } from './types.js';
import { TRAIT_CHECK_CAP, TRAITS_BY_ID } from './data/traits.js';
import { OVERALL_WEIGHTS } from './data/overall.js';

export const clampRating = (v: number): number => Math.max(1, Math.min(99, Math.round(v)));

export function overall(ratings: Ratings, pos: Position): number {
  let sum = 0;
  for (const [key, w] of Object.entries(OVERALL_WEIGHTS[pos]) as [RatingKey, number][]) sum += ratings[key] * w;
  return clampRating(sum);
}

/** Total trait adjustment to one rating in one situation, capped at ±TRAIT_CHECK_CAP. Unknown ids are ignored. */
export function traitAdjust(traitIds: readonly string[], key: RatingKey, tags: readonly SituationTag[]): number {
  let total = 0;
  for (const id of traitIds) {
    const trait = TRAITS_BY_ID.get(id);
    if (!trait || !trait.tags.some(tag => tags.includes(tag))) continue;
    total += trait.mods[key] ?? 0;
  }
  return Math.max(-TRAIT_CHECK_CAP, Math.min(TRAIT_CHECK_CAP, total));
}
