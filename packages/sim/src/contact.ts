import type { Actor } from './actors.js';
import { endPlay } from './ball.js';
import { clamp } from './checks.js';
import { HALF_WIDTH, MAX_PLAY_SECONDS } from './constants.js';
import { blockOn, type World } from './engine.js';
import { effective, type RatingCtx } from './ratings.js';
import { slow } from './brains/common.js';

export function tackleChance(tackler: Actor, carrier: Actor, helpers: number, closing: number, engaged: boolean, hits: number, sack: boolean, ctx: RatingCtx): number {
  const evade = closing > 7 ? effective(carrier, 'power', ctx) : effective(carrier, 'elusiveness', ctx);
  return clamp(0.85 + 0.008 * (effective(tackler, 'tackling', ctx) - evade) + 0.14 * helpers + (sack ? 0.12 : 0) - (closing > 11 ? 0.1 : 0) - (engaged ? 0.25 : 0) + 0.1 * (hits - 1), 0.15, 0.97);
}
/** A loose ball goes to someone within 3 yd other than the carrier and the tackler wrapping him; either side can come up with it. */
export function recoverFumble(w: World, carrier: Actor, tackler: Actor): Actor {
  const near = w.actors.filter(a => a !== carrier && a !== tackler && Math.hypot(a.x - carrier.x, a.y - carrier.y) < 3);
  if (near.length === 0) return w.rng.chance(0.5) ? tackler : carrier;
  return w.rng.pick(near);
}
export const fumbleChance = (carrier: Actor, ctx: RatingCtx) => 0.012 * (1 + (60 - effective(carrier, 'ballSecurity', ctx)) / 40);

const ballCarrier = (w: World): Actor | null => w.carrier ?? (w.ball.mode === 'held' && w.ball.holder?.slot === 'QB' && w.ball.holder.side === 'O' ? w.ball.holder : null);

/** Tackle attempts by defenders within 1.3 yd of the ball carrier (a lunge from beyond 1.05 yd is less likely to land). */
export function attemptTackles(w: World): void {
  const c = ballCarrier(w);
  if (!c || w.dead || c.mem.wrap !== undefined || c.side === 'D') return;
  const sack = c.slot === 'QB' && !w.scramble && w.carrier === null;
  for (const d of w.actors) {
    if (d.side !== 'D' || (d.mem.cool as number ?? 0) > w.t) continue;
    const gapNow = Math.hypot(d.x - c.x, d.y - c.y);
    const closingIn = gapNow > 0 ? ((c.x - d.x) * (d.vx - c.vx) + (c.y - d.y) * (d.vy - c.vy)) / gapNow : 0;
    if (gapNow > 1.3 && !(gapNow <= 1.45 && closingIn > 2)) continue;   // a lunge only when closing hard
    const engaged = blockOn(w, d) !== undefined;
    if (engaged && !w.rng.chance(0.05)) continue;
    d.mem.cool = w.t + 0.75;
    const helpers = w.actors.filter(o => o.side === 'D' && o !== d && Math.hypot(o.x - c.x, o.y - c.y) < 1.7 && !blockOn(w, o)).length;
    const closing = Math.hypot(d.vx - c.vx, d.vy - c.vy), hits = (c.mem.hits as number ?? 0) + 1;
    c.mem.hits = hits;
    const ctx: RatingCtx = { tags: [...w.tags, 'afterContact', 'openField'] };
    const reach = Math.hypot(d.x - c.x, d.y - c.y);
    const p = Math.max(0.1, tackleChance(d, c, helpers, closing, engaged, hits, sack, ctx) - Math.max(0, reach - 1.05) * 0.6), ok = w.rng.chance(p);
    w.log.add({ kind: 'tackle', actors: [d.id, c.id], inputs: { helpers, closing: Math.round(closing) }, chance: p, ok: !ok, outcome: ok ? (sack ? 'sack' : 'brings the carrier down') : 'missed tackle' });
    if (ok) {
      c.mem.wrap = w.t; c.mem.tackler = d.id; d.mem.wrapping = c.id;
      if (sack) { w.carrier = c; c.mem.since = w.t; c.mem.sacked = true; }
      w.events.push({ t: w.t, kind: sack ? 'sack' : 'tackle', actor: d.id });
      if (!sack && w.rng.chance(fumbleChance(c, ctx))) {
        const rec = recoverFumble(w, c, d);
        w.log.add({ kind: 'fumble', actors: [c.id, rec.id], inputs: {}, ok: rec.side === 'O', outcome: rec.side === 'O' ? 'fumbles, recovered by the offense' : `fumbles, recovered by ${rec.slot}` });
        w.events.push({ t: w.t, kind: 'fumble', actor: rec.id });
        c.mem.fumbleLost = rec.side === 'D';
      }
      return;
    }
    slow(d, w, 0.95, 0.3); c.vx *= 0.78; c.vy *= 0.78;
  }
}

/** Tacklers ride the carrier; the carrier goes down 0.42 s after the wrap; also sidelines, goal line and the play-length cap. */
export function whistleSystem(w: World): void {
  if (w.dead) return;
  for (const d of w.actors) if (d.mem.wrapping) {
    const c = w.byId.get(d.mem.wrapping as string)!, v = Math.hypot(c.vx, c.vy), k = v > d.lim.vmax ? d.lim.vmax / v : 1;
    d.vx = c.vx * k; d.vy = c.vy * k;
  }
  const c = w.carrier;
  const goalX = (w.shared.goalX as number) ?? 1e9;
  if (c && c.side === 'O') {
    if (c.mem.wrap !== undefined && w.t - (c.mem.wrap as number) > 0.42) { endPlay(w, c.mem.fumbleLost ? 'fumble' : c.mem.sacked ? 'sack' : 'tackle'); return; }
    if (Math.abs(c.y) > HALF_WIDTH) { endPlay(w, 'outOfBounds'); return; }
    if (c.x >= goalX) { endPlay(w, 'touchdown'); return; }
  }
  if (w.t >= MAX_PLAY_SECONDS) endPlay(w, 'timeout');
}
