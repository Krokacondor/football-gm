import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { generateLeague } from './league.js';
import { overall } from './overall.js';

test.each([16, 32] as const)('league of %i is complete and consistent', (n) => {
  const L = generateLeague(123, n);
  expect(L.version).toBe(1); expect(L.seed).toBe(123);
  expect(L.teams).toHaveLength(n); expect(L.teams.every(t => t.players.length === 53)).toBe(true);
  const ids = [...L.teams.flatMap(t => t.players.map(p => p.id)), ...L.coaches.map(c => c.id)];
  expect(new Set(ids).size).toBe(ids.length);
  for (const t of L.teams) for (const role of ['HC', 'OC', 'DC', 'ST'] as const) {
    const c = L.coaches.find(x => x.id === t.coachIds[role]); expect(c?.teamId).toBe(t.id); expect(c?.role).toBe(role);
  }
  for (const t of L.teams) expect(t.depth.defense).toHaveProperty(L.coaches.find(c => c.id === t.coachIds.DC)!.defensiveFront === '3-4' ? 'NT' : 'MLB');
  for (const t of L.teams) for (const unit of [t.depth.offense, t.depth.defense, t.depth.special]) for (const list of Object.values(unit))
    for (const id of list) expect(t.players.some(p => p.id === id)).toBe(true);
  expect(L.coaches.filter(c => c.role === null)).toHaveLength(Math.round(n * 1.5));
});
test('same seed gives identical JSON; different seed differs', () => {
  expect(JSON.stringify(generateLeague(77, 16))).toBe(JSON.stringify(generateLeague(77, 16)));
  expect(JSON.stringify(generateLeague(78, 16))).not.toBe(JSON.stringify(generateLeague(77, 16)));
});
test('league talent sits in a sensible band', () => {
  const L = generateLeague(5, 16);
  const starters = L.teams.map(t => overall(t.players.find(p => p.id === t.depth.offense.QB[0])!.ratings, 'QB'));
  const m = starters.reduce((s, x) => s + x, 0) / starters.length;
  expect(m).toBeGreaterThan(64); expect(m).toBeLessThan(80);
});
test('people packages never use Math.random or Date', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  for (const dir of ['packages/core/src', 'packages/people/src', 'packages/people/src/data'])
    for (const f of readdirSync(root + dir).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts')))
      expect(readFileSync(`${root}${dir}/${f}`, 'utf8'), f).not.toMatch(/Math\.random|new Date|Date\.now/);
});
