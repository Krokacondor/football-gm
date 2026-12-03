import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { pairings, runSeason } from './season.js';

const L = generateLeague(7, 16);
test('pairings: everyone plays once a week, no repeat within 15 weeks', () => {
  const ids = L.teams.map(t => t.id); const seen = new Set<string>();
  for (let w = 1; w <= 15; w++) { const p = pairings(ids, w); expect(new Set(p.flat()).size).toBe(16); for (const [a, b] of p) { const k = [a, b].sort().join(); expect(seen.has(k)).toBe(false); seen.add(k); } }
});
test('a 16-team league plays two full weeks with no errors; books change only within the weekly limit', async () => {
  const r = await runSeason({ league: L, weeks: 2, seed: 7 });
  expect(r.records.reduce((n, x) => n + x.w + x.l + x.t, 0)).toBe(32);
  for (const c of r.changes) expect(c.added.length + c.dropped.length).toBeLessThanOrEqual(5);
  for (const plans of Object.values(r.plans)) expect(plans).toHaveLength(2);
  expect(r.records.reduce((n, x) => n + x.pf, 0)).toBe(r.records.reduce((n, x) => n + x.pa, 0));
}, 600000);
