import type { Position, RatingKey } from '@fgm/core';

export const SITUATION_TAGS = ['passPro', 'passRush', 'runBlock', 'runDefense', 'manCoverage', 'zoneCoverage', 'shortPass', 'deepPass',
  'underPressure', 'redZone', 'thirdDown', 'twoMinute', 'fourthQuarter', 'closeGame', 'puntReturn', 'kickReturn', 'fieldGoal', 'punt',
  'coldWeather', 'hotWeather', 'rain', 'snow', 'wind', 'road', 'afterContact', 'openField', 'firstQuarter'] as const;
export type SituationTag = typeof SITUATION_TAGS[number];

export interface Trait {
  id: string; name: string; description: string;
  positions: Position[] | 'any';
  /** Applies when ANY tag matches the situation. */
  tags: SituationTag[];
  /** Each value is 2..6 (or -6..-2 for negative traits). */
  mods: Partial<Record<RatingKey, number>>;
  rarity: number;
  negative: boolean;
}
