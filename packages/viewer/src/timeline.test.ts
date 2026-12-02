import { expect, test } from 'vitest';
import type { PlayRecord, Recording } from '@fgm/sim';
import { nextCamera, cameraTarget } from './camera.js';
import { locate, positionsAt, scoreboardAt } from './timeline.js';

const frame = (x: number, holder = -1) => { const r: number[] = []; for (let i = 0; i < 22; i++) r.push((x + i) * 20, i * 20); r.push(x * 20, 0, 20, holder); return r; };
const actors = (side: 'home' | 'away') => Array.from({ length: 22 }, (_, i) => ({ id: `${i < 11 ? 'O' : 'D'}:${i}`, playerId: `p${i}`, name: `P${i}`, pos: 'WR' as const, side: i < 11 ? side : (side === 'home' ? 'away' : 'home') as 'home' | 'away' }));
const play = (index: number, startT: number, x0: number, x1: number, extra: Partial<PlayRecord> = {}): PlayRecord => ({
  index, kind: 'play', startT, duration: 2, t0: 0, offense: 'home', down: 1, distance: 10, losX: x0, firstDownX: x0 + 10,
  offenseCall: { id: 'a', name: 'A' }, defenseCall: { id: 'b', name: 'B' }, actors: actors('home'), hz: 10,
  frames: Array.from({ length: 21 }, (_, k) => frame(x0 + ((x1 - x0) * k) / 20)), events: [], checks: [], result: 'tackle', yards: x1 - x0,
  summary: `play ${index}`, scoreBefore: { home: 0, away: 0 }, scoreAfter: { home: index, away: 0 }, drive: 0, ...extra });
const rec: Recording = { format: 1, engineVersion: 't', seed: 1, league: { seed: 1, teamCount: 16 },
  home: { id: 'H', city: 'H', nickname: 'H', abbreviation: 'HOM', colors: { primary: '#ff0000', secondary: '#ffffff', text: '#000000', secondaryText: '#000000' } },
  away: { id: 'A', city: 'A', nickname: 'A', abbreviation: 'AWY', colors: { primary: '#0000ff', secondary: '#ffffff', text: '#ffffff', secondaryText: '#000000' } },
  plays: [play(0, 0, 25, 30), play(1, 10, 30, 45, { down: 2, distance: 5 })] };

test('locate walks plays and gaps in order', () => {
  expect(locate(rec, 1)).toEqual({ playIndex: 0, local: 1, phase: 'play' });
  expect(locate(rec, 5).phase).toBe('between'); expect(locate(rec, 5).playIndex).toBe(0);
  expect(locate(rec, 11).playIndex).toBe(1); expect(locate(rec, 99).phase).toBe('end');
});
test('positionsAt during a gap never moves anyone faster than 4 yd/s and arrives at the next formation', () => {
  let prev = positionsAt(rec, 2);
  for (let t = 2.1; t < 10; t += 0.1) { const cur = positionsAt(rec, t); for (let k = 0; k < 44; k++) expect(Math.abs(cur.pos[k] - prev.pos[k])).toBeLessThanOrEqual(0.4 + 1e-6); prev = cur; }
  expect(positionsAt(rec, 9.99).pos[0]).toBeCloseTo(30, 3);
});
test('scoreboard shows the state before a play during it and updates after it', () => {
  expect(scoreboardAt(rec, 11)).toMatchObject({ down: 2, distance: 5, home: 0, lastSummary: 'play 0' });
  expect(scoreboardAt(rec, 13)).toMatchObject({ home: 1, lastSummary: 'play 1' });
});
test('camera leads the ball toward the offense goal; reduced motion snaps', () => {
  expect(cameraTarget(40, 1)).toBe(47); expect(cameraTarget(40, -1)).toBe(33);
  expect(nextCamera(10, 40, 0.016, true)).toBe(40); const c = nextCamera(10, 40, 0.016, false); expect(c).toBeGreaterThan(10); expect(c).toBeLessThan(40);
  // Reduced motion: hold still while the ball stays near the middle; cut only when it leaves the band.
  expect(nextCamera(30, 33, 0.016, true)).toBe(30); expect(nextCamera(30, 31, 0.016, true)).toBe(30);
});
