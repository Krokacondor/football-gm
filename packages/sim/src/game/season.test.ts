import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { pairings, runSeason } from './season.js';

const L = generateLeague(7, 16);
vi.setConfig({ testTimeout: 600000 });
test('pairings: everyone plays once a week, no repeat within 15 weeks', () => {
  const ids = L.teams.map(t => t.id); const seen = new Set<string>();
  for (let w = 1; w <= 15; w++) { const p = pairings(ids, w); expect(new Set(p.flat()).size).toBe(16); for (const [a, b] of p) { const k = [a, b].sort().join(); expect(seen.has(k)).toBe(false); seen.add(k); } }
});
// Plan E task 10: home/away came from week+slot parity, so over 17 weeks one team hosted once and another 17 times.
test.each([16, 32] as const)('a %i-team schedule gives every team 8 or 9 home games in 17 weeks, and never three straight at home or away', (n) => {
  const ids = generateLeague(5, n).teams.map(t => t.id), home = new Map(ids.map(id => [id, [] as boolean[]]));
  for (let w = 1; w <= 17; w++) for (const [h, a] of pairings(ids, w)) { home.get(h)!.push(true); home.get(a)!.push(false); }
  for (const xs of home.values()) {
    expect(xs.length).toBe(17); expect(xs.filter(Boolean).length).toBeGreaterThanOrEqual(8); expect(xs.filter(Boolean).length).toBeLessThanOrEqual(9);
    expect(xs.some((x, i) => i >= 2 && x === xs[i - 1] && x === xs[i - 2])).toBe(false);
  }
});
test('a 16-team league plays two full weeks with no errors; books change only within the weekly limit', async () => {
  const r = await runSeason({ league: L, weeks: 2, seed: 7 });
  expect(r.records.reduce((n, x) => n + x.w + x.l + x.t, 0)).toBe(32);
  for (const c of r.changes) expect(c.added.length + c.dropped.length).toBeLessThanOrEqual(5);
  for (const plans of Object.values(r.plans)) expect(plans).toHaveLength(2);
  expect(r.records.reduce((n, x) => n + x.pf, 0)).toBe(r.records.reduce((n, x) => n + x.pa, 0));
}, 600000);

test('a player out for weeks misses those weeks', async () => {
  const played = new Map<number, Set<string>>();
  const r = await runSeason({ league: L, weeks: 6, seed: 11, onGame: (g, week) => { const s = played.get(week) ?? new Set<string>(); for (const p of g.plays) for (const a of p.actors) s.add(a.playerId); played.set(week, s); } });
  const long = r.injuries.filter(x => x.severity.kind === 'weeks' || x.severity.kind === 'season');
  expect(long.length).toBeGreaterThan(0);
  for (const x of long) {
    const n = x.severity.kind === 'weeks' ? x.severity.weeks : 99;
    for (let w = x.week + 1; w <= Math.min(6, x.week + n); w++) expect(played.get(w)!.has(x.playerId)).toBe(false);
  }
});
test('preseason injuries carry into week 1, and preseason results are not in the standings', async () => {
  const played = new Map<number, Set<string>>();
  const r = await runSeason({ league: L, weeks: 6, seed: 12, preseasonWeeks: 2, onGame: (g, week) => { const s = played.get(week) ?? new Set<string>(); for (const p of g.plays) for (const a of p.actors) s.add(a.playerId); played.set(week, s); } });
  for (const rec of r.records) expect(rec.w + rec.l + rec.t).toBe(6);
  const pre = r.injuries.filter(x => x.week <= 0 && (x.severity.kind === 'season' || (x.severity.kind === 'weeks' && x.week + x.severity.weeks >= 1)));
  expect(r.injuries.some(x => x.week <= 0)).toBe(true);
  for (const x of pre) expect(played.get(1)!.has(x.playerId)).toBe(false);
});
