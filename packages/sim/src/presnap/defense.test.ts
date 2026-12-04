import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { expect, test, vi } from 'vitest';
import { simulateGame } from '../game/game.js';
import { buildWorld, type PlayInput } from '../play.js';
import { LIBRARY } from '../playbook/library/index.js';
import type { DefenseCall } from '../playbook/schema.js';
import { situationOf } from '../playbook/situations.js';
import { weekOnePlans } from '../scrimmage.js';
import { setupPlay } from '../setup.js';
import { actorWith, sims } from '../testkit.js';
import { alertFor, defensiveCheck, defensiveCheckRule, rotationFor } from './defense.js';
import { noPreSnap } from './index.js';

vi.setConfig({ testTimeout: 300000 });
const L = generateLeague(7, 16), [A, B] = L.teams, plan = weekOnePlans(L, B, A, LIBRARY).defense, dc = L.coaches.find(c => c.id === B.coachIds.DC)!;
const by = new Map(LIBRARY.defense.map(d => [d.id, d])), calls = plan.playIds.map(id => by.get(id)!);
const sit = situationOf({ down: 1, distance: 10, losX: 40 });
const base = { personnel: '11' as const, family: 'ace' as const, box: 7, boxBlockers: 6, motion: null, sit };

test('a heavy look checks a coverage call to a run call in the same front', () => {
  const from = calls.find(d => !(d.stops ?? []).includes('run') && calls.some(e => e.frontId === d.frontId && (e.stops ?? []).includes('run')))!;
  expect(defensiveCheckRule({ ...base, personnel: '22', call: from })).toBe('toRun');
  const to = defensiveCheck(createRng(1), 'toRun', from, plan, LIBRARY, dc, sit)!;
  expect(to.frontId).toBe(from.frontId); expect(to.stops).toContain('run'); expect(plan.playIds).toContain(to.id);
});
test('man against bunch checks to zone', () => {
  const from = calls.find(d => ['c0', 'c1', 'c2man'].includes(d.shell) && calls.some(e => e.frontId === d.frontId && e.tags.includes('zone') && !e.tags.includes('man')))!;
  expect(defensiveCheckRule({ ...base, family: 'bunch', call: from })).toBe('toZone');
  const to = defensiveCheck(createRng(2), 'toZone', from, plan, LIBRARY, dc, sit)!;
  expect(to.frontId).toBe(from.frontId); expect(to.tags).toContain('zone'); expect(to.tags).not.toContain('man');
});
test('a check never changes the front', () => {
  const rng = createRng(3); let some = 0;
  for (let n = 0; n < 500; n++) {
    const from = calls[rng.int(0, calls.length - 1)], to = defensiveCheck(rng, rng.chance(0.5) ? 'toRun' : 'toZone', from, plan, LIBRARY, dc, sit);
    if (!to) continue; some++; expect(to.frontId).toBe(from.frontId); expect(plan.playIds).toContain(to.id); expect(to.id).not.toBe(from.id);
  }
  expect(some).toBeGreaterThan(100);
});
test('a predictable offense draws an alert', () => {
  const caller = actorWith({ playRecognition: 85, awareness: 80 }, [], { side: 'D', slot: 'MLB', pos: 'LB' }), rng = createRng(4);
  const rate = (t: { run: number; pass: number; screen: number }, kind: string | null) => { let k = 0; for (let n = 0; n < 500; n++) { const a = alertFor(rng, caller, dc, 'F', { F: t }, null, sit); if (kind ? a === kind : a !== null) k++; } return k / 500; };
  expect(rate({ run: 9, pass: 1, screen: 0 }, 'run')).toBeGreaterThanOrEqual(0.8);
  expect(rate({ run: 5, pass: 5, screen: 0 }, null)).toBeLessThanOrEqual(0.15);
});

const zone = LIBRARY.offense.find(p => p.kind === 'run' && p.run!.concept === 'insideZone' && p.personnel === '11')!;
const cov = LIBRARY.defense.find(d => d.family === 'coverage' && d.rush === 4 && !d.tags.includes('man'))!;
const input = (alert: 'run' | 'pass' | null): PlayInput => ({ offense: A, defense: B, play: zone, call: cov, flip: false, losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), library: LIBRARY, seed: 9,
  presnap: { ...noPreSnap(), defense: { check: null, alert: alert ? { player: 'D:MLB', kind: alert } : null, rotation: null } } });
const lbReads = (alert: 'run' | 'pass' | null) => { const w = buildWorld(input(alert)); setupPlay(w); const front = w.shared.front as { slots: { slot: string; role: string }[] };
  return w.actors.filter(a => a.side === 'D' && front.slots.find(s => s.slot === a.slot)?.role === 'LB').map(a => a.mem.runRead as number); };
test('a correct run alert gets the linebackers there sooner', () => {
  const none = lbReads(null), right = lbReads('run'), wrong = lbReads('pass');
  expect(none.length).toBeGreaterThan(0);
  none.forEach((v, k) => { expect(right[k]).toBeCloseTo(Math.max(0.3, v - 0.35), 5); expect(wrong[k]).toBeCloseTo(v + 0.2, 5); });
});
test('motion across spins single-high safeties', () => {
  const c3 = LIBRARY.defense.find(d => d.shell === 'c3' && !d.rotate)!, c2 = LIBRARY.defense.find(d => d.shell === 'c2')!;
  const m = { slot: 'Z', kind: 'across' as const, to: { x: -1.4, y: -11 } };
  expect(rotationFor(c3, m)).not.toBeNull(); expect(rotationFor(c2, m)).toBeNull(); expect(rotationFor(c3, null)).toBeNull();
  expect(rotationFor({ ...c3 } as DefenseCall, { ...m, kind: 'in' })).toBeNull();
});
test('games show defensive checks and alerts', async () => {
  const gs = await sims(3, s => simulateGame({ league: L, homeId: A.id, awayId: B.id, seed: 70 + s }));
  const sums = gs.flatMap(g => g.plays.map(p => p.summary));
  expect(sums.some(t => /Defensive check:/.test(t))).toBe(true);
  expect(sums.some(t => / alerts (run|pass|screen)\./.test(t))).toBe(true);
});
