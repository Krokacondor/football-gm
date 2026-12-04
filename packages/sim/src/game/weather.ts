import type { Rng } from '@fgm/core';
import type { CallExtras } from '../books/call.js';
import type { Wind } from '../ratings.js';
import { CLIMATES, monthPrecip, monthTemp, type HomeSite, type SituationTag } from '@fgm/people';

/**
 * A game's conditions. `windAngle` is absolute, in radians: 0 blows toward x = 100 (the goal home attacks at the toss).
 * `intensity` (0..1) is how hard it rains or snows; 0 otherwise.
 */
export interface Weather { roof: 'dome' | 'open'; tempF: number; windMph: number; windAngle: number; sky: 'clear' | 'cloudy' | 'rain' | 'snow'; intensity: number }

export const DOME_WEATHER: Weather = { roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 };

/** Calendar month of a game: preseason in August; regular-season week 1 is mid-September. */
export function monthOf(week: number, preseason = false): number {
  if (preseason) return 8;
  return week <= 3 ? 9 : week <= 8 ? 10 : week <= 12 ? 11 : week <= 17 ? 12 : 1;
}

/** Game-day weather at a home site from its climate and the month. A dome draws the same numbers, so other games' draws don't move. */
export function weatherFor(site: HomeSite, week: number, rng: Rng, o: { preseason?: boolean } = {}): Weather {
  const cl = CLIMATES[site.climate], m = monthOf(week, o.preseason);
  const tempF = Math.round(rng.normal(monthTemp(cl, site.hemisphere, m), 7));
  const wet = rng.chance(monthPrecip(cl, site.hemisphere, m)), intensity = 0.2 + 0.8 * rng.next(), cloudy = rng.chance(0.4);
  const windMph = Math.round(Math.max(0, rng.normal(cl.windMean, 5))), windAngle = rng.next() * 2 * Math.PI;
  if (site.dome) return { ...DOME_WEATHER };
  const sky: Weather['sky'] = wet ? (tempF <= 34 ? 'snow' : 'rain') : cloudy ? 'cloudy' : 'clear';
  return { roof: 'open', tempF, windMph, windAngle, sky, intensity: wet ? Math.round(intensity * 100) / 100 : 0 };
}

/** Situation tags for the conditions: what traits and the condition modifiers react to. A dome has none. */
export function conditionTags(w: Weather): SituationTag[] {
  if (w.roof === 'dome') return [];
  const t: SituationTag[] = [];
  if (w.tempF <= 35) t.push('coldWeather');
  if (w.tempF >= 85) t.push('hotWeather');
  if (w.sky === 'rain') t.push('rain');
  if (w.sky === 'snow') t.push('snow');
  if (w.windMph >= 15) t.push('wind');
  return t;
}

/** Wind relative to a team attacking toward `attack` (+1 = toward x = 100). */
export const windFor = (w: Weather, attack: 1 | -1): Wind => ({ along: w.windMph * Math.cos(w.windAngle) * attack, across: w.windMph * Math.sin(w.windAngle) * attack });

/** Pass-rate shift (percentage points, every situation) a coordinator makes for the conditions. */
export function weatherPassShift(w: Weather): number {
  if (w.roof === 'dome') return 0;
  return (w.sky === 'rain' ? -4 : w.sky === 'snow' ? -6 : 0) + (w.windMph >= 20 ? -5 : 0);
}
/** Play families a coordinator favours or avoids in the conditions. */
export function weatherFamilyBias(w: Weather): CallExtras['familyBias'] {
  if (w.roof === 'dome') return {};
  const b: NonNullable<CallExtras['familyBias']> = {};
  if (w.windMph >= 20) b.vertical = -0.5;
  if (w.sky === 'snow') { b.vertical = (b.vertical ?? 0) - 0.3; b.screen = 0.2; }
  return b;
}
/**
 * The direction (+1 toward x = 100) a team choosing its goal attacks. With 10 mph or more it plays the wind: at its back now
 * (`wantsWindNow`, the first quarter) or into it now so it has the wind in the fourth. Lighter wind: either goal.
 */
export function goalChoice(w: Weather, rng: Rng, wantsWindNow: boolean): 1 | -1 {
  if (w.roof === 'dome' || w.windMph < 10 || Math.abs(Math.cos(w.windAngle)) < 0.2) return rng.chance(0.5) ? 1 : -1;
  const tail: 1 | -1 = Math.cos(w.windAngle) > 0 ? 1 : -1;
  return wantsWindNow ? tail : (-tail as 1 | -1);
}
