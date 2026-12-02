import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { overall } from '@fgm/people';
import { formatLeagueReport } from './report.js';

test('report lists every team with staff and starters, and no labels', () => {
  const L = generateLeague(9, 16), out = formatLeagueReport(L);
  expect(out.match(/^## /gm)).toHaveLength(16);
  expect(out.match(/Head coach/g)).toHaveLength(16);
  for (const t of L.teams) expect(out).toContain(`${t.city} ${t.nickname} (${t.abbreviation})`);
  expect(out).toMatch(/\bQB\b/); expect(out).not.toMatch(/archetype|tactician|guru/i);
  expect(out).toMatch(/Coach pool/);
});

test('3-4 defensive ends are rated as interior linemen', () => {
  const L = generateLeague(9, 16);
  const t = L.teams.find(x => L.coaches.find(c => c.id === x.coachIds.DC)!.defensiveFront === '3-4')!;
  const le = t.players.find(p => p.id === t.depth.defense.LE[0])!;
  const line = formatLeagueReport({ ...L, teams: [t] }).split('\n').find(l => l.trimStart().startsWith('LE '))!;
  const rating = line.trim().split(/\s+/).find((tok, i, all) => all[i - 1] === le.position);
  expect(Number(rating)).toBe(overall(le.ratings, 'IDL'));
});
