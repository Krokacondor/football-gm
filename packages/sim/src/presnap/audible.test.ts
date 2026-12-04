import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { expect, test, vi } from 'vitest';
import { simulateGame } from '../game/game.js';
import { LIBRARY } from '../playbook/library/index.js';
import { situationOf } from '../playbook/situations.js';
import { weekOnePlans } from '../scrimmage.js';
import { sims } from '../testkit.js';
import { audibleFreedom, audiblePlay, audibleRule, type AudibleLook } from './audible.js';

vi.setConfig({ testTimeout: 300000 });
const L = generateLeague(7, 16), [A, B] = L.teams, plan = weekOnePlans(L, A, B, LIBRARY).offense;
const oc = L.coaches.find(c => c.id === A.coachIds.OC)!;
const by = new Map(LIBRARY.offense.map(p => [p.id, p])), mine = plan.playIds.map(id => by.get(id)!);
const call = LIBRARY.defense.find(d => d.family === 'coverage' && d.rush === 4)!, blitz = LIBRARY.defense.find(d => d.rush >= 6 && d.blitzers.length >= 2)!;
const sit = situationOf({ down: 2, distance: 6, losX: 40 });
const look = (o: Partial<AudibleLook>): AudibleLook => ({ play: mine[0], box: 7, blockers: 6, protectors: 6, read: { ok: true, margin: 5 }, call, shown: null, sit, ...o });

test('run into an eight-man box checks to a quick pass', () => {
  const run = mine.find(p => p.kind === 'run' && p.personnel === '11' && p.run!.concept === 'insideZone') ?? mine.find(p => p.kind === 'run' && p.personnel === '11')!;
  expect(audibleRule(look({ play: run, box: 8, blockers: 6 }))).toBe('toPass');
  const to = audiblePlay(createRng(1), 'toPass', run, plan, LIBRARY, oc, sit)!;
  expect(to.personnel).toBe('11'); expect(to.family).toBe('quick'); expect(plan.playIds).toContain(to.id);
});
test('an audible keeps the personnel and the plan', () => {
  const rng = createRng(2); let some = 0;
  for (let n = 0; n < 500; n++) {
    const from = mine[rng.int(0, mine.length - 1)], rule = (['toPass', 'toQuick', 'toRun'] as const)[rng.int(0, 2)];
    const to = audiblePlay(rng, rule, from, plan, LIBRARY, oc, sit);
    if (!to) continue; some++;
    expect(to.personnel).toBe(from.personnel); expect(plan.playIds).toContain(to.id); expect(to.id).not.toBe(from.id);
  }
  expect(some).toBeGreaterThan(200);
});
test('no audible without a mismatch', () => {
  const p = mine.find(x => x.kind === 'pass' && x.family === 'dropback')!;
  expect(audibleRule(look({ play: p, box: 7 }))).toBeNull();
});
test('an unrecognised blitz is not audibled', () => {
  const p = mine.find(x => x.kind === 'pass' && x.family === 'dropback')!;
  expect(audibleRule(look({ play: p, call: blitz, box: 7, protectors: 5, read: { ok: true, margin: 3 } }))).toBe('toQuick');
  expect(audibleRule(look({ play: p, call: blitz, box: 7, protectors: 5, read: { ok: false, margin: -3 } }))).toBeNull();
});
test('freedom grows with flexibility and awareness', () => {
  const c = (flex: number): Coach => { const x = structuredClone(oc); x.personality.flexibility = flex; return x; };
  const lo = audibleFreedom(c(20), 50, 0), hi = audibleFreedom(c(80), 85, 0);
  expect(lo).toBeLessThan(hi);
  for (const v of [lo, hi, audibleFreedom(c(1), 1, 1), audibleFreedom(c(99), 99, 0)]) { expect(v).toBeGreaterThanOrEqual(0.05); expect(v).toBeLessThanOrEqual(0.9); }
  expect(audibleFreedom(c(80), 85, 1)).toBeLessThan(hi);
});
test('games show audibles', async () => {
  const gs = await sims(3, s => simulateGame({ league: L, homeId: A.id, awayId: B.id, seed: 60 + s }));
  const plans = { home: weekOnePlans(L, A, B, LIBRARY).offense, away: weekOnePlans(L, B, A, LIBRARY).offense };
  const aud = gs.flatMap(g => g.plays.filter(p => /Audible:/.test(p.summary)));
  expect(aud.length).toBeGreaterThan(0);
  for (const p of aud) { expect(plans[p.offense].playIds).toContain(p.offenseCall.id); expect(p.presnap?.audible).toBeDefined(); }
});
