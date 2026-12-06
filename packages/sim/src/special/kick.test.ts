import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { actorWith } from '../testkit.js';
import { fgChance, fgGood, kickCheck, snapCheck } from './kick.js';
import { ST_LIBRARY, validateSpecialLibrary } from './library.js';
import { specialistFor, UNIT_KINDS, UNIT_SLOTS, unitLineup } from './units.js';
import { ovr } from '../actors.js';

const L = generateLeague(7, 16);
test('every team fills every unit with 11 distinct players and its specialists', () => {
  for (const t of L.teams) for (const k of UNIT_KINDS) { const m = unitLineup(t, k, new Map()); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11); expect([...m.keys()].sort()).toEqual([...UNIT_SLOTS[k]].sort()); }
  const t = L.teams[0]; expect(unitLineup(t, 'punt', new Map()).get('P')!.id).toBe(t.depth.special.P[0]);
  expect(unitLineup(t, 'fieldGoal', new Map()).get('K')!.id).toBe(t.depth.special.K[0]);
});
test('an unavailable kicker or snapper is replaced by the best fit for the job, and the coach counts on that same man', () => {
  for (const t of L.teams) for (const pos of ['K', 'LS', 'P'] as const) {
    const out = new Set(t.depth.special[pos] ?? []), sub = specialistFor(t, pos, out);
    expect(out.has(sub.id)).toBe(false);
    const fits = (p: typeof sub) => p.position === pos || p.secondary.includes(pos);
    const pool = t.players.filter(p => !out.has(p.id)), listed = pool.filter(fits);
    const best = Math.max(...(listed.length ? listed : pool).map(p => ovr(p, pos)));
    expect(ovr(sub, pos)).toBe(best);
    const kind = pos === 'K' ? 'fieldGoal' : 'punt';
    expect(unitLineup(t, kind, new Map(), out).get(pos)!.id).toBe(sub.id);
  }
});
test('coverage units use backups ahead of starters', () => {
  const t = L.teams[0], starters = new Set([...Object.values(t.depth.offense), ...Object.values(t.depth.defense)].map(ids => ids[0]));
  const ko = unitLineup(t, 'kickoff', new Map()); expect([...ko.values()].filter(p => starters.has(p.id)).length).toBeLessThanOrEqual(3);
});
test('field goal chance falls with distance and rises with the kicker', () => {
  const k = (pow: number, acc: number) => actorWith({ kickPower: pow, kickAccuracy: acc }, [], { pos: 'K' }), ctx = { tags: [] };
  expect(fgChance(k(80, 80), 30, ctx)).toBeGreaterThan(0.95); expect(fgChance(k(80, 80), 50, ctx)).toBeLessThan(fgChance(k(80, 80), 40, ctx));
  expect(fgChance(k(60, 60), 58, ctx)).toBeLessThan(0.4); expect(fgChance(k(60, 60), 58, ctx)).toBeLessThan(fgChance(k(69, 72), 58, ctx) - 0.1); expect(fgChance(k(90, 85), 50, ctx)).toBeGreaterThan(fgChance(k(60, 60), 50, ctx) + 0.15);
});
test('fgChance matches the simulated kick within 4 points', () => {
  const kicker = actorWith({ kickPower: 75, kickAccuracy: 75 }, [], { pos: 'K' }), rng = createRng(3), ctx = { tags: [] };
  for (const yards of [35, 45, 52]) { let good = 0; for (let i = 0; i < 2000; i++) { const k = kickCheck(rng, kicker, { kind: 'fieldGoal', aimX: yards, aimY: 0 }, ctx); if (Math.abs(k.lateral) < 3.08 && k.distance >= yards + 0.5) good++; }
    expect(Math.abs(good / 2000 - fgChance(kicker, yards, ctx))).toBeLessThan(0.04); }
});
test('punts and kickoffs follow the leg', () => {
  const rng = createRng(5), ctx = { tags: [] }, avg = (pow: number, kind: 'punt' | 'kickoff') => { const k = actorWith({ puntPower: pow, kickPower: pow }, [], { pos: kind === 'punt' ? 'P' : 'K' }); let s = 0; for (let i = 0; i < 400; i++) s += kickCheck(rng, k, { kind, aimX: kind === 'kickoff' ? 95 : 45, aimY: 0 }, ctx).distance; return s / 400; };   // kickoffs aim past the leg's range here, so the leg decides
  expect(avg(85, 'punt')).toBeGreaterThan(avg(50, 'punt') + 6); expect(avg(85, 'kickoff')).toBeGreaterThan(avg(50, 'kickoff') + 8);
});
test('bad long snaps are rare for a good snapper and more common for a poor one', () => {
  const rng = createRng(9), bad = (r: number) => { const ls = actorWith({ longSnap: r }, [], { pos: 'LS' }); let n = 0; for (let i = 0; i < 4000; i++) if (!snapCheck(rng, ls, 15).ok) n++; return n / 4000; };
  expect(bad(80)).toBeLessThan(0.01); expect(bad(20)).toBeGreaterThan(bad(80) * 3);
});
test('the special-teams library has 24–28 valid plays covering every unit', () => {
  expect(ST_LIBRARY.length).toBeGreaterThanOrEqual(24); expect(ST_LIBRARY.length).toBeLessThanOrEqual(28); expect(validateSpecialLibrary(ST_LIBRARY)).toEqual([]);
  for (const k of UNIT_KINDS) expect(ST_LIBRARY.some(p => p.unit === k)).toBe(true);
});
test('field-goal estimate matches the kick in wind and snow', () => {
  const k = actorWith({ kickPower: 80, kickAccuracy: 80 }, [], { pos: 'K' }), rng = createRng(11);
  const ctx = { tags: ['snow', 'coldWeather', 'wind'] as const, wind: { along: -20, across: 20 } };
  for (const y of [30, 40, 48]) {
    let made = 0; for (let n = 0; n < 1500; n++) if (fgGood(kickCheck(rng, k, { kind: 'fieldGoal', aimX: y, aimY: 0 }, { ...ctx, tags: [...ctx.tags] }), y)) made++;
    expect(Math.abs(made / 1500 - fgChance(k, y, { ...ctx, tags: [...ctx.tags] }))).toBeLessThan(0.05);
  }
});
test('a tailwind carries punts further', () => {
  const p = actorWith({ puntPower: 70, puntAccuracy: 70 }, [], { pos: 'P' }), rng = createRng(12);
  const avg = (along: number) => { let s = 0; for (let n = 0; n < 400; n++) s += kickCheck(rng, p, { kind: 'punt', aimX: 45, aimY: 0 }, { tags: [], wind: { along, across: 0 } }).distance; return s / 400; };
  const d = avg(15) - avg(0);
  expect(d).toBeGreaterThanOrEqual(5); expect(d).toBeLessThanOrEqual(9);
});

