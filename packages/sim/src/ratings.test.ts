import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { effective, fatigueMod, moraleMod } from './ratings.js';
import { actorWith } from './testkit.js';

test('morale and fatigue modifiers', () => {
  expect(moraleMod(0)).toBeCloseTo(-3); expect(moraleMod(50)).toBe(0); expect(moraleMod(100)).toBeCloseTo(3);
  expect(fatigueMod(0)).toBe(0); expect(fatigueMod(1)).toBeCloseTo(-15);
});
test('effective applies traits only in matching situations and fatigue only to physical keys', () => {
  const a = actorWith({ returnVision: 60, speed: 80, hands: 70 }, ['punt_returner'], { fatigue: 1 });
  expect(effective(a, 'returnVision', { tags: ['puntReturn'] })).toBe(65);
  expect(effective(a, 'returnVision', { tags: [] })).toBe(60);
  expect(effective(a, 'speed', { tags: [] })).toBe(65);
  expect(effective(a, 'hands', { tags: [] })).toBe(70);
});
test('morale moves effective ratings by at most 3 and results stay in 1..99', () => {
  expect(effective(actorWith({ hands: 70 }, [], { morale: 100 }), 'hands', { tags: [] })).toBe(73);
  expect(effective(actorWith({ hands: 99 }, [], { morale: 100 }), 'hands', { tags: [] })).toBe(99);
  expect(effective(actorWith({ speed: 5 }, [], { fatigue: 1, morale: 0 }), 'speed', { tags: [] })).toBe(1);
});
test('only ratings.ts calls traitAdjust', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const files = (d: string): string[] => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]);
  for (const f of files(dir).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('ratings.ts')))
    expect(readFileSync(f, 'utf8'), f).not.toMatch(/traitAdjust\(/);
});
test('rain lowers hands by 4 but not speed', () => {
  const a = actorWith({ hands: 70, speed: 80 });
  expect(effective(a, 'hands', { tags: ['rain'] })).toBe(66);
  expect(effective(a, 'speed', { tags: ['rain'] })).toBe(80);
});
// Plan E task 10: 'road' marks the visiting offense; the home defenders on the same snap are not on the road.
test('the road tag and road traits touch only the offense', () => {
  const o = actorWith({ composure: 60 }, ['road_jitters'], { side: 'O' }), d = actorWith({ composure: 60 }, ['road_jitters'], { side: 'D' });
  expect(effective(o, 'composure', { tags: ['road'] })).toBeLessThan(60);
  expect(effective(d, 'composure', { tags: ['road'] })).toBe(60);
});
