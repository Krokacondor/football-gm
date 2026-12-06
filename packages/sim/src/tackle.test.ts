import { expect, test } from 'vitest';
import { LIBRARY } from './playbook/library/index.js';
import type { Team } from '@fgm/people';
import type { PlayResult } from './play.js';
import { actorWith, range, runOn, sims } from './testkit.js';
import { breakChance, tackleChance, wrapPhysics } from './contact.js';

/** Every tackle (an offensive carrier brought down) with the carrier's motion after the wrap, read from the frames. */
interface Tackle { r: PlayResult; wrapX: number; maxX: number; endX: number; headOn: number; vBefore: number; vHit: number; vPush: number }
function tackles(rs: PlayResult[]): Tackle[] {
  const out: Tackle[] = [];
  for (const r of rs) {
    if (r.outcome.end !== 'tackle' || r.outcome.possessionChange) continue;
    const t = r.checks.filter(c => c.kind === 'tackle' && c.outcome === 'brings the carrier down').at(-1) as (PlayResult['checks'][number] & { t: number }) | undefined;
    if (!t) continue;
    const ci = r.actors.findIndex(a => a.id === t.actors[1]), di = r.actors.findIndex(a => a.id === t.actors[0]);
    const fi = r.frames.findIndex(f => f.t >= t.t);
    if (fi < 2) continue;
    const f = r.frames[fi], g = r.frames[fi - 1], h = r.frames[fi - 2], dt = g.t - h.t, after = r.frames.slice(fi).filter(q => q.t <= r.deadAt);
    // The tackler's speed along the carrier's direction just before the wrap (after it he rides the carrier): negative = head-on.
    const headOn = (g.pos[2 * di] - h.pos[2 * di]) / dt;
    // The carrier's speed just before the wrap, over the first 0.1 s after it, and his fastest pace from 0.2 s on (the pile push).
    const sp = (a: typeof f, b: typeof f) => Math.hypot(b.pos[2 * ci] - a.pos[2 * ci], b.pos[2 * ci + 1] - a.pos[2 * ci + 1]) / (b.t - a.t);
    const hit = after.find(q => q.t >= f.t + 0.1), late = after.filter(q => q.t >= t.t + 0.2);
    let vPush = 0; for (let k = 1; k < late.length; k++) vPush = Math.max(vPush, sp(late[k - 1], late[k]));
    out.push({ r, wrapX: f.pos[2 * ci], maxX: Math.max(...after.map(q => q.pos[2 * ci])), endX: after.at(-1)!.pos[2 * ci], headOn,
      vBefore: sp(h, g), vHit: hit ? sp(f, hit) : 0, vPush });
  }
  return out;
}
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];
const p90 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(0.9 * (a.length - 1))];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

let all: Tackle[] = [];
test('collect tackles on runs and passes', async () => {
  const rs = [
    ...await sims(300, s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s)),
    ...await sims(300, s => runOn(LIBRARY, 'sb-twins/dagger-2', '43-over/c3', s)),
  ];
  all = tackles(rs);
  expect(all.length).toBeGreaterThan(200);
}, 300000);

// User report: after the whistle the tackled runner kept drifting, so the viewer never showed where he went down.
test('a tackled runner stops dead at the whistle, so the replay shows where he went down', () => {
  const drift = all.map(k => {
    const id = k.r.checks.filter(c => c.kind === 'tackle' && c.outcome === 'brings the carrier down').at(-1)!.actors[1], ci = k.r.actors.findIndex(a => a.id === id), fs = k.r.frames.filter(f => f.t >= k.r.deadAt);
    return Math.hypot(fs.at(-1)!.pos[2 * ci] - fs[0].pos[2 * ci], fs.at(-1)!.pos[2 * ci + 1] - fs[0].pos[2 * ci + 1]);
  });
  expect(Math.max(...drift)).toBeLessThan(0.05);
});

// Plan E (user report): every tackled runner glided on at speed (~1.8 yd), even into a head-on hit — his momentum just faded.
// Now the hit is a collision, then he drives the pile at a jog: yards after contact come from leg drive, not coasting.
test('no glide: a head-on hit takes most of the runner’s speed at once, then he pushes the pile at a jog', () => {
  const headOn = all.filter(k => k.headOn < -1 && k.vBefore > 3);
  expect(headOn.length).toBeGreaterThan(20);
  expect(mean(headOn.map(k => k.vHit / k.vBefore))).toBeLessThan(0.5);
  expect(median(all.map(k => k.vPush))).toBeLessThan(3.5);
  expect(p90(all.map(k => k.maxX - k.wrapX))).toBeLessThan(2.5);
});

