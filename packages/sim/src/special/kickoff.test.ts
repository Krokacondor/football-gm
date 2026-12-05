import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { RULES } from '../game/rules.js';
import { frac, range } from '../testkit.js';
import { ST_LIBRARY } from './library.js';
import { endZoneDown, simulateSpecial, type SpecialResult } from './play.js';
import { coverX } from './setup.js';

vi.setConfig({ testTimeout: 120000 });
const L = generateLeague(7, 16), sp = (id: string) => ST_LIBRARY.find(p => p.id === id)!;
const kickoff = (play: string, ret: string, seed: number): SpecialResult =>
  simulateSpecial({ kicking: L.teams[0], receiving: L.teams[1], play: sp(play), ret: sp(ret), losX: RULES.kickoffFrom, losY: 0, seed, fatigue: new Map() });
const KICK_COVER_X = coverX(RULES.kickoffFrom);

test('kickoff alignment is legal at the snap of the kick', () => {
  const r = kickoff('ko-deep-middle', 'kr-middle', 1), f0 = r.frames[0];
  for (const a of r.actors.filter(a => a.side === 'O' && a.slot !== 'K')) expect(f0.pos[2 * r.actors.indexOf(a)]).toBeCloseTo(KICK_COVER_X, 0);
  const recv = r.actors.filter(a => a.side === 'D' && !a.slot.startsWith('KR')).map(a => f0.pos[2 * r.actors.indexOf(a)]);
  for (const x of recv) expect(x).toBeGreaterThanOrEqual(KICK_COVER_X + 5);
});
test('coverage does not move before the ball lands', () => {
  const r = kickoff('ko-deep-middle', 'kr-middle', 2), land = r.events.find(e => e.kind === 'catch' || e.kind === 'land' || e.kind === 'muff');
  if (!land) return;
  const before = r.frames.filter(f => f.t > 0 && f.t < land.t - 0.05);
  for (const a of r.actors.filter(a => a.side === 'O' && a.slot !== 'K')) for (const f of before) expect(f.pos[2 * r.actors.indexOf(a)]).toBeCloseTo(KICK_COVER_X, 0);
});
test('most deep kickoffs are returned; touchbacks and short kicks use the rules spots', () => {
  const rs = range(200).map(s => kickoff('ko-deep-middle', 'kr-middle', s));
  expect(frac(rs, r => !r.kick.touchback && r.outcome.returnSpot! < 60)).toBeGreaterThan(0.5);
  for (const r of rs.filter(r => r.kick.touchback)) expect(r.outcome.returnSpot).toBe(RULES.kickoffTouchbackTo);
  for (const r of rs) expect(r.outcome.returnSpot ?? r.outcome.spotX).toBeGreaterThanOrEqual(1);
  const squibs = range(60).map(s => kickoff('ko-squib', 'kr-middle', s));
  for (const r of squibs.filter(r => r.kick.landedX < 100 - RULES.kickoffFrom - 20 && r.kick.recoveredBy === 'receiving' && !r.events.some(e => e.kind === 'catch' || e.kind === 'land' || e.kind === 'recovery'))) expect(r.outcome.returnSpot).toBe(RULES.kickoffShortTo);
});
test('onside kicks are recovered by the kicking team sometimes, never before 10 yards', () => {
  const rs = range(300).map(s => kickoff('ko-onside', 'kr-hands', s)), mine = rs.filter(r => r.kick.recoveredBy === 'kicking');
  expect(mine.length / rs.length).toBeGreaterThan(0.05); expect(mine.length / rs.length).toBeLessThan(0.4);
  for (const r of mine) expect(r.kick.landedX).toBeGreaterThanOrEqual(10);
});
test('kick returns end with a whistle', () => { for (const s of range(30)) expect(kickoff('ko-deep-left', 'kr-wall', s).outcome.end).not.toBe('timeout'); });
test('a returner downed in his own end zone: touchback if he caught it there or it was muffed, safety if he carried it back in', () => {
  expect(endZoneDown(99.4, 90)).toBeNull();
  expect(endZoneDown(101, 101.5)).toBe('touchback');
  expect(endZoneDown(100.5, undefined)).toBe('touchback');
  expect(endZoneDown(100.5, 96)).toBe('safety');
});

// User report + NFL 6-3 (2025 kickoff): receivers in the setup zone keep both feet down until the ball touches the ground or a player
// in the landing zone; then the blockers take a man in the coverage instead of running back toward the returner.
const pos = (r: SpecialResult, f: SpecialResult['frames'][number], i: number) => [f.pos[2 * i], f.pos[2 * i + 1]] as const;
test('setup-zone receivers do not move until the ball lands or is caught', () => {
  for (const s of range(20)) {
    const r = kickoff('ko-deep-middle', 'kr-wall', s), land = r.events.find(e => e.kind === 'catch' || e.kind === 'land' || e.kind === 'muff');
    if (!land) continue;
    const f0 = r.frames[0], before = r.frames.filter(f => f.t < land.t - 0.05);
    for (const [i, a] of r.actors.entries()) if (a.side === 'D' && /^[FB]\d/.test(a.slot))
      for (const f of before) expect(Math.hypot(pos(r, f, i)[0] - pos(r, f0, i)[0], pos(r, f, i)[1] - pos(r, f0, i)[1])).toBeLessThan(0.1);
  }
});
test('on a declared onside kick the kicking team stands at its line until the ball is kicked (NFL 6-6)', () => {
  const r = kickoff('ko-onside', 'kr-hands', 3), kick = r.events.find(e => e.kind === 'kick')!, f0 = r.frames[0];
  for (const [i, a] of r.actors.entries()) if (a.side === 'O' && a.slot !== 'K')
    for (const f of r.frames.filter(f => f.t < kick.t - 0.05)) expect(Math.abs(pos(r, f, i)[0] - pos(r, f0, i)[0])).toBeLessThan(0.1);
});
test('after the catch the return team blocks the coverage instead of converging on the returner', () => {
  let near = 0, total = 0;
  for (const s of range(60)) {
    const r = kickoff('ko-deep-middle', 'kr-middle', s), c = r.events.find(e => e.kind === 'catch');
    if (!c || r.deadAt < c.t + 1.5) continue;
    const f = r.frames.find(q => q.t >= c.t + 1.5)!, ki = r.actors.findIndex(a => a.id === c.actor);
    const cover = r.actors.map((a, i) => [a, i] as const).filter(([a]) => a.side === 'O');
    for (const [i, a] of r.actors.entries()) {
      if (a.side !== 'D' || !/^[FB]\d/.test(a.slot)) continue;
      const [x, y] = pos(r, f, i), toCover = Math.min(...cover.map(([, j]) => Math.hypot(pos(r, f, j)[0] - x, pos(r, f, j)[1] - y)));
      const toRet = Math.hypot(pos(r, f, ki)[0] - x, pos(r, f, ki)[1] - y);
      total++; if (toCover < toRet && toCover < 3) near++;
    }
  }
  expect(total).toBeGreaterThan(100);
  expect(near / total).toBeGreaterThan(0.6);
});
