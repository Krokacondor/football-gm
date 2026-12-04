import { createRng } from '@fgm/core';
import { generateLeague, type Coach } from '@fgm/people';
import { expect, test } from 'vitest';
import { LIBRARY } from '../playbook/library/index.js';
import { adjust, benchFor, extrasFor, type Hypothesis, type Obs } from './adjust.js';
import { ovr } from '../actors.js';

const L = generateLeague(7, 16), base = L.coaches[0];
const coachAt = (adjustments: number, flexibility = 100): Coach => ({ ...base, ratings: { ...base.ratings, adjustments }, personality: { ...base.personality, flexibility } });
const run = LIBRARY.offense.find(p => p.kind === 'run')!, pass = LIBRARY.offense.find(p => p.kind === 'pass' && p.family === 'dropback')!;
const cover = LIBRARY.defense.find(d => d.family === 'coverage' && !d.tags.includes('man'))!;
/** A half of the home offense: runs averaging 4.5, passes succeeding half the time; LT beaten on `lt` passes, LG on 2 (LT's excess over the line: 0.8·lt − 0.4). */
function half(lt: number): Obs[] {
  const o: Obs[] = [];
  for (let k = 0; k < 16; k++) o.push({ offense: 'home', play: run, call: cover, gain: k % 2 ? 3 : 6, success: k % 2 === 0, sack: false, completion: false, passYards: 0, losers: [] });
  for (let k = 0; k < 16; k++) o.push({ offense: 'home', play: pass, call: cover, gain: k % 2 ? 0 : 12, success: k % 2 === 0, sack: false, completion: k % 2 === 0, passYards: k % 2 ? 0 : 12,
    losers: [...(k < lt ? ['LT'] : []), ...(k >= 10 && k < 12 ? ['LG'] : [])] });
  return o;
}
const halftime = (adj: number, seed: number, obs = half(5), flex = 100) =>
  adjust(createRng(seed), obs, { side: 'home', unit: 'offense', coach: coachAt(adj), hc: coachAt(50, flex), window: 'half', active: [] });

test('a sharp coach finds a losing tackle at halftime', () => {
  const found = (adj: number) => { let k = 0, wrong = 0; for (let s = 0; s < 300; s++) { const r = halftime(adj, s);
    if (r.added.some(h => h.kind === 'olLosing' && h.slot === 'LT')) k++; wrong += r.added.filter(h => !(h.kind === 'olLosing' && h.slot === 'LT')).length; } return { rate: k / 300, wrong }; };
  const sharp = found(90), dull = found(20);
  expect(sharp.rate).toBeGreaterThanOrEqual(0.9);
  expect(dull.rate).toBeLessThan(sharp.rate);
  expect(dull.wrong).toBeGreaterThan(sharp.wrong);
});
test('between drives adds at most one', () => {
  for (let s = 0; s < 100; s++) {
    const r = adjust(createRng(s), half(8), { side: 'home', unit: 'offense', coach: coachAt(10), hc: coachAt(50), window: 'drive', active: [] });
    expect(r.added.length).toBeLessThanOrEqual(1); for (const h of r.added) expect(h.weight).toBe(0.5);
  }
});
test('halftime count follows the rating', () => {
  for (let s = 0; s < 100; s++) {
    expect(halftime(30, s, half(8)).added.length).toBeLessThanOrEqual(1);
    expect(halftime(40, s, half(8)).added.length).toBeLessThanOrEqual(2);
    expect(halftime(99, s, half(8)).added.length).toBeLessThanOrEqual(3);
  }
});
test('a stubborn head coach vetoes more', () => {
  const vetoes = (flex: number) => { let v = 0; for (let s = 0; s < 200; s++) v += halftime(90, s, half(6), flex).vetoed.length; return v; };
  expect(vetoes(0)).toBeGreaterThan(vetoes(100));
  expect(vetoes(100)).toBe(0);
});
test('every line loses reps: a slot is flagged only when it loses more than the rest', () => {
  const even = half(0).map((o, k) => (o.play.kind === 'pass' ? { ...o, losers: ['LT', 'LG', 'C', 'RG', 'RT'].filter((_, j) => (k + j) % 2 === 0) } : o));
  for (let s = 0; s < 50; s++) expect(halftime(90, s, even).added.filter(h => h.kind === 'olLosing')).toEqual([]);
  expect(benchFor(even, L.teams[0], 'home', new Set())).toBeNull();
});
test('between drives only a clear signal is acted on, and a hypothesis is not dropped on noise', () => {
  const lt: Hypothesis = { kind: 'olLosing', unit: 'offense', side: 'home', slot: 'LT', note: '', weight: 0.5 };
  let drops = 0;
  for (let s = 0; s < 200; s++) drops += adjust(createRng(s), half(4), { side: 'home', unit: 'offense', coach: coachAt(20), hc: coachAt(50), window: 'drive', active: [lt] }).dropped.length;
  expect(drops).toBeLessThan(60);   // LT's excess 2.8 sits just under the line: a fair coin would drop it ~55% of the time
});
test('not enough plays, no hypothesis', () => {
  for (let s = 0; s < 50; s++) expect(halftime(90, s, half(5).slice(14, 18)).added).toEqual([]);
});
test('a hypothesis that no longer holds is dropped; halftime raises the survivors', () => {
  const lt: Hypothesis = { kind: 'olLosing', unit: 'offense', side: 'home', slot: 'LT', note: '', weight: 0.5 }, lg: Hypothesis = { ...lt, slot: 'LG' };
  const r = adjust(createRng(1), half(6), { side: 'home', unit: 'offense', coach: coachAt(99), hc: coachAt(50), window: 'half', active: [lt, { ...lg, slot: 'RT' }] });
  expect(r.active.find(h => h.slot === 'LT')!.weight).toBe(1);
  expect(r.dropped.map(h => h.slot)).toContain('RT');
  expect(extrasFor([lt]).offense.familyBias!.max).toBeCloseTo(0.3, 10);
});
test('bench a struggling tackle only for a close backup', () => {
  const t = L.teams[0], lt = t.depth.offense.LT, starter = t.players.find(p => p.id === lt[0])!, o = ovr(starter, 'OT');
  const others = t.players.filter(p => !Object.values(t.depth.offense).some(ids => ids[0] === p.id));
  const close = { ...starter, id: 'CLOSE' }, far = others.sort((a, b) => ovr(a, 'OT') - ovr(b, 'OT'))[0];
  expect(ovr(far, 'OT')).toBeLessThan(o - 4);
  const team = (b: string) => ({ ...t, players: [...t.players, close], depth: { ...t.depth, offense: { ...t.depth.offense, LT: [starter.id, b] } } });
  expect(benchFor(half(7), team(close.id), 'home', new Set())).toBe(starter.id);
  expect(benchFor(half(6), team(close.id), 'home', new Set())).toBeNull();
  expect(benchFor(half(7), team(far.id), 'home', new Set())).toBeNull();
  expect(benchFor(half(3), team(close.id), 'home', new Set())).toBeNull();
});
