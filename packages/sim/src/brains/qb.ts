import type { Rng } from '@fgm/core';
import type { Actor } from '../actors.js';
import { ballSpeed, launch, throwScatter } from '../ball.js';
import { clamp } from '../checks.js';
import { HALF_WIDTH } from '../constants.js';
import { blockOn, type Brain, type World } from '../engine.js';
import { effective, type RatingCtx, type Wind } from '../ratings.js';
import type { CoverAssignment } from '../rules/coverage.js';
import { go } from './common.js';
import type { RouteName } from '../playbook/routes.js';
import { routeThreat } from '../playbook/situations.js';

type Pt = { x: number; y: number };
export interface ThrowEval { target: string; x: number; y: number; flight: number; open: number }
const SETTLE = new Set(['curl', 'checkdown', 'comeback', 'angle']);
const QUICK_READY = new Set(['go', 'seam', 'flat', 'drag', 'checkdown', 'angle', 'wheel']);

/** How far he can throw it in the air, yards (user report: nobody ever threw it really far — a flat 48 cap). Arm 50: 52.5; arm 95: 64. */
export const MAX_THROW_BASE = 40, MAX_THROW_ARM = 0.25;
export const maxThrow = (qb: Actor, ctx: RatingCtx = { tags: [] }) => MAX_THROW_BASE + MAX_THROW_ARM * effective(qb, 'armStrength', ctx);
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

/**
 * Widest running lane ahead of the quarterback, checked all the way past the line (plan E task 8: checked only 8 yd from a QB 7 yd deep,
 * with rushers credited half their closing speed, the lanes were illusions and scrambles lost 3 yd on average). An engaged rusher can
 * still shed and close (LANE_ENGAGED yd); a free one covers LANE_REACH yd per second of the QB's run (LANE_REACH_DEEP if he is deep).
 */
export const LANE_ENGAGED = 1.0, LANE_REACH = 4.5, LANE_REACH_DEEP = 2.5, LANE_PAST = 3;
export function laneAhead(w: World, qb: Actor): { a: number; c: number } {
  let best = { a: 0, c: -99 };
  const far = Math.max(8, -qb.x + LANE_PAST);
  for (let a = -1.1; a <= 1.1001; a += 0.11) {
    let c = 9;
    for (const d of w.actors) {
      if (d.side !== 'D') continue;
      const engaged = blockOn(w, d) !== undefined;
      for (let s = 1.5; s <= far; s += 0.8) {
        const x = qb.x + Math.cos(a) * s, y = qb.y + Math.sin(a) * s, T = s / 7;
        c = Math.min(c, Math.hypot(d.x - x, d.y - y) - (engaged ? LANE_ENGAGED : T * (d.x > 6 ? LANE_REACH_DEEP : LANE_REACH)));
      }
    }
    c -= Math.abs(a) * 0.5;
    if (c > best.c) best = { a, c };
  }
  return best;
}

function tryLane(w: World, qb: Actor, why: string, easier = 0): boolean {
  const l = laneAhead(w, qb), need = 1.65 - easier - (effective(qb, 'speed', { tags: w.tags }) - 70) * 0.03, ok = l.c > need;
  w.log.add({ kind: 'runLane', actors: [qb.id], inputs: { lane: Math.round(l.c * 10) / 10, need: Math.round(need * 10) / 10 }, ok, outcome: ok ? `takes off (${why})` : 'no lane, stays in the pocket' });
  if (ok) { w.scramble = true; w.carrier = qb; qb.mem.since = w.t; qb.mem.head = l.a; w.events.push({ t: w.t, kind: 'scramble', actor: qb.id }); }
  return ok;
}

/** Pressured throwaway (plan E): with a rusher this close and the read covered, the QB may get rid of the ball rather than take the sack. */
export const PRESSURE_AWAY_HEAT = 2.0;
/**
 * Pocket movement (user request, plan E task 8). Climb: when the edge rush is level with or behind him and nothing is in front, the QB
 * steps up, to CLIMB_TO at most. Escape: the pocket collapsing (an engaged rusher within COLLAPSE yd) or a free rusher seen early
 * (SEEN_FREE yd out, closing) may send him out of the pocket, to the side with room, toward
 * ESCAPE_WIDTH yd off the ball, with a chance set by agility and pocket presence; once outside the box a lane needs OUTSIDE_LANE less room.
 */
