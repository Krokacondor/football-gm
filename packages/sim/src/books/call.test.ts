import { beforeAll, expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { frontOf } from '../playbook/core.js';
import { LIBRARY } from '../playbook/library/index.js';
import type { Personnel } from '../playbook/schema.js';
import { situationOf } from '../playbook/situations.js';
import { callDefensePlan, callOffensePlan } from './call.js';
import { buildGamePlan, type GamePlan } from './gameplan.js';
import { generatePlaybook } from './playbook.js';
import { reportFromCoach } from './opponent.js';
import { tasteScore, type OffenseTaste } from './taste.js';

vi.setConfig({ testTimeout: 60000 });
const L = generateLeague(7, 16), OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!), DCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.DC)!);
const plans: { offense: GamePlan; defense: GamePlan }[] = [];
beforeAll(() => {
  for (const [i, t] of L.teams.entries()) {
    const j = (i + 1) % L.teams.length, sc = reportFromCoach(OCs[j], DCs[j]);
    const mk = (side: 'offense' | 'defense') => { const coach = side === 'offense' ? OCs[i] : DCs[i];
      return buildGamePlan({ book: generatePlaybook(coach, side, LIBRARY), coach, team: t, opponent: sc, opponentId: L.teams[j].id, previous: null, usage: {}, week: 1, lib: LIBRARY }); };
    plans.push({ offense: mk('offense'), defense: mk('defense') });
  }
});
const rng = createRng(42);
function passShare(down: number, distance: number): number {
  let n = 0; for (let k = 0; k < 2000; k++) { const i = k % 16; if (callOffensePlan(rng, OCs[i], plans[i].offense, situationOf({ down, distance, losX: 40 }), LIBRARY, 0).play.kind === 'pass') n++; }
  return n / 2000;
}
function groupShare(personnel: Personnel[], groups: string[]): number {
  let n = 0; for (let k = 0; k < 2000; k++) { const i = k % 16, c = callDefensePlan(rng, DCs[i], plans[i].defense, situationOf({ down: 1 + (k % 3), distance: 10, losX: 40 }), personnel[k % personnel.length], LIBRARY);
    if (groups.includes(frontOf(LIBRARY, c).group)) n++; }
  return n / 2000;
}

test('every situation returns a play from the plan, for every team', () => {
  for (const [i] of L.teams.entries()) for (const down of [1, 2, 3, 4]) for (const distance of [1, 5, 10]) for (const losX of [2, 50, 85, 99]) {
    const s = situationOf({ down, distance: Math.min(distance, 100 - losX), losX }), r = callOffensePlan(createRng(i + down), OCs[i], plans[i].offense, s, LIBRARY, 0);
    expect(plans[i].offense.playIds).toContain(r.play.id);
    expect(plans[i].defense.playIds).toContain(callDefensePlan(createRng(i), DCs[i], plans[i].defense, s, r.play.personnel!, LIBRARY).id);
  }
});
// Plan E task 8: third and medium passed at the base rate (~55%); NFL ≈ 75–80%.
test('3rd and 5 is a passing down', () => { expect(passShare(3, 5)).toBeGreaterThanOrEqual(0.7); });
test('3rd and 10 passes far more than 1st and 10', () => { expect(passShare(3, 10) - passShare(1, 10)).toBeGreaterThanOrEqual(0.2); });
test('defense matches personnel: light vs 10/00, heavy vs 22/23 in 80%', () => {
  expect(groupShare(['10', '00'], ['nickel', 'dime'])).toBeGreaterThanOrEqual(0.8); expect(groupShare(['22', '23'], ['base', 'goalLine'])).toBeGreaterThanOrEqual(0.8);
});
test('goal-line situations call short-yardage or goal-line plays most of the time', () => {
  let n = 0; for (let k = 0; k < 400; k++) { const i = k % 16, p = callOffensePlan(rng, OCs[i], plans[i].offense, situationOf({ down: 3, distance: 1, losX: 99 }), LIBRARY, 0).play; if (p.fits!.includes('goalLine')) n++; }
  expect(n / 400).toBeGreaterThanOrEqual(0.7);
});
test('rain and wind lower the pass rate everywhere', () => {
  const sit = situationOf({ down: 3, distance: 8, losX: 40, twoMinute: false });
  const share = (extra: Parameters<typeof callOffensePlan>[7]) => { const rng = createRng(21); let p = 0; for (let n = 0; n < 2000; n++) if (callOffensePlan(rng, OCs[0], plans[0].offense, sit, LIBRARY, 0, 0, extra).play.kind === 'pass') p++; return p / 2000; };
  const d = share({}) - share({ alwaysShift: -9 });
  expect(d).toBeGreaterThanOrEqual(0.06); expect(d).toBeLessThanOrEqual(0.12);
});

