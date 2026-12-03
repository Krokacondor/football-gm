import type { Coach } from '@fgm/people';
import { clamp } from '../checks.js';
import type { Situation } from '../playbook/situations.js';

/** The GM's run/pass lean for a game (spec §11.2). */
export type Lean = 'run' | 'pass' | null;

/**
 * Pass-rate shift in percentage points: 5 ± 3 by the coordinator's flexibility, ∓1.5 by his confidence (clamped to 2–8),
 * ±0.5 by the head coach's flexibility; positive means more passing.
 */
export function leanShift(lean: Lean, oc: Coach, hc: Coach): number {
  if (!lean) return 0;
  const p = oc.personality, mag = clamp(5 + 3 * (p.flexibility - 50) / 50 - 1.5 * (p.confidence - 50) / 50, 2, 8) + 0.5 * (hc.personality.flexibility - 50) / 50;
  return lean === 'pass' ? mag : -mag;
}

/** A neutral situation: 1st or 2nd down, no field zone, no two-minute drill, and the game in doubt (WP 0.2–0.8). The lean applies only here. */
export function isNeutral(s: Situation, wp: number): boolean {
  return s.down <= 2 && !s.zone && !s.twoMinute && wp >= 0.2 && wp <= 0.8;
}
