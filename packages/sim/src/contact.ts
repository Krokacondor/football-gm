import type { Actor } from './actors.js';
import { endPlay, startLoose } from './ball.js';
import { clamp } from './checks.js';
import { HALF_WIDTH, MAX_PLAY_SECONDS } from './constants.js';
import { blockOn, type World } from './engine.js';
import { effective, type RatingCtx } from './ratings.js';
import { slow } from './brains/common.js';
import { foulCheck } from './game/penalties.js';

/** Base chance a square tackle lands between equal players (plan E: NFL charting misses about one tackle in eight); sacks keep the base plan E's protection pass calibrated against. */
export const TACKLE_BASE = 1.03, SACK_TACKLE_BASE = 0.85;
/** Chance lost per yard a lunging tackler is beyond arm's length (1.05 yd). */
export const LUNGE_PENALTY = 0.15, SACK_LUNGE_PENALTY = 0.6;
export function tackleChance(tackler: Actor, carrier: Actor, helpers: number, closing: number, engaged: boolean, hits: number, sack: boolean, ctx: RatingCtx): number {
  const evade = closing > 7 ? effective(carrier, 'power', ctx) : effective(carrier, 'elusiveness', ctx);
  const x = (sack ? SACK_TACKLE_BASE : TACKLE_BASE) + 0.008 * (effective(tackler, 'tackling', ctx) - evade) + 0.14 * helpers + (sack ? 0.12 : 0) - (closing > 11 ? 0.1 : 0) - (engaged ? 0.25 : 0) + 0.1 * (hits - 1);
  return clamp(sack ? x : softCeiling(x), 0.15, 0.97);
}
/** Above 0.8 the chance bends smoothly toward 0.97 instead of hitting a wall, so a better tackler still tackles better near the top. */
const softCeiling = (x: number) => (x <= 0.8 ? x : 0.97 - 0.17 * Math.exp(-(x - 0.8) / 0.17));
/**
 * After the wrap (plan E): how fast the carrier's momentum dies (per second) and how hard he keeps driving forward (yd/s²),
 * from his power against the tackler's hit power. A strong back falls forward for the extra yard; a big hit stops him.
 */
export const WRAP_DECAY_BASE = 2.4, WRAP_DECAY_SLOPE = 0.06, WRAP_DRIVE_BASE = 1.2, WRAP_DRIVE_SLOPE = 0.04;
export function wrapPhysics(carrier: Actor, tackler: Actor, ctx: RatingCtx): { decay: number; drive: number } {
  const edge = effective(carrier, 'power', ctx) - effective(tackler, 'hitPower', ctx);
  return { decay: clamp(WRAP_DECAY_BASE - WRAP_DECAY_SLOPE * edge, 1.5, 7), drive: clamp(WRAP_DRIVE_BASE + WRAP_DRIVE_SLOPE * edge, 0, 3) };
}
export const fumbleChance = (carrier: Actor, ctx: RatingCtx) => 0.012 * (1 + (60 - effective(carrier, 'ballSecurity', ctx)) / 40);

const ballCarrier = (w: World): Actor | null => w.carrier ?? (w.ball.mode === 'held' && w.ball.holder?.slot === 'QB' && w.ball.holder.side === 'O' ? w.ball.holder : null);

