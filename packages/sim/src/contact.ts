import type { Actor } from './actors.js';
import { endPlay, startLoose } from './ball.js';
import { clamp, ratingEdge } from './checks.js';
export { EDGE_SPAN, ratingEdge } from './checks.js';
import { HALF_WIDTH, MAX_PLAY_SECONDS } from './constants.js';
import { blockOn, type World } from './engine.js';
import { effective, type RatingCtx } from './ratings.js';
import { slow } from './brains/common.js';
import { foulCheck } from './game/penalties.js';

/** Base chance a square tackle lands between equal players (plan E: NFL charting misses about one tackle in eight); sacks keep the base plan E's protection pass calibrated against. */
export const TACKLE_BASE = 1.30, SACK_TACKLE_BASE = 0.64;
/** Per-tick chance a defender engaged with a blocker reaches off the block for a runner going by (plan E task 9: at 0.05 the runner slid past
 *  blocked linebackers untouched and 11–19 yd runs were 15.7% of carries, NFL ≈ 7%). */
export const ENGAGED_TRY = 0.2;
/** Chance lost per yard a lunging tackler is beyond arm's length (1.05 yd). */
export const LUNGE_PENALTY = 0.15, SACK_LUNGE_PENALTY = 0.6;
export function tackleChance(tackler: Actor, carrier: Actor, helpers: number, closing: number, engaged: boolean, hits: number, sack: boolean, ctx: RatingCtx): number {
  const evade = closing > 7 ? effective(carrier, 'power', ctx) : effective(carrier, 'elusiveness', ctx);
  const x = (sack ? SACK_TACKLE_BASE : TACKLE_BASE) + 0.008 * ratingEdge(effective(tackler, 'tackling', ctx) - evade) + 0.14 * helpers + (sack ? 0.12 : 0) - (closing > 11 ? 0.1 : 0) - (engaged ? 0.25 : 0) + 0.1 * (hits - 1);
  return clamp(sack ? x : softCeiling(x), 0.15, 0.97);
}
/** Above 0.8 the chance bends smoothly toward 0.97 instead of hitting a wall, so a better tackler still tackles better near the top. */
const softCeiling = (x: number) => (x <= 0.8 ? x : 0.97 - 0.17 * Math.exp(-(x - 0.8) / 0.17));
/**
 * After the wrap (plan E): how fast the carrier's momentum dies (per second) and how hard he keeps driving forward (yd/s²),
 * from his power against the tackler's hit power, and how long he stays up. Plan E (user report): momentum used to die slowly
 * (2.4/s) from the runner's own speed, so every tackled runner glided ~1.8 yd at speed, even into a head-on hit. Now the wrap is a
 * collision first (wrapImpact), then leg drive: he pushes the pile at a jog (drive / decay ≈ 1–3 yd/s) until he goes down.
 * A strong back against a weak tackler drives longer and harder; a big hitter stops him (the spot stays at his forward progress).
 */
export const WRAP_DECAY_BASE = 3, WRAP_DECAY_SLOPE = 0.03, WRAP_DRIVE_BASE = 10, WRAP_DRIVE_SLOPE = 0.12;
export const WRAP_DOWN_BASE = 1.0, WRAP_DOWN_SLOPE = 0.01;
export function wrapPhysics(carrier: Actor, tackler: Actor, ctx: RatingCtx): { decay: number; drive: number; down: number } {
  const edge = ratingEdge(effective(carrier, 'power', ctx) - effective(tackler, 'hitPower', ctx));
  return { decay: clamp(WRAP_DECAY_BASE - WRAP_DECAY_SLOPE * edge, 2, 6), drive: clamp(WRAP_DRIVE_BASE + WRAP_DRIVE_SLOPE * edge, -2, 10),
    down: clamp(WRAP_DOWN_BASE + WRAP_DOWN_SLOPE * edge, 0.4, 1.3) };
}
/**
 * The wrap as an inelastic collision: the carrier and the tackler move off together at their shared velocity, each weighted
 * by how hard he plays (carrier power, tackler hit power). A square head-on hit stops the runner; a tackle from behind carries him on.
 */
