import { expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { looseBallSystem, startLoose } from './ball.js';
import { go } from './brains/common.js';
import { miniWorld, stepWorld } from './engine.js';
import { CORE_LIBRARY } from './playbook/core.js';
import { buildWorld, simulatePlay } from './play.js';
import { turnoverSpot } from './scrimmage.js';
import { setupPlay } from './setup.js';
import { actorWith } from './testkit.js';

const L = generateLeague(21, 16);
const pairs = CORE_LIBRARY.offense.filter(p => p.kind === 'pass').flatMap(p => CORE_LIBRARY.defense.map(d => [p, d] as const));

test('a sacked quarterback never throws after the sack', async () => {
  let sacks = 0;
  for (let s = 1; s <= 2500; s++) {
    if (s % 100 === 0) await new Promise<void>(r => setImmediate(r));
    const [p, d] = pairs[s % pairs.length];
    const r = simulatePlay({ offense: L.teams[s % 16], defense: L.teams[(s + 3) % 16], library: CORE_LIBRARY, play: p, call: d, flip: s % 2 === 0, losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), seed: s });
    const sack = r.events.find(e => e.kind === 'sack'); if (!sack) continue; sacks++;
    expect(r.events.some(e => (e.kind === 'throw' || e.kind === 'throwaway' || e.kind === 'scramble') && e.t >= sack.t), `${p.id} ${d.id} seed ${s}`).toBe(false);
    expect(r.outcome.end).toBe('sack'); expect(r.outcome.stats.rushAtt).toBeUndefined(); expect(r.outcome.stats.completion).toBeUndefined();
  }
  expect(sacks).toBeGreaterThan(10);
}, 600000);
test('an interception in the end zone is a touchback', () => {
  expect(turnoverSpot({ end: 'interception', spotX: 100 } as never)).toBe(20);
  expect(turnoverSpot({ end: 'interception', spotX: 60 } as never)).toBe(40);
  expect(turnoverSpot({ end: 'fumble', spotX: 70 } as never)).toBe(30);
});
test('fumbles are recovered by either side, not almost always the defense', () => {
  let offense = 0; const N = 400;
  for (let s = 1; s <= N; s++) {
    const c = actorWith({}, [], { slot: 'RB', pos: 'RB', x: 5, y: 0 }), t = actorWith({}, [], { side: 'D', slot: 'MLB', pos: 'LB', x: 5.8, y: 0 });
    const o1 = actorWith({}, [], { slot: 'C', pos: 'C', x: 4, y: 1.5 }), d1 = actorWith({}, [], { side: 'D', slot: 'SS', pos: 'S', x: 6.5, y: -1.5 });
    const w = miniWorld({ actors: [c, t, o1, d1], seed: s });
    w.looseBrain = (self, ww) => go(self, ww, ww.ball.x, ww.ball.y, { arrive: false }); w.systems.push(looseBallSystem);
    t.mem.wrapping = c.id; startLoose(w, c); c.mem.wrap = w.t;
    while (w.ball.mode === 'loose' && w.t < 4) stepWorld(w);
    if (w.ball.holder?.side === 'O') offense++;
  }
  expect(offense / N).toBeGreaterThan(0.3); expect(offense / N).toBeLessThan(0.7);
});
test('after an incompletion the ball falls to the ground', () => {
  let checked = 0;
  for (let s = 1; s <= 300 && checked < 10; s++) {
    const [p, d] = pairs[s % pairs.length];
    const r = simulatePlay({ offense: L.teams[1], defense: L.teams[2], library: CORE_LIBRARY, play: p, call: d, flip: false, losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), seed: s });
    if (r.outcome.end !== 'incomplete' && r.outcome.end !== 'throwaway') continue;
    checked++; expect(r.frames.at(-1)!.ball[2]).toBeLessThanOrEqual(0.3);
  }
  expect(checked).toBeGreaterThan(5);
});
test('the quarterback does not read a back who stayed in to block', () => {
  for (const p of CORE_LIBRARY.offense.filter(x => x.kind === 'pass')) {
    const w = buildWorld({ offense: L.teams[0], defense: L.teams[1], library: CORE_LIBRARY, play: p, call: CORE_LIBRARY.defense.find(d => d.id === 'c0-blitz')!, flip: false, losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), seed: 1 });
    setupPlay(w);
    for (const r of w.play!.reads ?? []) expect(w.play!.routes?.[r], `${p.id} reads ${r}`).toBeDefined();
  }
});
