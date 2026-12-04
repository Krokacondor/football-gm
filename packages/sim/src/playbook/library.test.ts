import { expect, test } from 'vitest';
import { alignOffense } from './align.js';
import { resolveRoles } from './library/build.js';
import { LIBRARY } from './library/index.js';
import { mirrorFormation, slotRole as slotRoleOf, validateLibrary } from './schema.js';
import { PASS_CONCEPTS } from './library/pass.js';
import { DEF_SITUATIONS, OFF_SITUATIONS, personnelAnswer, situationOf } from './situations.js';
import { frontOf } from './core.js';

const O = LIBRARY.offense, F = LIBRARY.formations, conceptsOf = (fam: string[]) => new Set(O.filter(p => fam.includes(p.family!)).map(p => p.conceptId)).size;
test('library size: 420–480 offensive plays from 33+ formations', () => { expect(O.length).toBeGreaterThanOrEqual(420); expect(O.length).toBeLessThanOrEqual(480); expect(new Set(O.map(p => p.formationId)).size).toBeGreaterThanOrEqual(33); });
test('concept counts match the spec mix', () => {
  expect(conceptsOf(['quick', 'dropback', 'vertical', 'max', 'redZone'])).toBeGreaterThanOrEqual(62); expect(conceptsOf(['quick', 'dropback', 'vertical', 'max', 'redZone'])).toBeLessThanOrEqual(78);
  expect(conceptsOf(['run'])).toBeGreaterThanOrEqual(27); expect(conceptsOf(['playAction', 'screen'])).toBeGreaterThanOrEqual(22); expect(conceptsOf(['shortYardage'])).toBeGreaterThanOrEqual(8);
});
test('the library validates', () => { expect(validateLibrary(LIBRARY)).toEqual([]); });
test('ids are unique and names read "<formation>, <concept>"', () => { expect(new Set(O.map(p => p.id)).size).toBe(O.length); for (const p of O) expect(p.name).toMatch(/^.+, .+$/); });
test('no formation is used by fewer than 5 plays', () => { for (const f of F) expect(O.filter(p => p.formationId === f.id).length, f.id).toBeGreaterThanOrEqual(5); });
test('every play fits a situation and every situation has 25+ plays', () => { for (const p of O) expect(p.fits!.length, p.id).toBeGreaterThan(0); for (const s of OFF_SITUATIONS) expect(O.filter(p => p.fits!.includes(s)).length, s).toBeGreaterThanOrEqual(25); });
test('formations stay in bounds and apart on both hashes, flipped or not', () => {
  for (const f0 of F) for (const flip of [false, true]) for (const losY of [-3.08, 0, 3.08]) {
    const al = alignOffense(flip ? mirrorFormation(f0) : f0, losY);
    for (const a of al) expect(Math.abs(a.y), f0.id).toBeLessThanOrEqual(25.5);
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { const pair = [al[i].slot, al[j].slot].sort().join(); if (pair === 'C,QB') continue;
      expect(Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y), `${f0.id} ${pair} ${losY} ${flip}`).toBeGreaterThanOrEqual(0.9); }
  }
});
test('roles resolve on trips right', () => { const r = resolveRoles(F.find(f => f.family === 'trips' && f.personnel === '11')!); expect(r.W1).toBe('X'); expect(r.B).toBe('RB'); expect(r.S1).toBeDefined(); expect(r.S3).toBeDefined(); });
test('situationOf', () => {
  expect(situationOf({ down: 3, distance: 1, losX: 99 })).toMatchObject({ primary: 'thirdShort', zone: 'goalLine' });
  expect(situationOf({ down: 2, distance: 8, losX: 3 })).toMatchObject({ primary: 'secondLong', zone: 'backedUp' });
});

const D = LIBRARY.defense;
test('230–270 defensive plays from 12 fronts, 22+ coverages and 25+ pressures', () => {
  expect(D.length).toBeGreaterThanOrEqual(230); expect(D.length).toBeLessThanOrEqual(270);
  expect(new Set(D.map(d => d.frontId)).size).toBeGreaterThanOrEqual(12);
  expect(new Set(D.filter(d => d.family === 'coverage').map(d => d.id.split('/')[1])).size).toBeGreaterThanOrEqual(22);
  expect(new Set(D.filter(d => d.family === 'pressure').map(d => d.id.split('/')[1])).size).toBeGreaterThanOrEqual(25);
});
test('every front is in 8+ calls, every defensive situation has 20+, every personnel answer 40+', () => {
  for (const f of LIBRARY.fronts) expect(D.filter(d => d.frontId === f.id).length, f.id).toBeGreaterThanOrEqual(8);
  for (const s of DEF_SITUATIONS) expect(D.filter(d => d.fits!.includes(s)).length, s).toBeGreaterThanOrEqual(20);
  for (const a of ['heavy', 'regular', 'light'] as const) expect(D.filter(d => personnelAnswer(frontOf(LIBRARY, d)).includes(a)).length, a).toBeGreaterThanOrEqual(40);
});
test('the full library validates', () => { expect(validateLibrary(LIBRARY)).toEqual([]); });
test('a back with a route is in the first four reads (plan E: checkdowns are read, not decoys)', () => {
  for (const p of LIBRARY.offense.filter(x => x.kind === 'pass')) for (const slot of ['RB', 'FB']) {
    if (p.routes?.[slot]) { expect(p.reads, `${p.id} ${slot}`).toContain(slot); expect(p.reads!.indexOf(slot), `${p.id} ${slot} is a checkdown, not a fifth look`).toBeLessThanOrEqual(3); }
  }
});
test('a tight end is the first read only when the concept is written for him or no wide receiver follows (plan E)', () => {
  const TE_CONCEPTS = new Set(PASS_CONCEPTS.filter(c => c.reads[0] === 'TE' || c.reads[0] === 'TE2').map(c => c.id));
  for (const p of LIBRARY.offense.filter(x => x.kind === 'pass' && x.reads && x.reads.length > 1 && !x.screen)) {
    const first = p.reads![0], second = p.reads![1];
    const isTe = (s: string) => slotRoleOf(s) === 'TE', isWr = (s: string) => slotRoleOf(s) === 'WR';
    if (isTe(first) && isWr(second)) expect(TE_CONCEPTS.has(p.conceptId!), p.id).toBe(true);
  }
});
test('wide-receiver screens go to wide receivers (plan E: no bubble screens to a tight end)', () => {
  for (const p of LIBRARY.offense.filter(x => x.screen?.kind === 'wr')) expect(slotRoleOf(p.screen!.target), p.id).toBe('WR');
});
test('a tight end outside the first two reads stays in to protect when three other receivers run routes (plan E)', () => {
  const TE_CONCEPTS = new Set(PASS_CONCEPTS.filter(c => c.reads[0] === 'TE' || c.reads[0] === 'TE2' || c.reads[1] === 'TE' || c.reads[1] === 'TE2').map(c => c.id));
  for (const p of LIBRARY.offense.filter(x => x.kind === 'pass' && !x.screen && x.family !== 'vertical' && !TE_CONCEPTS.has(x.conceptId!))) {
    const others = Object.keys(p.routes ?? {}).filter(s => slotRoleOf(s) !== 'TE').length;
    for (const te of Object.keys(p.routes ?? {}).filter(s => slotRoleOf(s) === 'TE'))
      if (others >= 3) { const i = p.reads!.indexOf(te); expect(i >= 0 && i <= 1, `${p.id} ${te} at read ${i}`).toBe(true); }
  }
});
