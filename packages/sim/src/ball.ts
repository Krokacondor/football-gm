import type { Rng } from '@fgm/core';
import type { SituationTag } from '@fgm/people';
import type { Actor } from './actors.js';
import { startReturn } from './brains/returns.js';
import { clamp } from './checks.js';
import { HALF_WIDTH } from './constants.js';
import type { World } from './engine.js';
import { past } from './engine.js';
import { foulCheck } from './game/penalties.js';
import { effective, type RatingCtx, type Wind } from './ratings.js';

export const ballSpeed = (qb: Actor, ctx: RatingCtx) => 17 + effective(qb, 'armStrength', ctx) * 0.06;

/** Scatter (plan E): yd per yd of distance, scaled by accuracy so a 10-point accuracy gap moves placement clearly. */
export const SCATTER_SLOPE = 0.0205, SCATTER_ACC_BASE = 5.0, SCATTER_ACC_SLOPE = 5.25;
/** Wind mph that doubles throw scatter: deep (20+ yd) and shorter balls (plan E task 10: 20+ mph games score ~15–20% less). */
export const WIND_SCATTER_DEEP = 22, WIND_SCATTER_SHORT = 50;
/** Where a throw lands relative to the aim point. Accuracy rating by depth; pressure multiplies the scatter. */
export function throwScatter(rng: Rng, qb: Actor, distance: number, hurried: number, tags: readonly SituationTag[], onRun = false, wind?: Wind): { dx: number; dy: number } {
  const key = distance < 10 ? 'shortAccuracy' : distance < 20 ? 'mediumAccuracy' : 'deepAccuracy';
  const ctx = { tags: [...tags, distance >= 20 ? 'deepPass' as const : 'shortPass' as const] };
  const acc = onRun ? 0.5 * effective(qb, key, ctx) + 0.5 * effective(qb, 'throwOnRun', ctx) : effective(qb, key, ctx);
  const gust = wind ? Math.hypot(wind.along, wind.across) : 0;
  const sigma = distance * SCATTER_SLOPE * (SCATTER_ACC_BASE - SCATTER_ACC_SLOPE * acc / 100) * hurried * (1 + gust / (distance >= 20 ? WIND_SCATTER_DEEP : WIND_SCATTER_SHORT));
  return { dx: rng.normal(0, sigma), dy: rng.normal(0, sigma) };
}

/** Within this distance (yd) of the receiver a ball is fully catchable; beyond it the chance falls to 0 at 1.6 yd (plan E: placement matters). */
export const REACH_CLEAN = 0.6;
/** Chance the receiver secures the ball: reach (0 beyond 1.6 yd), hands, and a defender contesting at the catch point. */
export function catchChance(rec: Actor, recDist: number, def: Actor | undefined, defDist: number, ctx: RatingCtx): number {
  const reach = clamp(1 - (recDist - REACH_CLEAN) / (1.6 - REACH_CLEAN), 0, 1);
  if (reach === 0) return 0;
  const contest = def ? clamp((1.9 - defDist) / 1.6, 0, 1) : 0;
  const hands = contest > 0.3 ? 0.5 * effective(rec, 'hands', ctx) + 0.5 * effective(rec, 'contestedCatch', ctx) : effective(rec, 'hands', ctx);
  const skill = def ? effective(def, 'ballSkills', ctx) : 50;
  return clamp(reach * (0.62 + hands * 0.0042) * (1 - contest * (0.35 + skill * 0.003)), 0, 0.99);
}

/** Launch the ball at a target point. target = null for a throwaway. */
export function launch(w: World, qb: Actor, toX: number, toY: number, T: number, target: Actor | null): void {
  w.ball.mode = 'air'; w.ball.holder = null;
  const dist = Math.hypot(toX - qb.x, toY - qb.y);
  w.ball.flight = { t0: w.t, T, fromX: qb.x, fromY: qb.y, toX, toY, apex: 0.4 + 0.07 * dist, target: target?.id ?? null };
  w.events.push({ t: w.t, kind: target ? 'throw' : 'throwaway', actor: target?.id });
}

