import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { defenseLineup, offenseLineup, type Personnel } from './actors.js';
import { PERSONNEL_SLOTS } from './playbook/schema.js';
import { trimToMinimums } from './testkit.js';
import { CORE_LIBRARY } from './playbook/core.js';

const L = generateLeague(3, 16);
test.each(['11', '12', '21', '10'] as const)('offense lineup %s has 11 distinct players incl. QB and five linemen', (pers) => {
  for (const t of L.teams) {
    const m = offenseLineup(t, pers, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    for (const s of ['QB', 'LT', 'LG', 'C', 'RG', 'RT', 'RB', 'X', 'Z']) expect(m.has(s)).toBe(true);
  }
});
test('defense lineups for base and nickel have 11 distinct players', () => {
  for (const t of L.teams) for (const id of ['43-over', 'nickel-425'] as const) {
    const m = defenseLineup(t, CORE_LIBRARY.fronts.find(f => f.id === id)!, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    expect(m.has('NB')).toBe(id === 'nickel-425');
  }
});
test('tired starters sit when a backup exists', () => {
  const t = L.teams[0], rb1 = t.depth.offense.RB[0];
  expect(offenseLineup(t, '11', new Map([[rb1, 0.9]])).get('RB')!.id).not.toBe(rb1);
  expect(offenseLineup(t, '11', new Map([[rb1, 0.5]])).get('RB')!.id).toBe(rb1);
});

test('offenseLineup fills every personnel group with 11 distinct players, even from a minimum roster', () => {
  const team = generateLeague(7, 16).teams[0];
  const lean = { ...team, players: trimToMinimums(team) };
  expect(lean.players.length).toBeLessThan(45);
  for (const t of [team, lean]) for (const p of Object.keys(PERSONNEL_SLOTS) as Personnel[]) {
    const m = offenseLineup(t, p, new Map());
    expect([...m.keys()].sort()).toEqual(['QB', 'LT', 'LG', 'C', 'RG', 'RT', ...PERSONNEL_SLOTS[p]].sort());
    expect(new Set([...m.values()].map(x => x.id)).size).toBe(11);
    for (const pl of m.values()) expect(t.players).toContain(pl);
  }
});
