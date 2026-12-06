import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import { clamp } from '../checks.js';
import { frontOf } from '../playbook/core.js';
import type { DefenseCall, Library, OffensePlay, Personnel } from '../playbook/schema.js';
import { personnelAnswer, type Situation } from '../playbook/situations.js';
import type { GamePlan } from './gameplan.js';
import { defenseTaste, offenseTaste, tasteScore } from './taste.js';

/** Screens are a change-up (log-weights; plan E task 8): the library carries many screen variants and the pick was by count — 21% of early-down
 *  passes (NFL ≈ 10–12%) and ~40% of 3rd-and-long calls. SCREEN applies everywhere, THIRD_LONG_SCREEN on top of it on third and long. */
export const SCREEN = -0.4, THIRD_LONG_SCREEN = -1.85;
/** Draws are a change-up too (plan E task 9): 19 draw variants picked by count were 12–18% of runs (NFL ≈ 4–8%). */
export const DRAW = -1.4;
/** Weighted pick by exp(score). */
function weighted<T>(rng: Rng, xs: T[], score: (x: T) => number): T {
  const w = xs.map(x => Math.exp(score(x))), tot = w.reduce((a, b) => a + b, 0);
  let r = rng.next() * tot;
  for (let k = 0; k < xs.length; k++) { r -= w[k]; if (r <= 0) return xs[k]; }
  return xs[xs.length - 1];
}
/** The first non-empty candidate list in fallback order. */
const firstNonEmpty = <T>(...lists: T[][]): T[] => lists.find(l => l.length > 0) ?? [];

/** In-game tilts on the call: weather and the coaches' adjustments. `alwaysShift` (percentage points) moves the pass rate in every situation; `familyBias` adds to a play's log-weight by family. */
export interface CallExtras { alwaysShift?: number; familyBias?: Partial<Record<NonNullable<OffensePlay['family']>, number>> }

/** Call an offensive play from this week's plan: run or pass by the coordinator's rate and the situation, then a play that fits, weighted by taste. */
/** `passShift` (percentage points, the GM's lean) applies only in neutral situations — 1st/2nd down in the open field outside the two-minute drill — so the situation overrides it. */
export function callOffensePlan(rng: Rng, coach: Coach, plan: GamePlan, s: Situation, lib: Library, losY: number, passShift = 0, extra: CallExtras = {}): { play: OffensePlay; flip: boolean } {
  let pass = coach.preferences.passRate + (s.down <= 2 && !s.zone && !s.twoMinute ? passShift / 100 : 0) + (extra.alwaysShift ?? 0) / 100;
  if (s.down >= 3 && s.distance >= 7) pass += 0.3;
  else if (s.down >= 3 && s.distance >= 3) pass += 0.22;   // third and medium (plan E task 8: NFL ≈ 75–80% pass)
  if (s.down >= 3 && s.distance <= 2) pass -= 0.25;
  if (s.down === 1 && s.distance >= 10) pass -= 0.03;
  if (s.zone === 'goalLine') pass -= 0.15;
  if (s.zone === 'backedUp') pass -= 0.1;
  const kind = rng.chance(clamp(pass, 0.1, 0.9)) ? 'pass' : 'run';
  const by = new Map(lib.offense.map(p => [p.id, p])), all = plan.playIds.map(id => by.get(id)!).filter(Boolean);
  const fits = (p: OffensePlay, x: string) => p.fits?.includes(x as never) ?? false;
  const mine = all.filter(p => p.kind === kind);
  const cands = firstNonEmpty(
    mine.filter(p => fits(p, s.primary) && (!s.zone || fits(p, s.zone)) && (!s.twoMinute || fits(p, 'twoMinute'))),
    mine.filter(p => fits(p, s.primary)), s.zone ? mine.filter(p => fits(p, s.zone!)) : [], mine.filter(p => fits(p, 'firstDown')), mine, all);
  const taste = offenseTaste(coach), bias = extra.familyBias ?? {}, play = weighted(rng, cands, p => tasteScore(p, taste, lib) + (p.family ? bias[p.family] ?? 0 : 0) + (p.run?.concept === 'draw' || p.run?.concept === 'qbDraw' ? DRAW : 0) + (p.screen || p.family === 'screen' ? SCREEN + (s.primary === 'thirdLong' ? THIRD_LONG_SCREEN : 0) : 0));
  const flip = losY > 0.5 ? true : losY < -0.5 ? false : rng.chance(0.5);   // strength toward the wide side of the field
  return { play, flip };
}

/** In-game tilts on the defense's call (the coordinator's adjustments): more or less pressure and man, and calls built to stop what is hurting. */
export interface DefenseExtras { blitzShift?: number; manShift?: number; stopsBias?: Partial<Record<NonNullable<DefenseCall['stops']>[number], number>> }

const answerFor = (p: Personnel): 'heavy' | 'regular' | 'light' => (['13', '21', '22', '23'].includes(p) ? 'heavy' : ['11', '12'].includes(p) ? 'regular' : 'light');

/** Call a defense from this week's plan: fit the situation and the offense's personnel, pressure and man at the coordinator's rates, weighted by taste. */
export function callDefensePlan(rng: Rng, coach: Coach, plan: GamePlan, s: Situation, personnel: Personnel, lib: Library, extra: DefenseExtras = {}): DefenseCall {
  const by = new Map(lib.defense.map(d => [d.id, d])), all = plan.playIds.map(id => by.get(id)!).filter(Boolean), ans = answerFor(personnel);
  const answers = (d: DefenseCall) => personnelAnswer(frontOf(lib, d)).includes(ans), fits = (d: DefenseCall, x: string) => d.fits?.includes(x as never) ?? false;
  const pool = firstNonEmpty(all.filter(d => fits(d, s.def) && answers(d)), all.filter(answers), all.filter(d => fits(d, s.def)), all.filter(d => fits(d, 'base')), all);
  const p = coach.preferences, blitz = clamp((p.blitz / 250) * (s.down >= 3 && s.distance >= 7 ? 1.3 : 1) + (extra.blitzShift ?? 0), 0, 0.6);
  const pressure = pool.filter(d => d.family === 'pressure'), cover = pool.filter(d => d.family !== 'pressure');
  let cands = rng.chance(blitz) ? firstNonEmpty(pressure, cover) : firstNonEmpty(cover, pressure);
  if (cands === cover) { const man = cover.filter(d => d.tags.includes('man')), zone = cover.filter(d => !d.tags.includes('man')); cands = rng.chance(clamp(p.manShare * 0.5 + (extra.manShift ?? 0), 0, 1)) ? firstNonEmpty(man, zone) : firstNonEmpty(zone, man); }
  const taste = defenseTaste(coach), bias = extra.stopsBias ?? {};
  return weighted(rng, cands, d => tasteScore(d, taste, lib) + (d.stops ?? []).reduce((a, x) => a + (bias[x] ?? 0), 0));
}
