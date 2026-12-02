import type { RatingKey } from '@fgm/core';
import { traitAdjust, type SituationTag } from '@fgm/people';
import type { Actor } from './actors.js';

export const PHYSICAL_KEYS: readonly RatingKey[] = ['speed', 'acceleration', 'agility', 'strength'];
export interface RatingCtx { tags: readonly SituationTag[] }

/** Linear: morale 0 → −3, 50 → 0, 100 → +3. */
export const moraleMod = (morale: number): number => ((morale - 50) / 50) * 3;
/** Fatigue 0..1 → 0..−15 on physical ratings. */
export const fatigueMod = (fatigue: number): number => (fatigue <= 0 ? 0 : -15 * Math.min(1, fatigue));

/** The one place traits, morale and fatigue reach a rating. Every check reads ratings through this. */
export function effective(a: Actor, key: RatingKey, ctx: RatingCtx): number {
  let v = a.base[key] + traitAdjust(a.traits, key, ctx.tags) + moraleMod(a.morale);
  if (PHYSICAL_KEYS.includes(key)) v += fatigueMod(a.fatigue);
  return Math.max(1, Math.min(99, Math.round(v)));
}
