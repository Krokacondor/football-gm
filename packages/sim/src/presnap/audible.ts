import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { GamePlan } from '../books/gameplan.js';
import { offenseTaste, tasteScore } from '../books/taste.js';
import { clamp } from '../checks.js';
import type { DefenseCall, Library, OffensePlay, Shell } from '../playbook/schema.js';
import type { Situation } from '../playbook/situations.js';

/** What the quarterback sees at the line: the box against his blockers, his coverage read, and the protection he has. */
export interface AudibleLook {
  play: OffensePlay; box: number; blockers: number; protectors: number; read: { ok: boolean; margin: number } | null;
  call: DefenseCall; shown: Shell | null; sit: Situation;
}
export type AudibleRule = 'toPass' | 'toQuick' | 'toRun';

/**
 * Whether the quarterback sees a mismatch worth checking out of (first match wins): a run into a box two bigger than his blockers; a
 * slow-developing pass into a blitz he has recognised with more rushers than protectors; a pass on early downs against a light box.
 */
export function audibleRule(l: AudibleLook): AudibleRule | null {
  const pressure = !!l.read?.ok && l.call.blitzers.length > 0;
  if (l.play.kind === 'run' && l.box >= l.blockers + 2) return 'toPass';
  if (l.play.kind === 'pass' && l.play.family !== 'quick' && l.play.family !== 'screen' && pressure && l.call.rush > l.protectors) return 'toQuick';
  if (l.play.kind === 'pass' && l.sit.down <= 2 && l.box <= 5 && !l.sit.twoMinute) return 'toRun';
  return null;
}

/**
 * The play he checks to: only from this week's game plan and with the same personnel (the players on the field), preferring the same
 * formation and plays that fit the situation, weighted by the coordinator's taste. Null when the plan has nothing that fits.
 */
export function audiblePlay(rng: Rng, rule: AudibleRule, from: OffensePlay, plan: GamePlan, lib: Library, oc: Coach, sit: Situation): OffensePlay | null {
  const by = new Map(lib.offense.map(p => [p.id, p]));
  const wanted = (p: OffensePlay) => (rule === 'toRun' ? p.kind === 'run' : p.family === 'quick' || (rule === 'toQuick' && p.family === 'screen'));
  const pool = plan.playIds.map(id => by.get(id)!).filter(p => p && p.id !== from.id && p.personnel === from.personnel && wanted(p));
  const fits = (p: OffensePlay) => p.fits?.includes(sit.primary) ?? false, same = (p: OffensePlay) => p.formationId === from.formationId;
  const cands = [pool.filter(p => same(p) && fits(p)), pool.filter(same), pool.filter(fits), pool].find(l => l.length) ?? [];
  if (!cands.length) return null;
  const taste = offenseTaste(oc), w = cands.map(p => Math.exp(tasteScore(p, taste, lib))), tot = w.reduce((a, b) => a + b, 0);
  let r = rng.next() * tot;
  for (let k = 0; k < cands.length; k++) { r -= w[k]; if (r <= 0) return cands[k]; }
  return cands[cands.length - 1];
}

/** How freely a quarterback may change the call: the coordinator's flexibility and his own awareness, less in a loud stadium. */
export const audibleFreedom = (oc: Coach, qbAwareness: number, crowd: number): number =>
  clamp(((0.4 * oc.personality.flexibility + 0.6 * qbAwareness) / 100) * (1 - 0.4 * crowd), 0.05, 0.9);
