import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { catchChance, throwScatter } from './ball.js';
import { BACK_EASE, checkdownIndex, receiverTrust, throwNeed, evaluateThrow, maxThrow, perceivedOpen, readDuration, releaseDelay } from './brains/qb.js';
import { miniWorld, runFor } from './engine.js';
import { setupPlay } from './setup.js';
import { actorWith, alignedWorld, frac, runOn, sims } from './testkit.js';
import { LIBRARY } from './playbook/library/index.js';
import type { Team } from '@fgm/people';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map(x => (x - m) ** 2))); };

function stagedThrow(defY: number) {
  const qb = actorWith({}, [], { slot: 'QB', pos: 'QB', x: -7, y: 0 }), x = actorWith({}, [], { slot: 'X', x: 9, y: -15 }), cb = actorWith({}, [], { side: 'D', slot: 'CB1', pos: 'CB', x: 9.5, y: defY });
  const w = miniWorld({ actors: [qb, x, cb] });
  w.shared.paths = { 'O:X': [{ x: 9, y: -15 }] }; x.mem.wi = 1; w.shared.cover = { CB1: { kind: 'man', target: 'X' } }; cb.mem.react = 0.25;
  return evaluateThrow(w, qb, x);
}
test('a covered receiver reads as less open than a free one', () => { expect(stagedThrow(-15.8).open).toBeLessThan(stagedThrow(-5).open - 2); });
test('perceived openness is noisier for poor field vision', () => {
  const r = createRng(1), e = { target: 'O:X', x: 10, y: 0, flight: 0.8, open: 3 };
  const err = (v: number) => sd(Array.from({ length: 4000 }, () => perceivedOpen(r, e, actorWith({ fieldVision: v }, [], { pos: 'QB' }), { tags: [] }) - 3));
  expect(err(50)).toBeGreaterThan(err(90) * 1.5);
});
test('accuracy: deep throws scatter more and pressure scatters more', () => {
  const r = createRng(2), qb = actorWith({ shortAccuracy: 75, mediumAccuracy: 75, deepAccuracy: 75 }, [], { pos: 'QB' });
  const miss = (d: number, h: number) => mean(Array.from({ length: 4000 }, () => { const s = throwScatter(r, qb, d, h, []); return Math.hypot(s.dx, s.dy); }));
  expect(miss(35, 1)).toBeGreaterThan(miss(10, 1) * 2); expect(miss(15, 1.7)).toBeGreaterThan(miss(15, 1) * 1.4);
});
test('catch is impossible beyond reach and likely when uncontested', () => {
  const rec = actorWith({ hands: 75 }), def = actorWith({ ballSkills: 70 }, [], { side: 'D', pos: 'CB' });
  expect(catchChance(rec, 1.7, def, 5, { tags: [] })).toBe(0);
  expect(catchChance(rec, 0.3, def, 6, { tags: [] })).toBeGreaterThanOrEqual(0.85);
  expect(catchChance(rec, 0.3, def, 0.6, { tags: [] })).toBeLessThan(catchChance(rec, 0.3, def, 6, { tags: [] }) - 0.2);
});
test('QB never throws beyond his arm’s range and throws, throws away, runs or is sacked by 5.4 s against blanket coverage', () => {
  for (let s = 1; s <= 40; s++) {
    const w = alignedWorld('verts-2x2', 'c1-man', { seed: s, over: (a) => { if (a.side === 'D' && !['LE', 'RE', 'DT1', 'DT2'].includes(a.slot)) { a.base = { ...a.base, manCoverage: 99, zoneCoverage: 99, speed: 95 }; a.lim.vmax += 0.6; } if (a.side === 'O' && ['X', 'Z', 'H', 'Y', 'RB'].includes(a.slot)) { a.base = { ...a.base, shortRoutes: 30, deepRoutes: 30 }; } } });
    setupPlay(w); runFor(w, 5.4);
    const thr = w.events.filter(e => ['throw', 'throwaway', 'scramble', 'sack'].includes(e.kind));
    expect(thr.length, `seed ${s}`).toBeGreaterThan(0);
    const qb = w.byId.get('O:QB')!;
    for (const c of w.log.items.filter(c => c.kind === 'throw')) expect(c.inputs.distance).toBeLessThanOrEqual(maxThrow(qb) + 0.5);
  }
});
test('hesitant_under_pressure slows reads and release only under pressure', () => {
  const plain = actorWith({ fieldVision: 70, throwRelease: 70 }, [], { pos: 'QB' }), hes = actorWith({ fieldVision: 70, throwRelease: 70 }, ['hesitant_under_pressure'], { pos: 'QB' });
  expect(readDuration(hes, { tags: ['underPressure'] })).toBeGreaterThan(readDuration(plain, { tags: ['underPressure'] }));
  expect(releaseDelay(hes, { tags: ['underPressure'] })).toBeGreaterThan(releaseDelay(plain, { tags: ['underPressure'] }));
  expect(readDuration(hes, { tags: [] })).toBe(readDuration(plain, { tags: [] }));
});
test('a normal pass play produces a throw and a resolved catch or incompletion', () => {
  let resolved = 0;
  for (let s = 1; s <= 30; s++) { const w = alignedWorld('slantflat-2x2', 'c3-sky', { seed: s }); setupPlay(w); runFor(w, 7);
    if (w.events.some(e => ['catch', 'incomplete', 'interception', 'throwaway'].includes(e.kind))) resolved++; }
  expect(resolved).toBeGreaterThanOrEqual(25);
});
test('feeling the rush, the QB looks to his checkdown back next (plan E)', () => {
  expect(checkdownIndex(['H', 'Y', 'X', 'RB'], 0)).toBe(3);
  expect(checkdownIndex(['H', 'Y', 'FB', 'X'], 1)).toBe(2);
  expect(checkdownIndex(['H', 'RB', 'X'], 2)).toBeUndefined();   // already past him
  expect(checkdownIndex(['H', 'Y', 'X'], 0)).toBeUndefined();     // no back in the progression
});

