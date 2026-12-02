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

test('starters play their own position whenever the roster has one', () => {
  const slotPos: Record<string, string> = { QB: 'QB', RB: 'RB', FB: 'FB', WR1: 'WR', WR2: 'WR', WR3: 'WR', TE1: 'TE', TE2: 'TE', LT: 'OT', LG: 'OG', C: 'C', RG: 'OG', RT: 'OT',
    CB1: 'CB', CB2: 'CB', NB: 'CB', FS: 'S', SS: 'S' };
  const front34: Record<string, string> = { LE: 'IDL', NT: 'IDL', RE: 'IDL', LOLB: 'EDGE', LILB: 'LB', RILB: 'LB', ROLB: 'EDGE' };
  const front43: Record<string, string> = { LE: 'EDGE', DT1: 'IDL', DT2: 'IDL', RE: 'EDGE', WLB: 'LB', MLB: 'LB', SLB: 'LB' };
  for (let seed = 1; seed <= 60; seed++) for (const front of ['4-3', '3-4'] as const) {
    const ps = buildRoster(createRng(seed), 't', front, prefs(seed, 'OC')), d = buildDepthChart(ps, front);
    const map = { ...slotPos, ...(front === '3-4' ? front34 : front43) };
    for (const [slot, ids] of Object.entries({ ...d.offense, ...d.defense })) {
      const want = map[slot], have = ps.filter(p => p.position === want).length;
      const needed = Object.values(map).filter(v => v === want).length;
      if (have >= needed) expect(ps.find(p => p.id === ids[0])!.position, `${front} ${slot}`).toBe(want);
    }
  }
});

test('a missing fullback never steals a starter from the line or tight ends', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const ps = buildRoster(createRng(seed), 't', '4-3', { ...prefs(seed, 'OC'), passRate: 0.65 }), d = buildDepthChart(ps, '4-3');
    const best = (pos: 'OT' | 'OG' | 'C' | 'TE', n: number) => ps.filter(p => p.position === pos).sort((a, b) => overall(b.ratings, pos) - overall(a.ratings, pos) || a.id.localeCompare(b.id)).slice(0, n).map(p => p.id).sort();
    expect([d.offense.LT[0], d.offense.RT[0]].sort()).toEqual(best('OT', 2));
    expect([d.offense.LG[0], d.offense.RG[0]].sort()).toEqual(best('OG', 2));
    expect([d.offense.C[0]]).toEqual(best('C', 1));
    expect([d.offense.TE1[0], d.offense.TE2[0]].sort()).toEqual(best('TE', 2));
  }
});
test.each([16, 32] as const)('team colors are clearly distinct and both colors carry readable text at %i', (n) => {
  for (let seed = 1; seed <= 150; seed++) {
    const ts = generateTeams(createRng(seed), n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(colorDistance(ts[i].colors.primary, ts[j].colors.primary)).toBeGreaterThanOrEqual(20);
    for (const t of ts) expect(contrastRatio(t.colors.secondaryText, t.colors.secondary)).toBeGreaterThanOrEqual(4.5);
  }
});