export const CLIMB_TO = -4.6, COLLAPSE = 2.0, SEEN_FREE = [3.5, 7] as const, ESCAPE_WIDTH = 9, ESCAPE_BASE = 0.42, ESCAPE_SLOPE = 0.006, OUTSIDE_LANE = 0.9, ESCAPE_EYES = 2.5;
export const escapeChance = (qb: Actor, ctx: RatingCtx) => clamp(ESCAPE_BASE + ESCAPE_SLOPE * (0.6 * effective(qb, 'agility', ctx) + 0.4 * effective(qb, 'pocketPresence', ctx) - 60), 0.1, 0.8);
/** What makes him leave: an engaged rusher collapsing the pocket, or a free rusher seen early, still SEEN_FREE yd out and closing. */
function escapeCue(w: World, qb: Actor): Actor | undefined {
  for (const d of w.actors) {
    if (d.side !== 'D' || (w.shared.cover as Record<string, CoverAssignment>)?.[d.slot]?.kind !== 'rush') continue;
    const L = Math.hypot(d.x - qb.x, d.y - qb.y), closing = ((qb.x - d.x) * d.vx + (qb.y - d.y) * d.vy) / (L || 1);
    if (blockOn(w, d) ? L < COLLAPSE : L > SEEN_FREE[0] && L < SEEN_FREE[1] && closing > 2) return d;
  }
  return undefined;
}
/** The side with room to roll to: clearance at a point 4 yd to that side (an engaged defender counts 1 yd further away). 0 = neither side. */
export const ESCAPE_ROOM = 3.2;
function escapeSide(w: World, qb: Actor): 1 | -1 | 0 {
  const room = (s: number) => Math.min(9, ...w.actors.filter(d => d.side === 'D').map(d => Math.hypot(d.x - (qb.x + 0.5), d.y - (qb.y + s * 4)) + (blockOn(w, d) ? 1 : 0)));
  const l = room(1), r = room(-1), best = Math.max(l, r);
  return best < ESCAPE_ROOM ? 0 : l >= r ? 1 : -1;
}
/** Room to climb: a rusher within 4.5 yd beside or behind him, nobody unblocked within 2.5 yd of the spot 1.5 yd ahead, nobody at all within 1.3 yd of it. */
function climbRoom(w: World, qb: Actor): boolean {
  if (qb.x >= CLIMB_TO) return false;
  const ax = qb.x + 1.5, ay = qb.y;
  let edge = false;
  for (const d of w.actors) {
    if (d.side !== 'D') continue;
    const toSpot = Math.hypot(d.x - ax, d.y - ay);
    if (toSpot < 1.3 || (toSpot < 2.5 && !blockOn(w, d))) return false;
    if (Math.hypot(d.x - qb.x, d.y - qb.y) < 4.5 && d.x < qb.x + 1.5 && Math.abs(d.y - qb.y) > 1.5) edge = true;
  }
  return edge;
}
/** Depth past the line (yd) at which a receiver is a hot target once the QB feels the rush. */
export const HOT_DEPTH = 1.5;
export const pressureAwayChance = (qb: Actor, ctx: RatingCtx) => clamp(0.02 + 0.003 * effective(qb, 'awareness', ctx), 0.04, 0.4);
/**
 * Throw it away legally (NFL 8-2-1): from outside the tackle box, out of bounds past the line; from the pocket, near an eligible receiver
 * downfield — out of bounds past the man nearest a sideline, or high over his head when he is inside. Never into the backfield
 * (user report: lobbed at the feet of the nearest man, usually the back beside the QB, it looked like a dumped incompletion).
 */
