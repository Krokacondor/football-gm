import { expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import type { Actor } from '../actors.js';
import { applyTry } from '../game/score.js';
import { newGame } from '../game/state.js';
import { frac, range, sims } from '../testkit.js';
import { fgChance } from './kick.js';
import { ST_LIBRARY } from './library.js';
import { simulateSpecial, type SpecialResult } from './play.js';

vi.setConfig({ testTimeout: 300000 });
const L = generateLeague(7, 16), sp = (id: string) => ST_LIBRARY.find(p => p.id === id)!;
const fieldGoal = (losX: number, seed: number, block = 'fgb-middle'): SpecialResult =>
  simulateSpecial({ kicking: L.teams[0], receiving: L.teams[1], play: sp('fg-standard'), ret: sp(block), losX, losY: 0, seed, fatigue: new Map() });
const extraPoint = (seed: number, block: string) => fieldGoal(100 - 15, seed, block);
const kickerOf = (r: SpecialResult): Actor => r.actors.find(a => a.side === 'O' && a.slot === 'K')!;

test('make rates by distance follow fgChance within 6 points over 400 kicks', () => {
  for (const yards of [33, 45, 53]) {
    // fgChance prices the kick; blocked kicks are the rush's doing and are tested separately.
    const rs = range(400).map(s => fieldGoal(100 - (yards - 17), s)).filter(r => !r.kick.blocked);
    expect(Math.abs(frac(rs, r => r.kick.good!) - fgChance(kickerOf(rs[0]), yards, { tags: [] }))).toBeLessThan(0.06);
  }
});
test('blocked extra points can be returned for two', async () => {
  const rs = await sims(3000, s => extraPoint(s, 'fgb-middle')), ret = rs.filter(r => r.kick.blocked && r.outcome.scoredBy === 'defense');
  expect(rs.some(r => r.kick.blocked)).toBe(true); expect(ret.length).toBeGreaterThan(0);
  for (const r of ret) expect(r.outcome.possessionChange).toBe(true);
});
test('a missed field goal gives the defense the ball at the spot of the kick, or the 20', () => {
  for (const r of range(200).map(s => fieldGoal(100 - (58 - 17), s)).filter(r => !r.kick.good && !r.kick.blocked && r.kick.recoveredBy === 'receiving')) {
    expect(r.outcome.possessionChange).toBe(true);
    expect(r.outcome.returnSpot).toBe(Math.max(20, 100 - (100 - (58 - 17) - 7)));
  }
});
test('two-point interceptions returned the length of the field score two for the defense', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'try' as const, possession: 'home' as const, score: { home: 6, away: 0 } };
  expect(applyTry(s, { kind: 'twoPoint', good: false, defensiveReturn: true }).score.away).toBe(2);
});