test('familyBias tilts the call', () => {
  const share = (bias: number) => { const r = createRng(8); let n = 0;
    for (let k = 0; k < 3000; k++) { const i = k % 16; if (callOffensePlan(r, OCs[i], plans[i].offense, situationOf({ down: 1, distance: 10, losX: 40 }), LIBRARY, 0, 0, { familyBias: { quick: bias } }).play.family === 'quick') n++; }
    return n / 3000; };
  expect(share(1)).toBeGreaterThan(share(0) + 0.05);
});
test('stopsBias tilts the defense', () => {
  const share = (extra: Parameters<typeof callDefensePlan>[6]) => { const r = createRng(9); let n = 0;
    for (let k = 0; k < 3000; k++) { const i = k % 16; if ((callDefensePlan(r, DCs[i], plans[i].defense, situationOf({ down: 1, distance: 10, losX: 40 }), '11', LIBRARY, extra).stops ?? []).includes('run')) n++; }
    return n / 3000; };
  expect(share({ stopsBias: { run: 1 } })).toBeGreaterThan(share({}) + 0.05);
  const blitz = (extra: Parameters<typeof callDefensePlan>[6]) => { const r = createRng(10); let n = 0;
    for (let k = 0; k < 3000; k++) { const i = k % 16; if (callDefensePlan(r, DCs[i], plans[i].defense, situationOf({ down: 1, distance: 10, losX: 40 }), '11', LIBRARY, extra).family === 'pressure') n++; }
    return n / 3000; };
  expect(blitz({ blitzShift: 0.15 })).toBeGreaterThan(blitz({}) + 0.05);
});
test('running-back screens are the staple screen (plan E: most NFL screens go to backs)', () => {
  const flat: OffenseTaste = { pass: 0, deep: 0, quick: 0, playAction: 0, screen: 0, under: 0, heavy: 0, spread: 0, zone: 0, gap: 0, motion: 0, concept: {} };
  const rb = LIBRARY.offense.find(p => p.screen?.kind === 'rb')!, wr = LIBRARY.offense.find(p => p.screen?.kind === 'wr')!;   // a flat taste zeroes every formation term
  expect(tasteScore(rb, flat, LIBRARY)).toBeGreaterThan(tasteScore(wr, flat, LIBRARY) + 0.2);
});

// Plan E task 8: on 3rd and long coordinators called screens ~37% and draws ~10% (NFL ≈ 10% and ≈ 5%) — many screen variants all fit, picked by count.
test('third and long is mostly a dropback: screens and draws are the change-up', () => {
  const r = createRng(31), sit = situationOf({ down: 3, distance: 9, losX: 35 }); let n = 0;
  for (let k = 0; k < 3000; k++) { const i = k % 16, p = callOffensePlan(r, OCs[i], plans[i].offense, sit, LIBRARY, 0).play; if (p.screen || p.family === 'screen' || p.run?.concept === 'draw' || p.run?.concept === 'qbDraw') n++; }
  expect(n / 3000).toBeLessThan(0.2);
});

// Plan E task 8: screens were 21% of early-down passes (NFL ≈ 10–12%): the library carries many screen variants and the pick was by count.
test('screens are about a tenth of early-down passes', () => {
  const r = createRng(33), sit = situationOf({ down: 1, distance: 10, losX: 35 }); let pass = 0, scr = 0;
  for (let k = 0; k < 4000; k++) { const p = callOffensePlan(r, OCs[k % 16], plans[k % 16].offense, sit, LIBRARY, 0).play; if (p.kind === 'pass') { pass++; if (p.screen || p.family === 'screen') scr++; } }
  expect(scr / pass).toBeGreaterThan(0.06); expect(scr / pass).toBeLessThan(0.15);
});

// Plan E task 9: the library carries 19 draw variants and run picks were by count, so draws were 18% of carries once they worked
// (NFL draws ≈ 4–8% of runs). A draw is a change-up against a rush, like a screen.
test('draws are a change-up: 3–9% of early-down runs', () => {
  const r = createRng(34), sit = situationOf({ down: 1, distance: 10, losX: 35 }); let run = 0, dr = 0;
  for (let k = 0; k < 4000; k++) { const p = callOffensePlan(r, OCs[k % 16], plans[k % 16].offense, sit, LIBRARY, 0).play; if (p.kind === 'run') { run++; if (p.run?.concept === 'draw' || p.run?.concept === 'qbDraw') dr++; } }
  expect(dr / run).toBeGreaterThan(0.03); expect(dr / run).toBeLessThan(0.09);
});