/** Tackle attempts by defenders within 1.3 yd of the ball carrier (a lunge from beyond 1.05 yd is less likely to land). */
export function attemptTackles(w: World): void {
  lateHits(w);
  const c = ballCarrier(w);
  if (!c || w.dead || c.mem.wrap !== undefined) return;
  const sack = c.side === 'O' && c.slot === 'QB' && !w.scramble && w.carrier === null;
  for (const d of w.actors) {
    if (d.side === c.side || (d.mem.cool as number ?? 0) > w.t) continue;
    const gapNow = Math.hypot(d.x - c.x, d.y - c.y);
    const closingIn = gapNow > 0 ? ((c.x - d.x) * (d.vx - c.vx) + (c.y - d.y) * (d.vy - c.vy)) / gapNow : 0;
    if (gapNow > 1.3 && !(gapNow <= 1.45 && closingIn > 2)) continue;   // a lunge only when closing hard
    const engaged = blockOn(w, d) !== undefined;
    if (engaged && !w.rng.chance(0.05)) continue;
    d.mem.cool = w.t + 0.75;
    const helpers = w.actors.filter(o => o.side !== c.side && o !== d && Math.hypot(o.x - c.x, o.y - c.y) < 1.7 && !blockOn(w, o)).length;
    const closing = Math.hypot(d.vx - c.vx, d.vy - c.vy), hits = (c.mem.hits as number ?? 0) + 1;
    c.mem.hits = hits;
    const ctx: RatingCtx = { tags: [...w.tags, 'afterContact', 'openField'] };
    const reach = Math.hypot(d.x - c.x, d.y - c.y);
    const p = Math.max(0.1, tackleChance(d, c, helpers, closing, engaged, hits, sack, ctx) - Math.max(0, reach - 1.05) * (sack ? SACK_LUNGE_PENALTY : LUNGE_PENALTY)), ok = w.rng.chance(p);
    w.log.add({ kind: 'tackle', actors: [d.id, c.id], inputs: { helpers, closing: Math.round(closing) }, chance: p, ok: !ok, outcome: ok ? (sack ? 'sack' : 'brings the carrier down') : 'missed tackle' });
    if (ok) {
      c.mem.wrap = w.t; c.mem.tackler = d.id; d.mem.wrapping = c.id;
      if (!sack) { const wp = wrapPhysics(c, d, ctx); c.mem.wrapDecay = wp.decay; c.mem.wrapDrive = wp.drive; }
      // From behind, a hand can catch the face mask.
      if ((d.x - c.x) * c.vx + (d.y - c.y) * c.vy < 0) foulCheck(w, 'faceMask', d, 0.01);
      if (sack) { w.carrier = c; c.mem.since = w.t; c.mem.sacked = true; }
      w.events.push({ t: w.t, kind: sack ? 'sack' : 'tackle', actor: d.id });
      if (!sack && w.rng.chance(fumbleChance(c, ctx))) {
        w.log.add({ kind: 'fumble', actors: [c.id, d.id], inputs: {}, ok: false, outcome: `${c.slot} fumbles` });
        startLoose(w, c);
      }
      return;
    }
    slow(d, w, 0.95, 0.3); c.vx *= 0.78; c.vy *= 0.78;
  }
}

/** Roughing the passer: a defender arriving on the quarterback within 0.4 s after the throw. */
function lateHits(w: World): void {
  const thr = w.events.find(e => e.kind === 'throw');
  if (!thr || w.t - thr.t > 0.4) return;
  const qb = w.byId.get('O:QB');
  if (!qb) return;
  for (const d of w.actors) if (d.side === 'D' && !d.mem.lateHit && Math.hypot(d.x - qb.x, d.y - qb.y) < 1.0) { d.mem.lateHit = true; foulCheck(w, 'roughing', d, 0.03); }
}

/** Tacklers ride the carrier; the carrier goes down 0.42 s after the wrap; also sidelines, goal line and the play-length cap. */
export function whistleSystem(w: World): void {
  if (w.dead) return;
  for (const d of w.actors) if (d.mem.wrapping) {
    const c = w.byId.get(d.mem.wrapping as string)!, v = Math.hypot(c.vx, c.vy), k = v > d.lim.vmax ? d.lim.vmax / v : 1;
    d.vx = c.vx * k; d.vy = c.vy * k;
  }
  const c = w.carrier;
  const g = w.shared.goalX as number | undefined, goalX = g ?? Infinity, ownGoal = g === undefined ? -Infinity : g - 100;
  if (c) {
    const turnover = (w.shared.turnoverKind as 'interception' | 'fumble' | undefined) ?? 'fumble';
    if (c.mem.wrap !== undefined && w.t - (c.mem.wrap as number) > 0.42) { endPlay(w, c.side === 'D' ? turnover : c.mem.sacked ? 'sack' : 'tackle'); return; }
    if (Math.abs(c.y) > HALF_WIDTH) { endPlay(w, c.side === 'D' ? turnover : 'outOfBounds'); return; }
    if (c.side === 'O' && c.x >= goalX) { endPlay(w, 'touchdown'); return; }
    if (c.side === 'D' && c.x <= ownGoal) { endPlay(w, 'touchdown'); return; }
    if (c.side === 'O' && c.x < ownGoal - 10) { endPlay(w, 'outOfBounds'); return; }   // out the back of his own end zone: a safety
  }
  if (w.t >= MAX_PLAY_SECONDS) endPlay(w, 'timeout');
}