/** Interception contest (plan E): a defender within reach of the ball and about as close to it as the receiver (within PICK_EVEN yd) picks it off at PICK_BASE × ballSkills/70. */
export const PICK_REACH = 1.0, PICK_BASE = 0.28, PICK_EVEN = 0.6;
export function resolveCatch(w: World): void {
  const f = w.ball.flight!, rec = f.target ? w.byId.get(f.target) : undefined;
  w.ball.flight = undefined;
  if (!rec) { endPlay(w, 'throwaway'); w.ball.mode = 'dead'; return; }
  const tags: SituationTag[] = [...w.tags, f.toX > 20 ? 'deepPass' : 'shortPass'];
  const recDist = Math.hypot(rec.x - f.toX, rec.y - f.toY);
  const defs = w.actors.filter(a => a.side === 'D').map(d => ({ d, L: Math.hypot(d.x - f.toX, d.y - f.toY) })).sort((a, b) => a.L - b.L);
  const near = defs[0];
  const p = catchChance(rec, recDist, near?.d, near?.L ?? 99, { tags });
  const pickP = near && near.L < PICK_REACH && near.L < recDist + PICK_EVEN ? PICK_BASE * (effective(near.d, 'ballSkills', { tags }) / 70) : 0;
  const pick = w.rng.chance(pickP), caught = !pick && w.rng.chance(p);
  const contested = (near?.L ?? 99) < 1.9;
  if (contested && !pick) {
    // Pass interference: the defender was on the receiver well before the ball arrived (≥0.15 s), or the receiver pushed off.
    const pd = past(w, near!.d, 0.3), pr = past(w, rec, 0.3), early = Math.hypot(pd.x - pr.x, pd.y - pr.y) < 1.5;
    if (early) foulCheck(w, 'dpi', near!.d, 0.5, { defender: Math.round(near!.L * 10) / 10 });
    else if (caught) foulCheck(w, 'opi', rec, 0.03, { defender: Math.round(near!.L * 10) / 10 });
  }
  w.log.add({ kind: 'catch', actors: contested ? [rec.id, near!.d.id] : [rec.id], inputs: { reach: Math.round(recDist * 10) / 10, defender: Math.round((near?.L ?? 99) * 10) / 10 },
    chance: p, ok: caught, outcome: pick ? `intercepted by ${near!.d.slot}` : caught ? `caught (${Math.round(p * 100)}% chance)` : contested ? `broken up (${Math.round(p * 100)}% chance)` : `dropped or off target (${Math.round(p * 100)}% chance)` });
  if (pick) {
    const d = near!.d; w.events.push({ t: w.t, kind: 'interception', actor: d.id });
    startReturn(w, d, 'interception');
    // In his own end zone with pursuers close, the returner downs it for a touchback.
    const goalX = (w.shared.goalX as number) ?? 1e9;
    if (d.x >= goalX && Math.min(...w.actors.filter(a => a.side === 'O').map(a => Math.hypot(a.x - d.x, a.y - d.y))) < 5) { d.mem.touchback = true; endPlay(w, 'interception'); }
    return;
  }
  if (caught) {
    // Securing the catch costs speed; better after-catch players keep more of it.
    const keep = 0.5 + effective(rec, 'afterCatch', { tags }) / 300; rec.vx *= keep; rec.vy *= keep;
    w.ball.mode = 'held'; w.ball.holder = rec; w.carrier = rec; rec.mem.since = w.t; w.events.push({ t: w.t, kind: 'catch', actor: rec.id }); return;
  }
  w.ball.mode = 'dead'; w.events.push({ t: w.t, kind: 'incomplete', actor: rec.id }); endPlay(w, 'incomplete');
}

/** The ball comes out: it skids 3–6 yd in a seeded direction and is live until someone recovers it. */
export function startLoose(w: World, from: Actor, kind: 'fumble' | 'bounce' | 'muff' = 'fumble'): void {
  const a = w.rng.next() * Math.PI * 2, d = 3 + w.rng.next() * 3;
  w.carrier = null; w.ball.mode = 'loose'; w.ball.holder = null; w.ball.flight = undefined;
  // The skid stops at the sideline (an invariant run found a linebacker recovering one 2 yd out of bounds; fumbles out of bounds are deferred).
  w.shared.loose = { x0: from.x, y0: from.y, x1: from.x + Math.cos(a) * d, y1: clamp(from.y + Math.sin(a) * d, -(HALF_WIDTH - 0.5), HALF_WIDTH - 0.5), t0: w.t, fumbler: from.id };
  // Whoever was wrapping the carrier goes to the ground with him for a moment.
  for (const p of w.actors) { if (p.mem.wrapping === from.id) p.mem.grounded = w.t + 0.8; p.mem.wrapping = undefined; }
  w.events.push({ t: w.t, kind, actor: from.id === 'ball' ? undefined : from.id });
}