// Plan E task 9: an average league kicker (kick power ≈ 69, accuracy ≈ 72) made about 90% from 50 and 43% from 55 — a cliff.
// NFL 2025: 87% from 40–49, 72% from 50–59, 57% from 60+ (the 60+ tries are the strong legs).
const avgK = () => actorWith({ kickPower: 69, kickAccuracy: 72 }, [], { pos: 'K' });
test('an average kicker makes 68–80% from 50', () => {
  const p = fgChance(avgK(), 50, { tags: [] }); expect(p).toBeGreaterThan(0.68); expect(p).toBeLessThan(0.8);
});
test('the make rate falls off gradually past 50 rather than off a cliff', () => {
  const k = avgK(), ctx = { tags: [] }; expect(fgChance(k, 55, ctx)).toBeGreaterThan(0.5); expect(fgChance(k, 60, ctx)).toBeGreaterThan(0.25);
  expect(fgChance(k, 33, ctx)).toBeGreaterThan(0.97); expect(fgChance(k, 45, ctx)).toBeGreaterThan(0.84);
});
// User request (plan E task 9): wind is a factor for field goals and extra points. The kicker aims into a crosswind but cannot take it all out.
test('a 15 mph crosswind costs an average kicker 6–15 points from 40 and 3–12 on an extra point', () => {
  const k = avgK(), wind = { tags: ['wind'] as const, wind: { along: 0, across: 15 } }, cost = (y: number) => fgChance(k, y, { tags: [] }) - fgChance(k, y, { ...wind, tags: [...wind.tags] });
  expect(cost(40)).toBeGreaterThan(0.06); expect(cost(40)).toBeLessThan(0.15);
  expect(cost(33)).toBeGreaterThan(0.03); expect(cost(33)).toBeLessThan(0.12);
});
test('a 15 mph headwind takes 5+ points off a 50-yarder and a tailwind adds to it', () => {
  const k = avgK(), at = (along: number) => fgChance(k, 50, { tags: ['wind'], wind: { along, across: 0 } }), calm = fgChance(k, 50, { tags: [] });
  expect(calm - at(-15)).toBeGreaterThan(0.05); expect(at(15)).toBeGreaterThan(at(-15) + 0.08);
});
// User request: a really good kicker makes most of those windy kicks.
test('an elite kicker handles a 15 mph crosswind: under 5 points lost from 40, well under an average kicker', () => {
  const elite = actorWith({ kickPower: 90, kickAccuracy: 95 }, [], { pos: 'K' }), wind = { tags: ['wind' as const], wind: { along: 0, across: 15 } };
  const cost = (k: ReturnType<typeof avgK>) => fgChance(k, 40, { tags: [] }) - fgChance(k, 40, wind);
  expect(cost(elite)).toBeLessThan(0.05); expect(cost(elite)).toBeLessThan(cost(avgK()) / 2);
});