test('a head-on hit stops the runner shorter than a tackle from behind', () => {
  const gained = (k: Tackle) => k.maxX - k.wrapX;
  const headOn = all.filter(k => k.headOn < -1).map(gained), behind = all.filter(k => k.headOn > 1).map(gained);
  expect(headOn.length).toBeGreaterThan(20); expect(behind.length).toBeGreaterThan(20);
  expect(mean(headOn)).toBeLessThan(mean(behind) - 0.3);
});

// NFL Rule 3-12-1: forward progress is where the runner's advance ended, "irrespective of the runner being pushed or carried backward".
test('the ball is spotted at forward progress: a runner driven back keeps his furthest point', async () => {
  // Whole-yard spots, and one tick of motion (≤ 0.25 yd) can be recorded after the whistle check: within 0.75 yd of the furthest point.
  // Runs into a loaded box by a weak offense (power and balance 25) into big hitters (hit power 95) add the piles that drive a runner back (rare at real ratings since plan E task 8's tackle tuning).
  const weak = (t: Team): Team => ({ ...t, players: t.players.map(p => ({ ...p, ratings: { ...p.ratings, power: 25, balance: 25 } })) });
  const big = (t: Team): Team => ({ ...t, players: t.players.map(p => ({ ...p, ratings: { ...p.ratings, hitPower: 95 } })) });
  const box = tackles(await sims(1500, s => runOn(LIBRARY, 'gun-trips/iz', 'bear-46/c1', s, { tweak: weak, tweakDefense: big })));
  for (const k of [...all, ...box]) expect(Math.abs(k.r.outcome.yards - k.maxX)).toBeLessThanOrEqual(0.75);
  expect([...all, ...box].filter(k => k.maxX - k.endX > 0.3).length).toBeGreaterThan(3);
}, 300000);

test('forward progress also stops a safety: a runner stopped outside the end zone and driven in is not a safety', () => {
  const rs = range(200).map(s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s, { losX: 1 }));
  for (const r of rs.filter(x => x.outcome.end === 'tackle' && !x.outcome.possessionChange)) {
    const k = tackles([r])[0]; if (!k) continue;
    expect(!!r.outcome.safety).toBe(1 + k.maxX <= 0);
  }
}, 60000);

// User request (plan E): big, strong runners truck through hits, drag tacklers and break wraps; a pile of defenders stops them.
const backs = (v: number) => (t: Team): Team => ({ ...t, players: t.players.map(p => ['RB', 'FB', 'TE'].includes(p.position)
  ? { ...p, ratings: { ...p.ratings, power: v, balance: v } } : p) });
let strong: PlayResult[] = [], weak: PlayResult[] = [];
test('collect runs by a power back and a weak back', async () => {
  strong = await sims(400, s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s, { tweak: backs(95) }));
  weak = await sims(400, s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s, { tweak: backs(40) }));
  expect(strong.length).toBe(400);
}, 300000);

test('a power back breaks free of wraps far more often than a weak back', () => {
  const broke = (rs: PlayResult[]) => rs.flatMap(r => r.checks.filter(c => c.kind === 'breakTackle' && c.ok)).length;
  expect(broke(strong)).toBeGreaterThan(15);
  expect(broke(strong)).toBeGreaterThan(3 * broke(weak));
});

test('a power back drives the pile further after contact than a weak back', () => {
  const gain = (rs: PlayResult[]) => mean(tackles(rs).map(k => k.maxX - k.wrapX));
  expect(gain(strong)).toBeGreaterThan(gain(weak) + 0.3);
});

