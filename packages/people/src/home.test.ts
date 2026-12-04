import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { CLIMATES, generateLeague, LOCATIONS, monthTemp, setHome } from './index.js';

test('every generated team has a home site and fan support', () => {
  const L = generateLeague(7, 16);
  for (const t of L.teams) {
    expect(t.home.city).toBe(t.city);
    expect(CLIMATES[t.home.climate]).toBeDefined();
    expect(t.fanSupport).toBeGreaterThanOrEqual(1);
    expect(t.fanSupport).toBeLessThanOrEqual(99);
  }
});

test('existing leagues keep their people', () => {
  const L = generateLeague(7, 16);
  const s = JSON.stringify({ t: L.teams.map(t => ({ id: t.id, city: t.city, nickname: t.nickname, players: t.players, depth: t.depth, coachIds: t.coachIds })), c: L.coaches });
  expect(createHash('sha256').update(s).digest('hex')).toBe('5cb793782e3573f11aa2b3b3ba92a6ba195147cfb783a81a3c819401a42c117c');
});

test('Bergen is like Seattle', () => {
  const at = (city: string) => LOCATIONS.find(l => l.city === city)!.climate;
  expect(at('Bergen')).toBe('marineWestCoast');
  expect(at('Seattle')).toBe('marineWestCoast');
});

test('southern seasons', () => {
  const c = CLIMATES.oceanic;
  expect(monthTemp(c, 'S', 1) - monthTemp(c, 'N', 1)).toBeGreaterThanOrEqual(15);
});

test('setHome fills in, keeps choices, and needs a climate for unknown places', () => {
  const t = generateLeague(7, 16).teams[0];
  const b = setHome(t, { city: 'Bergen', country: 'Norway', dome: true });
  expect(b.home).toMatchObject({ city: 'Bergen', country: 'Norway', climate: 'marineWestCoast', hemisphere: 'N', dome: true });
  expect(b.city).toBe('Bergen');
  expect(() => setHome(t, { city: 'Nowhere', country: 'Atlantis' })).toThrow();
  expect(setHome(t, { city: 'Nowhere', country: 'Atlantis', climate: 'highland', hemisphere: 'S' }).home.climate).toBe('highland');
});

test('some cities default to domes', () => {
  const homes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(s => generateLeague(s, 16).teams.map(t => t.home.dome));
  expect(homes).toContain(true);
  expect(homes).toContain(false);
});

test('every catalog place has a known climate', () => {
  for (const l of LOCATIONS) expect(CLIMATES[l.climate]).toBeDefined();
  expect(LOCATIONS.filter(l => l.country !== 'USA' && l.country !== 'Canada').length).toBeGreaterThanOrEqual(26);
});

test('a hand-entered southern city with only a climate type gets southern seasons', () => {
  const t = generateLeague(7, 16).teams[0];
  expect(setHome(t, { city: 'Perth', country: 'Australia', climate: 'mediterranean' }).home.hemisphere).toBe('S');
  expect(setHome(t, { city: 'Buenos Aires', country: 'Argentina', climate: 'humidSubtropical' }).home.hemisphere).toBe('S');
  expect(setHome(t, { city: 'Lyon', country: 'France', climate: 'oceanic' }).home.hemisphere).toBe('N');
});
