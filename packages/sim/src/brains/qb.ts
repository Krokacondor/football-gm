import type { Rng } from '@fgm/core';
import type { Actor } from '../actors.js';
import { ballSpeed, launch, throwScatter } from '../ball.js';
import { clamp } from '../checks.js';
import { blockOn, type Brain, type World } from '../engine.js';
import { effective, type RatingCtx, type Wind } from '../ratings.js';
import type { CoverAssignment } from '../rules/coverage.js';
import { go } from './common.js';

type Pt = { x: number; y: number };
export interface ThrowEval { target: string; x: number; y: number; flight: number; open: number }
const SETTLE = new Set(['curl', 'checkdown', 'comeback', 'angle']);
const QUICK_READY = new Set(['go', 'seam', 'flat', 'drag', 'checkdown', 'angle', 'wheel']);

export const readDuration = (qb: Actor, ctx: RatingCtx) => clamp(0.62 - 0.003 * effective(qb, 'fieldVision', ctx), 0.25, 0.6);
export const releaseDelay = (qb: Actor, ctx: RatingCtx) => clamp(0.4 - 0.003 * effective(qb, 'throwRelease', ctx), 0.08, 0.35);

/** Where to throw to hit the receiver in stride, and how open that spot really is (physical arrival model). */
export function evaluateThrow(w: World, qb: Actor, r: Actor): ThrowEval {
  const path = (w.shared.paths as Record<string, Pt[]> | undefined)?.[r.id] ?? [{ x: r.x, y: r.y }];
  const route = w.play?.routes?.[r.slot]?.route ?? 'go';
  const spd = ballSpeed(qb, { tags: w.tags });
  let T = Math.hypot(r.x - qb.x, r.y - qb.y) / spd, x = r.x, y = r.y;
  for (let it = 0; it < 3; it++) {
    const settled = SETTLE.has(route) && (r.mem.wi as number ?? 0) >= path.length - 1;
    let px = r.x, py = r.y, wi = r.mem.wi as number ?? 0;
    let left = (settled ? Math.max(Math.hypot(r.vx, r.vy) * 0.6, 0.5) : Math.min(r.lim.vmax, Math.hypot(r.vx, r.vy) + r.lim.amax * T * 0.4) * 0.95) * T;
    while (left > 0 && path[wi]) {
      const L = Math.hypot(path[wi].x - px, path[wi].y - py);
      if (L > left) { px += ((path[wi].x - px) / L) * left; py += ((path[wi].y - py) / L) * left; left = 0; } else { px = path[wi].x; py = path[wi].y; left -= L; wi++; }
    }
    x = px; y = py; T = Math.hypot(x - qb.x, y - qb.y) / spd;
  }
  const cover = (w.shared.cover ?? {}) as Record<string, CoverAssignment>;
  let sep = 9, lane = 9; const L = Math.hypot(x - qb.x, y - qb.y) || 1;
  for (const d of w.actors) {
    if (d.side !== 'D' || cover[d.slot]?.kind === 'rush') continue;
    const d0 = Math.hypot(d.x - x, d.y - y) || 0.01, v0 = (d.vx * (x - d.x) + d.vy * (y - d.y)) / d0, vm = d.lim.vmax, react = d.mem.react as number ?? 0.25;
    const reach = v0 * react + vm * Math.max(0, T - react) - ((vm - v0) * (vm - v0)) / (2 * d.lim.amax);
    sep = Math.min(sep, d0 - Math.max(0, reach));
    const dx = d.x + d.vx * T * 0.4, dy = d.y + d.vy * T * 0.4, u = ((dx - qb.x) * (x - qb.x) + (dy - qb.y) * (y - qb.y)) / (L * L);
    if (u > 0.15 && u < 0.9) lane = Math.min(lane, Math.hypot(qb.x + (x - qb.x) * u - dx, qb.y + (y - qb.y) * u - dy) + (L > 24 ? u * (1 - u) * 7 : 0));
  }
  return { target: r.id, x, y, flight: T, open: Math.min(sep, lane + 0.5) };
}

