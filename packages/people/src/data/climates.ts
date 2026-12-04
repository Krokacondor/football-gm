export type ClimateId = 'marineWestCoast' | 'oceanic' | 'subpolarOceanic' | 'humidContinental' | 'coldContinental' | 'humidSubtropical'
  | 'mediterranean' | 'hotDesert' | 'semiArid' | 'tropicalSavanna' | 'tropicalRainforest' | 'highland';

/**
 * A climate type for game-day weather. Temperatures in °F: the yearly mean and half the yearly range (the coldest month is
 * January in the north, July in the south). `precipCold`/`precipWarm`: chance of rain or snow on a game day in the cold or warm
 * half of the year. `windMean` in mph.
 */
export interface Climate { id: ClimateId; name: string; examples: string[]; tempMean: number; tempSwing: number; precipCold: number; precipWarm: number; windMean: number }

const c = (id: ClimateId, name: string, examples: string[], tempMean: number, tempSwing: number, precipCold: number, precipWarm: number, windMean: number): Climate =>
  ({ id, name, examples, tempMean, tempSwing, precipCold, precipWarm, windMean });

export const CLIMATES: Record<ClimateId, Climate> = {
  marineWestCoast: c('marineWestCoast', 'Marine west coast', ['Seattle', 'Portland', 'Vancouver', 'Bergen', 'Dublin'], 52, 13, 0.55, 0.20, 9),
  oceanic: c('oceanic', 'Oceanic', ['London', 'Paris', 'Amsterdam', 'Melbourne', 'Auckland'], 53, 12, 0.40, 0.30, 11),
  subpolarOceanic: c('subpolarOceanic', 'Subpolar oceanic', ['Reykjavik', 'Tórshavn'], 41, 10, 0.50, 0.40, 15),
  humidContinental: c('humidContinental', 'Humid continental', ['Chicago', 'Boston', 'New York', 'Toronto', 'Montreal', 'Detroit', 'Berlin'], 50, 23, 0.30, 0.30, 11),
  coldContinental: c('coldContinental', 'Cold continental', ['Minneapolis', 'Calgary', 'Helsinki', 'Oslo', 'Moscow'], 42, 28, 0.30, 0.30, 10),
  humidSubtropical: c('humidSubtropical', 'Humid subtropical', ['Atlanta', 'Dallas', 'Charlotte', 'Houston', 'Shanghai', 'Sydney'], 65, 16, 0.25, 0.30, 8),
  mediterranean: c('mediterranean', 'Mediterranean', ['Los Angeles', 'San Diego', 'Oakland', 'Rome', 'Barcelona', 'Cape Town'], 63, 9, 0.30, 0.03, 9),
  hotDesert: c('hotDesert', 'Hot desert', ['Phoenix', 'Las Vegas', 'El Paso', 'Dubai'], 74, 18, 0.08, 0.05, 7),
  semiArid: c('semiArid', 'Semi-arid', ['Denver', 'Salt Lake City', 'Boise', 'Madrid'], 52, 22, 0.15, 0.15, 9),
  tropicalSavanna: c('tropicalSavanna', 'Tropical savanna', ['Miami', 'Honolulu', 'São Paulo'], 77, 6, 0.25, 0.45, 10),
  tropicalRainforest: c('tropicalRainforest', 'Tropical rainforest', ['Singapore', 'Kuala Lumpur'], 81, 1, 0.50, 0.50, 6),
  highland: c('highland', 'Highland', ['Mexico City', 'Bogotá'], 62, 5, 0.10, 0.50, 7),
};

const phase = (hemisphere: 'N' | 'S', month: number) => Math.cos((2 * Math.PI * (month - (hemisphere === 'N' ? 1 : 7))) / 12);
/** Mean temperature (°F) for a calendar month (1..12). */
export const monthTemp = (cl: Climate, hemisphere: 'N' | 'S', month: number): number => cl.tempMean - cl.tempSwing * phase(hemisphere, month);
/** Chance of rain or snow on a game day in that month. */
export const monthPrecip = (cl: Climate, hemisphere: 'N' | 'S', month: number): number => (phase(hemisphere, month) > 0 ? cl.precipCold : cl.precipWarm);
