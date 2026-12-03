import type { Rng } from '@fgm/core';
import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import { effective, type RatingCtx } from '../ratings.js';

export interface KickSpec { kind: 'kickoff' | 'punt' | 'fieldGoal' | 'onside' | 'squib'; aimX: number; aimY: number; style?: 'deep' | 'directional' | 'pooch' | 'rugby' }
/** Kick flight: distance along the field (yd), hang time (s), lateral landing offset from the aim (yd), and peak height (yd). */
export interface KickFlight { distance: number; hang: number; lateral: number; height: number }

const between = (v: number, lo: number, hi: number) => lo + (hi - lo) * clamp((v - 40) / 50, 0, 1);
/** Field-goal model parameters shared by the kick and its probability, so estimate and outcome agree. */
export const fgRange = (k: Actor, ctx: RatingCtx) => 45 + 0.15 * effective(k, 'kickPower', ctx);
const fgSigma = (k: Actor, yards: number, ctx: RatingCtx) => Math.max(0.2, yards * (0.07 - 0.0005 * effective(k, 'kickAccuracy', ctx)));
const RANGE_SD = 2.5, POST = 3.08;

/** One kick: ratings plus seeded noise decide the flight; what happens next is played out on the field. */
export function kickCheck(rng: Rng, kicker: Actor, spec: KickSpec, ctx: RatingCtx): KickFlight {
  switch (spec.kind) {
    case 'fieldGoal': return { distance: fgRange(kicker, ctx) + rng.normal(0, RANGE_SD), hang: 1.3 + spec.aimX * 0.012, lateral: rng.normal(0, fgSigma(kicker, spec.aimX, ctx)), height: 12 };
    case 'onside': return { distance: 10 + rng.next() * 3, hang: 1.4, lateral: rng.normal(0, 2), height: 6 };   // a high hop so the cover team arrives with it
    case 'squib': return { distance: 30 + rng.next() * 10, hang: 1.5, lateral: rng.normal(0, 3), height: 2 };
    case 'kickoff': {
      const acc = effective(kicker, 'kickAccuracy', ctx);
      // Kickers aim at a spot (usually just short of the goal line); the leg caps how far it can go.
      const max = between(effective(kicker, 'kickPower', ctx), 55, 75) + rng.normal(0, 3);
      return { distance: Math.min(max, spec.aimX + rng.normal(0, 4)), hang: between(effective(kicker, 'hangTime', ctx), 3.6, 4.4) + rng.normal(0, 0.15),
        lateral: rng.normal(0, 3 + (100 - acc) * 0.05), height: 25 };
    }
    case 'punt': {
      const gross = between(effective(kicker, 'puntPower', ctx), 38, 52) + rng.normal(0, 3.5), acc = effective(kicker, 'puntAccuracy', ctx);
      let hang = between(effective(kicker, 'hangTime', ctx), 3.6, 4.8) + rng.normal(0, 0.2), distance = gross;
      if (spec.style === 'pooch') { distance = Math.min(gross, spec.aimX + rng.normal(0, 3)); hang += 0.3; }
      if (spec.style === 'rugby') hang -= 0.7;
      return { distance, hang, lateral: rng.normal(0, 4 + (100 - acc) * 0.06), height: 20 };
    }
  }
}

const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x: number): number { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
/** Whether a field-goal flight is good from `yards`: over the bar and inside the uprights (the event fgChance prices). */
export const fgGood = (f: KickFlight, yards: number): boolean => f.distance - yards - 0.5 >= 0 && Math.abs(f.lateral) < POST;
/** Probability the same model makes a field goal of `yards` (kick distance, i.e. line of scrimmage + 17). */
export function fgChance(kicker: Actor, yards: number, ctx: RatingCtx): number {
  const long = phi((fgRange(kicker, ctx) - yards - 0.5) / RANGE_SD), s = fgSigma(kicker, yards, ctx);
  return clamp(long * (2 * phi(POST / s) - 1), 0, 1);
}
/** Long snap: about 1% bad at a 60 rating; a bad snap is late (0.4–1.2 s) or rolls loose. */
export function snapCheck(rng: Rng, ls: Actor, depth: number, ctx: RatingCtx = { tags: [] }): { ok: boolean; delay: number; loose: boolean } {
  const pBad = clamp(0.01 * (1 + (60 - effective(ls, 'longSnap', ctx)) / 20), 0.002, 0.25), travel = depth / 20;
  if (!rng.chance(pBad)) return { ok: true, delay: travel, loose: false };
  const loose = rng.chance(0.25);
  return { ok: false, delay: travel + 0.4 + rng.next() * 0.8, loose };
}
