import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { expect, test } from 'vitest';
import { alignOffense } from '../playbook/align.js';
import { LIBRARY } from '../playbook/library/index.js';
import { mirrorFormation, type OffensePlay } from '../playbook/schema.js';
import { buildWorld, simulatePlay, type PlayInput } from '../play.js';
import { setupPlay } from '../setup.js';
import { chooseMotion, ON_LINE_X, type Motion } from './motion.js';
import { noPreSnap } from './index.js';

const L = generateLeague(7, 16), [A, B] = L.teams;
const call = LIBRARY.defense.find(d => d.shell === 'c1' && d.family === 'coverage')!;
const input = (play: OffensePlay, motion: Motion | null, flip = false, losY = 0, seed = 3): PlayInput => ({ offense: A, defense: B, play, call, flip, losX: 30, losY, down: 1, distance: 10,
  fatigue: new Map(), library: LIBRARY, seed, presnap: { ...noPreSnap(), motion } });
const aligned = (play: OffensePlay, flip: boolean, losY: number) => { const f0 = LIBRARY.formations.find(f => f.id === play.formationId)!; return alignOffense(flip ? mirrorFormation(f0) : f0, losY); };
const samples = (() => {
  const rng = createRng(9), out: { play: OffensePlay; m: Motion; flip: boolean; losY: number }[] = [];
  for (let n = 0; out.length < 300 && n < 3000; n++) {
    const play = LIBRARY.offense[rng.int(0, LIBRARY.offense.length - 1)], flip = rng.chance(0.5), losY = [-3.08, 0, 3.08][rng.int(0, 2)];
    const m = chooseMotion(rng, play, aligned(play, flip, losY), losY, 100, false);
    if (m) out.push({ play, m, flip, losY });
  }
  return out;
})();

test('only off-the-line players move, never past the line', () => {
  expect(samples.length).toBe(300);
  for (const { play, m, flip, losY } of samples) {
    const from = aligned(play, flip, losY).find(a => a.slot === m.slot)!;
    expect(from.x).toBeLessThan(ON_LINE_X); expect(m.to.x).toBeLessThan(ON_LINE_X);
    expect(m.slot).not.toBe(play.run?.carrier); expect(m.slot).not.toBe(play.screen?.target);
    if (play.kind === 'pass') expect(play.routes?.[m.slot]).toBeDefined();
  }
});
test('the line keeps its players and no one overlaps at the snap', () => {
  for (const { play, m, flip, losY } of samples.slice(0, 80)) {
    const w = buildWorld(input(play, m, flip, losY)), off = w.actors.filter(a => a.side === 'O');
    expect(off.filter(a => a.x >= ON_LINE_X).length).toBe(aligned(play, flip, losY).filter(a => a.x >= ON_LINE_X).length);
    const underCenter = (a: { slot: string }, b: { slot: string }) => [a.slot, b.slot].sort().join() === 'C,QB';
    for (const a of off) for (const b of off) if (a !== b && !underCenter(a, b)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(1);
  }
});
test('the mover moves in the pre-snap frames', () => {
  const { play, m, flip, losY } = samples[0];
  const r = simulatePlay(input(play, m, flip, losY)), k = r.actors.findIndex(a => a.id === `O:${m.slot}`);
  const f0 = r.frames[0], snapF = r.frames.find(f => f.t >= 0)!;
  expect(f0.t).toBeLessThanOrEqual(-2.1);
  expect(Math.hypot(f0.pos[2 * k] - snapF.pos[2 * k], f0.pos[2 * k + 1] - snapF.pos[2 * k + 1])).toBeGreaterThanOrEqual(3);
});
test('an across-motion receiver breaks to his new side', () => {
  const play = LIBRARY.offense.find(p => p.kind === 'pass' && Object.entries(p.routes ?? {}).some(([s, r]) => r?.route === 'out' && !['RB', 'FB'].includes(s) && aligned(p, false, 0).find(a => a.slot === s)!.x < ON_LINE_X))!;
  const slot = Object.entries(play.routes!).find(([s, r]) => r?.route === 'out' && aligned(play, false, 0).find(a => a.slot === s)!.x < ON_LINE_X)![0];
  const from = aligned(play, false, 0).find(a => a.slot === slot)!, m: Motion = { slot, kind: 'across', to: { x: from.x, y: -0.6 * from.y } };
  const w = buildWorld(input(play, m)); setupPlay(w);
  const path = (w.shared.paths as Record<string, { x: number; y: number }[]>)[`O:${slot}`], end = path.at(-1)!;
  expect(Math.sign(end.y)).toBe(Math.sign(m.to.y));
  expect(Math.abs(end.y)).toBeGreaterThan(Math.abs(m.to.y));
});
test('hurry-up never motions', () => {
  const rng = createRng(4);
  for (let n = 0; n < 200; n++) { const play = LIBRARY.offense[n % LIBRARY.offense.length]; expect(chooseMotion(rng, play, aligned(play, false, 0), 0, 100, true)).toBeNull(); }
});
test('illegal motion only happens with motion', async () => {
  const fouled = (r: ReturnType<typeof simulatePlay>) => r.flags.some(f => f.foul === 'illegalMotion' || f.foul === 'illegalShift');
  let without = 0, withMotion = 0;
  for (let n = 0; n < 100; n++) { const { play, flip, losY } = samples[n % samples.length]; if (fouled(simulatePlay(input(play, null, flip, losY, 1000 + n)))) without++; if (n % 20 === 0) await new Promise<void>(r => setImmediate(r)); }
  for (let n = 0; n < 400; n++) { const { play, m, flip, losY } = samples[n % samples.length]; if (fouled(simulatePlay(input(play, m, flip, losY, 2000 + n)))) withMotion++; if (n % 20 === 0) await new Promise<void>(r => setImmediate(r)); }
  expect(without).toBe(0); expect(withMotion).toBeGreaterThan(0);
}, 120000);

// User report: on some motions the whole defensive line swapped places. Front slots are named by strength (the weak end, the strong
// tackle…): when the motion flipped the strength each slot's new spot was on the other side and its player walked across the formation.
// Linemen and linebackers stay on their side and slide; whoever stands on the new strong side takes the strong-side job.
test('when motion flips the strength the front slides; nobody walks across the formation', () => {
  let flips = 0, worst = 0;
  for (const { play, m, flip, losY } of samples.filter(s => s.m.kind === 'across')) {
    const w = buildWorld({ ...input(play, m, flip, losY), call: LIBRARY.defense.find(d => d.id === '43-over/c3')! });
    const pre = w.shared.preDef as Record<string, { x: number; y: number }>, front = w.shared.front as { slots: { slot: string; role: string }[] };
    for (const a of w.actors) {
      const role = front.slots.find(s => s.slot === a.slot)?.role;
      if (a.side !== 'D' || !pre[a.slot] || !['DL', 'EDGE', 'LB'].includes(role ?? '')) continue;
      const dy = Math.abs(a.y - pre[a.slot].y); worst = Math.max(worst, dy); if (dy > 3) flips++;
    }
  }
  expect(worst).toBeLessThanOrEqual(6);
});