export function wrapImpact(carrier: Actor, tackler: Actor, ctx: RatingCtx): { vx: number; vy: number } {
  const mc = 1 + (effective(carrier, 'power', ctx) - 60) / 100, mt = 1 + (effective(tackler, 'hitPower', ctx) - 60) / 100;
  return { vx: (mc * carrier.vx + mt * tackler.vx) / (mc + mt), vy: (mc * carrier.vy + mt * tackler.vy) / (mc + mt) };
}
/**
 * Breaking a wrap (user request, plan E): once, 0.25 s into the wrap, the carrier's power and balance against the tackler's
 * tackling; every other defender already in the pile makes it harder. A big back or tight end sheds a small tackler and runs on.
 */
export const BREAK_AT = 0.25, BREAK_BASE = 0.06, BREAK_SLOPE = 0.006, BREAK_HELPER = 0.12;
export function breakChance(carrier: Actor, tackler: Actor, helpers: number, ctx: RatingCtx): number {
  const strength = 0.6 * effective(carrier, 'power', ctx) + 0.4 * effective(carrier, 'balance', ctx);
  return clamp(BREAK_BASE + BREAK_SLOPE * ratingEdge(strength - effective(tackler, 'tackling', ctx)) - BREAK_HELPER * helpers, 0, 0.4);
}
/** Running through a hit (a missed tackle on a hard closing hit) costs the carrier this share of his speed; the tackler bounces off. */
export const TRUCK_KEEP = 0.8;
/** Each defender who joins the pile: less leg drive (yd/s²), and the carrier goes down within this many seconds. */
export const GANG_DRIVE = 4, GANG_DOWN = 0.5;
/**
 * Each teammate who drives into a wrapped runner from behind (user request; legal since 2005, NFL 12-1-5): more leg drive (yd/s²),
 * and the pile stays up a little longer, up to PUSH_MAX_DOWN seconds from the wrap. The defense's own helpers push back (GANG_DRIVE).
 */
export const PUSH_DRIVE = 0.8, PUSH_DOWN = 0.15, PUSH_MAX_DOWN = 1.5, PUSH_RANGE = 1.2;
/** Fumble chance per successful tackle at ball security 60 (plan E task 9: 0.012 → fumbles lost 0.30/team-game at the band floor, NFL 0.46). */
export const FUMBLE_BASE = 0.015;
export const fumbleChance = (carrier: Actor, ctx: RatingCtx) => FUMBLE_BASE * (1 + (60 - effective(carrier, 'ballSecurity', ctx)) / 40);

const ballCarrier = (w: World): Actor | null => w.carrier ?? (w.ball.mode === 'held' && w.ball.holder?.slot === 'QB' && w.ball.holder.side === 'O' ? w.ball.holder : null);

/** A wrapped carrier: defenders joining the pile end his drive sooner; once, he may break the wrap and run on. */
function pile(w: World, c: Actor): void {
  if (c.mem.sacked || c.mem.slid || c.mem.tackler === undefined) return;   // a sack, or a QB slide (no tackler)
  const tackler = w.byId.get(c.mem.tackler as string), since = w.t - (c.mem.wrap as number);
  const near = w.actors.filter(o => o.side !== c.side && o !== tackler && Math.hypot(o.x - c.x, o.y - c.y) < 1.2 && !blockOn(w, o)).length;
  if (near > (c.mem.pile as number ?? 0)) {
    c.mem.wrapDrive = (c.mem.wrapDrive as number) - GANG_DRIVE * (near - (c.mem.pile as number ?? 0));
    c.mem.wrapDown = Math.min(c.mem.wrapDown as number, since + GANG_DOWN); c.mem.pile = near;
  }
  const dir = c.side === 'O' ? 1 : -1;
  const push = w.actors.filter(o => o.side === c.side && o !== c && Math.hypot(o.x - c.x, o.y - c.y) < PUSH_RANGE && (o.x - c.x) * dir < -0.3 && o.vx * dir > 0.5 && !blockOn(w, o)).length;
  if (push > (c.mem.push as number ?? 0)) {
    const more = push - (c.mem.push as number ?? 0);
    c.mem.wrapDrive = (c.mem.wrapDrive as number) + PUSH_DRIVE * more;
    c.mem.wrapDown = Math.max(c.mem.wrapDown as number, Math.min(PUSH_MAX_DOWN, (c.mem.wrapDown as number) + PUSH_DOWN * more)); c.mem.push = push;
    w.log.add({ kind: 'pilePush', actors: [c.id], inputs: { pushers: push }, ok: true, outcome: `${push} teammate${push > 1 ? 's' : ''} push the pile` });
  }
  if (!tackler || c.mem.breakTried || since < BREAK_AT) return;
  c.mem.breakTried = true;
  const ctx: RatingCtx = { tags: [...w.tags, 'afterContact'] }, p = breakChance(c, tackler, near, ctx), ok = w.rng.chance(p);
  w.log.add({ kind: 'breakTackle', actors: [c.id, tackler.id], inputs: { helpers: near }, chance: p, ok, outcome: ok ? `${c.slot} breaks the tackle` : 'held up' });
  if (!ok) return;
  for (const k of ['wrap', 'fp', 'tackler', 'wrapDecay', 'wrapDrive', 'wrapDown', 'pile', 'push', 'breakTried']) c.mem[k] = undefined;
  tackler.mem.wrapping = undefined; tackler.mem.cool = w.t + 1.2;
}

