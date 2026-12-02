import type { Position, RatingKey, Ratings } from '@fgm/core';
import { OVERALL_WEIGHTS } from './data/overall.js';

export const clampRating = (v: number): number => Math.max(1, Math.min(99, Math.round(v)));

export function overall(ratings: Ratings, pos: Position): number {
  let sum = 0;
  for (const [key, w] of Object.entries(OVERALL_WEIGHTS[pos]) as [RatingKey, number][]) sum += ratings[key] * w;
  return clampRating(sum);
}