// Plan E task 8: third downs converted 33% (NFL ~39%) with no sticks awareness — on 3rd and 8 the QB took an open 5-yarder as readily as on 2nd.
test('on third and long the quarterback looks past the sticks first', async () => {
  const past = async (down: 2 | 3) => {
    const rs = (await sims(600, s => runOn(LIBRARY, 'gun-dbl/hitch-seam', '43-over/c3', s, { down, distance: 8 }))).filter(r => r.outcome.end === 'tackle' || r.outcome.end === 'touchdown' || r.outcome.end === 'outOfBounds');
    return frac(rs.filter(r => r.events.some(e => e.kind === 'catch')), r => r.outcome.yards >= 8);
  };
  expect(await past(3)).toBeGreaterThan((await past(2)) + 0.08);
}, 300000);

const setAll = (t: Team, key: string, v: number): Team => ({ ...t, players: t.players.map(p => ({ ...p, ratings: { ...p.ratings, [key]: v } })) });
const weakLine = (t: Team) => setAll(setAll(t, 'passBlockFinesse', 35), 'passBlockPower', 35);
// User report: the QB "never throws it away" — he did (~5% of dropbacks), but from the pocket he lobbed it at the feet of the nearest
// eligible man, usually the back a yard away: it looked like a dumped incompletion. NFL 8-2-1: from the pocket the pass must land near an
// eligible receiver, so QBs throw it over a man's head or out of bounds past one near the sideline.
test('a throwaway goes over a receiver or out of bounds, past the line, never into the backfield', async () => {
  const rs = [
    ...await sims(300, s => runOn(LIBRARY, 'gun-wing/arrows', '43-over/c3', s, { tweak: weakLine })),
    ...await sims(300, s => runOn(LIBRARY, 'gun-empty-00/verts', '43-over/c3', s, { tweak: weakLine })),
  ];
  const aways = rs.filter(r => r.events.some(e => e.kind === 'throwaway'));
  expect(aways.length).toBeGreaterThan(10);
  for (const r of aways) {
    const t = r.events.find(e => e.kind === 'throwaway')!.t, qi = r.actors.findIndex(a => a.id === 'O:QB');
    const f0 = r.frames.find(f => f.t >= t)!, land = r.frames.find(f => f.t >= r.deadAt) ?? r.frames.at(-1)!;
    const [bx, by] = land.ball, from = Math.hypot(bx - f0.pos[2 * qi], by - f0.pos[2 * qi + 1]);
    expect(bx, `seed play landed at ${bx.toFixed(1)}, ${by.toFixed(1)}`).toBeGreaterThan(0);
    expect(from).toBeGreaterThan(8);
  }
}, 300000);

