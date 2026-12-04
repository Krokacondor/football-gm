import { expect, test, vi } from 'vitest';
import { generateLeague, type Coach, type Team } from '@fgm/people';
import { LIBRARY } from '../playbook/library/index.js';
import { byId, range, report, withFlex, withWeakTEs } from '../testkit.js';
import { buildGamePlan, isSuccess, validateGamePlan, type GamePlan } from './gameplan.js';
import { generatePlaybook } from './playbook.js';
import type { OpponentReport, UsageSummary } from './opponent.js';

vi.setConfig({ testTimeout: 60000 });
const L = generateLeague(7, 16), OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!);
const books = OCs.map(c => generatePlaybook(c, 'offense', LIBRARY));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
function plan(i: number, o: { coach?: Coach; team?: Team; opponent?: OpponentReport | null; previous?: GamePlan | null; usage?: UsageSummary; week?: number } = {}): GamePlan {
  const coach = o.coach ?? OCs[i];
  return buildGamePlan({ book: books[i], coach, team: o.team ?? L.teams[i], opponent: o.opponent === undefined ? null : o.opponent, opponentId: o.opponent ? 'OPP' : null,
    previous: o.previous ?? null, usage: o.usage ?? {}, week: o.week ?? 1, lib: LIBRARY });
}

test('size, subset and validity — including week 1 with no history', () => {
  for (const i of L.teams.keys()) { const p = plan(i, { opponent: null, previous: null, usage: {} });
    expect(p.playIds.length).toBeGreaterThanOrEqual(145); expect(p.playIds.length).toBeLessThanOrEqual(155);
    expect(p.playIds.every(id => books[i].playIds.includes(id))).toBe(true); expect(validateGamePlan(p, books[i], LIBRARY)).toEqual([]); }
});
test('defensive game plans are 70–80 calls from the book and valid', () => {
  const DCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.DC)!);
  for (const [i, c] of DCs.entries()) { const b = generatePlaybook(c, 'defense', LIBRARY);
    const p = buildGamePlan({ book: b, coach: c, team: L.teams[i], opponent: null, opponentId: null, previous: null, usage: {}, week: 1, lib: LIBRARY });
    expect(p.playIds.length).toBeGreaterThanOrEqual(70); expect(p.playIds.length).toBeLessThanOrEqual(80); expect(validateGamePlan(p, b, LIBRARY)).toEqual([]); }
});
test('a man-heavy opponent draws more man-beaters than a zone-heavy one', () => {
  const n = (manRate: number) => mean(range(8).map(w => plan(0, { week: w + 1, opponent: report({ manRate }) }).playIds.filter(id => byId(id).beats!.includes('man')).length));
  expect(n(0.8) - n(0.1)).toBeGreaterThanOrEqual(5);
});
test('stubborn coaches carry more of last week forward than flexible ones (league-wide)', () => {
  // Ruling (final review): measured over all 16 OCs rather than OC 0 alone; the per-coach gap is 0.15–0.29 depending on seed.
  const gap = (i: number) => { const kept = (flex: number) => { const c = withFlex(OCs[i], flex), prev = plan(i, { coach: c, week: 1 }), next = plan(i, { coach: c, week: 2, previous: prev, opponent: report({ manRate: 0.7 }) });
    return next.playIds.filter(id => prev.playIds.includes(id)).length / next.playIds.length; }; return kept(10) - kept(90); };
  const gaps = OCs.map((_, i) => gap(i));
  expect(mean(gaps)).toBeGreaterThanOrEqual(0.2); for (const g of gaps) expect(g).toBeGreaterThanOrEqual(0.1);
});
test('weak tight ends shrink two-TE packages', () => {
  const heavyShare = (t: Team) => { const p = plan(0, { team: t }); return p.playIds.filter(id => ['12', '13', '22', '23'].includes(byId(id).personnel!)).length / p.playIds.length; };
  expect(heavyShare(L.teams[0])).toBeGreaterThan(heavyShare(withWeakTEs(L.teams[0])));
});
test('failed plays fall out of the plan more often than successful ones', () => {
  const prev = plan(0, { week: 1 }), bad = prev.playIds.slice(0, 20), good = prev.playIds.slice(20, 40);
  const usage = Object.fromEntries([...bad.map(id => [id, { calls: 6, successes: 0 }]), ...good.map(id => [id, { calls: 6, successes: 5 }])]);
  const next = plan(0, { week: 2, previous: prev, usage });
  expect(good.filter(id => next.playIds.includes(id)).length).toBeGreaterThan(bad.filter(id => next.playIds.includes(id)).length);
});
test('notes are plain sentences without labels', () => {
  const p = plan(0, { opponent: report({ manRate: 0.8, blitzRate: 0.45 }) });
  expect(p.notes.length).toBeGreaterThan(0); expect(p.notes.length).toBeLessThanOrEqual(3);
  for (const n of p.notes) expect(n).toMatch(/^[A-Z].*\.$/);
});
test('isSuccess', () => { expect(isSuccess(1, 10, 4)).toBe(true); expect(isSuccess(2, 10, 5)).toBe(false); expect(isSuccess(3, 2, 2)).toBe(true); });

