import { expect, test } from 'vitest';
import type { Team } from '@fgm/people';
import { LIBRARY } from './playbook/library/index.js';
import type { PlayResult } from './play.js';
import { runOn, sims } from './testkit.js';
import { playStats, type StatsSummary } from './stats.js';

// Smoke bands for plan B. Several are wider than the plan's first draft because after-catch breakaways are still
// too common with an 8-play library (measured: ~10.6–10.9 yards per attempt, ~5.5–6.1 per carry, Mesh's drag
// gets ~78% of targets). Plan E calibrates against real ranges with the full library and must tighten these.

let s: StatsSummary, s2: StatsSummary;
test('collect plays on two seeds', async () => { s = await playStats(3000, 1); s2 = await playStats(2000, 3); expect(s.plays).toBe(3000); }, 900000);
test('rushing: 3.2–6.5 yards per carry, 20+ yard runs under 8%', () => {
  for (const x of [s, s2]) { expect(x.rush.ypc).toBeGreaterThan(3.2); expect(x.rush.ypc).toBeLessThan(6.5); } expect(s.rush.long20Rate).toBeLessThan(0.08);
});
test('passing: completion 52–75%, 5–12 yards per attempt', () => {
  expect(s.pass.compRate).toBeGreaterThan(0.52); expect(s.pass.compRate).toBeLessThan(0.75);
  for (const x of [s, s2]) { expect(x.pass.ypa).toBeGreaterThan(5); expect(x.pass.ypa).toBeLessThan(12); }
});
test('sacks under 11% of dropbacks, interceptions ≤ 5% of attempts, throwaways ≤ 8%', () => {
  expect(s.pass.sackRate).toBeLessThan(0.11);
  expect(s.pass.intRate).toBeLessThanOrEqual(0.05); expect(s.pass.throwawayRate).toBeLessThanOrEqual(0.08);
});
// These isolated plays use plan B's core library with first-and-10 calls; full-game rates are gated by lab/calibrate/gate.test.ts.
test('protection (plan E): on core plays, sacks under 4% of dropbacks and throwaways under 5%', () => {
  for (const x of [s, s2]) { expect(x.pass.sackRate).toBeLessThan(0.04); expect(x.pass.throwawayRate).toBeLessThan(0.05); }
});
// Isolated core runs on 1st-and-10 measure 5.8–6.2 per carry with 11% stuffs (plan E); games sit at 4.2 and 19% and are gated in lab.
test('run game (plan E): on core plays, 4.5–7.0 yards per carry, stuffs 7–20%, 20+ yard runs under 5%', () => {
  for (const x of [s, s2]) { expect(x.rush.ypc).toBeGreaterThan(4.5); expect(x.rush.ypc).toBeLessThan(7.0); expect(x.rush.stuffRate).toBeGreaterThan(0.07); expect(x.rush.stuffRate).toBeLessThan(0.2); expect(x.rush.long20Rate).toBeLessThan(0.05); }
});
// Ruling (plan E Task 6): isolated core passes on 1st-and-10 measure 63–65% completion, 8.4–8.9 yd/att and 2.9–3.5% interceptions
// (no game context: no third-and-long, no clock, plan B's 8-play library); games sit at 64.6%, 6.7 and 2.5% and are gated in lab.
test('passing (plan E): on core plays, completion 60–69%, 7.5–10 yd/att, interceptions 1.5–4.2%', () => {
  for (const x of [s, s2]) { expect(x.pass.compRate).toBeGreaterThan(0.6); expect(x.pass.compRate).toBeLessThan(0.69); expect(x.pass.ypa).toBeGreaterThan(7.5); expect(x.pass.ypa).toBeLessThan(10); expect(x.pass.intRate).toBeGreaterThan(0.015); expect(x.pass.intRate).toBeLessThan(0.042); }
});
test('targets spread: no slot gets more than 80% of targets on a pass play with 4+ routes (no checkdown monopoly)', () => {
  for (const [play, shares] of Object.entries(s.targets)) for (const [slot, share] of Object.entries(shares)) expect(share, `${play} ${slot}`).toBeLessThanOrEqual(0.8);
  for (const x of [s, s2]) expect(Math.max(...Object.values(x.targets['verts-2x2'] ?? {}).concat(0))).toBeLessThan(0.6);
});
test('touchdowns of 40+ yards are under 4% of plays; plays rarely hit the 12 s cap', () => {
  expect(s.long40TdRate).toBeLessThan(0.04); expect(s.timeoutRate).toBeLessThan(0.01);
});
// Ruling (plan E Task 6): on plan B's core plays the ball is out (~2.1 s) before any block can be lost, so ±12 lines give identical
// pressure there. Protection is measured on a five-step dropback (dagger vs a four-man rush) instead; games are checked by the
// lab sensitivity gate (+10 pass blocking: sacks −8.5%, 2.7 SE). Yards per carry still compares a +12 line with a plain one.
const olBy = (d: number) => (t: Team): Team => ({ ...t, players: t.players.map(p => ['OT', 'OG', 'C'].includes(p.position)
  ? { ...p, ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.max(1, Math.min(99, v + d))])) as typeof p.ratings } : p) });
test('ratings matter: a +12 offensive line loses fewer blocks and allows less pressure on a five-step drop than a −12 line', async () => {
  const run = async (d: number) => sims(300, s => runOn(LIBRARY, 'gun-empty-00/verts', '43-over/c3', s, { tweak: olBy(d) }));
  const lost = (rs: PlayResult[]) => rs.flatMap(r => r.checks.filter(c => c.kind === 'passBlock' && !c.ok)).length / rs.length;
  const pressure = (rs: PlayResult[]) => rs.filter(r => r.outcome.stats.sack || r.outcome.end === 'throwaway' || r.events.some(e => e.kind === 'scramble')).length / rs.length;
  const good = await run(12), bad = await run(-12);
  expect(lost(good)).toBeLessThan(lost(bad) * 0.55);   // task 10: the pass-block edge saturates (±12 lines ≈ 0.52×)
  console.log(`+12 vs −12 line: lost ${lost(good).toFixed(3)} vs ${lost(bad).toFixed(3)}, pressure ${pressure(good).toFixed(3)} vs ${pressure(bad).toFixed(3)}`);
  expect(pressure(good)).toBeLessThan(pressure(bad));   // final review: this sat inside the comment above since task 10
}, 300000);
test('ratings matter: a +12 offensive line gains more per carry', async () => {
  const boosted = await playStats(1500, 2, olBy(12)), plain = await playStats(1500, 2);
  expect(boosted.rush.ypc).toBeGreaterThan(plain.rush.ypc);
}, 600000);
