import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { passBlockOutcome, runBlockOutcome } from './brains/blocking.js';
import { alignDefense, alignOffense, receiverRanks } from './playbook/align.js';
import { CORE_LIBRARY, frontOf } from './playbook/core.js';
import { protectionRules, rushersFor } from './rules/protection.js';
import { runBlockRules } from './rules/runblock.js';
import { actorWith, alignedWorld, range, runOn } from './testkit.js';
import { LIBRARY } from './playbook/library/index.js';
import type { Alignment } from './playbook/align.js';
import type { RunConcept } from './playbook/schema.js';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
function setup(playId: string, callId: string, is34 = false, losY = 0) {
  const p = CORE_LIBRARY.offense.find(x => x.id === playId)!, d = CORE_LIBRARY.defense.find(x => x.id === callId)!;
  const f = CORE_LIBRARY.formations.find(x => x.id === p.formationId)!, off = alignOffense(f, losY), ranks = receiverRanks(off, losY);
  const front = frontOf(CORE_LIBRARY, d, is34), def = alignDefense(front, d, off, ranks, losY);
  return { p, d, off, def, front, ranks };
}
const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

test('rushersFor honours the rush count and the fire-zone drop', () => {
  for (const is34 of [false, true]) for (const d of CORE_LIBRARY.defense) {
    const s = setup('dagger-trips', d.id, is34), r = rushersFor(d, s.front, s.def, 0);
    expect(r).toHaveLength(d.rush); expect(new Set(r).size).toBe(d.rush);
    if (d.drop === 'strongEnd') expect(r.some(x => s.front.slots.find(f => f.slot === x)!.role === 'LB')).toBe(true);
  }
});
test('slide protection blocks every rusher in a 4-man rush', () => {
  for (const is34 of [false, true]) for (const id of ['c3-sky', 'c2-zone', 'c1-man']) {
    const s = setup('dagger-trips', id, is34), rush = rushersFor(s.d, s.front, s.def, 0), a = protectionRules(s.p, s.off, s.def, rush);
    for (const r of rush) expect(a.some(b => b.target === r && b.kind === 'pass'), `${id} ${r}`).toBe(true);
    for (const ol of OL) expect(a.some(b => b.blocker === ol)).toBe(true);
  }
});
test('against six rushers the back stays in and at most one rusher is unblocked', () => {
  for (const is34 of [false, true]) {
    const s = setup('verts-2x2', 'c0-blitz', is34), rush = rushersFor(s.d, s.front, s.def, 0), a = protectionRules(s.p, s.off, s.def, rush);
    expect(a.some(b => b.blocker === 'RB' && b.kind === 'pass')).toBe(true);
    expect(rush.filter(r => !a.some(b => b.target === r && b.kind === 'pass')).length).toBeLessThanOrEqual(1);
  }
});
test('inside zone: every lineman has a run job and uncovered linemen double then climb to a linebacker', () => {
  for (const is34 of [false, true]) {
    const s = setup('iz-gun', 'c3-sky', is34), a = runBlockRules('insideZone', 1, s.off, s.def);
    for (const ol of OL) expect(a.some(b => b.blocker === ol)).toBe(true);
    const doubles = a.filter(b => b.kind === 'double');
    for (const target of new Set(doubles.map(d => d.target))) {
      const pair = doubles.filter(d => d.target === target);
      expect(pair).toHaveLength(2);
      const climber = pair.filter(d => d.climbTo);
      expect(climber).toHaveLength(1);
      expect(s.front.slots.find(f => f.slot === climber[0].climbTo)?.role).toBe('LB');
    }
  }
});
test('power: the backside guard pulls to the play side', () => {
  for (const aim of [2.8, -2.8]) {
    const s = setup('power-i', 'c3-sky'), a = runBlockRules('power', aim, s.off, s.def);
    const pull = a.find(b => b.kind === 'pull')!;
    expect(pull.blocker).toBe(aim > 0 ? 'LG' : 'RG'); expect(Math.sign(pull.path!.at(-1)![1])).toBe(Math.sign(aim));
    expect(a.some(b => b.blocker === 'FB' && b.kind === 'lead')).toBe(true);
  }
});
test('stronger blockers hold longer on average', () => {
  const r = createRng(3), ol = (v: number) => actorWith({ passBlockPower: v, passBlockFinesse: v, strength: v }, [], { pos: 'OT' }), dl = (v: number) => actorWith({ powerRush: v, finesseRush: v, strength: v }, [], { pos: 'EDGE', side: 'D' });
  const hold = (b: number, d: number) => mean(Array.from({ length: 2000 }, () => passBlockOutcome(r, ol(b), dl(d), false, []).holdTime));
  expect(hold(85, 60)).toBeGreaterThan(hold(60, 85) + 1.0);
  expect(mean(Array.from({ length: 2000 }, () => passBlockOutcome(r, ol(70), dl(70), true, []).holdTime))).toBeGreaterThan(hold(70, 70) + 0.6);
});
test('a pass-rush trait helps only on pass rushes', () => {
  const r1 = createRng(4), r2 = createRng(4), ol = actorWith({}, [], { pos: 'OT' });
  const bender = actorWith({ finesseRush: 75, powerRush: 60 }, ['edge_bender'], { pos: 'EDGE', side: 'D' }), plain = actorWith({ finesseRush: 75, powerRush: 60 }, [], { pos: 'EDGE', side: 'D' });
  const m = (rng: ReturnType<typeof createRng>, a: typeof bender, tags: ('passRush' | 'runDefense')[]) => mean(Array.from({ length: 3000 }, () => passBlockOutcome(rng, ol, a, false, tags).margin));
  expect(m(r1, bender, ['passRush'])).toBeLessThan(m(r2, plain, ['passRush']) - 2);
});
test('run blocking: better blockers drive defenders further', () => {
  const r = createRng(5), b = (v: number) => actorWith({ runBlock: v, strength: v }, [], { pos: 'OG' }), d = (v: number) => actorWith({ blockShedding: v, strength: v }, [], { pos: 'IDL', side: 'D' });
  expect(mean(Array.from({ length: 2000 }, () => runBlockOutcome(r, b(85), d(60), []).drive))).toBeGreaterThan(mean(Array.from({ length: 2000 }, () => runBlockOutcome(r, b(60), d(85), []).drive)) + 0.8);
});

