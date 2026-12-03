import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { manCover, prepareCoverage, zoneCover } from './brains/coverage.js';
import { prepareRoutes, routeBreakOutcome, routeRunner } from './brains/routes.js';
import { runFor, stepWorld } from './engine.js';
import { alignDefense, alignOffense, receiverRanks } from './playbook/align.js';
import { CORE_LIBRARY, frontOf } from './playbook/core.js';
import { assignCoverage, LANDMARKS } from './rules/coverage.js';
import { rushersFor } from './rules/protection.js';
import { actorWith, alignedWorld } from './testkit.js';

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
