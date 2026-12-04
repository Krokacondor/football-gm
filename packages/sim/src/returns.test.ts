import { expect, test, vi } from 'vitest';
import { LIBRARY } from './playbook/library/index.js';
import { range, runOn, sims } from './testkit.js';

vi.setConfig({ testTimeout: 300000 });
// Ruling: the plan's single pairing (verts vs 2-man) threw no picks in 400 plays (interceptions are rare until plan E); sample a mix instead.
test('interceptions are returned: the play continues, the former offense tackles, returnSpot is set', async () => {
  const pass = LIBRARY.offense.filter(p => p.kind === 'pass' && p.family !== 'screen');
  const picks = (await sims(1500, s => runOn(LIBRARY, pass[(s * 7) % pass.length].id, LIBRARY.defense[(s * 13) % LIBRARY.defense.length].id, s))).filter(r => r.outcome.stats.int);
  expect(picks.length).toBeGreaterThan(3);
  for (const r of picks) { expect(r.outcome.possessionChange).toBe(true); expect(r.outcome.returnSpot !== undefined || r.outcome.scoredBy === 'defense').toBe(true); }
  for (const r of picks.filter(r => !r.outcome.touchback)) expect(r.deadAt).toBeGreaterThan(r.events.find(e => e.kind === 'interception')!.t + 0.3);
  expect(picks.some(r => r.checks.some(c => c.kind === 'tackle' && c.actors[0].startsWith('O:')))).toBe(true);
});
test('fumbles leave a loose ball that someone recovers', async () => {
  const rs = (await sims(1500, s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s))).filter(r => r.events.some(e => e.kind === 'fumble'));
  expect(rs.length).toBeGreaterThan(2);
  for (const r of rs) { expect(r.events.some(e => e.kind === 'recovery')).toBe(true); expect(['fumble', 'tackle', 'outOfBounds', 'touchdown']).toContain(r.outcome.end); }
  // A scoop-and-score has no return spot (as with interceptions returned for a touchdown).
  for (const r of rs.filter(r => r.outcome.possessionChange && r.outcome.scoredBy !== 'defense')) expect(r.outcome.returnSpot).toBeGreaterThanOrEqual(1);
});
// Ruling: the plan's run-from-the-1 scenario gains 1–2 yards nearly every time; a dropback from the 2 against a 7-man rush gives sacks in the end zone.
test('a carrier downed behind his own goal line is a safety', () => {
  const rs = range(200).map(s => runOn(LIBRARY, 'gun-dbl/smash', 'nickel-245/zero-max', s, { losX: 2 }));
  for (const r of rs.filter(r => r.outcome.safety)) expect(r.outcome.spotX).toBeLessThanOrEqual(0);
  expect(rs.some(r => r.outcome.safety)).toBe(true);
});
// Ruling: sampled over red-zone passes and red-zone calls (one pairing gives too few picks; see the interception test).
test('end-zone interceptions with no lane are downed for a touchback', async () => {
  const pass = LIBRARY.offense.filter(p => p.kind === 'pass' && p.fits?.includes('redZone') && p.family !== 'screen'), defs = LIBRARY.defense.filter(d => d.fits?.includes('redZone'));
  const r = (await sims(1500, s => runOn(LIBRARY, pass[(s * 7) % pass.length].id, defs[(s * 13) % defs.length].id, s, { losX: 92 }))).find(r => r.outcome.touchback);
  expect(r).toBeDefined(); expect(r!.outcome.returnSpot).toBe(20);
});
