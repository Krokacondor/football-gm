import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { Actor } from '../actors.js';
import { opposed } from '../checks.js';
import type { World } from '../engine.js';
import { effective } from '../ratings.js';
import type { DefenseCall } from '../playbook/schema.js';

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 50);
const ctx = { tags: [] };

/**
 * The quarterback's pre-snap coverage read: his awareness and vision (helped by what motion told him) against how well the secondary
 * hides the coverage. An honest look is easy (35); a disguise is as good as the defenders' awareness and the coordinator's design.
 */
export function coverageRead(rng: Rng, qb: Actor, dbs: Actor[], dc: Coach, disguised: boolean, tell: 'man' | 'zone' | null): { ok: boolean; margin: number } {
  const skill = (effective(qb, 'awareness', ctx) + effective(qb, 'fieldVision', ctx)) / 2 + (tell === 'man' ? 10 : tell === 'zone' ? 5 : 0);
  const hide = disguised ? 0.7 * mean(dbs.map(d => effective(d, 'awareness', ctx))) + 0.3 * dc.ratings.playcalling : 35;
  const margin = opposed(rng, skill, hide, 10);
  return { ok: margin >= 0, margin };
}

/** The offense's edge in identifying pressure (plan E): protection schemes account for most blitzes, so a miss is the exception. */
export const PROTECTION_ID_EDGE = 18;
/** The protection call: center and quarterback identify the pressure, or one blitzer goes unaccounted. True when identified. */
export function protectionId(rng: Rng, center: Actor, qb: Actor, lbs: Actor[], dc: Coach, call: DefenseCall, disguised: boolean): boolean {
  if (!call.blitzers.length) return true;
  const id = (effective(center, 'awareness', ctx) + effective(qb, 'awareness', ctx)) / 2;
  const hide = 0.5 * dc.ratings.playcalling + 0.5 * mean(lbs.map(l => effective(l, 'awareness', ctx))) + (disguised ? 10 : 0);
  return opposed(rng, id + PROTECTION_ID_EDGE, hide, 10) >= 0;
}

/** Defenders in the box: within 8 yd of the line and no more than 3 yd outside the widest blocker on the line. */
export function boxCount(w: World): number {
  const line = w.actors.filter(a => a.side === 'O' && a.x >= -0.95 && a.slot !== 'X' && a.slot !== 'Z' && !a.slot.startsWith('H'));
  const lo = Math.min(...line.map(a => a.y)) - 3, hi = Math.max(...line.map(a => a.y)) + 3;
  return w.actors.filter(a => a.side === 'D' && a.x <= 8 && a.y >= lo && a.y <= hi).length;
}
/** Blockers the box count is compared with: the five linemen plus tight ends and a fullback. */
export const boxBlockers = (w: World): number => w.actors.filter(a => a.side === 'O' && /^(LT|LG|C|RG|RT|Y\d?|FB)$/.test(a.slot)).length;
