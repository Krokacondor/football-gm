import type { Rng } from '@fgm/core';
import type { CoachPreferences } from '@fgm/people';
import { clamp } from './checks.js';
import type { DefenseCall, Library, OffensePlay } from './playbook/schema.js';

/** Plan B play calling over a whole library (kept for CORE_LIBRARY stats and bands). Games call from game plans: see books/call.ts. */
export function callCoreOffense(rng: Rng, coach: CoachPreferences, down: number, distance: number, lib: Library, losY = 0): { play: OffensePlay; flip: boolean } {
  let pass = coach.passRate;
  if (down >= 3 && distance >= 7) pass += 0.3;
  if (down >= 3 && distance <= 2) pass -= 0.25;
  if (down === 1 && distance >= 10) pass -= 0.03;
  const kind = rng.chance(clamp(pass, 0.1, 0.9)) ? 'pass' : 'run';
  const play = rng.pick(lib.offense.filter(p => p.kind === kind));
  const flip = losY > 0.5 ? true : losY < -0.5 ? false : rng.chance(0.5);   // strength toward the wide side of the field
  return { play, flip };
}

export function callCoreDefense(rng: Rng, coach: CoachPreferences, down: number, distance: number, lib: Library): DefenseCall {
  const blitz = clamp((coach.blitz / 250) * (down >= 3 && distance >= 7 ? 1.3 : 1), 0, 0.6);
  if (rng.chance(blitz)) return rng.pick(lib.defense.filter(d => d.tags.includes('blitz')));
  if (rng.chance(coach.manShare * 0.5)) { const man = lib.defense.filter(d => d.tags.includes('man') && !d.tags.includes('blitz')); if (man.length) return rng.pick(man); }
  return rng.pick(lib.defense.filter(d => d.tags.includes('zone') && !d.tags.includes('blitz')));
}