test('running through a hit costs speed; slipping a tackle does not', () => {
  const ratio = (outcome: string) => [...strong, ...weak].flatMap(r => r.checks.filter(c => c.kind === 'tackle' && c.outcome === outcome).map(c => {
    const ci = r.actors.findIndex(a => a.id === c.actors[1]), t = (c as typeof c & { t: number }).t, fi = r.frames.findIndex(f => f.t >= t);
    if (fi < 1 || fi + 4 >= r.frames.length) return NaN;
    const sp = (a: number, b: number) => Math.hypot(r.frames[b].pos[2 * ci] - r.frames[a].pos[2 * ci], r.frames[b].pos[2 * ci + 1] - r.frames[a].pos[2 * ci + 1]) / (r.frames[b].t - r.frames[a].t);
    const before = sp(fi - 1, fi); return before > 2 ? sp(fi + 1, fi + 4) / before : NaN;
  })).filter(Number.isFinite);
  const trucked = ratio('runs through the tackle'), slipped = ratio('missed tackle');
  expect(trucked.length).toBeGreaterThan(10); expect(slipped.length).toBeGreaterThan(10);
  expect(mean(trucked)).toBeLessThan(0.85); expect(mean(trucked)).toBeLessThan(mean(slipped) - 0.1);
});

test('a gang tackle stops the pile shorter than a lone tackler', () => {
  const ks = tackles([...strong, ...weak]), helpers = (k: Tackle) => Number(k.r.checks.filter(c => c.kind === 'tackle' && c.outcome === 'brings the carrier down').at(-1)!.inputs.helpers ?? 0);
  const alone = ks.filter(k => helpers(k) === 0).map(k => k.maxX - k.wrapX), gang = ks.filter(k => helpers(k) >= 2).map(k => k.maxX - k.wrapX);
  expect(alone.length).toBeGreaterThan(20); expect(gang.length).toBeGreaterThan(20);
  expect(mean(gang)).toBeLessThan(mean(alone) - 0.2);
});

// Regression (plan E): a QB slide sets the wrap with no tackler; the pile code must leave it alone (it turned every position NaN).
// NFL 7-2-1(d)(2): a sliding runner is down where the slide begins.
test('every play over the full library ends with a finite spot; a sliding quarterback is spotted where he began to slide', async () => {
  let slides = 0;
  const rs = await sims(1500, s => runOn(LIBRARY, LIBRARY.offense[s % LIBRARY.offense.length].id, LIBRARY.defense[(s * 7) % LIBRARY.defense.length].id, s));
  for (const r of rs) {
    expect(Number.isFinite(r.outcome.yards) && Number.isFinite(r.outcome.spotX)).toBe(true);
    const slide = r.events.find(e => e.kind === 'slide'); if (!slide) continue;
    slides++;
    const qi = r.actors.findIndex(a => a.id === 'O:QB'), f = r.frames.find(q => q.t >= slide.t)!;
    // Whole-yard spot (≤ 0.5) plus the one tick he moves before the frame is recorded (≤ 0.35 yd at full speed).
    expect(Math.abs(r.outcome.yards - f.pos[2 * qi])).toBeLessThanOrEqual(0.9);
  }
  expect(slides).toBeGreaterThan(0);
}, 300000);

// Plan E task 10: a back with 99 elusiveness / acceleration / power averaged 9.6 yd a carry and was stuffed 3% of the time (NFL's best
// ~5.5–6, ~15%): below the tackle ceiling (an engaged or lunging tackler) the rating edge was linear without end. It now saturates.
test('the rating edge in a tackle saturates: 99 against a 60 tackler is little better than 85', () => {
  const t = actorWith({ tackling: 60 }, [], { side: 'D' }), ctx = { tags: [] };
  const vs = (elu: number) => tackleChance(t, actorWith({ elusiveness: elu }, [], { pos: 'RB' }), 0, 4, true, 1, false, ctx);
  expect(vs(85) - vs(99)).toBeLessThan(0.05);
  expect(vs(60)).toBeGreaterThan(vs(65));   // still monotone: a better runner is never easier to tackle
});
test('breaking a wrap saturates the same way', () => {
  const t = actorWith({ tackling: 60 }, [], { side: 'D' }), ctx = { tags: [] };
  const vs = (r: number) => breakChance(actorWith({ power: r, balance: r }, [], { pos: 'RB' }), t, 0, ctx);
  expect(vs(99) - vs(85)).toBeLessThan(0.04);
  expect(vs(65) - vs(60)).toBeGreaterThan(0.027);
});
test('a stronger back drives a wrap further, but the edge saturates: 99 power is little more than 85', () => {
  const t = actorWith({ hitPower: 60 }, [], { side: 'D' }), ctx = { tags: [] }, decay = (pow: number) => wrapPhysics(actorWith({ power: pow }, [], { pos: 'RB' }), t, ctx).decay;
  expect(decay(70)).toBeLessThan(decay(60));
  expect(decay(85) - decay(99)).toBeLessThan(0.12);
});
