import { expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { manCover, prepareCoverage, zoneCover } from './brains/coverage.js';
import { prepareRoutes, routeBreakOutcome, routeRunner } from './brains/routes.js';
import { runFor, stepWorld } from './engine.js';
import { alignDefense, alignOffense, receiverRanks } from './playbook/align.js';
import { CORE_LIBRARY, frontOf } from './playbook/core.js';
import { assignCoverage, isDeep, LANDMARKS, type Landmark } from './rules/coverage.js';
import type { DefenseCall } from './playbook/schema.js';
import { rushersFor } from './rules/protection.js';
import { actorWith, alignedWorld, runOn } from './testkit.js';

// Many-play tests: generous timeout so a loaded parallel run does not fail them.
vi.setConfig({ testTimeout: 60000 });

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function plan(playId: string, callId: string, is34: boolean, losY = 0) {
  const p = CORE_LIBRARY.offense.find(x => x.id === playId)!, d = CORE_LIBRARY.defense.find(x => x.id === callId)!;
  const f = CORE_LIBRARY.formations.find(x => x.id === p.formationId)!, off = alignOffense(f, losY), ranks = receiverRanks(off, losY);
  const front = frontOf(CORE_LIBRARY, d, is34), def = alignDefense(front, d, off, ranks, losY);
  return { d, front, def, off, ranks, cov: assignCoverage(d, front, def, off, ranks, losY) };
}
const ELIG = ['X', 'Z', 'H', 'H2', 'Y', 'Y2', 'RB', 'FB'];

test('every eligible receiver is manned in c0 and c1, and every defender has a job', () => {
  for (const p of CORE_LIBRARY.offense) for (const id of ['c0-blitz', 'c1-man']) for (const is34 of [false, true]) for (const losY of [-8, 0, 8]) {
    const { cov, off, d, front, def } = plan(p.id, id, is34, losY);
    expect(Object.keys(cov).sort()).toEqual(def.map(a => a.slot).sort());
    for (const e of off.filter(a => ELIG.includes(a.slot)).map(a => a.slot))
      expect(Object.values(cov).some(c => c.kind === 'man' && c.target === e), `${p.id} ${id} ${is34} ${e}`).toBe(true);
    expect(Object.values(cov).filter(c => c.kind === 'rush')).toHaveLength(rushersFor(d, front, def, losY).length);
  }
});
test('zone shells cover their landmarks', () => {
  for (const is34 of [false, true]) {
    const lm = (id: string) => Object.values(plan('dagger-trips', id, is34).cov).filter(c => c.kind === 'zone').map(c => (c as { landmark: string }).landmark);
    expect(lm('c3-sky').filter(l => l.startsWith('deep')).sort()).toEqual(['deepL', 'deepM', 'deepR']);
    expect(lm('c3-fire').filter(l => l.startsWith('deep')).sort()).toEqual(['deepL', 'deepM', 'deepR']);
    expect(lm('c2-zone').filter(l => l.startsWith('deep')).sort()).toEqual(['deepHalfL', 'deepHalfR']);
    expect(lm('c4-quarters').filter(l => l.startsWith('quarter')).sort()).toEqual(['quarterL1', 'quarterL2', 'quarterR1', 'quarterR2']);
    for (const id of ['c3-sky', 'c2-zone', 'c4-quarters', 'c3-fire']) expect(lm(id).every(l => l in LANDMARKS)).toBe(true);
  }
});
test('man defender stays with a go route for 3 s when ratings are equal', () => {
  const seps: number[] = [];
  for (let s = 1; s <= 200; s++) {
    const w = alignedWorld('verts-2x2', 'c1-man', { seed: s, rating: 70, brains: (a) => a.slot === 'X' ? routeRunner : a.slot === 'CB1' ? manCover : undefined });
    prepareRoutes(w); prepareCoverage(w);
    runFor(w, 3);
    const x = w.byId.get('O:X')!, cb = w.byId.get('D:CB1')!;
    seps.push(Math.hypot(x.x - cb.x, x.y - cb.y));
  }
  expect(median(seps)).toBeLessThan(2.5);
});
test('a sharp break creates more separation for a better route runner', () => {
  const r = createRng(2), rec = (v: number) => actorWith({ shortRoutes: v, deepRoutes: v, agility: v }), def = (v: number) => actorWith({ manCoverage: v, zoneCoverage: v }, [], { side: 'D', pos: 'CB' });
  const fool = (a: number, b: number) => mean(Array.from({ length: 3000 }, () => routeBreakOutcome(r, rec(a), def(b), []).foolSeconds));
  expect(fool(90, 60)).toBeGreaterThan(fool(60, 90) + 0.1);
});
test('deep third defenders stay deeper than the deepest receiver in their third', () => {
  for (let s = 1; s <= 20; s++) {
    const w = alignedWorld('verts-2x2', 'c3-sky', { seed: s, brains: (a) => a.side === 'O' ? (['X', 'Z', 'H', 'Y', 'RB'].includes(a.slot) ? routeRunner : undefined) : zoneCover });
    prepareRoutes(w); prepareCoverage(w);
    const deep = Object.entries(w.shared.cover as Record<string, { kind: string; landmark?: string }>).filter(([, c]) => c.landmark === 'deepL').map(([slot]) => w.byId.get(`D:${slot}`)!)[0];
    while (w.t < 3) {
      stepWorld(w);
      const recv = w.actors.filter(a => a.side === 'O' && ['X', 'H', 'Y', 'Z'].includes(a.slot) && a.y < -9);
      if (recv.length) expect(deep.x).toBeGreaterThan(Math.max(...recv.map(r => r.x)) - 0.5);
    }
  }
});

const SH = (() => {
  const f = CORE_LIBRARY.formations.find(x => x.id === 'gun-11-2x2')!, off = alignOffense(f, 0), ranks = receiverRanks(off, 0);
  const front = CORE_LIBRARY.fronts.find(x => x.id === 'nickel-425')!;
  const call = (p: Partial<DefenseCall>): DefenseCall => ({ id: 't', name: 't', frontId: 'nickel-425', shell: 'c3', rush: 4, blitzers: [], tags: [], family: 'coverage', ...p });
  return { off, ranks, front, call };
})();
const assign = (p: Partial<DefenseCall>) => { const c = SH.call(p), def = alignDefense(SH.front, c, SH.off, SH.ranks, 0); return assignCoverage(c, SH.front, def, SH.off, SH.ranks, 0); };
const cbDepth = (p: Partial<DefenseCall>) => alignDefense(SH.front, SH.call(p), SH.off, SH.ranks, 0).find(a => a.slot === 'CB1')!.x;

test.each([['c0', 0], ['c1', 1], ['c2', 2], ['c3', 3], ['c4', 4], ['c6', 3], ['tampa2', 3], ['c2man', 2]] as const)('%s has %i deep defenders', (shell, n) => {
  const a = assign({ shell, rush: shell === 'c0' ? 6 : 4, blitzers: shell === 'c0' ? ['LB', 'NB'] : [] });
  expect(Object.values(a).filter(c => c.kind === 'zone' && isDeep(c.landmark)).length).toBe(n);
  expect(Object.keys(a).length).toBe(11);
});
test('man shells leave no eligible receiver unaccounted', () => {
  for (const shell of ['c0', 'c1', 'c2man'] as const) { const a = assign({ shell, rush: shell === 'c0' ? 6 : 4, blitzers: shell === 'c0' ? ['LB', 'NB'] : [] });
    for (const r of ['X', 'Z', 'H', 'Y', 'RB']) expect(Object.values(a).some(c => c.kind === 'man' && c.target === r), `${shell} ${r}`).toBe(true); }
});
test('rush count equals call.rush from 3 to 7 and every defender is assigned', () => {
  for (const rush of [3, 4, 5, 6, 7] as const) { const a = assign({ shell: rush >= 6 ? 'c0' : 'c3', rush, blitzers: ['LB', 'NB', 'SS', 'CB'], drop: rush === 3 ? 'weakEnd' : undefined });
    expect(Object.values(a).filter(c => c.kind === 'rush').length).toBe(rush); expect(Object.keys(a).length).toBe(11); }
});
test('a corner blitz in a zone shell hands his landmark to the strong safety', () => {
  const a = assign({ shell: 'c3', rush: 5, blitzers: ['CB'] });
  const rushingCb = ['CB1', 'CB2'].find(s => a[s]?.kind === 'rush')!;
  expect(rushingCb).toBeDefined();
  expect(a.SS).toEqual({ kind: 'zone', landmark: rushingCb === 'CB1' ? 'deepL' : 'deepR' });
});
test('press puts corners at 1–1.5 yd, off coverage at 5 or more', () => { expect(cbDepth({ shell: 'c3', press: true })).toBeLessThanOrEqual(1.5); expect(cbDepth({ shell: 'c3' })).toBeGreaterThanOrEqual(5); });
test('c3 rotate weak sends the free safety down and the strong safety to the middle', () => {
  const a = assign({ shell: 'c3', rotate: 'weak' }); expect(a.SS).toEqual({ kind: 'zone', landmark: 'deepM' }); expect(isDeep((a.FS as { landmark: Landmark }).landmark)).toBe(false);
});
test('spy assigns exactly one linebacker to spy', () => {
  const a = assign({ shell: 'c1', spy: true });
  const spies = Object.entries(a).filter(([, c]) => c.kind === 'spy');
  expect(spies.length).toBe(1); expect(SH.front.slots.find(s => s.slot === spies[0][0])!.role).toBe('LB');
});
test('new shells, press and spy run full plays', () => {
  for (const [i, p] of ([{ shell: 'c6' }, { shell: 'tampa2' }, { shell: 'c2man', press: true }, { shell: 'c1', spy: true }, { shell: 'c0', rush: 7, blitzers: ['LB', 'NB', 'SS'] }] as Partial<DefenseCall>[]).entries()) {
    const lib = { ...CORE_LIBRARY, defense: [...CORE_LIBRARY.defense, SH.call({ ...p, id: 'x' })] };
    for (const play of ['dagger-trips', 'iz-gun']) expect(runOn(lib, play, 'x', i + 1).outcome.end).not.toBe('timeout');
  }
});
