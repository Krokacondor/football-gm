import { expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { carrier } from './brains/carrier.js';
import { chase } from './brains/common.js';
import { attemptTackles, fumbleChance, tackleChance, whistleSystem } from './contact.js';
import { miniWorld, runFor, stepWorld } from './engine.js';
import { setupPlay } from './setup.js';
import { LIBRARY } from './playbook/library/index.js';
import { actorWith, alignedWorld, carrierSlot, handoffT, median, meshY, olMeanX, qbY, range, RUNS, runOn, share, sims } from './testkit.js';

// Many-play tests: generous timeout so a loaded parallel run does not fail them.
vi.setConfig({ testTimeout: 60000 });

test('tackle chance rises with tackling, helpers and repeated hits; falls when engaged', () => {
  const c = actorWith({ elusiveness: 70, power: 70 }, [], { pos: 'RB' }), t = (v: number) => actorWith({ tackling: v }, [], { side: 'D', pos: 'LB' });
  const ctx = { tags: [] };
  expect(tackleChance(t(85), c, 0, 5, false, 1, false, ctx)).toBeGreaterThan(tackleChance(t(60), c, 0, 5, false, 1, false, ctx));
  expect(tackleChance(t(70), c, 2, 5, false, 1, false, ctx)).toBeGreaterThan(tackleChance(t(70), c, 0, 5, false, 1, false, ctx));
  expect(tackleChance(t(70), c, 0, 5, false, 3, false, ctx)).toBeGreaterThan(tackleChance(t(70), c, 0, 5, false, 1, false, ctx));
  expect(tackleChance(t(70), c, 0, 5, true, 1, false, ctx)).toBeLessThan(tackleChance(t(70), c, 0, 5, false, 1, false, ctx));
  for (const p of [tackleChance(t(1), c, 0, 15, true, 1, false, ctx), tackleChance(t(99), c, 5, 1, false, 5, true, ctx)]) { expect(p).toBeGreaterThanOrEqual(0.15); expect(p).toBeLessThanOrEqual(0.97); }
});
test('a carrier in open field runs around a lone defender toward the end zone', () => {
  let around = 0;
  for (let s = 1; s <= 30; s++) {
    const rb = actorWith({ speed: 85, vision: 80, elusiveness: 80 }, [], { slot: 'RB', pos: 'RB', x: 0, y: 0 }), d = actorWith({}, [], { side: 'D', slot: 'MLB', pos: 'LB', x: 8, y: 0 });
    rb.vx = 6; const w = miniWorld({ actors: [rb, d], seed: s }); w.carrier = rb; w.carrierBrain = carrier; rb.mem.since = 0;
    while (rb.x < 8 && w.t < 4) stepWorld(w);
    if (Math.abs(rb.y - d.y) > 1) around++;
  }
  expect(around).toBeGreaterThanOrEqual(27);
});
test('a hemmed-in carrier at the sideline steps out of bounds instead of running backward', () => {
  for (let s = 1; s <= 20; s++) {
    const rb = actorWith({ speed: 80 }, [], { slot: 'RB', pos: 'RB', x: 0, y: 24.5 }), d1 = actorWith({ speed: 90 }, [], { side: 'D', slot: 'CB1', pos: 'CB', x: 3, y: 22 }), d2 = actorWith({ speed: 90 }, [], { side: 'D', slot: 'SS', pos: 'S', x: 1.5, y: 21 });
    rb.vx = 5; const w = miniWorld({ actors: [rb, d1, d2], seed: s, brains: { 'D:CB1': (a, ww) => chase(a, ww, rb), 'D:SS': (a, ww) => chase(a, ww, rb) } });
    w.carrier = rb; w.carrierBrain = carrier; rb.mem.since = 0; w.systems.push(attemptTackles, whistleSystem);
    runFor(w, 12.1);
    expect(w.dead).toBeTruthy(); expect(rb.x).toBeGreaterThanOrEqual(-0.5);
  }
});
test('fumble rate stays low and rises for fumble-prone carriers', () => {
  const r = createRng(9), rate = (traits: string[]) => { const c = actorWith({ ballSecurity: 60 }, traits, { pos: 'RB' }); let n = 0; for (let i = 0; i < 20000; i++) if (r.chance(fumbleChance(c, { tags: ['afterContact'] }))) n++; return n / 20000; };
  const base = rate([]); expect(base).toBeGreaterThan(0.005); expect(base).toBeLessThan(0.02);
  expect(rate(['fumble_prone_after_contact'])).toBeGreaterThan(base * 1.1);
});
test('power: the pulling guard reaches the hole before the back', () => {
  let first = 0;
  for (let s = 1; s <= 200; s++) {
    const w = alignedWorld('power-i', 'c3-sky', { seed: s }); setupPlay(w);
    const lg = w.byId.get('O:LG')!, rb = w.byId.get('O:RB')!; let lgT = 99, rbT = 99;
    while (w.t < 3 && !w.dead) { stepWorld(w); if (lg.y > 2 && lgT === 99) lgT = w.t; if (rb.x > -0.5 && rbT === 99) rbT = w.t; }
    if (lgT < rbT) first++;
  }
  expect(first).toBeGreaterThanOrEqual(160);
}, 60000);
test('run plays hand off, gain ground and end with a whistle', () => {
  const gains: number[] = [];
  for (let s = 1; s <= 60; s++) for (const id of ['iz-gun', 'oz-sb', 'power-i']) {
    const w = alignedWorld(id, 'c3-sky', { seed: s }); w.shared.goalX = 65; setupPlay(w); runFor(w, 12.1);
    expect(w.events.some(e => e.kind === 'handoff'), `${id} ${s}`).toBe(true); expect(w.dead).toBeTruthy();
    gains.push(w.byId.get('O:RB')!.x);
  }
  const m = gains.reduce((a, b) => a + b, 0) / gains.length; expect(m).toBeGreaterThan(1.5); expect(m).toBeLessThan(9);
});

test('an engaged defender next to the ball carrier can shed the block', () => {
  let shed = 0;
  for (let s = 1; s <= 100; s++) {
    const w = alignedWorld('iz-gun', 'c3-sky', { seed: s }); setupPlay(w);
    while (w.t < 6 && !w.dead) {
      stepWorld(w);
      if (w.log.items.some(c => c.kind === 'shed')) { shed++; break; }
    }
  }
  expect(shed).toBeGreaterThan(30);
});

test('toss: the carrier gets the ball at least 3 yd outside the QB in 90%', () => { expect(share(30, s => { const r = runOn(RUNS, 'toss-i', 'c3-sky', s); return Math.abs(meshY(r) - qbY(r)) >= 3; })).toBeGreaterThanOrEqual(0.9); });
test('draw: linemen set back first and the handoff comes at 0.8 s or later', () => { for (let s = 1; s <= 10; s++) { const r = runOn(RUNS, 'draw-gun', 'c3-sky', s); expect(olMeanX(r, 0.5)).toBeLessThanOrEqual(olMeanX(r, 0) + 0.1); expect(handoffT(r)).toBeGreaterThanOrEqual(0.8); expect(handoffT(r)).toBeLessThan(2); } });
test('sneak: the QB carries and the median gain vs a base front is at least half a yard', () => { const g = range(30).map(s => runOn(RUNS, 'sneak-i', 'c3-sky', s, { down: 3, distance: 1 })); expect(g.every(r => carrierSlot(r) === 'QB')).toBe(true); expect(median(g.map(r => r.outcome.yards))).toBeGreaterThanOrEqual(0.5); });
test('dive and qbDraw give the ball to FB and QB', () => { expect(carrierSlot(runOn(RUNS, 'dive-i', 'c3-sky', 1))).toBe('FB'); expect(carrierSlot(runOn(RUNS, 'qbdraw-gun', 'c3-sky', 1))).toBe('QB'); });
test('every new run scheme hands off and ends with a whistle, and credits the carrier', () => {
  for (const id of ['toss-i', 'draw-gun', 'sneak-i', 'dive-i', 'qbdraw-gun', 'duo-sb', 'counter-i', 'trap-i', 'iso-i']) for (let s = 1; s <= 4; s++) {
    const r = runOn(RUNS, id, 'c3-sky', s);
    expect(r.outcome.end, id).not.toBe('timeout'); expect(handoffT(r), id).toBeLessThan(2.5);
    expect(r.outcome.stats.rushAtt, id).toBe(r.actors.find(a => a.slot === carrierSlot(r))!.playerId);
  }
});

// User request: a back wrapped up in the box gets shoved forward by teammates piling in behind him (legal since 2005, NFL 12-1-5),
// as the defense's own pile drives him back.
test('teammates pushing the pile drive a wrapped runner further than he goes alone', () => {
  const gain = (helpers: number) => {
    let sum = 0;
    for (let s = 1; s <= 20; s++) {
      const rb = actorWith({ power: 70 }, [], { slot: 'RB', pos: 'RB', x: 0, y: 0 }), d = actorWith({ hitPower: 70 }, [], { side: 'D', slot: 'MLB', pos: 'LB', x: 0.6, y: 0 });
      const mates = [actorWith({}, [], { slot: 'LG', pos: 'OG', x: -0.8, y: 0.4 }), actorWith({}, [], { slot: 'RG', pos: 'OG', x: -0.8, y: -0.4 })].slice(0, helpers);
      rb.vx = 2; const w = miniWorld({ actors: [rb, d, ...mates], seed: s, brains: Object.fromEntries(mates.map(m => [m.id, (a: typeof m) => { a.vx = rb.vx; a.x = rb.x - 0.8; }])) });
      w.carrier = rb; w.carrierBrain = carrier; rb.mem.since = 0; w.systems.push(attemptTackles, whistleSystem);
      rb.mem.wrap = 0; rb.mem.fp = 0; rb.mem.tackler = d.id; rb.mem.wrapDecay = 4; rb.mem.wrapDrive = 1; rb.mem.wrapDown = 0.7; rb.mem.breakTried = true; d.mem.wrapping = rb.id;
      runFor(w, 3);
      sum += rb.mem.fp as number;
    }
    return sum / 20;
  };
  expect(gain(2)).toBeGreaterThan(gain(0) + 0.4);
});

// User request, the other half: defenders piling in from the front drive the runner back (he keeps his forward progress, NFL 3-12-1).
test('defenders piling in drive a wrapped runner back', () => {
  let back = 0;
  for (let s = 1; s <= 20; s++) {
    const rb = actorWith({ power: 60 }, [], { slot: 'RB', pos: 'RB', x: 0, y: 0 }), d = actorWith({ hitPower: 70 }, [], { side: 'D', slot: 'MLB', pos: 'LB', x: 0.6, y: 0 });
    const help = [actorWith({}, [], { side: 'D', slot: 'DT1', pos: 'IDL', x: 0.8, y: 0.5 }), actorWith({}, [], { side: 'D', slot: 'DT2', pos: 'IDL', x: 0.8, y: -0.5 })];
    rb.vx = 1; const w = miniWorld({ actors: [rb, d, ...help], seed: s, brains: Object.fromEntries(help.map(h => [h.id, (a: typeof h) => { a.vx = -2; a.x = rb.x + 0.7; }])) });
    w.carrier = rb; w.carrierBrain = carrier; rb.mem.since = 0; w.systems.push(attemptTackles, whistleSystem);
    rb.mem.wrap = 0; rb.mem.fp = 0; rb.mem.tackler = d.id; rb.mem.wrapDecay = 4; rb.mem.wrapDrive = 1; rb.mem.wrapDown = 1.2; rb.mem.breakTried = true; d.mem.wrapping = rb.id;
    let maxX = rb.x; while (!w.dead && w.t < 3) { stepWorld(w); maxX = Math.max(maxX, rb.x); }
    back += maxX - rb.x;
  }
  expect(back / 20).toBeGreaterThan(0.4);
});

// Plan E task 8: under-center draws — the QB dropped one yard and the tailback ran at the hole, so they met only ~1.5 s after the snap
// (13% of draws ended in a sack before the handoff; 1.4 yd a carry otherwise). The QB now drops to meet the back.
test('an under-center draw is handed off within 1.2 s of the snap', () => {
  let n = 0, ok = 0;
  for (const p of ['i-pro/lead-draw', 'i-off-strong/lead-draw', 'i-off-weak/lead-draw']) for (let s = 1; s <= 60; s++) {
    const r = runOn(LIBRARY, p, '43-over/c3', s), snap = r.events.find(e => e.kind === 'snap'), h = r.events.find(e => e.kind === 'handoff');
    n++; if (snap && h && h.t - snap.t <= 1.2) ok++;
  }
  expect(ok / n).toBeGreaterThan(0.9);
});

// Plan E task 9 (run stuffs over band): the QB draw was stuffed on every snap (−1.7 yd a carry): the quarterback dropped a full
// yard and kept it only at 0.8 s, running from 6 yd deep into tackles who had shed their blocks. NFL QB draws gain about 4–5 a carry.
test('a quarterback draw usually gains: stuffed under 45%, median gain 1+ yd', async () => {
  const p = LIBRARY.offense.find(q => q.id.endsWith('/qb-draw'))!, defs = LIBRARY.defense.filter(d => (d.fits ?? []).includes('base' as never));
  const ys = (await sims(300, k => runOn(LIBRARY, p.id, defs[(k * 7) % defs.length].id, k))).map(r => r.outcome.yards).sort((a, b) => a - b);
  expect(ys.filter(y => y <= 0).length / ys.length).toBeLessThan(0.45); expect(ys[Math.floor(ys.length / 2)]).toBeGreaterThanOrEqual(1);
});