/** `mul`: how much the pre-snap read sharpened (< 1) or clouded (> 1) his eyes. */
/** How far off (yd, before field vision) a QB's read of a receiver's openness can be (plan E: was 2.1). */
export const READ_NOISE = 3.0;
export const perceivedOpen = (rng: Rng, e: ThrowEval, qb: Actor, ctx: RatingCtx, mul = 1) => e.open + rng.normal(0, READ_NOISE * (1 - effective(qb, 'fieldVision', ctx) / 110) * mul);

/** Widest running lane ahead of the quarterback. */
export function laneAhead(w: World, qb: Actor): { a: number; c: number } {
  let best = { a: 0, c: -99 };
  for (let a = -1.1; a <= 1.1001; a += 0.11) {
    let c = 9;
    for (const d of w.actors) {
      if (d.side !== 'D') continue;
      const engaged = blockOn(w, d) !== undefined;
      for (let s = 1.5; s <= 8; s += 0.8) {
        const x = qb.x + Math.cos(a) * s, y = qb.y + Math.sin(a) * s, T = s / 7;
        c = Math.min(c, Math.hypot(d.x - x, d.y - y) - (engaged ? 0.2 : T * (d.x > 6 ? 1.8 : 3)));
      }
    }
    c -= Math.abs(a) * 0.5;
    if (c > best.c) best = { a, c };
  }
  return best;
}

function tryLane(w: World, qb: Actor, why: string): boolean {
  const l = laneAhead(w, qb), need = 1.75 - (effective(qb, 'speed', { tags: w.tags }) - 70) * 0.03, ok = l.c > need;
  w.log.add({ kind: 'runLane', actors: [qb.id], inputs: { lane: Math.round(l.c * 10) / 10, need: Math.round(need * 10) / 10 }, ok, outcome: ok ? `takes off (${why})` : 'no lane, stays in the pocket' });
  if (ok) { w.scramble = true; w.carrier = qb; qb.mem.since = w.t; qb.mem.head = l.a; w.events.push({ t: w.t, kind: 'scramble', actor: qb.id }); }
  return ok;
}

/** Pressured throwaway (plan E): with a rusher this close and the read covered, the QB may get rid of the ball rather than take the sack. */
export const PRESSURE_AWAY_HEAT = 2.0;
/** Depth past the line (yd) at which a receiver is a hot target once the QB feels the rush. */
export const HOT_DEPTH = 1.5;
export const pressureAwayChance = (qb: Actor, ctx: RatingCtx) => clamp(0.02 + 0.003 * effective(qb, 'awareness', ctx), 0.04, 0.4);
/** Throw it away legally: out of bounds from outside the tackle box, otherwise at the feet of the nearest eligible receiver (no grounding). */
function throwAway(w: World, qb: Actor, why: string): void {
  w.log.add({ kind: 'decision', actors: [qb.id], inputs: {}, ok: true, outcome: `throws it away (${why})` });
  if (Math.abs(qb.y - w.losY) > 3.6) { launch(w, qb, 8, (qb.y >= w.losY ? 1 : -1) * 30, 1.1, null); return; }
  const rs = w.actors.filter(a => a.side === 'O' && w.play?.routes?.[a.slot]).sort((a, b) => Math.hypot(a.x - qb.x, a.y - qb.y) - Math.hypot(b.x - qb.x, b.y - qb.y));
  const r = rs[0];
  if (!r) { launch(w, qb, 8, (qb.y >= w.losY ? 1 : -1) * 30, 1.1, null); return; }
  launch(w, qb, r.x - 1.5, r.y, 0.45 + Math.hypot(r.x - qb.x, r.y - qb.y) / 25, null);
}

export function throwTo(w: World, qb: Actor, e: ThrowEval, hurried: number, ctx: RatingCtx): void {
  const target = w.byId.get(e.target)!, dist = Math.hypot(e.x - qb.x, e.y - qb.y);
  const s = throwScatter(w.rng, qb, dist, hurried, ctx.tags, qb.mem.boot === 1, w.shared.wind as Wind | undefined), off = Math.hypot(s.dx, s.dy);
  w.log.add({ kind: 'throw', actors: [qb.id, target.id], inputs: { distance: Math.round(dist), hurried: Math.round(hurried * 10) / 10 }, ok: off < 1.1,
    outcome: off < 0.5 ? 'on the money' : off < 1.1 ? 'catchable' : `off target by ${off.toFixed(1)} yd` });
  launch(w, qb, e.x + s.dx, e.y + s.dy, e.flight, target);
  w.shared.target = target.id;
}

