import { expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { callOffensePlan } from '../books/call.js';
import { buildGamePlan } from '../books/gameplan.js';
import { generatePlaybook } from '../books/playbook.js';
import { LIBRARY } from '../playbook/library/index.js';
import { situationOf, type Situation } from '../playbook/situations.js';
import { isNeutral, leanShift, type Lean } from './lean.js';

vi.setConfig({ testTimeout: 120000 });
const L = generateLeague(7, 16);
const OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!), HCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.HC)!);
const planOf = (i: number) => buildGamePlan({ book: generatePlaybook(OCs[i], 'offense', LIBRARY), coach: OCs[i], team: L.teams[i], opponent: null, opponentId: null, previous: null, usage: {}, week: 1, lib: LIBRARY });
/** Share of 4,000 calls that are passes; the same seeds for every shift, so differences are the shift alone. `neutral` labels the case (the shift is always passed). */
function passShareFor(i: number, s: Situation, shift: number, neutral = true): number {
  void neutral;
  const plan = planOf(i); let pass = 0;
  for (let k = 1; k <= 4000; k++) if (callOffensePlan(createRng(k), OCs[i], plan, s, LIBRARY, 0, shift).play.kind === 'pass') pass++;
  return pass / 4000;
}
const withPrefs = (c: Coach, prefs: Partial<Coach['preferences']>, personality: Partial<Coach['personality']>): Coach => ({ ...c, preferences: { ...c.preferences, ...prefs }, personality: { ...c.personality, ...personality } });
const withPersonality = (c: Coach, personality: Partial<Coach['personality']>): Coach => ({ ...c, personality: { ...c.personality, ...personality } });

test('a run lean moves neutral-situation pass rate down 2–8 points; nothing changes in obvious passing downs', () => {
  for (const i of [0, 3, 7]) {
    const neutral = (lean: Lean) => passShareFor(i, situationOf({ down: 1, distance: 10, losX: 40 }), leanShift(lean, OCs[i], HCs[i]));
    const diff = neutral(null) - neutral('run'); expect(diff).toBeGreaterThanOrEqual(0.02); expect(diff).toBeLessThanOrEqual(0.08);
    const third = (lean: Lean) => passShareFor(i, situationOf({ down: 3, distance: 12, losX: 40 }), leanShift(lean, OCs[i], HCs[i]), false);
    expect(Math.abs(third(null) - third('run'))).toBeLessThan(0.015);
  }
});
test('a 50/50 coach asked to run becomes about 55/45', () => { expect(leanShift('run', withPrefs(OCs[0], { passRate: 0.5 }, { flexibility: 50, confidence: 50 }), withPersonality(HCs[0], { flexibility: 50 }))).toBeCloseTo(-5, 0); });
test('flexible coordinators follow the lean more than confident ones; no lean is no shift', () => {
  const flex = withPrefs(OCs[0], {}, { flexibility: 90, confidence: 20 }), proud = withPrefs(OCs[0], {}, { flexibility: 20, confidence: 90 });
  expect(leanShift('pass', flex, HCs[0])).toBeGreaterThan(leanShift('pass', proud, HCs[0])); expect(leanShift(null, flex, HCs[0])).toBe(0);
  expect(leanShift('pass', flex, HCs[0])).toBeGreaterThan(0); expect(leanShift('run', flex, HCs[0])).toBeLessThan(0);
});
test('neutral means first or second down, open field, no two-minute drill, and a game still in doubt', () => {
  expect(isNeutral(situationOf({ down: 1, distance: 10, losX: 40 }), 0.5)).toBe(true);
  expect(isNeutral(situationOf({ down: 3, distance: 5, losX: 40 }), 0.5)).toBe(false);
  expect(isNeutral(situationOf({ down: 2, distance: 5, losX: 85 }), 0.5)).toBe(false);
  expect(isNeutral(situationOf({ down: 1, distance: 10, losX: 40, twoMinute: true }), 0.5)).toBe(false);
  expect(isNeutral(situationOf({ down: 1, distance: 10, losX: 40 }), 0.9)).toBe(false);
});
