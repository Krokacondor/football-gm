import { expect, test, vi } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { callCoreDefense, callCoreOffense } from './calls.js';
import { CORE_LIBRARY } from './playbook/core.js';
import { LIBRARY } from './playbook/library/index.js';
import { simulatePlay } from './play.js';
import { decodeFrame, encodePlay, framePositions } from './recording.js';
import { simulateScrimmage, weekOnePlans, type ScrimmageOptions } from './scrimmage.js';

vi.setConfig({ testTimeout: 120000 });
const L = generateLeague(7, 16);
const opts = (seed: number, drivesEach = 3): ScrimmageOptions => ({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed, drivesEach });
const rec = simulateScrimmage(opts(11, 4));

test('recording is deterministic and JSON-serialisable', () => {
  expect(JSON.stringify(simulateScrimmage(opts(11, 4)))).toBe(JSON.stringify(rec));
  expect(JSON.parse(JSON.stringify(rec)).plays.length).toBe(rec.plays.length);
  expect(rec.format).toBe(1); expect(rec.home.id).toBe(L.teams[0].id);
});
test('plays are timed back to back with gaps, and each team gets its drives', () => {
  for (let i = 1; i < rec.plays.length; i++) expect(rec.plays[i].startT).toBeCloseTo(rec.plays[i - 1].startT + rec.plays[i - 1].duration + 1.5, 5);   // a huddle is a 1.5 s cut (spec §12)
  const drives = new Map<number, string>(); for (const p of rec.plays) drives.set(p.drive, p.offense);
  expect([...drives.values()].filter(o => o === 'home').length).toBe(4); expect([...drives.values()].filter(o => o === 'away').length).toBe(4);
});
test('downs and distance are consistent; touchdowns score 7 and safeties 2', () => {
  for (let i = 0; i + 1 < rec.plays.length; i++) {
    const a = rec.plays[i], b = rec.plays[i + 1];
    if (a.drive !== b.drive) continue;
    const gain = (b.losX - a.losX) * (a.offense === 'home' ? 1 : -1);
    if (gain >= a.distance) { expect(b.down).toBe(1); } else { expect(b.down).toBe(a.down + 1); expect(b.distance).toBe(a.distance - gain); }
  }
  // Every score change is a touchdown (7, either side) or a safety (2), and the changes add up to the final score.
  const last = rec.plays.at(-1)!; let total = 0;
  for (const p of rec.plays) { const d = p.scoreAfter.home + p.scoreAfter.away - p.scoreBefore.home - p.scoreBefore.away; expect([0, 2, 7]).toContain(d); if (d === 7) expect(p.result).toBe('touchdown'); total += d; }
  expect(last.scoreAfter.home + last.scoreAfter.away).toBe(total);
});
test('spots stay on the field', () => { for (const p of rec.plays) { expect(p.losX).toBeGreaterThanOrEqual(1); expect(p.losX).toBeLessThanOrEqual(99); } });
test('framePositions interpolates between samples and matches samples at sample times', () => {
  const p = rec.plays[0], a = decodeFrame(p.frames[3]), b = decodeFrame(p.frames[4]);
  const at3 = framePositions(p, 3 / p.hz + p.t0), mid = framePositions(p, 3.5 / p.hz + p.t0);
  expect(at3.pos[0]).toBeCloseTo(a.pos[0], 5); expect(mid.pos[0]).toBeCloseTo((a.pos[0] + b.pos[0]) / 2, 5);
});
test('quantisation error is under 0.05 yd and coordinates are absolute', () => {
  const L2 = generateLeague(7, 16), off = L2.teams[0], def = L2.teams[1];
  const r = simulatePlay({ offense: off, defense: def, library: CORE_LIBRARY, play: CORE_LIBRARY.offense[0], call: CORE_LIBRARY.defense[1], flip: false, losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), seed: 3 });
  const pr = encodePlay(r, { index: 0, startT: 0, offense: 'home', losX: 30, down: 1, distance: 10, scoreBefore: { home: 0, away: 0 }, drive: 0, summary: '', names: new Map(), dir: 1 });
  const k = 6, d = decodeFrame(pr.frames[2]), f = r.frames.find(x => Math.abs(x.t - (2 / pr.hz + pr.t0)) < 1e-4)!;
  expect(Math.abs(d.pos[2 * k] - (30 + f.pos[2 * k]))).toBeLessThan(0.05);
});
test('pass-happy coaches pass more and situations move the needle', () => {
  const r = createRng(1), coach = (passRate: number) => ({ ...L.coaches[0].preferences, passRate });
  const rate = (pr: number, down: number, dist: number) => { let n = 0; for (let i = 0; i < 600; i++) if (callCoreOffense(r, coach(pr), down, dist, CORE_LIBRARY).play.kind === 'pass') n++; return n / 600; };
  expect(rate(0.65, 1, 10)).toBeGreaterThan(rate(0.45, 1, 10) + 0.1);
  expect(rate(0.55, 3, 9)).toBeGreaterThan(rate(0.55, 1, 10) + 0.15);
  expect(rate(0.55, 3, 1)).toBeLessThan(rate(0.55, 1, 10) - 0.1);
  const blitzy = { ...L.coaches[0].preferences, blitz: 99 }, calm = { ...L.coaches[0].preferences, blitz: 1 };
  const bl = (c: typeof blitzy) => { let n = 0; for (let i = 0; i < 600; i++) if (callCoreDefense(r, c, 1, 10, CORE_LIBRARY).tags.includes('blitz')) n++; return n; };
  expect(bl(blitzy)).toBeGreaterThan(bl(calm) + 60);
});

const P = { home: weekOnePlans(L, L.teams[0], L.teams[1], LIBRARY), away: weekOnePlans(L, L.teams[1], L.teams[0], LIBRARY) };
const jaccard = (a: Set<string>, b: Set<string>) => [...a].filter(x => b.has(x)).length / new Set([...a, ...b]).size;
test('scrimmage only calls game-plan plays', () => {
  const rec = simulateScrimmage({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 3, drivesEach: 4, plans: P });
  for (const p of rec.plays.filter(p => p.kind !== 'abstractPunt')) { const side = p.offense, other = side === 'home' ? 'away' : 'home';
    expect(P[side].offense.playIds).toContain(p.offenseCall.id); expect(P[other].defense.playIds).toContain(p.defenseCall.id); }
});
test('two coordinators call visibly different games', () => {
  const rec = simulateScrimmage({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 4, drivesEach: 10 });
  const concepts = (side: string) => new Set(rec.plays.filter(p => p.offense === side && p.kind !== 'abstractPunt').map(p => p.offenseCall.id.split('/')[1]));
  expect(jaccard(concepts('home'), concepts('away'))).toBeLessThanOrEqual(0.5);
});
test('same seed, same recording', () => { const a = simulateScrimmage(opts(5)), b = simulateScrimmage(opts(5)); expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(a.engineVersion).toBe('d1'); });
