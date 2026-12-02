import { expect, test } from 'vitest';
import { createRng, RATING_KEYS, type Position } from '@fgm/core';
import { COLLEGES, FIRST_NAMES, LAST_NAMES } from './data/names.js';
import { TRAITS_BY_ID } from './data/traits.js';
import { overall } from './overall.js';
import { generatePlayer, type Gender, type Player } from './player.js';

const many = (pos: Position, n = 3000) => { const r = createRng(11); return Array.from({ length: n }, (_, i) => generatePlayer(r, `p${i}`, { position: pos })); };

test('deterministic', () => {
  expect(generatePlayer(createRng(9), 'x', { position: 'WR' })).toEqual(generatePlayer(createRng(9), 'x', { position: 'WR' }));
});
test('all ratings are integers 1..99 and every key exists', () => {
  for (const p of many('CB', 500)) for (const k of RATING_KEYS) {
    expect(Number.isInteger(p.ratings[k])).toBe(true); expect(p.ratings[k]).toBeGreaterThanOrEqual(1); expect(p.ratings[k]).toBeLessThanOrEqual(99);
  }
});
test('off-position ratings are low', () => {
  const qbs = many('QB', 500);
  expect(qbs.reduce((s, p) => s + p.ratings.manCoverage, 0) / qbs.length).toBeLessThan(40);
});
test('gender has no effect on ratings', () => {
  const ps = many('WR', 6000);
  const avg = (g: Gender) => { const s = ps.filter(p => p.gender === g); return s.reduce((t, p) => t + overall(p.ratings, 'WR'), 0) / s.length; };
  expect(ps.filter(p => p.gender === 'woman').length / ps.length).toBeGreaterThan(0.35);
  expect(Math.abs(avg('woman') - avg('man'))).toBeLessThan(1);
});
test('first names match gender lists', () => {
  for (const p of many('S', 400)) expect(FIRST_NAMES[p.gender]).toContain(p.firstName);
});
test('trait count 0..4, no duplicates, eligible, independent of talent', () => {
  const ps = many('LB', 4000);
  for (const p of ps) {
    expect(p.traits.length).toBeLessThanOrEqual(4); expect(new Set(p.traits).size).toBe(p.traits.length);
    for (const id of p.traits) { const t = TRAITS_BY_ID.get(id)!; expect(t.positions === 'any' || t.positions.includes('LB')).toBe(true); }
  }
  const byOvr = [...ps].sort((a, b) => overall(a.ratings, 'LB') - overall(b.ratings, 'LB'));
  const meanTraits = (xs: Player[]) => xs.reduce((s, p) => s + p.traits.length, 0) / xs.length;
  expect(Math.abs(meanTraits(byOvr.slice(0, 1000)) - meanTraits(byOvr.slice(-1000)))).toBeLessThan(0.15);
  const negShare = (xs: Player[]) => { const all = xs.flatMap(p => p.traits); return all.filter(id => TRAITS_BY_ID.get(id)!.negative).length / all.length; };
  expect(Math.abs(negShare(byOvr.slice(0, 1000)) - negShare(byOvr.slice(-1000)))).toBeLessThan(0.06);
});
test('talent spread: elite players are rare', () => {
  const o = many('RB', 5000).map(p => overall(p.ratings, 'RB'));
  expect(o.filter(x => x >= 90).length / o.length).toBeLessThan(0.02);
  expect(o.filter(x => x >= 80).length / o.length).toBeGreaterThan(0.03);
});
test('explicit talent and age are honoured', () => {
  const r = createRng(2), stars = Array.from({ length: 300 }, (_, i) => generatePlayer(r, `s${i}`, { position: 'CB', talent: 2, age: 24 }));
  expect(stars.every(p => p.age === 24 && p.experience === 2)).toBe(true);
  expect(stars.reduce((s, p) => s + overall(p.ratings, 'CB'), 0) / stars.length).toBeGreaterThan(75);
});
test('bodies and fresh state are sensible', () => {
  for (const p of many('OT', 300)) { expect(p.weightLb).toBeGreaterThan(280); expect(p.morale).toBe(50); expect(p.condition).toBe(100); expect(p.potential).toBeGreaterThanOrEqual(overall(p.ratings, 'OT')); }
  for (const p of many('CB', 300)) { expect(p.weightLb).toBeLessThan(215); expect(p.heightIn).toBeGreaterThanOrEqual(68); }
});
test('name and college lists are large enough and unique', () => {
  expect(new Set(FIRST_NAMES.woman).size).toBeGreaterThanOrEqual(250); expect(new Set(FIRST_NAMES.man).size).toBeGreaterThanOrEqual(250);
  expect(new Set(LAST_NAMES).size).toBeGreaterThanOrEqual(500); expect(new Set(COLLEGES).size).toBeGreaterThanOrEqual(120);
});
