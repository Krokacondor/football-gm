import { expect, test } from 'vitest';
import { alignDefense, alignOffense, receiverRanks, strongSide } from './align.js';
import { CORE_LIBRARY, frontOf } from './core.js';
import { routePath, type RouteName } from './routes.js';
import { mirrorFormation, validateLibrary } from './schema.js';

test('core library validates', () => { expect(validateLibrary(CORE_LIBRARY)).toEqual([]); });
test('library size matches plan B', () => {
  expect(CORE_LIBRARY.formations).toHaveLength(4); expect(CORE_LIBRARY.offense).toHaveLength(8);
  expect(CORE_LIBRARY.defense).toHaveLength(6); expect(CORE_LIBRARY.fronts.map(f => f.id).sort()).toEqual(['34-odd', '43-over', 'nickel-335', 'nickel-425']);
});
test('validator catches common mistakes', () => {
  const bad = structuredClone(CORE_LIBRARY);
  bad.offense[0].formationId = 'nope';
  (bad.defense[0] as { blitzers: string[] }).blitzers = ['XX'];
  bad.offense[3].reads = ['Q9'];
  const errs = validateLibrary(bad);
  expect(errs.some(e => /formation/.test(e))).toBe(true); expect(errs.some(e => /rusher/.test(e))).toBe(true); expect(errs.some(e => /read/.test(e))).toBe(true);
});
test('every formation has 11 slots, 7 on the line, QB and 5 linemen, nobody offside', () => {
  for (const f of CORE_LIBRARY.formations) {
    expect(f.slots).toHaveLength(11);
    expect(f.slots.filter(s => s.x > -1.1).length).toBe(7);
    expect(f.slots.every(s => s.x <= -0.3)).toBe(true);
    for (const s of ['QB', 'LT', 'LG', 'C', 'RG', 'RT']) expect(f.slots.map(x => x.slot)).toContain(s);
  }
});
test('mirroring flips geometry exactly and twice is identity', () => {
  for (const f of CORE_LIBRARY.formations) {
    const m = mirrorFormation(f);
    f.slots.forEach((s, i) => { expect(m.slots[i].x).toBe(s.x); expect(m.slots[i].y).toBe(s.y === 0 ? 0 : -s.y); });
    const y = (ff: typeof f, slot: string) => ff.slots.find(x => x.slot === slot)!.y;
    expect(y(m, 'LT')).toBeLessThan(0); expect(y(m, 'RT')).toBeGreaterThan(0); expect(y(m, 'LG')).toBeLessThan(0);
    expect(mirrorFormation(m)).toEqual(f);
  }
});
test('routes break toward the correct side for left and right receivers', () => {
  expect(routePath('out', 10, 18).at(-1)!.y).toBeGreaterThan(18);
  expect(routePath('out', 10, -18).at(-1)!.y).toBeLessThan(-18);
  expect(routePath('slant', undefined, 18).at(-1)!.y).toBeLessThan(18);
  expect(routePath('slant', undefined, -18).at(-1)!.y).toBeGreaterThan(-18);
  expect(routePath('dig', 14, -19)[0].x).toBeCloseTo(14);
  for (const name of ['out', 'corner', 'wheel', 'flat', 'comeback'] as const) for (const y of [-24, 24]) for (const p of routePath(name, 12, y)) expect(Math.abs(p.y)).toBeLessThanOrEqual(25.2);
});
test('wide receivers keep their numbers alignment on either hash; inside players shift with the ball', () => {
  const f = CORE_LIBRARY.formations.find(x => x.id === 'gun-11-2x2')!;
  for (const losY of [-8, 0, 8]) {
    const a = alignOffense(f, losY), get = (s: string) => a.find(x => x.slot === s)!;
    expect(get('C').y).toBeCloseTo(losY); expect(Math.abs(get('X').y)).toBeLessThanOrEqual(25.5); expect(Math.abs(get('Z').y)).toBeLessThanOrEqual(25.5);
    expect(get('X').y).toBeLessThan(get('H').y - 2.5); expect(get('Z').y).toBeGreaterThan(get('Y').y + 2.5);
  }
});
test('receiver ranks and strong side', () => {
  const f = CORE_LIBRARY.formations.find(x => x.id === 'gun-11-trips')!, off = alignOffense(f, 0), r = receiverRanks(off, 0);
  expect(r.X).toBe('L1'); expect(r.Z).toBe('R1'); expect(r.RB).toBe('B'); expect(['R2', 'R3']).toContain(r.H);
  expect(strongSide(off, 0)).toBe(1);
  expect(strongSide(alignOffense(mirrorFormation(f), 0), 0)).toBe(-1);
});
test('every offense × defense × team-front pairing aligns 11 defenders legally', () => {
  for (const p of CORE_LIBRARY.offense) for (const d of CORE_LIBRARY.defense) for (const is34 of [false, true]) for (const losY of [-8, 0, 8]) {
    const f = CORE_LIBRARY.formations.find(x => x.id === p.formationId)!, off = alignOffense(f, losY), ranks = receiverRanks(off, losY);
    const front = frontOf(CORE_LIBRARY, d, is34), def = alignDefense(front, d, off, ranks, losY);
    expect(def).toHaveLength(11); expect(new Set(def.map(a => a.slot)).size).toBe(11);
    expect(def.every(a => a.x >= 0.6)).toBe(true);
    for (const a of [...off, ...def]) expect(Math.abs(a.y), `${p.id} ${d.id} ${a.slot}`).toBeLessThanOrEqual(26.2);
    for (let i = 0; i < def.length; i++) for (let j = i + 1; j < def.length; j++) expect(Math.hypot(def[i].x - def[j].x, def[i].y - def[j].y)).toBeGreaterThan(0.8);
  }
});

const rp = (r: RouteName, y = 15) => routePath(r, undefined, y);
test('hitch comes back toward the line', () => { const w = rp('hitch'); expect(w.at(-1)!.x).toBeLessThan(Math.max(...w.map(q => q.x))); expect(Math.max(...w.map(q => q.x))).toBeLessThanOrEqual(7); });
test('fade finishes deep near the sideline', () => { const e = rp('fade').at(-1)!; expect(e.x).toBeGreaterThanOrEqual(25); expect(e.y).toBeGreaterThanOrEqual(21); });
test('swing and bubble start behind the line moving outside', () => { for (const r of ['swing', 'bubble'] as const) { const w = rp(r, 5); expect(w[0].x).toBeLessThan(0); expect(w.at(-1)!.y).toBeGreaterThan(w[0].y); } });
test('tunnel comes back inside behind the line', () => { const w = rp('tunnel'); expect(w.at(-1)!.x).toBeLessThanOrEqual(0); expect(w.at(-1)!.y).toBeLessThan(15); });
test('arrow ends in the flat within 6 yards', () => { const e = rp('arrow', 3).at(-1)!; expect(e.x).toBeLessThanOrEqual(6); expect(e.y).toBeGreaterThan(8); });
test('post-corner breaks inside then outside; sluggo breaks inside then goes deep', () => {
  const pc = rp('postCorner'); expect(pc[1].y).toBeLessThan(15); expect(pc.at(-1)!.y).toBeGreaterThan(pc[1].y);
  const sl = rp('sluggo'); expect(sl[1].y).toBeLessThan(15); expect(sl.at(-1)!.x).toBeGreaterThanOrEqual(30);
});
test('stick and sit settle short of their depth + 1', () => { for (const r of ['stick', 'sit'] as const) expect(Math.max(...rp(r).map(q => q.x))).toBeLessThanOrEqual((r === 'stick' ? 5 : 8) + 1); });
