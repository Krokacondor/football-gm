import { expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { LIBRARY } from '../playbook/library/index.js';
import { byId, withFlex } from '../testkit.js';
import { offseasonRebuild, weeklyPlaybookUpdate } from './changes.js';
import { generatePlaybook, validatePlaybook, type Playbook } from './playbook.js';
import type { UsageSummary } from './opponent.js';

vi.setConfig({ testTimeout: 60000 });
const L = generateLeague(7, 16), OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!);
const books = OCs.map(c => generatePlaybook(c, 'offense', LIBRARY));
/** 15 seeded book plays with 6 calls and at most one success. */
function poorUsage(book: Playbook, seed: number): UsageSummary {
  const rng = createRng(seed * 977 + 3), ids = [...book.playIds], out: UsageSummary = {};
  for (let k = 0; k < 15 && ids.length; k++) { const id = ids.splice(rng.int(0, ids.length - 1), 1)[0]; out[id] = { calls: 6, successes: rng.int(0, 1) }; }
  return out;
}
function totalChanges(flex: number): number {
  let book = books[0], n = 0;
  for (let w = 1; w <= 10; w++) { const r = weeklyPlaybookUpdate({ book, coach: withFlex(OCs[0], flex), team: L.teams[0], usage: poorUsage(book, w), lib: LIBRARY, season: 1, week: w });
    if (r.change) n += r.change.added.length + r.change.dropped.length; book = r.book; }
  return n;
}

test('in season: at most 5 changes a week, book stays valid and under the cap', () => {
  let book = books[0];
  for (let w = 1; w <= 10; w++) { const r = weeklyPlaybookUpdate({ book, coach: withFlex(OCs[0], 100), team: L.teams[0], usage: poorUsage(book, w), lib: LIBRARY, season: 1, week: w });
    if (r.change) { expect(r.change.added.length + r.change.dropped.length).toBeLessThanOrEqual(5); expect(r.change.reasons.length).toBe(r.change.added.length + r.change.dropped.length); }
    expect(validatePlaybook(r.book, LIBRARY)).toEqual([]); book = r.book; }
});
test('stubborn coordinators change less over a season than flexible ones', () => { expect(totalChanges(10)).toBeLessThan(totalChanges(90)); });
test('offseason replaces at most half the book and stays valid', () => {
  const r = offseasonRebuild({ book: books[0], coach: withFlex(OCs[0], 100), team: L.teams[0], usage: {}, lib: LIBRARY, season: 2 });
  expect(r.change.dropped.length).toBeGreaterThan(0);
  expect(r.change.dropped.length).toBeLessThanOrEqual(Math.floor(books[0].playIds.length / 2));
  expect(r.book.playIds.length).toBeLessThanOrEqual(300); expect(validatePlaybook(r.book, LIBRARY)).toEqual([]);
});
test('a plain dropped play gets a reason naming it', () => { const r = weeklyPlaybookUpdate({ book: books[0], coach: withFlex(OCs[0], 100), team: L.teams[0], usage: poorUsage(books[0], 1), lib: LIBRARY, season: 1, week: 1 });
  expect(r.change!.reasons.some(s => s.startsWith('Dropped ') && s.includes(byId(r.change!.dropped[0]).name))).toBe(true); });
test('nothing to fix gives no change', () => {
  const r = weeklyPlaybookUpdate({ book: books[0], coach: withFlex(OCs[0], 100), team: L.teams[0], usage: {}, lib: LIBRARY, season: 1, week: 1 });
  expect(r.change).toBeNull(); expect(r.book).toEqual(books[0]);
});
test('defensive books change too and stay valid', () => {
  const dc = L.coaches.find(c => c.id === L.teams[0].coachIds.DC)!, b = generatePlaybook(dc, 'defense', LIBRARY);
  const r = weeklyPlaybookUpdate({ book: b, coach: withFlex(dc, 100), team: L.teams[0], usage: poorUsage(b, 2), lib: LIBRARY, season: 1, week: 3 });
  expect(r.change).not.toBeNull(); expect(validatePlaybook(r.book, LIBRARY)).toEqual([]);
});
