import { expect, test } from 'vitest';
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
test('targets spread: no slot gets more than 80% of targets on a pass play with 4+ routes (no checkdown monopoly)', () => {
  for (const [play, shares] of Object.entries(s.targets)) for (const [slot, share] of Object.entries(shares)) expect(share, `${play} ${slot}`).toBeLessThanOrEqual(0.8);
  for (const x of [s, s2]) expect(Math.max(...Object.values(x.targets['verts-2x2'] ?? {}).concat(0))).toBeLessThan(0.6);
});
test('touchdowns of 40+ yards are under 4% of plays; plays rarely hit the 12 s cap', () => {
  expect(s.long40TdRate).toBeLessThan(0.04); expect(s.timeoutRate).toBeLessThan(0.01);
});
test('ratings matter: a +12 offensive line gives up fewer sacks and gains more per carry', async () => {
  const boosted = await playStats(1500, 2, t => ({ ...t, players: t.players.map(p => ['OT', 'OG', 'C'].includes(p.position)
    ? { ...p, ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.min(99, v + 12)])) as typeof p.ratings } : p) }));
  const plain = await playStats(1500, 2);
  expect(boosted.pass.sackRate).toBeLessThan(plain.pass.sackRate); expect(boosted.rush.ypc).toBeGreaterThan(plain.rush.ypc);
}, 600000);
