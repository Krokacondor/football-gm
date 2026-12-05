import { beforeAll, expect, test } from 'vitest';
import { runOn, sims } from './testkit.js';
import { LIBRARY } from './playbook/library/index.js';
import type { PlayResult } from './play.js';

// User request (plan E task 8): pocket movement. Before it the QB threw from outside the tackle box on 0.1% of passes (NFL ≈ 10–15%),
// never climbed the pocket (0% of late in-box throws from 1.2+ yd further up than his set), and his only way out was a dead sprint —
// so few dropbacks became scrambles (1.8%) and many that did were sacks.
let rs: PlayResult[] = [];
const qbAt = (r: PlayResult, t: number) => { const qi = r.actors.findIndex(a => a.id === 'O:QB'), f = r.frames.find(q => q.t >= t) ?? r.frames.at(-1)!; return { x: f.pos[2 * qi], y: f.pos[2 * qi + 1] }; };
beforeAll(async () => {
  const plays = LIBRARY.offense.filter(p => p.kind === 'pass' && !p.screen && p.family !== 'screen' && !p.playAction?.boot), defs = LIBRARY.defense.filter(d => (d.fits ?? []).includes('base' as never));
  rs = await sims(2000, k => runOn(LIBRARY, plays[k % plays.length].id, defs[(k * 7) % defs.length].id, k));
}, 300000);

test('on a long-developing dropback the quarterback climbs the pocket', () => {
  const late = rs.flatMap(r => { const th = r.events.find(e => e.kind === 'throw'); if (!th || th.t < 3) return [];
    const set = qbAt(r, 1.2), at = qbAt(r, th.t); return set.x < -6.5 && Math.abs(at.y) <= 4 ? [at.x - set.x] : []; });
  expect(late.length).toBeGreaterThan(50);
  expect(late.filter(d => d >= 1.2).length / late.length).toBeGreaterThan(0.3);
});
test('pressured, the quarterback escapes the pocket and throws on the move', () => {
  const throws = rs.flatMap(r => { const th = r.events.find(e => e.kind === 'throw'); return th ? [qbAt(r, th.t)] : []; });
  const outside = throws.filter(p => Math.abs(p.y) > 4).length / throws.length;
  expect(outside).toBeGreaterThan(0.05); expect(outside).toBeLessThan(0.25);
});
test('pocket movement turns would-be sacks into scrambles', () => {
  const scr = rs.filter(r => r.events.some(e => e.kind === 'scramble') && r.outcome.end !== 'sack').length / rs.length;
  const sacks = rs.filter(r => r.outcome.end === 'sack').length / rs.length;
  expect(scr).toBeGreaterThan(0.035); expect(sacks).toBeLessThan(0.05);
});

// Task 8: the back is the outlet. Before, the QB reached the back's read and found him "not ready" 56% of the time (still 2+ yd behind the
// line on his checkdown or swing), so he skipped the throw NFL quarterbacks make most (RB target share 13.8%, NFL 14�22%).
test('when the quarterback gets to his back, the back is usually ready for the ball', () => {
  const rb = rs.flatMap(r => r.checks.filter(c => c.kind === 'read' && (c.actors?.[1] === 'O:RB' || c.actors?.[1] === 'O:FB')));
  expect(rb.length).toBeGreaterThan(100);
  expect(rb.filter(c => String(c.outcome).includes('not ready')).length / rb.length).toBeLessThan(0.3);
});