/** Loose-ball movement and recovery: once it settles, the nearest two within 1 yd contest it (ball skills / security, distance, noise). */
export function looseBallSystem(w: World): void {
  if (w.ball.mode !== 'loose' || w.dead) return;
  const L = w.shared.loose as { x0: number; y0: number; x1: number; y1: number; t0: number; fumbler: string };
  const u = Math.min(1, (w.t - L.t0) / 0.7);
  w.ball.x = L.x0 + (L.x1 - L.x0) * u; w.ball.y = L.y0 + (L.y1 - L.y0) * u; w.ball.z = 0.2 + Math.abs(Math.sin(u * Math.PI * 3)) * 0.4 * (1 - u);
  if (w.t - L.t0 < 0.35) return;
  const forced = w.t - L.t0 > 2.5;
  const may = w.shared.mayRecover as ((a: Actor) => boolean) | undefined;
  const cands = w.actors.filter(a => a.mem.wrap === undefined && (a.mem.grounded as number ?? 0) <= w.t && (a.id !== L.fumbler || w.t - L.t0 > 0.6) && (!may || may(a))).map(a => ({ a, d: Math.hypot(a.x - w.ball.x, a.y - w.ball.y) }))
    .filter(x => forced || x.d < 1).sort((p, q) => p.d - q.d).slice(0, 2);
  if (!cands.length) return;
  const ctx = { tags: w.tags };
  const score = (x: { a: Actor; d: number }) => (x.a.side === 'D' ? effective(x.a, 'ballSkills', ctx) : effective(x.a, 'ballSecurity', ctx)) - 25 * x.d + w.rng.normal(0, 12);
  const win = cands.length === 1 ? cands[0] : score(cands[0]) >= score(cands[1]) ? cands[0] : cands[1];
  const r = win.a;
  w.log.add({ kind: 'recovery', actors: cands.map(x => x.a.id), inputs: { distance: Math.round(win.d * 10) / 10 }, ok: r.side === 'O', outcome: `recovered by ${r.slot}` });
  w.events.push({ t: w.t, kind: 'recovery', actor: r.id });
  // On a kick, the kicking team (side O) recovering ends the play; the receiving team may return it.
  if (w.shared.kickMode && r.side === 'O') { w.ball.mode = 'held'; w.ball.holder = r; w.carrier = null; endPlay(w, 'kickRecovered'); return; }
  if (r.side === 'D') { startReturn(w, r, 'fumble'); return; }
  w.ball.mode = 'held'; w.ball.holder = r; w.carrier = r; r.mem.since = w.t; r.mem.wrap = undefined; r.mem.sacked = undefined; r.mem.aim = undefined;
}

export function endPlay(w: World, why: string): void { if (!w.dead) { w.dead = why; w.deadAt = w.t; } }

/** Per-step ball handling: snap travel, carried ball, flight and arrival. */
export function ballSystem(w: World): void {
  const qb = w.byId.get('O:QB')!, snapT = (w.shared.snapTime as number) ?? 0.45;
  if (w.ball.mode === 'snap') {
    const c = w.byId.get('O:C')!, u = clamp(w.t / snapT, 0, 1);
    w.ball.x = c.x + 0.4 + (qb.x - c.x - 0.4) * u; w.ball.y = c.y + (qb.y - c.y) * u; w.ball.z = 0.5 + u * 0.6;
    if (u >= 1) { w.ball.mode = 'held'; w.ball.holder = qb; w.events.push({ t: w.t, kind: 'snap', actor: qb.id }); }
    return;
  }
  if (w.ball.mode === 'air' && w.ball.flight) {
    const f = w.ball.flight, u = (w.t - f.t0) / f.T;
    w.ball.x = f.fromX + (f.toX - f.fromX) * Math.min(1, u); w.ball.y = f.fromY + (f.toY - f.fromY) * Math.min(1, u);
    w.ball.z = 1.8 + Math.sin(Math.PI * clamp(u, 0, 1)) * f.apex;
    if (u >= 1) resolveCatch(w);
    return;
  }
  if (w.ball.holder) { w.ball.x = w.ball.holder.x + 0.35; w.ball.y = w.ball.holder.y + 0.2; w.ball.z = 1; }
}
