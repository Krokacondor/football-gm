import { expect, test } from 'vitest';
import { alignOffense, strongSide } from './align.js';
import { buildFormation } from './formations.js';
import { PERSONNEL_SLOTS, slotRole, validateLibrary } from './schema.js';

test('every personnel slot has a role and the groups are exact', () => {
  expect(PERSONNEL_SLOTS['13']).toEqual(['X', 'Y', 'Y2', 'Y3', 'RB']);
  expect(PERSONNEL_SLOTS['23']).toEqual(['Y', 'Y2', 'Y3', 'FB', 'RB']);
  expect(PERSONNEL_SLOTS['00']).toEqual(['X', 'Z', 'H', 'H2', 'H3']);
  for (const slots of Object.values(PERSONNEL_SLOTS)) for (const s of slots) expect(['WR', 'TE', 'RB', 'FB']).toContain(slotRole(s));
  expect(slotRole('LT')).toBe('OL'); expect(slotRole('QB')).toBe('QB');
});
test('buildFormation: trips right is legal and strong right', () => {
  const f = buildFormation({ id: 't', name: 'Shotgun Trips Right', personnel: '11', backfield: 'gun', family: 'trips', backs: 'gunL',
    place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } });
  expect(validateLibrary({ formations: [f], offense: [], fronts: [], defense: [] })).toEqual([]);
  expect(strongSide(alignOffense(f, 0), 0)).toBe(1);
  expect(f.under).toBe(false);
});
test('buildFormation with 8 on the line fails validation', () => {
  const f = buildFormation({ id: 'bad', name: 'Bad', personnel: '11', backfield: 'gun', family: 'spread', backs: 'gunR',
    place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slotLine', 'R'], Z: ['wide', 'R'] } });
  expect(validateLibrary({ formations: [f], offense: [], fronts: [], defense: [] }).join()).toMatch(/7 on the line/);
});