function throwAway(w: World, qb: Actor, why: string): void {
  w.log.add({ kind: 'decision', actors: [qb.id], inputs: {}, ok: true, outcome: `throws it away (${why})` });
  const toSide = (y: number) => (y >= w.losY ? 1 : -1);
  if (Math.abs(qb.y - w.losY) > 3.6) { launch(w, qb, 8, toSide(qb.y) * (HALF_WIDTH + 4), 1.1, null); return; }
  const downfield = w.actors.filter(a => a.side === 'O' && w.play?.routes?.[a.slot] && a.x > 1);
  const r = downfield.sort((a, b) => Math.abs(b.y) - Math.abs(a.y))[0];
  if (!r) { launch(w, qb, 8, toSide(qb.y) * (HALF_WIDTH + 4), 1.1, null); return; }
  const s = r.y >= 0 ? 1 : -1, wide = Math.abs(r.y) > HALF_WIDTH - 9;
  const tx = wide ? r.x + 2 : r.x + 7, ty = wide ? s * (HALF_WIDTH + 3) : r.y + s * 2;
  launch(w, qb, tx, ty, 0.5 + Math.hypot(tx - qb.x, ty - qb.y) / 22, null);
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
/** Third and fourth down: start the progression at the first read whose route gets past the line to gain (the sticks route); else at the top. */
export function sticksRead(play: { reads?: string[]; routes?: Record<string, { route: RouteName; depth?: number } | undefined> }, toGain: number | undefined): number {
  if (toGain === undefined) return 0;
  const i = (play.reads ?? []).findIndex(s => { const r = play.routes?.[s]; return !!r && routeThreat(r.route, r.depth) >= toGain; });
  return Math.max(0, i);
}
/** Seconds after the snap of the QB's first look, by drop (plan E: NFL time to throw ≈ 2.8 s). */
export const FIRST_READ = { quick: 1.1, gun: 2.0, three: 1.3, five: 2.0 };
export const THROW_NEED_BASE = 1.2, THROW_NEED_DEPTH = -0.04;
/** Third and fourth down, first time through the reads: a catch point short of the line to gain must be this much more open (plan E task 8). */
export const STICKS_NEED = 1.6;
/** A back underneath is the outlet: the QB takes him with less separation than a receiver at the same spot (plan E task 8). */
export const BACK_EASE = 0.1;
/** A back is ready this long after his release once he is within BACK_READY_X yd of the line (plan E task 8). */
export const BACK_RELEASE = 0.4, BACK_READY_X = -4;
const BACK_OUTLET = new Set(['checkdown', 'swing', 'flat', 'angle', 'arrow', 'sit']);
/**
 * How much the QB trusts a receiver (plan E task 10): his hands and route running, 70 = neutral. Each point above 70 lowers the
 * separation he needs by TRUST_SLOPE, so stars draw the targets (season leaders were 1,300-yd tight ends); backs keep BACK_EASE instead.
 */
export const TRUST_SLOPE = 0.045;
export const receiverTrust = (r: Actor): number => (r.base.hands + r.base.routeRelease + r.base.shortRoutes + r.base.deepRoutes) / 4;
export const throwNeed = (o: { x: number; lap: number; felt: boolean; heat: number; short: boolean; back: boolean; trust?: number }) =>
  THROW_NEED_BASE - TRUST_SLOPE * ((o.trust ?? 70) - 70) + Math.max(0, o.x - 8) * THROW_NEED_DEPTH - o.lap * 0.3 - (o.felt ? 0.7 : 0) - (o.heat < 2.5 ? 0.4 : 0) + (o.short ? STICKS_NEED : 0) - (o.back ? BACK_EASE : 0);
export const qbPass: Brain = (qb, w) => {
  if (w.ball.mode === 'snap') return;
  if (qb.mem.wrap !== undefined) { qb.mem.pendingTarget = undefined; return; }   // being sacked: no more decisions
  if (w.ball.mode === 'air' || w.ball.holder !== qb || w.dead) { go(qb, w, qb.x, qb.y, { k: 0.5 }); return; }
  const play = w.play!, gun = (w.shared.snapTime as number) > 0.3;
  const setX = gun ? -7.2 : play.dropSteps === 3 ? -4.6 : -7.2;
  const m = qb.mem;
  const quick = play.tags.includes('quick');
  const pa = play.playAction, fakeT = pa ? (gun ? 0.55 : 0.7) : 0, fs = (w.shared.fakeSign as number) ?? 1;
  if (m.nextRead === undefined) { m.nextRead = (quick ? FIRST_READ.quick : gun ? FIRST_READ.gun : play.dropSteps === 3 ? FIRST_READ.three : FIRST_READ.five) + fakeT + ((w.shared.readMul as number ?? 1) - 1) * 0.5; m.readI = sticksRead(play, w.shared.toGain as number | undefined); m.felt = 0; m.lastLane = 0; m.waits = 0; m.fakeSign = fs; }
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
  if (m.escape) {
    // Escaping (user request: pocket movement): roll out away from the rush, gaining a little ground, eyes still downfield.
    sx = clamp(qb.x + 0.8, -9, -2.5); sy = w.losY + (m.escape as number) * ESCAPE_WIDTH; k = 1;
  } else if (w.t > 1.1) {
    if (px !== 0 || py !== 0) { sx = clamp(qb.x + px * 0.5 + (Math.abs(py) > 0.4 ? 0.7 : 0), -10, -3.6); sy = clamp(qb.y + py * 0.8, w.losY - 8, w.losY + 8); k = m.felt ? 0.75 : 0.4; }
    else { sx = qb.x; sy = qb.y; }
    // Climbing: the edge rush is beside or behind him and the middle is clean — step up into the pocket.
    if (climbRoom(w, qb)) { sx = Math.min(Math.max(sx, qb.x + 1.5), CLIMB_TO); k = Math.max(k, 0.55); }
  }
  if (!pa?.boot) go(qb, w, sx, sy, { k });
  const ctx: RatingCtx = { tags: heat < 4 ? [...w.tags, 'underPressure'] : w.tags };
  // Winding up: the ball comes out after the release delay.
  if (m.pendingTarget) {
    if (w.t >= (m.releaseAt as number)) {
      const e = evaluateThrow(w, qb, w.byId.get(m.pendingTarget as string)!); m.pendingTarget = undefined;
      // On the move he may have drifted out of range while winding up: pull it down and keep reading.
      if (Math.hypot(e.x - qb.x, e.y - qb.y) > maxThrow(qb, ctx)) { m.readI = (m.readI as number) + 1; m.nextRead = w.t + 0.1; return; }
      throwTo(w, qb, e, m.hurried as number, ctx);
    }
    return;
  }
  if (hot && heat < 4 && !m[`felt_${hot.slot}`] && !(pa?.boot && heat > 1.6)) {
    m[`felt_${hot.slot}`] = true;
    const p = clamp(0.35 + 0.006 * effective(qb, 'pocketPresence', ctx) - (hot.x < qb.x ? 0.25 : 0), 0.1, 0.97), ok = w.rng.chance(p);
    w.log.add({ kind: 'pressureFeel', actors: [qb.id, hot.id], inputs: { distance: Math.round(heat * 10) / 10 }, chance: p, ok, outcome: ok ? 'feels the rush coming' : 'does not see it' });
    if (ok) { m.felt = 1; const ci = checkdownIndex(play.reads ?? [], m.readI as number); if (ci !== undefined) m.readI = ci; m.nextRead = Math.min(m.nextRead as number, w.t + 0.1); if (tryLane(w, qb, 'escaping pressure')) return; }
  }
  // Escaping the pocket: with the rush on him and no lane straight ahead, he may roll out away from it and keep the play alive.
  const cue = !m.escape && !m.escapeTried && !pa?.boot && w.t > 1.2 ? escapeCue(w, qb) : undefined;
  if (cue) {
    m.escapeTried = 1;
    const side = escapeSide(w, qb), p = side === 0 ? 0 : escapeChance(qb, ctx), ok = side !== 0 && w.rng.chance(p);
    w.log.add({ kind: 'decision', actors: [qb.id, cue.id], inputs: { heat: Math.round(Math.hypot(cue.x - qb.x, cue.y - qb.y) * 10) / 10 }, chance: p, ok, outcome: ok ? `escapes the pocket to the ${side > 0 ? 'left' : 'right'}` : side === 0 ? 'nowhere to go' : 'stays in the pocket' });
    if (ok) m.escape = side;
  }
  // Outside the tackle box the lanes are real: he looks to run as he rolls.
  if (m.escape && Math.abs(qb.y - w.losY) > 4 && w.t - (m.lastLane as number) > 0.25) { m.lastLane = w.t; if (tryLane(w, qb, 'on the move', OUTSIDE_LANE)) return; }
  const reads = play.reads ?? [];
  // Rolling out, he sets his eyes again once he clears the tackle box.
  if (m.escape && Math.abs(qb.y - w.losY) < ESCAPE_EYES) { m.nextRead = Math.max(m.nextRead as number, w.t + 0.1); return; }
  if (w.t < (m.nextRead as number) || reads.length === 0) return;
  const readI = m.readI as number, lap = Math.floor(readI / reads.length), r = w.byId.get(`O:${reads[readI % reads.length]}`)!;
  const route = play.routes?.[r.slot]?.route ?? 'go';
  // Hot throw (plan E): with the rush felt, a receiver already past the line is a target before he finishes his break.
  const back = r.slot === 'RB' || r.slot === 'FB', outlet = back && BACK_OUTLET.has(route);
  // The back is the outlet: once he is out of the backfield (released, within BACK_READY_X of the line) he is a throw, even short of the line.
  const ready = outlet ? w.t > (r.mem.startAt as number ?? 0) + BACK_RELEASE && r.x > BACK_READY_X
    : (r.mem.broke === true || (QUICK_READY.has(route) && (r.mem.wi as number ?? 0) >= 1) || (!!m.felt && r.x > HOT_DEPTH)) && r.x > -2;
  if (!ready && (m.waits as number) < (readI === 0 ? 5 : 3) && !m.felt) { m.waits = (m.waits as number) + 1; m.nextRead = w.t + 0.2; return; }
  m.waits = 0;
  const e = evaluateThrow(w, qb, r), see = perceivedOpen(w.rng, e, qb, ctx, w.shared.noiseMul as number ?? 1), dist = Math.hypot(e.x - qb.x, e.y - qb.y);
  const toGain = w.shared.toGain as number | undefined, short = toGain !== undefined && lap === 0 && !m.felt && e.x < toGain - 0.5;
  const need = throwNeed({ x: e.x, lap, felt: !!m.felt, heat, short, back, trust: back ? undefined : receiverTrust(r) });
  const ok = ready && see > need && dist <= maxThrow(qb, ctx);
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