const rules = (c: RunConcept, aim: number) => { const w = alignedWorld('power-i', 'c3-sky'); return runBlockRules(c, aim, w.shared.offAlign as Alignment[], w.shared.defAlign as Alignment[]); };
test('counter pulls or wraps two blockers to the play side', () => { const b = rules('counter', 2.8); expect(b.filter(x => x.kind === 'pull' || x.kind === 'lead').length).toBeGreaterThanOrEqual(2); expect(b.some(x => x.kind === 'pull' && (x.blocker === 'LG' || x.blocker === 'RG'))).toBe(true); });
test('trap: one guard pulls to the first lineman past the center and nobody else blocks him', () => {
  const b = rules('trap', 1.5), pull = b.filter(x => x.kind === 'pull'); expect(pull).toHaveLength(1); expect(['LG', 'RG']).toContain(pull[0].blocker);
  expect(b.filter(x => x.target === pull[0].target)).toHaveLength(1);
});
test('iso: the fullback leads on a linebacker that no lineman takes', () => { const b = rules('iso', 1.8), fb = b.find(x => x.blocker === 'FB')!; expect(fb.kind).toBe('lead'); expect(b.filter(x => x.target === fb.target)).toHaveLength(1); });
test('duo makes at least two double teams against a four-man line', () => { expect(rules('duo', 0.5).filter(x => x.kind === 'double').length).toBeGreaterThanOrEqual(4); expect(rules('duo', 0.5).every(x => Math.abs(x.dir?.[1] ?? 0) <= 0.3 || !OL.includes(x.blocker))).toBe(true); });
test('sneak: every lineman fires straight ahead', () => { for (const x of rules('sneak', 0.3).filter(x => OL.includes(x.blocker))) { expect(x.dir![0]).toBeGreaterThanOrEqual(0.9); expect(Math.abs(x.dir![1])).toBeLessThanOrEqual(0.2); } });

