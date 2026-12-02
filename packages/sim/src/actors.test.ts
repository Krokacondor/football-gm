import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { defenseLineup, offenseLineup } from './actors.js';

const L = generateLeague(3, 16);
test.each(['11', '12', '21', '10'] as const)('offense lineup %s has 11 distinct players incl. QB and five linemen', (pers) => {
  for (const t of L.teams) {
    const m = offenseLineup(t, pers, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    for (const s of ['QB', 'LT', 'LG', 'C', 'RG', 'RT', 'RB', 'X', 'Z']) expect(m.has(s)).toBe(true);
  }
});
test('defense lineups for base and nickel have 11 distinct players', () => {
  for (const t of L.teams) for (const fam of ['base', 'nickel'] as const) {
    const m = defenseLineup(t, fam, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    expect(m.has('NB')).toBe(fam === 'nickel');
  }
});
test('tired starters sit when a backup exists', () => {
  const t = L.teams[0], rb1 = t.depth.offense.RB[0];
  expect(offenseLineup(t, '11', new Map([[rb1, 0.9]])).get('RB')!.id).not.toBe(rb1);
  expect(offenseLineup(t, '11', new Map([[rb1, 0.5]])).get('RB')!.id).toBe(rb1);
});
