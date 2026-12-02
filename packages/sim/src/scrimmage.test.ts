import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import { callDefense, callOffense } from './calls.js';
import { CORE_LIBRARY } from './playbook/core.js';
import { simulatePlay } from './play.js';
import { decodeFrame, encodePlay, framePositions } from './recording.js';
import { simulateScrimmage, type ScrimmageOptions } from './scrimmage.js';

const L = generateLeague(7, 16);
const opts = (seed: number, drivesEach = 3): ScrimmageOptions => ({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed, drivesEach });
const rec = simulateScrimmage(opts(11, 4));

test('recording is deterministic and JSON-serialisable', () => {
  expect(JSON.stringify(simulateScrimmage(opts(11, 4)))).toBe(JSON.stringify(rec));
  expect(JSON.parse(JSON.stringify(rec)).plays.length).toBe(rec.plays.length);
  expect(rec.format).toBe(1); expect(rec.home.id).toBe(L.teams[0].id);
});
test('plays are timed back to back with gaps, and each team gets its drives', () => {
  for (let i = 1; i < rec.plays.length; i++) expect(rec.plays[i].startT).toBeCloseTo(rec.plays[i - 1].startT + rec.plays[i - 1].duration + 8, 5);
  const drives = new Map<number, string>(); for (const p of rec.plays) drives.set(p.drive, p.offense);
  expect([...drives.values()].filter(o => o === 'home').length).toBe(4); expect([...drives.values()].filter(o => o === 'away').length).toBe(4);
});
test('downs and distance are consistent; touchdowns score 7', () => {
  for (let i = 0; i + 1 < rec.plays.length; i++) {
    const a = rec.plays[i], b = rec.plays[i + 1];
    if (a.drive !== b.drive) continue;
    const gain = (b.losX - a.losX) * (a.offense === 'home' ? 1 : -1);
    if (gain >= a.distance) { expect(b.down).toBe(1); } else { expect(b.down).toBe(a.down + 1); expect(b.distance).toBe(a.distance - gain); }
  }
  const last = rec.plays.at(-1)!; const tds = rec.plays.filter(p => p.result === 'touchdown');
  expect((last.scoreAfter.home + last.scoreAfter.away) % 7).toBe(0); expect(last.scoreAfter.home + last.scoreAfter.away).toBe(tds.length * 7);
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
  const rate = (pr: number, down: number, dist: number) => { let n = 0; for (let i = 0; i < 600; i++) if (callOffense(r, coach(pr), down, dist, CORE_LIBRARY).play.kind === 'pass') n++; return n / 600; };
  expect(rate(0.65, 1, 10)).toBeGreaterThan(rate(0.45, 1, 10) + 0.1);
  expect(rate(0.55, 3, 9)).toBeGreaterThan(rate(0.55, 1, 10) + 0.15);
  expect(rate(0.55, 3, 1)).toBeLessThan(rate(0.55, 1, 10) - 0.1);
  const blitzy = { ...L.coaches[0].preferences, blitz: 99 }, calm = { ...L.coaches[0].preferences, blitz: 1 };
  const bl = (c: typeof blitzy) => { let n = 0; for (let i = 0; i < 600; i++) if (callDefense(r, c, 1, 10, CORE_LIBRARY).tags.includes('blitz')) n++; return n; };
  expect(bl(blitzy)).toBeGreaterThan(bl(calm) + 60);
});
