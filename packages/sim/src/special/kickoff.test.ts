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
