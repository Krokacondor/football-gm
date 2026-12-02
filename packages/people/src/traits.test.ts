import { expect, test } from 'vitest';
import { TRAITS } from './data/traits.js';
import { traitAdjust } from './overall.js';

test('catalog size and balance', () => {
  expect(TRAITS.length).toBeGreaterThanOrEqual(40);
  const neg = TRAITS.filter(t => t.negative).length;
  expect(neg).toBeGreaterThanOrEqual(12); expect(neg).toBeLessThanOrEqual(TRAITS.length - 12);
});
test('every trait has situation tags, a unique id and small mods', () => {
  expect(new Set(TRAITS.map(x => x.id)).size).toBe(TRAITS.length);
  for (const t of TRAITS) {
    expect(t.tags.length).toBeGreaterThan(0);
    expect(Object.keys(t.mods).length).toBeGreaterThan(0);
    for (const v of Object.values(t.mods)) {
      expect(Math.abs(v!)).toBeGreaterThanOrEqual(2); expect(Math.abs(v!)).toBeLessThanOrEqual(6);
      expect(Math.sign(v!)).toBe(t.negative ? -1 : 1);
    }
  }
});
test('no silly or magical content', () => {
  const banned = /\b(magic|elemental|fire type|water type|ghost|undead|curse|banana|strawberr\w*|immortal|zombie|wizard)\b/i;
  for (const t of TRAITS) expect(`${t.name} ${t.description}`).not.toMatch(banned);
});
test('required ids exist', () => {
  for (const id of ['punt_returner', 'kick_returner', 'third_down_back', 'press_specialist', 'cold_weather', 'late_game_nerves', 'hesitant_under_pressure',
    'fumble_prone_after_contact', 'slow_starter', 'red_zone_threat', 'ball_hawk', 'clutch_kicker', 'iron_man', 'two_minute_operator', 'road_warrior', 'rain_struggles'])
    expect(TRAITS.map(t => t.id)).toContain(id);
});
test('trait applies only in matching situations and is capped', () => {
  const pr = TRAITS.find(t => t.id === 'punt_returner')!;
  expect(traitAdjust(['punt_returner'], 'returnVision', ['puntReturn'])).toBe(pr.mods.returnVision);
  expect(traitAdjust(['punt_returner'], 'returnVision', ['kickReturn'])).toBe(0);
  const stacked = TRAITS.filter(t => !t.negative && (t.mods.manCoverage ?? 0) > 0).map(t => t.id);
  expect(stacked.length).toBeGreaterThan(1);
  expect(traitAdjust([...stacked, ...stacked], 'manCoverage', ['manCoverage', 'thirdDown', 'redZone', 'closeGame'])).toBeLessThanOrEqual(8);
  const bad = TRAITS.filter(t => t.negative && (t.mods.ballSecurity ?? 0) < 0).map(t => t.id);
  expect(traitAdjust([...bad, ...bad, ...bad], 'ballSecurity', ['afterContact', 'rain', 'coldWeather', 'underPressure'])).toBeGreaterThanOrEqual(-8);
});
test('unknown trait ids are ignored rather than crashing', () => {
  expect(traitAdjust(['not_a_trait'], 'speed', ['redZone'])).toBe(0);
});