/** How open (yd) a receiver must look before the QB lets it go, before depth, laps and pressure (plan E). */
/** Under a felt rush the QB goes to his checkdown: the progression index of the back if he is still ahead in this lap (plan E). */
export function checkdownIndex(reads: readonly string[], readI: number): number | undefined {
  const n = reads.length; if (!n) return undefined;
  const at = readI % n, i = reads.findIndex(s => s === 'RB' || s === 'FB');
  return i > at ? readI - at + i : undefined;
}
/** Seconds after the snap of the QB's first look, by drop (plan E: NFL time to throw ≈ 2.8 s). */
export const FIRST_READ = { quick: 1.1, gun: 2.0, three: 1.3, five: 2.0 };
export const THROW_NEED_BASE = 1.2, THROW_NEED_DEPTH = -0.03;
export const qbPass: Brain = (qb, w) => {
  if (w.ball.mode === 'snap') return;
  if (qb.mem.wrap !== undefined) { qb.mem.pendingTarget = undefined; return; }   // being sacked: no more decisions
  if (w.ball.mode === 'air' || w.ball.holder !== qb || w.dead) { go(qb, w, qb.x, qb.y, { k: 0.5 }); return; }
  const play = w.play!, gun = (w.shared.snapTime as number) > 0.3;
  const setX = gun ? -7.2 : play.dropSteps === 3 ? -4.6 : -7.2;
  const m = qb.mem;
  const quick = play.tags.includes('quick');
  const pa = play.playAction, fakeT = pa ? (gun ? 0.55 : 0.7) : 0, fs = (w.shared.fakeSign as number) ?? 1;
  if (m.nextRead === undefined) { m.nextRead = (quick ? FIRST_READ.quick : gun ? FIRST_READ.gun : play.dropSteps === 3 ? FIRST_READ.three : FIRST_READ.five) + fakeT + ((w.shared.readMul as number ?? 1) - 1) * 0.5; m.readI = 0; m.felt = 0; m.lastLane = 0; m.waits = 0; m.fakeSign = fs; }
  // Play-action: ride the fake with the back, then set (or roll away from the fake on a boot; reads start once outside the box).
  if (pa && w.t < fakeT) { go(qb, w, gun ? qb.x : -3.2, w.losY + fs * (gun ? 0.3 : 0.5), { k: 0.6 }); return; }
  if (pa?.boot && !m.pendingTarget) {
    m.boot = 1;
    go(qb, w, -5.5, w.losY - fs * 9, { arrive: false, k: 1 });
    if (Math.abs(qb.y - w.losY) < 5) { m.nextRead = Math.max(m.nextRead as number, w.t + 0.05); return; }
  }
  // Pocket: settle at the set point, then slide away from heat.
  let px = 0, py = 0, heat = 9, hot: Actor | undefined;
  for (const d of w.actors) {
    if (d.side !== 'D') continue;
    const L = Math.hypot(d.x - qb.x, d.y - qb.y), free = d.mem.free || !w.blocks.some(b => b.target === d.slot && !b.done && b.kind === 'pass');
    const rushing = (w.shared.cover as Record<string, CoverAssignment>)?.[d.slot]?.kind === 'rush';
    if (!rushing) continue;
    if (L < 4.5) { const f = free ? 1 : 0.35; px += ((qb.x - d.x) / L) * f * (4.5 - L); py += ((qb.y - d.y) / L) * f * (4.5 - L); }
    if (L < heat && (free || L < 1.9)) { heat = L; hot = d; }
  }
  let sx = setX, sy = w.losY, k = 0.55;
  if (w.t > 1.1 && (px !== 0 || py !== 0)) { sx = clamp(qb.x + px * 0.5 + (Math.abs(py) > 0.4 ? 0.7 : 0), -10, -3.6); sy = clamp(qb.y + py * 0.8, w.losY - 8, w.losY + 8); k = m.felt ? 0.75 : 0.4; }
  else if (w.t > 1.1) { sx = qb.x; sy = qb.y; }
  if (!pa?.boot) go(qb, w, sx, sy, { k });
  const ctx: RatingCtx = { tags: heat < 4 ? [...w.tags, 'underPressure'] : w.tags };
  // Winding up: the ball comes out after the release delay.
  if (m.pendingTarget) {
    if (w.t >= (m.releaseAt as number)) { const e = evaluateThrow(w, qb, w.byId.get(m.pendingTarget as string)!); m.pendingTarget = undefined; throwTo(w, qb, e, m.hurried as number, ctx); }
    return;
  }
  if (hot && heat < 4 && !m[`felt_${hot.slot}`] && !(pa?.boot && heat > 1.6)) {
    m[`felt_${hot.slot}`] = true;
    const p = clamp(0.35 + 0.006 * effective(qb, 'pocketPresence', ctx) - (hot.x < qb.x ? 0.25 : 0), 0.1, 0.97), ok = w.rng.chance(p);
    w.log.add({ kind: 'pressureFeel', actors: [qb.id, hot.id], inputs: { distance: Math.round(heat * 10) / 10 }, chance: p, ok, outcome: ok ? 'feels the rush coming' : 'does not see it' });
    if (ok) { m.felt = 1; const ci = checkdownIndex(play.reads ?? [], m.readI as number); if (ci !== undefined) m.readI = ci; m.nextRead = Math.min(m.nextRead as number, w.t + 0.1); if (tryLane(w, qb, 'escaping pressure')) return; }
  }
  const reads = play.reads ?? [];
  if (w.t < (m.nextRead as number) || reads.length === 0) return;
  const readI = m.readI as number, lap = Math.floor(readI / reads.length), r = w.byId.get(`O:${reads[readI % reads.length]}`)!;
  const route = play.routes?.[r.slot]?.route ?? 'go';
  // Hot throw (plan E): with the rush felt, a receiver already past the line is a target before he finishes his break.
  const ready = (r.mem.broke === true || (QUICK_READY.has(route) && (r.mem.wi as number ?? 0) >= 1) || (!!m.felt && r.x > HOT_DEPTH)) && r.x > -2;
  if (!ready && (m.waits as number) < (readI === 0 ? 5 : 3) && !m.felt) { m.waits = (m.waits as number) + 1; m.nextRead = w.t + 0.2; return; }
  m.waits = 0;
  const e = evaluateThrow(w, qb, r), see = perceivedOpen(w.rng, e, qb, ctx, w.shared.noiseMul as number ?? 1), dist = Math.hypot(e.x - qb.x, e.y - qb.y);
  const need = THROW_NEED_BASE + Math.max(0, e.x - 8) * THROW_NEED_DEPTH - lap * 0.3 - (m.felt ? 0.7 : 0) - (heat < 2.5 ? 0.4 : 0);
  const ok = ready && see > need && dist <= 48;
  w.log.add({ kind: 'read', actors: [qb.id, r.id], inputs: { seen: Math.round(Math.max(0, see) * 10) / 10, actual: Math.round(Math.max(0, e.open) * 10) / 10, need: Math.round(need * 10) / 10 },
    ok, outcome: !ready ? `${r.slot} not ready, moves on` : ok ? `sees ${r.slot} open, throws` : `${r.slot} covered, moves on` });
  if (ok) { m.pendingTarget = r.id; m.releaseAt = w.t + releaseDelay(qb, ctx); m.hurried = heat < 2.5 ? 1.7 : m.felt ? 1.25 : 1; return; }
  m.readI = readI + 1; m.nextRead = w.t + readDuration(qb, ctx) * (m.felt ? 0.7 : 1) * (w.shared.readMul as number ?? 1);
  if (m.felt && heat < PRESSURE_AWAY_HEAT && !m.awayTried) {
    m.awayTried = 1; const p = pressureAwayChance(qb, ctx), ok = w.rng.chance(p);
    w.log.add({ kind: 'decision', actors: [qb.id], inputs: { heat: Math.round(heat * 10) / 10 }, chance: p, ok, outcome: ok ? 'gets rid of it under pressure' : 'holds on under pressure' });
    if (ok) { throwAway(w, qb, 'pressure'); return; }
  }
  if ((m.readI as number) >= 3 && w.t - (m.lastLane as number) > 0.4) { m.lastLane = w.t; if (tryLane(w, qb, 'reads covered')) return; }
  if ((m.felt && heat < 2.2 && lap >= 1 && Math.abs(qb.y - w.losY) > 3.6) || w.t > 5.2) throwAway(w, qb, 'nothing open');
};
