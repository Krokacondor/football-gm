import { beforeAll, describe, expect, test, vi } from 'vitest';
import { generateLeague } from '@fgm/people';
import { decodeFrame, simulateGame, type GameRecord, type PlayRecord, type Recording } from '@fgm/sim';
import { nextCamera, cameraTarget } from './camera.js';
import { cardAt, locate, matchupText, positionsAt, rainLevel, scoreboardAt, snowCover, totalDuration } from './timeline.js';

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

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
let cached: GameRecord | undefined;
/** One full game (league seed 7), cached; the seed is one whose game has a late hurry-up or spike. */
const fixtureGame = () => (cached ??= simulateGame({ league: generateLeague(7, 16), homeId: generateLeague(7, 16).teams[0].id, awayId: generateLeague(7, 16).teams[1].id, seed: FIXTURE_SEED }));
const FIXTURE_SEED = 1;
// Simulating the game takes a few seconds alone and much longer under a loaded full-suite run.
beforeAll(() => { fixtureGame(); }, 120000);

test('scoreboard shows quarter, clock and timeouts, and the clock runs during a play', () => {
  const g = fixtureGame(), p = g.plays.find(x => x.phase === 'scrimmage' && x.clockBefore > x.clockAfter && x.frames.length)!;
  const a = scoreboardAt(g, p.startT + 0.1), b = scoreboardAt(g, p.startT + p.duration - 0.1);
  expect(a.quarter).toBe(p.quarter); expect(a.clock).toBeGreaterThan(b.clock!); expect(b.clock).toBeGreaterThanOrEqual(p.clockAfter);
  expect(a.timeouts).toEqual(expect.objectContaining({ home: expect.any(Number), away: expect.any(Number) }));
});
test('after a huddle the picture pauses 1–2 s, then the next formation is already set: no walking', () => {
  const g = fixtureGame(), h = g.plays.findIndex((p, i) => p.gap.kind === 'huddle' && p.frames.length && g.plays[i + 1]?.frames.length);
  const end = g.plays[h].startT + g.plays[h].duration, next = g.plays[h + 1], gap = next.startT - end;
  expect(gap).toBeGreaterThanOrEqual(1); expect(gap).toBeLessThanOrEqual(2);
  const held = positionsAt(g, end + gap / 2), last = decodeFrame(g.plays[h].frames.at(-1)!);
  for (let k = 0; k < 44; k++) expect(Math.abs(held.pos[k] - last.pos[k])).toBeLessThan(0.01);
  const cut = positionsAt(g, next.startT - 0.01), f0 = decodeFrame(next.frames[0]);
  for (let k = 0; k < 44; k++) expect(Math.abs(cut.pos[k] - f0.pos[k])).toBeLessThan(0.01);
});
test('hurry-up and spike gaps show players racing to the line, never faster than their sprint', () => {
  const g = fixtureGame(), k = g.plays.findIndex(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike');
  if (k < 0) return;
  const end = g.plays[k].startT + g.plays[k].duration, a = positionsAt(g, end + 0.2), b = positionsAt(g, end + 0.4);
  const vmax = g.plays[k].gap.kind === 'spike' ? 8 : 6;
  for (let i = 0; i < 22; i++) expect(Math.hypot(b.pos[2 * i] - a.pos[2 * i], b.pos[2 * i + 1] - a.pos[2 * i + 1]) / 0.2).toBeLessThanOrEqual(vmax + 0.01);
  // Faster than the old 4 yd/s walk: somebody is racing.
  expect(Math.max(...range(22).map(i => Math.hypot(b.pos[2 * i] - a.pos[2 * i], b.pos[2 * i + 1] - a.pos[2 * i + 1])))).toBeGreaterThan(4.5 * 0.2);
});
test('every hurry-up and spike race ends with the players set: nobody jumps at the snap', () => {
  const g = fixtureGame();
  g.plays.forEach((p, i) => {
    if ((p.gap.kind !== 'hurry' && p.gap.kind !== 'spike') || !p.frames.length || !g.plays[i + 1]) return;
    const snap = g.plays[i + 1].startT, a = positionsAt(g, snap - 0.01), b = positionsAt(g, snap + 0.001);
    for (let k = 0; k < 44; k++) expect(Math.abs(a.pos[k] - b.pos[k]), `${p.gap.kind} after record ${i}`).toBeLessThan(0.2);
  });
});
test('the victory formation lines up facing the way the offense attacks this quarter', () => {
  const g = fixtureGame(), k = g.plays.findIndex(p => p.kind === 'play' && p.frames.length && p.phase === 'scrimmage' && p.offense === 'home');
  const base = g.plays[k], kneel = { ...base, index: k + 1, frames: [], offenseCall: { id: 'kneel', name: 'Kneel' }, attack: -1 as const, losX: 50 };
  const rec = { ...g, plays: [base, { ...kneel, startT: base.startT + base.duration + base.gap.seconds }] } as GameRecord;
  const v = positionsAt(rec, rec.plays[1].startT + 0.5), qb = v.actors.findIndex(a => a.pos === 'QB' && a.side === base.offense);
  expect(v.pos[2 * qb]).toBeGreaterThan(50);   // attacking −x: the QB is on the +x side of the ball
});

vi.setConfig({ testTimeout: 300000, hookTimeout: 300000 });
describe('D2: matchup, weather and injuries', () => {
  const L = generateLeague(7, 16);
  const game = (weather?: GameRecord['weather'], seed = 1) => simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed, weather });
  const snowy = { roof: 'open', tempF: 28, windMph: 18, windAngle: 0, sky: 'snow', intensity: 0.8 } as const;
  let snow: GameRecord, dome: GameRecord;
  beforeAll(() => { snow = game(snowy); dome = game({ roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 }); });
  test('matchup text', () => {
    expect(matchupText(dome)[2]).toBe('Indoors (dome)');
    const bergen = { ...snow, site: { city: 'Bergen', country: 'Norway', climate: 'marineWestCoast', hemisphere: 'N', dome: false } } as GameRecord;
    expect(matchupText(bergen)[0]).toBe(`${snow.away.city} ${snow.away.nickname} at ${snow.home.city} ${snow.home.nickname}`);
    expect(matchupText(bergen)[1]).toBe('Bergen, Norway');
    expect(matchupText(bergen)[2]).toBe('28°F · snow, heavy · wind 18 mph');
    expect(matchupText({ ...bergen, site: { ...bergen.site, city: 'Buffalo', state: 'NY', country: 'USA' } } as GameRecord)[1]).toBe('Buffalo, NY');
    expect(matchupText({ ...bergen, site: { ...bergen.site, city: 'Toronto', state: 'ON', country: 'Canada' } } as GameRecord)[1]).toBe('Toronto, ON, Canada');
    expect(matchupText({ ...bergen, weather: { ...snowy, sky: 'rain', intensity: 0.3, windMph: 3 } } as GameRecord)[2]).toBe('28°F · rain, light');
  });
  test('snow builds up over the game', () => {
    const at = (q: number, clock: number) => { const p = snow.plays.find(x => x.quarter === q && x.clockBefore !== undefined && x.clockBefore <= clock && x.frames.length)!; return snowCover(snow, p.startT); };
    expect(snowCover(snow, 0)).toBe(0);
    expect(at(2, 120)).toBeGreaterThan(at(1, 600));
    for (let t = 0; t < totalDuration(snow); t += 30) { expect(snowCover(snow, t)).toBeLessThanOrEqual(0.85); expect(snowCover(dome, t)).toBe(0); }
    expect(rainLevel(snow)).toBe(0); expect(rainLevel({ ...snow, weather: { ...snowy, sky: 'rain', intensity: 0.7 } } as GameRecord)).toBe(0.7);
  });
  test('the matchup card comes first', () => {
    expect(cardAt(snow, 1)).toContain(snow.home.nickname);
    expect(snow.plays[0].startT).toBeGreaterThanOrEqual(4);
    expect(cardAt(snow, snow.plays[0].startT + 0.5)).toBeNull();
  });
  test('an injury card holds its gap', () => {
    let g: GameRecord | undefined;
    for (let s = 1; s < 20 && !g; s++) { const x = game(undefined, s); if (x.plays.some(p => p.gap.kind === 'injury')) g = x; }
    const i = g!.plays.findIndex(p => p.gap.kind === 'injury'), p = g!.plays[i];
    expect(p.gap.seconds).toBe(2.5);
    expect(cardAt(g!, p.startT + p.duration + 1)).toBe(p.summary);
  });
  test('the scoreboard has no weather', () => {
    for (const t of [1, 100, 1000]) expect(Object.keys(scoreboardAt(snow, t))).not.toContain('weather');
  });
});
