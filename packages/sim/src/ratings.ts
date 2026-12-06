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
  snow: { hands: -6, catchSecurity: -6, ballSecurity: -6, shortAccuracy: -3, mediumAccuracy: -5, deepAccuracy: -6, armStrength: -3, kickAccuracy: -4, kickPower: -4, puntPower: -4, puntAccuracy: -3, agility: -6, acceleration: -4, speed: -3 },
  coldWeather: { hands: -2, catchSecurity: -2, ballSecurity: -2, kickPower: -3, puntPower: -2 },
  road: { composure: -4, awareness: -4, fieldVision: -4, discipline: -2 },
};
const conditionAdjust = (key: RatingKey, tags: readonly SituationTag[]) => tags.reduce((s, t) => s + (CONDITION_MODS[t]?.[key] ?? 0), 0);

/** The one place traits, morale and fatigue reach a rating. Every check reads ratings through this. */
export function effective(a: Actor, key: RatingKey, ctx: RatingCtx): number {
  // 'road' marks the visiting offense: the home defenders on the same snap are not on the road.
  const tags = a.side === 'D' && ctx.tags.includes('road') ? ctx.tags.filter(t => t !== 'road') : ctx.tags;
  let v = a.base[key] + traitAdjust(a.traits, key, tags) + conditionAdjust(key, tags) + moraleMod(a.morale);
  if (PHYSICAL_KEYS.includes(key)) v += fatigueMod(a.fatigue);
  return Math.max(1, Math.min(99, Math.round(v)));
}
