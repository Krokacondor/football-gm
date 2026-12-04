import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { expect, test } from 'vitest';
import { LIBRARY } from '../playbook/library/index.js';
import { buildWorld, simulatePlay, type PlayInput } from '../play.js';
import { setupPlay } from '../setup.js';
import { actorWith } from '../testkit.js';
import { shownShell } from './disguise.js';
import { noPreSnap, preSnap } from './index.js';
import { coverageRead } from './recognize.js';

const L = generateLeague(7, 16), [A, B] = L.teams;
const dc = (playcalling: number): Coach => { const c = structuredClone(L.coaches.find(x => x.role === 'DC')!); c.ratings.playcalling = playcalling; return c; };
const qb = (aw: number, fv: number) => actorWith({ awareness: aw, fieldVision: fv }, [], { pos: 'QB', slot: 'QB' });
const dbs = (aw: number) => [1, 2, 3, 4].map(k => actorWith({ awareness: aw }, [], { pos: 'CB', side: 'D', slot: `CB${k}` }));
const rate = (f: () => boolean, n = 1000) => { let k = 0; for (let i = 0; i < n; i++) if (f()) k++; return k / n; };

test('a sharp QB reads an undisguised shell almost always', () => {
  const rng = createRng(1);
  expect(rate(() => coverageRead(rng, qb(85, 85), dbs(70), dc(60), false, null).ok)).toBeGreaterThanOrEqual(0.9);
});
test('disguise fools average QBs more often', () => {
  const rng = createRng(2);
  expect(rate(() => coverageRead(rng, qb(60, 60), dbs(75), dc(80), true, null).ok)).toBeLessThan(0.45);
  expect(rate(() => coverageRead(rng, qb(60, 60), dbs(75), dc(80), false, null).ok)).toBeGreaterThanOrEqual(0.8);
});
test('a man tell helps the read', () => {
  const rng = createRng(3);
  const tell = rate(() => coverageRead(rng, qb(60, 60), dbs(75), dc(80), true, 'man').ok), none = rate(() => coverageRead(rng, qb(60, 60), dbs(75), dc(80), true, null).ok);
  expect(tell - none).toBeGreaterThanOrEqual(0.1);
});

const pass = LIBRARY.offense.find(p => p.kind === 'pass' && p.family === 'dropback' && p.personnel === '11')!;
const input = (call = LIBRARY.defense[0], seed = 5): PlayInput => ({ offense: A, defense: B, play: pass, call, flip: false, losX: 30, losY: 0, down: 2, distance: 7, fatigue: new Map(), library: LIBRARY, seed });

test('a protection miss leaves a blitzer free', () => {
  const blitz = LIBRARY.defense.find(d => d.rush >= 6 && d.blitzers.length >= 2)!;
  let found = 0;
  for (let seed = 1; seed < 400 && !found; seed++) {
    const ps = preSnap(input(blitz, seed), { motion: null, disguise: false, dc: dc(95), seed });
    if (!ps.protectionMiss) continue;
    found++;
    const w = buildWorld({ ...input(blitz, seed), presnap: ps }); setupPlay(w);
    expect(w.blocks.some(b => b.target === ps.protectionMiss)).toBe(false);
  }
  expect(found).toBe(1);
});
test('disguised DBs start from the shown spot', () => {
  const c3 = LIBRARY.defense.find(d => d.shell === 'c3' && d.family === 'coverage')!;
  expect(shownShell(c3)).toBe('c2');
  const plain = buildWorld(input(c3)), shown = buildWorld({ ...input(c3), presnap: { ...noPreSnap(), shown: 'c2' } });
  const two = buildWorld(input({ ...c3, shell: 'c2' }));
  const fs = (w: ReturnType<typeof buildWorld>) => w.byId.get('D:FS')!;
  const toShown = Math.hypot(fs(shown).x - fs(two).x, fs(shown).y - fs(two).y), fromTrue = Math.hypot(fs(shown).x - fs(plain).x, fs(shown).y - fs(plain).y);
  expect(toShown < 0.5 || Math.abs(fromTrue - 8) < 0.01).toBe(true);
  expect(fromTrue).toBeGreaterThan(1);
});
test('QB fooled reads slower', () => {
  const firstRead = (mul: number) => { const r = simulatePlay({ ...input(), presnap: { ...noPreSnap(), shown: mul > 1 ? 'c2' : null, read: { ok: mul < 1, margin: 0 } } });
    return r.checks.find(c => c.kind === 'read')?.t ?? 99; };
  expect(firstRead(1.25)).toBeGreaterThan(firstRead(0.85));
});
