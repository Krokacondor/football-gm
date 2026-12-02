import { expect, test } from 'vitest';
import { createRng, ROSTER_MINIMUMS } from '@fgm/core';
import { generateCoach } from './coach.js';
import { NFL_NICKNAMES } from './data/teams.js';
import { overall } from './overall.js';
import type { Player } from './player.js';
import { buildDepthChart, buildRoster, colorDistance, contrastRatio, generateTeams } from './team.js';

const groupCount = (ps: Player[], g: string) => ps.filter(p => g === 'RB+FB' ? ['RB', 'FB'].includes(p.position) : p.position === g).length;
const prefs = (seed: number, role: 'OC' | 'DC' = 'DC') => generateCoach(createRng(seed), 'c', role).preferences;

test('rosters are 53 and meet minimums across many seeds and both fronts', () => {
  for (let seed = 1; seed <= 200; seed++) for (const front of ['4-3', '3-4'] as const) {
    const ps = buildRoster(createRng(seed), 't', front, prefs(seed));
    expect(ps).toHaveLength(53);
    for (const [g, min] of Object.entries(ROSTER_MINIMUMS)) expect(groupCount(ps, g)).toBeGreaterThanOrEqual(min);
  }
});
test('pass-heavy and 3-4 tailoring changes the shape', () => {
  const passy = { ...prefs(1, 'OC'), passRate: 0.65 }, runny = { ...prefs(1, 'OC'), passRate: 0.45 };
  expect(groupCount(buildRoster(createRng(3), 't', '4-3', passy), 'WR')).toBeGreaterThan(groupCount(buildRoster(createRng(3), 't', '4-3', runny), 'WR'));
  expect(groupCount(buildRoster(createRng(3), 't', '3-4', runny), 'EDGE')).toBeGreaterThan(groupCount(buildRoster(createRng(3), 't', '4-3', runny), 'EDGE'));
});
test('no duplicate full names on a team; ids unique and team-prefixed', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const ps = buildRoster(createRng(seed), 'T07', '4-3', prefs(1, 'OC'));
    expect(new Set(ps.map(p => `${p.firstName} ${p.lastName}`)).size).toBe(53);
    expect(new Set(ps.map(p => p.id)).size).toBe(53);
    expect(ps.every(p => p.id.startsWith('T07-P'))).toBe(true);
  }
});
test('depth chart puts the best available first and covers every slot', () => {
  const ps = buildRoster(createRng(8), 't', '3-4', prefs(8)), d = buildDepthChart(ps, '3-4');
  for (const slots of [d.offense, d.defense, d.special]) for (const ids of Object.values(slots)) expect(ids.length).toBeGreaterThanOrEqual(1);
  const qbs = d.offense.QB.map(id => ps.find(p => p.id === id)!);
  expect(overall(qbs[0].ratings, 'QB')).toBeGreaterThanOrEqual(overall(qbs[1].ratings, 'QB'));
  expect(d.defense).toHaveProperty('NT');
  expect(buildDepthChart(ps, '4-3').defense).toHaveProperty('MLB');
});
test('starters are distinct players within each unit', () => {
  for (const front of ['4-3', '3-4'] as const) {
    const ps = buildRoster(createRng(12), 't', front, prefs(12)), d = buildDepthChart(ps, front);
    const offStarters = Object.values(d.offense).map(ids => ids[0]), defStarters = Object.values(d.defense).map(ids => ids[0]);
    expect(new Set(offStarters).size).toBe(offStarters.length);
    expect(new Set(defStarters).size).toBe(defStarters.length);
    expect(d.special.H[0]).toBe(d.special.P[0]);
  }
});
test.each([16, 32] as const)('teams are distinct, readable and fictional at %i', (n) => {
  for (const seed of [5, 6, 7]) {
    const ts = generateTeams(createRng(seed), n);
    expect(ts).toHaveLength(n);
    expect(new Set(ts.map(t => t.city)).size).toBe(n); expect(new Set(ts.map(t => t.abbreviation)).size).toBe(n);
    for (const t of ts) {
      expect(NFL_NICKNAMES.map(s => s.toLowerCase())).not.toContain(t.nickname.toLowerCase());
      expect(contrastRatio(t.colors.text, t.colors.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.colors.primary, '#1d4a2c')).toBeGreaterThanOrEqual(1.6);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(colorDistance(ts[i].colors.primary, ts[j].colors.primary)).toBeGreaterThan(12);
  }
});
test('contrast and distance helpers behave', () => {
  expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
  expect(colorDistance('#ff0000', '#ff0000')).toBe(0);
  expect(colorDistance('#ff0000', '#0000ff')).toBeGreaterThan(50);
});
