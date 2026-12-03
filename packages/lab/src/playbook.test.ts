import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { compareReport, playbookReport } from './commands/playbook.js';

test('compare report has one row per team and no scheme labels', () => {
  const L = generateLeague(7, 16), r = compareReport(L); expect(r.rows).toHaveLength(16);
  for (const row of r.rows) { expect(row.size).toBeLessThanOrEqual(300); expect(row.nearest).toBeLessThan(1); }
  expect(r.text).not.toMatch(/air raid|west coast|smashmouth|run and shoot|archetype|genius|guru/i);
}, 60000);
test('playbook report names sizes and the game-plan notes', () => { const L = generateLeague(7, 16); const t = playbookReport(L, L.teams[0].id, L.teams[1].id); expect(t).toMatch(/Playbook: \d+ plays/); expect(t).toMatch(/Game plan: \d+ plays/); }, 60000);