/** Tackle attempts by defenders within 1.3 yd of the ball carrier (a lunge from beyond 1.05 yd is less likely to land). */
export function attemptTackles(w: World): void {
  lateHits(w);
  const c = ballCarrier(w);
  if (!c || w.dead) return;
  if (c.mem.wrap !== undefined) { pile(w, c); return; }
  const sack = c.side === 'O' && c.slot === 'QB' && !w.scramble && w.carrier === null;
  for (const d of w.actors) {
    if (d.side === c.side || (d.mem.cool as number ?? 0) > w.t) continue;
    const gapNow = Math.hypot(d.x - c.x, d.y - c.y);
    const closingIn = gapNow > 0 ? ((c.x - d.x) * (d.vx - c.vx) + (c.y - d.y) * (d.vy - c.vy)) / gapNow : 0;
    if (gapNow > 1.3 && !(gapNow <= 1.45 && closingIn > 2)) continue;   // a lunge only when closing hard
    const engaged = blockOn(w, d) !== undefined;
    if (engaged && !w.rng.chance(ENGAGED_TRY)) continue;
    d.mem.cool = w.t + 0.75;
    const helpers = w.actors.filter(o => o.side !== c.side && o !== d && Math.hypot(o.x - c.x, o.y - c.y) < 1.7 && !blockOn(w, o)).length;
    const closing = Math.hypot(d.vx - c.vx, d.vy - c.vy), hits = (c.mem.hits as number ?? 0) + 1;
    c.mem.hits = hits;
    const ctx: RatingCtx = { tags: [...w.tags, 'afterContact', 'openField'] };
    const reach = Math.hypot(d.x - c.x, d.y - c.y);
    const p = Math.max(0.1, tackleChance(d, c, helpers, closing, engaged, hits, sack, ctx) - Math.max(0, reach - 1.05) * (sack ? SACK_LUNGE_PENALTY : LUNGE_PENALTY)), ok = w.rng.chance(p);
    // A miss on a hard closing hit is the carrier running through it (power, see tackleChance): it costs him speed.
    const trucked = !ok && !sack && closing > 7;
    w.log.add({ kind: 'tackle', actors: [d.id, c.id], inputs: { helpers, closing: Math.round(closing) }, chance: p, ok: !ok,
      outcome: ok ? (sack ? 'sack' : 'brings the carrier down') : trucked ? 'runs through the tackle' : 'missed tackle' });
    if (trucked) { c.vx *= TRUCK_KEEP; c.vy *= TRUCK_KEEP; d.vx *= 0.2; d.vy *= 0.2; d.mem.cool = w.t + 1.2; }
    if (ok) {
      c.mem.wrap = w.t; c.mem.fp = c.x; c.mem.tackler = d.id; d.mem.wrapping = c.id;
      if (!sack) { const wp = wrapPhysics(c, d, ctx), hit = wrapImpact(c, d, ctx); c.mem.wrapDecay = wp.decay; c.mem.wrapDrive = wp.drive; c.mem.wrapDown = wp.down; c.vx = hit.vx; c.vy = hit.vy; }
      // From behind, a hand can catch the face mask.
      if ((d.x - c.x) * c.vx + (d.y - c.y) * c.vy < 0) foulCheck(w, 'faceMask', d, 0.004);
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
  for (const d of w.actors) if (d.side === 'D' && !d.mem.lateHit && Math.hypot(d.x - qb.x, d.y - qb.y) < 1.0) { d.mem.lateHit = true; foulCheck(w, 'roughing', d, 0.15); }
}

/** Unnecessary roughness base rates (× foulScale): a defender still closing on the ball carrier as the whistle blows, after a tackle or out of bounds. */
export const UR_TACKLE = 0.012, UR_SIDELINE = 0.03, UR_RANGE = 1.5;
/** NFL 12-2-8: a late hit as the play dies. Only defenders who are not the tackler and are still running at the carrier can draw it. */
function lateWhistle(w: World, c: Actor, base: number): void {
  if (c.side !== 'O') return;
  for (const d of w.actors) {
    if (d.side !== 'D' || d.mem.wrapping) continue;
    const dx = c.x - d.x, dy = c.y - d.y, r = Math.hypot(dx, dy);
    if (r > UR_RANGE || r < 1e-6) continue;
    const closing = (d.vx * dx + d.vy * dy) / r;
    if (closing > 2) foulCheck(w, 'unnecessaryRoughness', d, base, { closing });
  }
}

/** The carrier is down: he and the tacklers wrapped on him stop where they fall, so the replay shows the spot. */
function downAt(w: World, c: Actor): void {
  c.mem.down = true;
  for (const d of w.actors) if (d.mem.wrapping === c.id) d.mem.down = true;
}

/** Tacklers ride the carrier; the carrier goes down after the wrap (0.42 s for a sack, else wrapPhysics' time); also sidelines, goal line and the play-length cap. */
export function whistleSystem(w: World): void {
  if (w.dead) return;
  for (const d of w.actors) if (d.mem.wrapping) {
    const c = w.byId.get(d.mem.wrapping as string)!, v = Math.hypot(c.vx, c.vy), k = v > d.lim.vmax ? d.lim.vmax / v : 1;
    d.vx = c.vx * k; d.vy = c.vy * k;
  }
  const c = w.carrier;
  const g = w.shared.goalX as number | undefined, goalX = g ?? Infinity, ownGoal = g === undefined ? -Infinity : g - 100;
  if (c) {
    // Forward progress (NFL 3-12-1): the furthest point of his advance once he is wrapped, whatever happens to him after.
    // A sliding QB is down where the slide began (NFL 7-2-1(d)(2)): his forward progress stops there.
    if (c.mem.fp !== undefined && !c.mem.slid) c.mem.fp = c.side === 'O' ? Math.max(c.mem.fp as number, c.x) : Math.min(c.mem.fp as number, c.x);
    const turnover = (w.shared.turnoverKind as 'interception' | 'fumble' | undefined) ?? 'fumble';
    if (c.mem.wrap !== undefined && w.t - (c.mem.wrap as number) > ((c.mem.wrapDown as number | undefined) ?? 0.42)) { lateWhistle(w, c, UR_TACKLE); downAt(w, c); endPlay(w, c.side === 'D' ? turnover : c.mem.sacked ? 'sack' : 'tackle'); return; }
    if (Math.abs(c.y) > HALF_WIDTH) { lateWhistle(w, c, UR_SIDELINE); endPlay(w, c.side === 'D' ? turnover : 'outOfBounds'); return; }
    if (c.side === 'O' && c.x >= goalX) { endPlay(w, 'touchdown'); return; }
    if (c.side === 'D' && c.x <= ownGoal) { endPlay(w, 'touchdown'); return; }
    if (c.side === 'O' && c.x < ownGoal - 10) { endPlay(w, 'outOfBounds'); return; }   // out the back of his own end zone: a safety
  }
  if (w.t >= MAX_PLAY_SECONDS) endPlay(w, 'timeout');
}
