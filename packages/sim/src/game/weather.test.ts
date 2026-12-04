import { createRng } from '@fgm/core';
import { LOCATIONS, type HomeSite } from '@fgm/people';
import { expect, test } from 'vitest';
import { conditionTags, goalChoice, weatherFor, type Weather } from './weather.js';

const site = (city: string, dome = false): HomeSite => { const l = LOCATIONS.find(x => x.city === city)!; return { city, country: l.country, climate: l.climate, hemisphere: l.hemisphere, dome }; };
const draws = (s: HomeSite, week: number, n = 400) => { const rng = createRng(5); return Array.from({ length: n }, () => weatherFor(s, week, rng)); };
const mean = (ws: Weather[]) => ws.reduce((a, w) => a + w.tempF, 0) / ws.length;
const share = (ws: Weather[], sky: Weather['sky']) => ws.filter(w => w.sky === sky).length / ws.length;

test('a dome is always 70 and still', () => {
  for (const w of draws(site('Detroit', true), 16, 50)) expect(w).toEqual({ roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 });
});
test('Buffalo in December is cold and sometimes snows', () => {
  const ws = draws(site('Buffalo'), 15);
  expect(mean(ws)).toBeGreaterThanOrEqual(25); expect(mean(ws)).toBeLessThanOrEqual(40);
  expect(share(ws, 'snow')).toBeGreaterThanOrEqual(0.08); expect(share(ws, 'snow')).toBeLessThanOrEqual(0.4);
});
test('Miami never snows', () => { expect(share(draws(site('Miami'), 17), 'snow')).toBe(0); });
test('Sydney in December is warm', () => { expect(mean(draws(site('Sydney'), 15))).toBeGreaterThanOrEqual(65); });
test('a hand-entered site works', () => {
  const ws = draws({ city: 'Bergen', country: 'Norway', climate: 'marineWestCoast', hemisphere: 'N', dome: false }, 14);
  expect(share(ws, 'rain') + share(ws, 'snow')).toBeGreaterThanOrEqual(0.35);
  for (const w of ws) if (w.sky === 'rain' || w.sky === 'snow') { expect(w.intensity).toBeGreaterThanOrEqual(0.2); expect(w.intensity).toBeLessThanOrEqual(1); } else expect(w.intensity).toBe(0);
});
test('conditionTags', () => {
  expect(conditionTags({ roof: 'open', tempF: 30, windMph: 20, windAngle: 0, sky: 'snow', intensity: 0.5 }).sort()).toEqual(['coldWeather', 'snow', 'wind']);
  expect(conditionTags({ roof: 'open', tempF: 90, windMph: 3, windAngle: 0, sky: 'rain', intensity: 0.5 }).sort()).toEqual(['hotWeather', 'rain']);
  expect(conditionTags({ roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 })).toEqual([]);
});
test('goalChoice takes the wind', () => {
  const w: Weather = { roof: 'open', tempF: 50, windMph: 15, windAngle: 0, sky: 'clear', intensity: 0 }, rng = createRng(1);
  expect(goalChoice(w, rng, true)).toBe(1);
  expect(goalChoice(w, rng, false)).toBe(-1);
});
