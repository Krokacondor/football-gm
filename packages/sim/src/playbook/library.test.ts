import { expect, test } from 'vitest';
import { alignOffense } from './align.js';
import { resolveRoles } from './library/build.js';
import { LIBRARY } from './library/index.js';
import { mirrorFormation, validateLibrary } from './schema.js';
import { OFF_SITUATIONS, situationOf } from './situations.js';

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
