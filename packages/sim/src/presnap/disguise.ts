import type { Coach } from '@fgm/people';
import { clamp } from '../checks.js';
import type { DefenseCall, Front, Shell } from '../playbook/schema.js';

/** The shell a disguised call shows before the snap: two-high looks that rotate to one, one-high looks that bail to two. */
const SHOWN: Record<Shell, Shell> = { c1: 'c2', c3: 'c2', c2: 'c1', c4: 'c2', c6: 'c2', c2man: 'c1', tampa2: 'c1', c0: 'c2' };
export const shownShell = (call: DefenseCall): Shell => SHOWN[call.shell];
/** Chance a coordinator disguises this call: better playcallers more, pressures more; never from a goal-line front. */
export function disguiseChance(dc: Coach, call: DefenseCall, front: Front): number {
  if (front.group === 'goalLine') return 0;
  return clamp(0.1 + 0.4 * dc.ratings.playcalling / 100 + (call.family === 'pressure' ? 0.1 : 0), 0, 0.6);
}
/** Secondary roles that disguise (they stand in the shown shell before the snap). */
export const DB_ROLES = new Set(['CB', 'NB', 'DB', 'S']);
/** How far from his real spot a disguised defender may start: the disguise costs position, within reason. */
export const MAX_DISGUISE = 8;
export function disguisedSpot(shown: { x: number; y: number }, real: { x: number; y: number }): { x: number; y: number } {
  const d = Math.hypot(shown.x - real.x, shown.y - real.y);
  if (d <= MAX_DISGUISE) return { x: shown.x, y: shown.y };
  const k = MAX_DISGUISE / d;
  return { x: real.x + (shown.x - real.x) * k, y: real.y + (shown.y - real.y) * k };
}
