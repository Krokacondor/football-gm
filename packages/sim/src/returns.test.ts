import { expect, test, vi } from 'vitest';
import type { Team } from '@fgm/people';
import { LIBRARY } from './playbook/library/index.js';
import { range, runOn, sims } from './testkit.js';

vi.setConfig({ testTimeout: 300000 });
// Ruling: the plan's single pairing (verts vs 2-man) threw no picks in 400 plays (interceptions are rare until plan E); sample a mix instead.
test('interceptions are returned: the play continues, the former offense tackles, returnSpot is set', async () => {
  const pass = LIBRARY.offense.filter(p => p.kind === 'pass' && p.family !== 'screen');
  const picks = (await sims(1500, s => runOn(LIBRARY, pass[(s * 7) % pass.length].id, LIBRARY.defense[(s * 13) % LIBRARY.defense.length].id, s))).filter(r => r.outcome.stats.int);
  expect(picks.length).toBeGreaterThan(3);
  for (const r of picks) { expect(r.outcome.possessionChange).toBe(true); expect(r.outcome.returnSpot !== undefined || r.outcome.scoredBy === 'defense').toBe(true); }
  // Ruling (plan E Task 6): with contested picks, the intended receiver sometimes tackles the defender as he catches it (0.1 s),
  // as in the NFL. Every return still runs past the catch, and most run longer than 0.3 s.
  const ret = picks.filter(r => !r.outcome.touchback), runFor = (r: (typeof picks)[number]) => r.deadAt - r.events.find(e => e.kind === 'interception')!.t;
  for (const r of ret) expect(runFor(r)).toBeGreaterThan(0);
  expect(ret.filter(r => runFor(r) > 0.3).length / ret.length).toBeGreaterThan(0.7);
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
// Ruling (plan E Task 6): QBs now beat the zero blitz on quick concepts with hot throws (0 sacks in 200 on smash), so a five-step concept
// (dagger) is used and the line is made poor (ratings 30) to force sacks.
const poorLine = (t: Team): Team => ({ ...t, players: t.players.map(p => ['OT', 'OG', 'C'].includes(p.position)
  ? { ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map(k => [k, 30])) as typeof p.ratings } : p) });
test('a carrier downed behind his own goal line is a safety', () => {
  const rs = range(200).map(s => runOn(LIBRARY, 'sb-twins/dagger-2', 'nickel-245/zero-max', s, { losX: 2, tweak: poorLine }));
  for (const r of rs.filter(r => r.outcome.safety)) expect(r.outcome.spotX).toBeLessThanOrEqual(0);
  expect(rs.some(r => r.outcome.safety)).toBe(true);
});
// Ruling: sampled over red-zone passes and red-zone calls (one pairing gives too few picks; see the interception test).
test('end-zone interceptions with no lane are downed for a touchback', async () => {
  const pass = LIBRARY.offense.filter(p => p.kind === 'pass' && p.fits?.includes('redZone') && p.family !== 'screen'), defs = LIBRARY.defense.filter(d => d.fits?.includes('redZone'));
  const r = (await sims(1500, s => runOn(LIBRARY, pass[(s * 7) % pass.length].id, defs[(s * 13) % defs.length].id, s, { losX: 92 }))).find(r => r.outcome.touchback);
  expect(r).toBeDefined(); expect(r!.outcome.returnSpot).toBe(20);
});