// User report: no QB ever threw it really far — a flat 48-yd cap (from the QB, ~41 air yards) and go routes that ended 45 yd downfield.
// Range now comes from the arm: a strong arm reaches 55–65 yd from where he stands, a weak one about 50.
test('a strong arm reaches further, and strong-armed quarterbacks sometimes let it fly past 50 yards', async () => {
  const qbWith = (arm: number) => actorWith({ armStrength: arm }, [], { pos: 'QB', slot: 'QB' });
  expect(maxThrow(qbWith(95))).toBeGreaterThanOrEqual(62); expect(maxThrow(qbWith(50))).toBeLessThanOrEqual(53);
  const strong = (t: Team) => ({ ...t, players: t.players.map(p => (p.position === 'QB' ? { ...p, ratings: { ...p.ratings, armStrength: 95 } } : p)) });
  // Deep shots against a spread of coverages (four verticals into cover 3 alone is nearly always covered).
  const plays = ['sb-twins/post-wheel', 'split-21/fade-seam', 'gun-trips-10/pa-shot', 'gun-trips-10/sluggo-seam'], defs = ['nickel-335/c1-press', '43-over/c2', '34-odd/tampa2'];
  const rs = await sims(600, n => runOn(LIBRARY, plays[n % 4], defs[Math.floor(n / 4) % 3], n, { losX: 20, tweak: strong }));
  const far = rs.flatMap(r => r.checks.filter(c => c.kind === 'throw' && Number(c.inputs.distance) > 50));
  expect(far.length).toBeGreaterThan(5);
}, 300000);

// Plan E task 8: scrambles averaged −3 yd and 71% lost ground (NFL ≈ +7 yd): with his reads covered the QB took off from 7 yd deep
// into any lane barely clear of rushers and was dragged down in the pocket — a sack in all but name, and a drive killer on third down.
test('a scrambling quarterback is not run down in his own pocket: most scrambles do not lose ground', async () => {
  const plays = LIBRARY.offense.filter(p => p.kind === 'pass' && !p.screen && p.family !== 'screen'), defs = LIBRARY.defense.filter(d => (d.fits ?? []).includes('base' as never));
  const rs = (await sims(1500, k => runOn(LIBRARY, plays[k % plays.length].id, defs[(k * 7) % defs.length].id, k))).filter(r => r.events.some(e => e.kind === 'scramble'));
  const ys = rs.map(r => r.outcome.yards).sort((a, b) => a - b);
  expect(ys.length).toBeGreaterThan(30);
  expect(ys[Math.floor(ys.length / 2)]).toBeGreaterThanOrEqual(2);
  expect(ys.reduce((a, b) => a + b, 0) / ys.length).toBeGreaterThan(0.5);
  expect(ys.filter(y => y < 0).length / ys.length).toBeLessThan(0.45);
}, 300000);

// NFL scoring: a passer who leaves the pocket and is brought down behind the line is sacked, not credited with a run.
test('a scrambling quarterback brought down behind the line is sacked', async () => {
  const plays = LIBRARY.offense.filter(p => p.kind === 'pass' && !p.screen && p.family !== 'screen'), defs = LIBRARY.defense.filter(d => (d.fits ?? []).includes('base' as never));
  const rs = (await sims(1500, k => runOn(LIBRARY, plays[k % plays.length].id, defs[(k * 7) % defs.length].id, k)))
    .filter(r => r.events.some(e => e.kind === 'scramble') && !r.events.some(e => e.kind === 'throw' || e.kind === 'throwaway') && !r.outcome.possessionChange && r.outcome.yards < 0);
  expect(rs.length).toBeGreaterThan(5);
  for (const r of rs) { expect(r.outcome.end).toBe('sack'); expect(r.outcome.stats.sack).toBe(true); expect(r.outcome.stats.rushAtt).toBeUndefined(); }
}, 300000);

test('a back underneath needs less separation than a receiver at the same spot', () => {
  const base = { x: 3, lap: 0, felt: false, heat: 5, short: false };
  expect(throwNeed({ ...base, back: true })).toBeCloseTo(throwNeed({ ...base, back: false }) - BACK_EASE);
  expect(BACK_EASE).toBeGreaterThan(0);
});

// Plan E task 10: season receiving leaders were 1,300 yd and usually tight ends (NFL 1,450–1,950, wide receivers): the QB treated
// every target alike. He now trusts a receiver by his hands and route running: a star needs less separation, a weak one more.
test('the quarterback trusts his best receivers: a star needs less separation than an average one, a weak one more', () => {
  const base = { x: 8, lap: 0, felt: false, heat: 5, short: false, back: false };
  const need = (q: number) => throwNeed({ ...base, trust: receiverTrust(actorWith({ hands: q, routeRelease: q, shortRoutes: q, deepRoutes: q }, [])) });
  expect(need(90)).toBeLessThan(need(70) - 0.25);
  expect(need(50)).toBeGreaterThan(need(70) + 0.25);
  expect(need(70)).toBeCloseTo(throwNeed(base));
});