test('max protection: every eligible player without a route picks up a rusher (plan D fix)', () => {
  const lib = LIBRARY, p = lib.offense.find(x => x.id === 'i-off-strong/max-sluggo')!, d = lib.defense.find(x => x.id === '34-odd/zero-max')!;
  const f = lib.formations.find(x => x.id === p.formationId)!, off = alignOffense(f, 0), ranks = receiverRanks(off, 0);
  const front = frontOf(lib, d), def = alignDefense(front, d, off, ranks, 0), rush = rushersFor(d, front, def, 0);
  const a = protectionRules(p, off, def, rush);
  expect(rush.length).toBe(7);
  for (const r of rush) expect(a.some(b => b.target === r && b.kind === 'pass'), r).toBe(true);
  const stayIn = off.filter(o => !['QB', 'LT', 'LG', 'C', 'RG', 'RT'].includes(o.slot) && !p.routes?.[o.slot]).map(o => o.slot);
  for (const s of stayIn) expect(a.some(b => b.blocker === s)).toBe(true);
});
test('max protection holds up far better than before against a seven-man rush', () => {
  const rs = range(100).map(s => runOn(LIBRARY, 'i-off-strong/max-sluggo', '34-odd/zero-max', s));
  expect(rs.filter(r => r.outcome.end === 'sack').length / rs.length).toBeLessThan(0.5);
}, 120000);
test('backside cut-off: the nearest down lineman on or just outside the backside tackle is blocked on zone and gap runs (plan E)', () => {
  for (const is34 of [false, true]) for (const [playId, concept] of [['iz-gun', 'insideZone'], ['oz-sb', 'outsideZone'], ['power-i', 'power']] as const) for (const aim of [2, -2]) {
    const s = setup(playId, 'c3-sky', is34), a = runBlockRules(concept, aim, s.off, s.def), sign = Math.sign(aim);
    const bt = s.off.find(o => o.slot === (aim > 0 ? 'LT' : 'RT'))!;
    const edge = s.def.filter(d => d.x < 2.5 && sign * (d.y - bt.y) <= 0 && sign * (d.y - bt.y) > -3.5).sort((x, y) => Math.abs(x.y - bt.y) - Math.abs(y.y - bt.y)).slice(0, 1);
    expect(edge.length).toBe(1);
    for (const d of edge) expect(a.some(b => b.target === d.slot), `${playId} ${is34 ? '3-4' : '4-3'} aim ${aim}: ${d.slot}`).toBe(true);
  }
});
test('outside zone and toss: the play-side tackle reaches a wide edge up to 3.2 yd outside him (plan E)', () => {
  for (const is34 of [false, true]) for (const concept of ['outsideZone', 'toss'] as const) for (const aim of [6, -6]) {
    const s = setup('iz-gun', 'c3-sky', is34), a = runBlockRules(concept, aim, s.off, s.def), sign = Math.sign(aim);
    const pt = s.off.find(o => o.slot === (aim > 0 ? 'RT' : 'LT'))!;
    for (const d of s.def.filter(x => x.x < 2.5 && sign * (x.y - pt.y) > 1.8 && sign * (x.y - pt.y) < 3.2))
      expect(a.some(b => b.target === d.slot), `${concept} ${is34 ? '3-4' : '4-3'} aim ${aim}: ${d.slot}`).toBe(true);
  }
});

// Plan E task 8: lead draws left a down lineman unblocked by design (the run scheme's cut-off), and he reached the QB before the
// handoff — 12% of all sacks in a 40-game probe. On a draw the line pass-sets on every down lineman, inviting them upfield.
test('on a draw every down lineman has a blocker', () => {
  for (const is34 of [false, true]) for (const aim of [1, -1]) {
    const s = setup('iz-gun', 'c3-sky', is34), a = runBlockRules('draw', aim, s.off, s.def), ball = s.off.find(o => o.slot === 'C')!.y;
    const dl = s.def.filter(d => d.x < 2.5 && Math.abs(d.y - ball) < 9);
    for (const d of dl.slice(0, 5)) expect(a.some(b => b.target === d.slot && OL.includes(b.blocker)), `${is34 ? '34' : '43'} aim ${aim}: ${d.slot}`).toBe(true);
  }
});

// Plan E task 10: season sack leaders reached 26–33 (NFL band 14–24): an elite rusher's edge over a tackle grew without end.
test('a pass rusher edge saturates: 95 against a 65 tackle wins little more often than 85', () => {
  const r = createRng(9), ol = actorWith({ passBlockPower: 65, passBlockFinesse: 65, strength: 65 }, [], { pos: 'OT' }), dl = (v: number) => actorWith({ powerRush: v, finesseRush: v, strength: v }, [], { pos: 'EDGE', side: 'D' });
  const m = (d: number) => mean(Array.from({ length: 4000 }, () => passBlockOutcome(r, ol, dl(d), false, []).margin));
  expect(m(85) - m(95)).toBeLessThan(8.5);   // linear: 10; span 45 (task 11) ≈ 7.2
  expect(m(65) - m(70)).toBeGreaterThan(4);
});
