import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { frontOf } from '../playbook/core.js';
import { LIBRARY } from '../playbook/library/index.js';
import { byId, dById, meanJaccard, pearson } from '../testkit.js';
import { generatePlaybook, validatePlaybook } from './playbook.js';
import { offenseTaste } from './taste.js';

vi.setConfig({ testTimeout: 60000 });
const L = generateLeague(7, 16), OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!), DCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.DC)!);
const books = OCs.map(c => generatePlaybook(c, 'offense', LIBRARY)), dbooks = DCs.map(c => generatePlaybook(c, 'defense', LIBRARY));
test('within caps and valid', () => { for (const b of books) { expect(b.playIds.length).toBeLessThanOrEqual(300); expect(validatePlaybook(b, LIBRARY)).toEqual([]); } for (const b of dbooks) { expect(b.playIds.length).toBeLessThanOrEqual(150); expect(validatePlaybook(b, LIBRARY)).toEqual([]); } });
test('deterministic', () => { expect(generatePlaybook(OCs[0], 'offense', LIBRARY)).toEqual(books[0]); });
test('pass share follows the coach\'s pass rate and spreads across the league', () => {
  const share = books.map(b => b.playIds.filter(id => byId(id).kind === 'pass').length / b.playIds.length);
  expect(pearson(share, OCs.map(c => c.preferences.passRate))).toBeGreaterThanOrEqual(0.6); expect(Math.max(...share) - Math.min(...share)).toBeGreaterThanOrEqual(0.12);
});
test('books visibly differ: mean pairwise overlap (Jaccard) ≤ 0.55 offense, ≤ 0.6 defense', () => { expect(meanJaccard(books)).toBeLessThanOrEqual(0.55); expect(meanJaccard(dbooks)).toBeLessThanOrEqual(0.6); });
test('a 3-4 coordinator carries no 4-3-only fronts', () => { for (const [i, c] of DCs.entries()) if (c.defensiveFront === '3-4') for (const id of dbooks[i].playIds) expect(frontOf(LIBRARY, dById(id)).scheme).not.toBe('4-3'); });
test('validatePlaybook rejects over-cap, unknown ids and gaps', () => {
  expect(validatePlaybook({ ...books[0], playIds: [...new Set([...books[0].playIds, ...LIBRARY.offense.map(p => p.id)])].slice(0, 301) }, LIBRARY).join()).toMatch(/cap/);
  expect(validatePlaybook({ ...books[0], playIds: ['nope'] }, LIBRARY).join()).toMatch(/unknown/);
  expect(validatePlaybook({ ...books[0], playIds: books[0].playIds.filter(id => !byId(id).fits!.includes('goalLine')) }, LIBRARY).join()).toMatch(/goalLine/);
});
test('hidden tastes differ between leagues for the same coach slot (final review)', () => {
  const A = generateLeague(1, 16), B = generateLeague(999, 16), oc = (L2: typeof A) => L2.coaches.find(c => c.id === L2.teams[1].coachIds.OC)!;
  expect(oc(A).id).toBe(oc(B).id);
  expect(offenseTaste(oc(A)).concept).not.toEqual(offenseTaste(oc(B)).concept);
  expect(meanJaccard([generatePlaybook(oc(A), 'offense', LIBRARY), generatePlaybook(oc(B), 'offense', LIBRARY)])).toBeLessThan(0.65);
});
