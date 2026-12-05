import type { Actor } from '../actors.js';
import type { World } from '../engine.js';
import { interceptPoint, steer, type SteerOpts } from '../kinematics.js';

/** Speed multiplier from temporary slowdowns (missed tackle, beaten block). */
export function slowK(a: Actor, w: World): number { return (a.mem.slowUntil as number ?? 0) > w.t ? (a.mem.slowK as number ?? 0.4) : 1; }
export function slow(a: Actor, w: World, seconds: number, k: number): void { a.mem.slowUntil = w.t + seconds; a.mem.slowK = k; }
/** Steer toward (x, y). Targets never lie past the back of the end zone (goal line + 10 yd, less half a yard). */
export function go(a: Actor, w: World, x: number, y: number, o: SteerOpts = {}): void {
  // The end line stops everyone: a target past it is clamped, and a player whose stopping distance reaches it pulls up there
  // instead of running through at full speed (user report: a receiver and a corner ran out the back of the end zone).
  const endLine = ((w.shared.goalX as number | undefined) ?? Infinity) + 9.5, vx = Math.max(0, a.vx);
  const past = x > endLine || (x >= a.x && a.x + (vx * vx) / (3 * a.lim.amax) > endLine - 1);
  steer(a, a.lim, past ? endLine : x, y, { ...o, ...(past ? { arrive: true } : {}), k: (o.k ?? 1) * slowK(a, w) });
}
export function chase(a: Actor, w: World, target: Actor, k = 1): void {
  const p = interceptPoint(a, { vmax: a.lim.vmax * k, amax: a.lim.amax }, target);
  go(a, w, p.x, p.y, { arrive: false, k });
}
export const qbOf = (w: World): Actor => w.byId.get('O:QB')!;
export const sideOf = (y: number, losY: number): 1 | -1 => (y - losY >= 0 ? 1 : -1);
/** The run's designated ball carrier before the handoff (RB, FB or QB). */
export const runCarrierOf = (w: World): Actor | undefined => w.byId.get(`O:${(w.shared.carrierSlot as string | undefined) ?? 'RB'}`);
/** Who the defense keys on: the ball carrier, else the designated runner, else the QB. */
export const ballThreat = (w: World): Actor => w.carrier ?? runCarrierOf(w) ?? qbOf(w);
