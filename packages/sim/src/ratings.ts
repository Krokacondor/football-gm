import type { RatingKey } from '@fgm/core';
import { traitAdjust, type SituationTag } from '@fgm/people';
import type { Actor } from './actors.js';

export const PHYSICAL_KEYS: readonly RatingKey[] = ['speed', 'acceleration', 'agility', 'strength'];
/** Wind in mph relative to the team with the ball: `along` > 0 is a tailwind, `across` is toward +y. */
export interface Wind { along: number; across: number }
export interface RatingCtx { tags: readonly SituationTag[]; wind?: Wind }

/** Linear: morale 0 → −3, 50 → 0, 100 → +3. */
export const moraleMod = (morale: number): number => ((morale - 50) / 50) * 3;
/** Fatigue 0..1 → 0..−15 on physical ratings. */
export const fatigueMod = (fatigue: number): number => (fatigue <= 0 ? 0 : -15 * Math.min(1, fatigue));

/** Weather and venue effects by situation tag, summed over the tags present (separate from traits and outside their cap). */
export const CONDITION_MODS: Partial<Record<SituationTag, Partial<Record<RatingKey, number>>>> = {
  rain: { hands: -4, catchSecurity: -4, ballSecurity: -4, shortAccuracy: -2, mediumAccuracy: -3, deepAccuracy: -4, kickAccuracy: -3, puntAccuracy: -3, agility: -3, acceleration: -2 },
  snow: { hands: -3, catchSecurity: -3, ballSecurity: -3, mediumAccuracy: -2, deepAccuracy: -3, kickAccuracy: -3, kickPower: -3, puntPower: -3, agility: -4, acceleration: -3, speed: -2 },
  coldWeather: { hands: -2, catchSecurity: -2, ballSecurity: -2, kickPower: -3, puntPower: -2 },
  road: { composure: -2 },
};
const conditionAdjust = (key: RatingKey, tags: readonly SituationTag[]) => tags.reduce((s, t) => s + (CONDITION_MODS[t]?.[key] ?? 0), 0);

/** The one place traits, morale and fatigue reach a rating. Every check reads ratings through this. */
export function effective(a: Actor, key: RatingKey, ctx: RatingCtx): number {
  let v = a.base[key] + traitAdjust(a.traits, key, ctx.tags) + conditionAdjust(key, ctx.tags) + moraleMod(a.morale);
  if (PHYSICAL_KEYS.includes(key)) v += fatigueMod(a.fatigue);
  return Math.max(1, Math.min(99, Math.round(v)));
}
